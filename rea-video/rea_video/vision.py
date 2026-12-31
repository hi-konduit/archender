"""Keyframes, transition strips, letterbox vs full-bleed, caption band, HUD."""

from __future__ import annotations

from pathlib import Path

from rea_video.util import mean, need, run_ok


def extract_stills(path: Path, shots: list[dict], cuts: list[float], diffs: list[float], step: float, out: Path, meta: dict) -> dict:
    thumbs = out / "thumbs"
    strips = out / "strips"
    thumbs.mkdir(parents=True, exist_ok=True)
    strips.mkdir(parents=True, exist_ok=True)
    tw = 320 if meta["portrait"] else 480
    for shot in shots:
        mid = (shot["start"] + shot["end"]) / 2
        dest = thumbs / f"shot-{shot['index']:03d}.jpg"
        _jpeg(path, mid, dest, tw)
        shot["thumb"] = f"thumbs/{dest.name}"
        shot["keyframe_at"] = round(mid, 3)
    ranked = _top_cuts(cuts, diffs, step)
    strip_info = []
    fps = meta["fps"] or 30
    delta = 1.0 / fps
    for i, t in enumerate(ranked, 1):
        frames = []
        for j, at in enumerate((max(0, t - delta), t, min(meta["duration"] - 0.001, t + delta))):
            dest = strips / f"cut-{i:02d}-{j}.jpg"
            _jpeg(path, at, dest, tw)
            frames.append(f"strips/{dest.name}")
        strip_info.append({"cut": t, "frames": frames})
    return {"thumbs": [s["thumb"] for s in shots], "strips": strip_info}


def analyse_frames(path: Path, meta: dict, shots: list[dict], frames: list[bytes], size: tuple[int, int], step: float) -> dict:
    sw, sh = size
    per_shot = []
    for shot in shots:
        i = min(len(frames) - 1, max(0, int(((shot["start"] + shot["end"]) / 2) / step)))
        kind = framing_of(frames[i], sw, sh, meta["portrait"]) if frames else {"kind": "unknown"}
        shot["framing"] = kind["kind"]
        per_shot.append({"shot": shot["index"], "start": shot["start"], **kind})
    switches = []
    for a, b in zip(per_shot, per_shot[1:]):
        if a["kind"] != b["kind"]:
            switches.append({"at": b["start"], "from": a["kind"], "to": b["kind"]})
    captions = caption_bands(frames, sw, sh, step)
    hud = hud_regions(frames, sw, sh, shots, step)
    kinds = {}
    for row in per_shot:
        kinds[row["kind"]] = kinds.get(row["kind"], 0) + 1
    return {
        "shots": per_shot,
        "switches": switches,
        "counts": kinds,
        "captions": captions,
        "hud": hud,
    }


def framing_of(frame: bytes, w: int, h: int, portrait: bool) -> dict:
    if not portrait:
        return {"kind": "full-bleed", "bar_top": 0.0, "bar_bottom": 0.0, "content_aspect": round(w / h, 3)}
    # 16:9 picture inside 9:16 leaves about 34% above and below. Blurred fill still
    # has fewer hard edges than the sharp window. Empty sky on a full-bleed close-up
    # is soft only at the top, so both bars must be soft.
    top_bar = _hard_edges(frame, w, 0, int(h * 0.18))
    bot_bar = _hard_edges(frame, w, int(h * 0.82), h)
    content_h = max(2, int(round(w * 9 / 16)))
    win_top = max(0, (h - content_h) // 2)
    win_bot = min(h, win_top + content_h)
    shoulder = (
        _hard_edges(frame, w, win_top, win_top + max(1, content_h // 4))
        + _hard_edges(frame, w, win_bot - max(1, content_h // 4), win_bot)
    ) / 2
    bars = (top_bar + bot_bar) / 2
    both_soft = top_bar < 0.02 and bot_bar < 0.02 and shoulder > 0.04
    milder = (
        top_bar >= 0.015
        and bot_bar < 0.09
        and top_bar < 0.10
        and shoulder / (bars + 1e-6) >= 2.2
    )
    kind = "letterbox-16x9-in-9x16" if (both_soft or milder) else "full-bleed"
    # A full-bleed cave floor can look "soft" at this size. If a further blur
    # still wipes most of the bar edges, those bars still had fine detail.
    if kind != "full-bleed" and _bar_blur_loss(frame, w, h) > 0.72:
        kind = "full-bleed"
    return {
        "kind": kind,
        "bar_top": round(top_bar, 3),
        "bar_bottom": round(bot_bar, 3),
        "shoulder": round(shoulder, 3),
        "content_aspect": round(w / max(1, content_h), 3),
    }


def caption_bands(frames: list[bytes], w: int, h: int, step: float) -> dict:
    if len(frames) < 2:
        return {"band": None, "switches": [], "note": "Not enough frames to read a caption band."}
    bands = 10
    bh = max(1, h // bands)
    series = []
    for frame in frames:
        scores = []
        for b in range(bands):
            y0 = b * bh
            y1 = h if b == bands - 1 else (b + 1) * bh
            scores.append(_band_caption_score(frame, w, y0, y1))
        series.append(scores)
    # A caption band is the row of the picture whose look changes most from sample to sample.
    change = [0.0] * bands
    for a, b in zip(series, series[1:]):
        for i in range(bands):
            change[i] += abs(b[i] - a[i])
    best = max(range(bands), key=lambda i: change[i])
    switches = []
    last = series[0][best]
    for i, scores in enumerate(series[1:], 1):
        now = scores[best]
        if abs(now - last) >= 3.0 and (now > 5 or last > 5):
            switches.append(round(i * step, 3))
            last = now
        elif abs(now - last) < 1.2:
            last = now
    present = mean([s[best] for s in series]) > 4
    y0 = best / bands
    y1 = (best + 1) / bands
    return {
        "band": {"index": best, "y0": round(y0, 3), "y1": round(y1, 3)} if present else None,
        "switches": switches[:40],
        "switch_count": len(switches),
        "change": [round(c, 2) for c in change],
        "note": "Caption band is the horizontal strip whose picture changes most. Switch times are estimates from sampled frames, not OCR.",
    }


def hud_regions(frames: list[bytes], w: int, h: int, shots: list[dict], step: float) -> dict:
    if len(frames) < 4 or len(shots) < 2:
        return {"regions": [], "note": "Need more than one shot to see a HUD that stays while the scene changes."}
    mids = []
    for shot in shots:
        i = min(len(frames) - 1, max(0, int(((shot["start"] + shot["end"]) / 2) / step)))
        mids.append(frames[i])
    counts = [0] * (w * h)
    for frame in mids:
        for y in range(1, h):
            row = y * w
            prev = (y - 1) * w
            for x in range(1, w):
                if abs(frame[row + x] - frame[row + x - 1]) > 22 or abs(frame[row + x] - frame[prev + x]) > 22:
                    counts[row + x] += 1
    need = max(2, int(len(mids) * 0.35))
    cols, rows = 4, 6
    bw, bh = max(1, w // cols), max(1, h // rows)
    regions = []
    for r in range(rows):
        for c in range(cols):
            border = r in (0, rows - 1) or c in (0, cols - 1)
            if not border:
                continue
            x0, y0 = c * bw, r * bh
            hit = tot = 0
            for y in range(y0, min(h, y0 + bh)):
                for x in range(x0, min(w, x0 + bw)):
                    tot += 1
                    if counts[y * w + x] >= need:
                        hit += 1
            frac = hit / tot if tot else 0
            if frac >= 0.18:
                regions.append(
                    {
                        "x": round(x0 / w, 3),
                        "y": round(y0 / h, 3),
                        "w": round(bw / w, 3),
                        "h": round(bh / h, 3),
                        "stay": round(frac, 3),
                    }
                )
    regions.sort(key=lambda r: r["stay"], reverse=True)
    return {
        "regions": regions[:8],
        "note": "HUD/badge regions are border blocks whose edges stay in the same place across many shots. This is an estimate, not a labelled detector.",
    }


def _jpeg(path: Path, at: float, dest: Path, width: int) -> None:
    need("ffmpeg")
    run_ok(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-ss",
            f"{at:.3f}",
            "-i",
            str(path),
            "-frames:v",
            "1",
            "-vf",
            f"scale={width}:-2",
            str(dest),
        ],
        timeout=30,
    )


def _top_cuts(cuts: list[float], diffs: list[float], step: float, limit: int = 8) -> list[float]:
    scored = []
    for t in cuts:
        i = min(len(diffs) - 1, max(0, int(t / step) - 1))
        scored.append((diffs[i] if diffs else 0, t))
    scored.sort(reverse=True)
    top = [t for _, t in scored[:limit]]
    return sorted(top)


def _bar_blur_loss(frame: bytes, w: int, h: int) -> float:
    blurred = _box_blur(frame, w, h)
    y_top = int(h * 0.18)
    y_bot = int(h * 0.82)
    before = (_hard_edges(frame, w, 0, y_top) + _hard_edges(frame, w, y_bot, h)) / 2
    after = (_hard_edges(blurred, w, 0, y_top) + _hard_edges(blurred, w, y_bot, h)) / 2
    if before < 0.008:
        return 0.0
    return (before - after) / before


def _box_blur(frame: bytes, w: int, h: int) -> bytes:
    out = bytearray(len(frame))
    for y in range(h):
        for x in range(w):
            total = count = 0
            for dy in (-1, 0, 1):
                yy = y + dy
                if yy < 0 or yy >= h:
                    continue
                row = yy * w
                for dx in (-1, 0, 1):
                    xx = x + dx
                    if 0 <= xx < w:
                        total += frame[row + xx]
                        count += 1
            out[y * w + x] = total // count
    return bytes(out)


def _hard_edges(frame: bytes, w: int, y0: int, y1: int, thr: int = 16) -> float:
    h = len(frame) // w
    y0 = max(0, y0)
    y1 = min(h, y1)
    hit = n = 0
    for y in range(y0, y1):
        row = y * w
        for x in range(1, w):
            n += 1
            if abs(frame[row + x] - frame[row + x - 1]) >= thr:
                hit += 1
    return hit / n if n else 0.0


def _band_caption_score(frame: bytes, w: int, y0: int, y1: int) -> float:
    # High local contrast in a short vertical window is a cheap stand-in for burned-in words.
    total = 0
    n = 0
    for y in range(y0 + 1, y1):
        row = y * w
        prev = (y - 1) * w
        for x in range(1, w, 2):
            total += abs(frame[row + x] - frame[row + x - 1]) + abs(frame[row + x] - frame[prev + x])
            n += 1
    return total / n if n else 0.0


def median_safe(values: list[float]) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    return s[len(s) // 2]
