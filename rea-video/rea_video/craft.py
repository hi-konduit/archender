"""Shot craft: how each shot is framed, lit, and whether the picture actually changes."""

from __future__ import annotations

import math
import wave
from pathlib import Path

from rea_video.cuts import frame_diffs
from rea_video.util import mean, median, run


def analyse_craft(
    path: Path,
    meta: dict,
    shots: list[dict],
    frames: list[bytes],
    size: tuple[int, int],
    step: float,
    framing: dict,
    speech: dict,
    work: Path,
) -> dict:
    w, h = size
    diffs = frame_diffs(frames) if len(frames) > 1 else []
    rms = _rms_series(path, work) if meta.get("has_audio") else []
    hud_tl = _has_top_left_hud(framing)
    rows = []
    for i, shot in enumerate(shots):
        i0 = min(len(frames) - 1, max(0, int(shot["start"] / step))) if frames else 0
        i1 = min(len(frames), max(i0 + 1, int(math.ceil(shot["end"] / step)))) if frames else 0
        chunk = frames[i0:i1] or (frames[i0 : i0 + 1] if frames else [])
        mid = chunk[len(chunk) // 2] if chunk else b""
        motion = mean(diffs[i0 : max(i0, i1 - 1)]) if diffs else 0.0
        luma, contrast, edges, center, outer = _picture(mid, w, h)
        top_c, bot_c = _center_bands(mid, w, h)
        kind = _shot_type(shot, luma, contrast, edges, center, outer, motion, meta, top_c, bot_c)
        light = "flat" if contrast < 28 else "high-contrast" if contrast > 58 else "even"
        if luma < 42:
            light = "dark-" + light
        elif luma > 200:
            light = "washed-" + light
        focus = "clear-subject" if center > outer * 1.12 else "cluttered" if outer > center * 1.18 else "even-frame"
        spike = _cut_spike(rms, float(shot["start"])) if i and rms else None
        rows.append(
            {
                "shot": shot["index"],
                "start": shot["start"],
                "duration": shot["duration"],
                "type": kind,
                "framing": shot.get("framing") or "unknown",
                "motion": round(motion, 2),
                "luma": round(luma, 1),
                "contrast": round(contrast, 1),
                "edges": round(edges, 3),
                "light": light,
                "focus": focus,
                "sfx_spike": spike,
                "hud_badge": bool(hud_tl),
                "thumb": shot.get("thumb"),
            }
        )
    flags = _monotony(rows, frames, size, step, shots, speech)
    works, weak = _verdict(rows, flags, meta)
    return {
        "shots": rows,
        "flags": flags,
        "works": works,
        "weak": weak,
        "note": "Shot type, light and monotony are estimates from sampled frames, not a human grade.",
    }


def _shot_type(shot, luma, contrast, edges, center, outer, motion, meta, top_c=0.0, bot_c=0.0) -> str:
    framing = shot.get("framing") or ""
    if framing == "letterbox-16x9-in-9x16":
        return "letterbox-punch-in"
    if luma < 36 and contrast > 40 and edges > 0.08:
        return "ui-card"
    # Dark Minecraft menus: little edge clutter, held still long enough to read.
    if luma < 55 and edges < 0.07 and shot["duration"] >= 1.5 and motion < 4:
        return "ui-card"
    # 16:9 Karl-style: a timer sits on top of a wide world; a face sits lower.
    if not meta.get("portrait") and shot["duration"] >= 2.0 and motion < 12:
        if bot_c < top_c * 0.8:
            return "wide-establishing"
        if bot_c > top_c * 1.2:
            return "close-up-1p"
    if shot["duration"] >= 2.0 and motion < 12 and outer >= center * 0.92:
        return "wide-establishing"
    if center > outer * 1.15:
        return "close-up-1p"
    if meta.get("portrait") and framing == "full-bleed" and center >= outer:
        return "close-up-1p"
    return "wide-establishing" if shot["duration"] >= 1.8 else "close-up-1p"


def _picture(frame: bytes, w: int, h: int) -> tuple[float, float, float, float, float]:
    if not frame or w < 4 or h < 4:
        return 0.0, 0.0, 0.0, 0.0, 0.0
    n = w * h
    luma = sum(frame) / n
    contrast = math.sqrt(sum((p - luma) ** 2 for p in frame) / n)
    edges = 0
    center_e = outer_e = 0
    cx0, cx1 = w // 4, (3 * w) // 4
    cy0, cy1 = h // 4, (3 * h) // 4
    for y in range(1, h):
        row = y * w
        prev = (y - 1) * w
        for x in range(1, w):
            d = abs(frame[row + x] - frame[row + x - 1]) + abs(frame[row + x] - frame[prev + x])
            if d > 28:
                edges += 1
                if cx0 <= x < cx1 and cy0 <= y < cy1:
                    center_e += d
                else:
                    outer_e += d
    center_n = max(1, (cx1 - cx0) * (cy1 - cy0))
    outer_n = max(1, n - center_n)
    return luma, contrast, edges / n, center_e / center_n, outer_e / outer_n


def _center_bands(frame: bytes, w: int, h: int) -> tuple[float, float]:
    if not frame or w < 4 or h < 4:
        return 0.0, 0.0

    def energy(y0: int, y1: int) -> float:
        total = n = 0
        for y in range(max(1, y0), min(h, y1)):
            row = y * w
            prev = (y - 1) * w
            for x in range(w // 4, (3 * w) // 4):
                total += abs(frame[row + x] - frame[row + x - 1]) + abs(frame[row + x] - frame[prev + x])
                n += 1
        return total / max(1, n)

    return energy(0, h // 2), energy(h // 2, h)


def _monotony(rows, frames, size, step, shots, speech) -> list[dict]:
    flags = []
    w, h = size
    for a, b in zip(rows, rows[1:]):
        same = _similar_shots(frames, w, h, step, shots[a["shot"] - 1], shots[b["shot"] - 1])
        still = a["motion"] < 7 and b["motion"] < 7
        if same and still and abs(a["edges"] - b["edges"]) < 0.015:
            flags.append(
                {
                    "kind": "static-repeat",
                    "shots": [a["shot"], b["shot"]],
                    "why": f"Shots {a['shot']} and {b['shot']} stay still and look almost the same.",
                }
            )
        words_a = _words_in(speech, shots[a["shot"] - 1])
        words_b = _words_in(speech, shots[b["shot"] - 1])
        if words_a and words_b and words_a != words_b and same and b["motion"] < 8:
            flags.append(
                {
                    "kind": "dead-visual-beat",
                    "shots": [a["shot"], b["shot"]],
                    "why": f"Narration changes at shot {b['shot']} but the picture barely changes.",
                }
            )
    run = 1
    for a, b in zip(rows, rows[1:]):
        if a["type"] == b["type"] and a["motion"] < 7 and b["motion"] < 7:
            run += 1
            if run == 3:
                flags.append(
                    {
                        "kind": "looped-or-flat",
                        "shots": [b["shot"] - 2, b["shot"]],
                        "why": f"Shots {b['shot'] - 2}–{b['shot']} keep the same still {b['type']} picture.",
                    }
                )
        else:
            run = 1
    return flags


def _similar_shots(frames, w, h, step, a, b) -> bool:
    if not frames:
        return False
    ia = min(len(frames) - 1, max(0, int(((a["start"] + a["end"]) / 2) / step)))
    ib = min(len(frames) - 1, max(0, int(((b["start"] + b["end"]) / 2) / step)))
    fa, fb = frames[ia], frames[ib]
    if len(fa) != len(fb) or not fa:
        return False
    diff = sum(abs(x - y) for x, y in zip(fa, fb)) / len(fa)
    return diff < 14


def _words_in(speech: dict, shot: dict) -> str:
    bits = []
    for word in speech.get("words") or []:
        if float(word["end"]) > shot["start"] and float(word["start"]) < shot["end"]:
            bits.append(str(word.get("text") or ""))
    if bits:
        return " ".join(bits)
    for seg in speech.get("segments") or []:
        if float(seg["end"]) > shot["start"] and float(seg["start"]) < shot["end"]:
            bits.append(str(seg.get("text") or ""))
    return " ".join(bits)


def _has_top_left_hud(framing: dict) -> bool:
    for region in (framing.get("hud") or {}).get("regions") or []:
        if region.get("x", 1) <= 0.05 and region.get("y", 1) <= 0.2:
            return True
    return False


def _rms_series(path: Path, work: Path) -> list[tuple[float, float]]:
    wav = work / "craft.wav"
    proc = run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(path), "-ac", "1", "-ar", "16000", "-f", "wav", str(wav)],
        timeout=120,
    )
    if proc.returncode != 0 or not wav.exists():
        return []
    with wave.open(str(wav), "rb") as fh:
        rate = fh.getframerate()
        raw = fh.readframes(fh.getnframes())
        width = fh.getsampwidth()
    if width != 2 or rate <= 0:
        return []
    hop = max(1, rate // 20)
    samples = memoryview(raw).cast("h")
    out = []
    for i in range(0, len(samples), hop):
        chunk = samples[i : i + hop]
        if not chunk:
            break
        rms = math.sqrt(sum(s * s for s in chunk) / len(chunk))
        out.append((i / rate, rms))
    return out


def _cut_spike(rms: list[tuple[float, float]], at: float) -> dict | None:
    if len(rms) < 4:
        return None
    window = [v for t, v in rms if abs(t - at) <= 0.12]
    if not window:
        return None
    peak = max(window)
    base = median([v for _, v in rms]) or 1.0
    hit = peak >= base * 2.2 and peak > 700
    return {"at": round(at, 3), "ratio": round(peak / base, 2), "hit": hit}


def _verdict(rows: list[dict], flags: list[dict], meta: dict) -> tuple[list[str], list[str]]:
    works, weak = [], []
    types = {r["type"] for r in rows}
    if "letterbox-punch-in" in types and ("close-up-1p" in types or "wide-establishing" in types):
        works.append("Framing switches between a 16:9 letterbox and a full-bleed punch-in.")
    if rows and rows[0]["type"] == "wide-establishing":
        works.append("The open is a wide establishing shot.")
    if any(r.get("hud_badge") for r in rows):
        works.append("A top-left HUD or face badge stays on while the shots change.")
    spike_shots = [r["shot"] for r in rows if r.get("sfx_spike") and r["sfx_spike"]["hit"]]
    if spike_shots:
        works.append(f"Cuts into shots {spike_shots[:8]} land on an audio energy spike.")
    punch = [r["shot"] for r in rows if r["duration"] < 0.35]
    if punch:
        works.append(f"Shots {punch[:8]} are sub-0.35 s punch cuts.")
    if any(r["focus"] == "clear-subject" and r["light"] == "high-contrast" for r in rows):
        works.append("Some shots keep a clear subject with high contrast.")
    movers = [r for r in rows if r["motion"] >= 10]
    if len(movers) >= max(2, len(rows) // 3):
        works.append("The picture changes inside many shots, not only at the cuts.")
    if flags:
        weak.extend(f["why"] for f in flags[:8])
    flat = [r["shot"] for r in rows if r["light"].endswith("flat") or r["light"].startswith("washed")]
    if len(flat) >= max(2, len(rows) // 3):
        weak.append(f"Shots {flat[:6]} look flat or washed.")
    still = [r["shot"] for r in rows if r["motion"] < 6]
    if still and (len(rows) == 1 or len(still) >= max(2, len(rows) // 2)):
        weak.append(f"Shots {still[:8]} barely move.")
    if meta.get("portrait") and "letterbox-punch-in" not in types and len(rows) >= 6:
        weak.append("This Short never switches into a 16:9 letterbox punch-in.")
    if not works:
        works.append("No strong craft pattern stood out from the sampled frames.")
    if not weak:
        weak.append("No monotony flag fired on these shots.")
    return works, weak
