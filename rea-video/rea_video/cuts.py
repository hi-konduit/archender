"""Find cuts with ffmpeg scene scores and with frame-to-frame difference."""

from __future__ import annotations

import re
from pathlib import Path

from rea_video.util import even, mean, median, need, run

SCENE_RE = re.compile(r"pts_time:([0-9.]+)")
SAMPLE_FPS = 10
SAMPLE_W = 160


def scene_cuts(path: Path, threshold: float = 0.22) -> list[float]:
    need("ffmpeg")
    proc = run(
        [
            "ffmpeg",
            "-hide_banner",
            "-i",
            str(path),
            "-vf",
            f"select='gt(scene,{threshold})',showinfo",
            "-f",
            "null",
            "-",
        ],
        timeout=180,
    )
    text = (proc.stderr or b"").decode("utf-8", "replace")
    times = [float(m.group(1)) for m in SCENE_RE.finditer(text)]
    return _clean(times)


def gray_frames(path: Path, width: int, height: int, fps: int = SAMPLE_FPS) -> tuple[list[bytes], int, int, float]:
    need("ffmpeg")
    sw = SAMPLE_W
    sh = even(max(2, round(height * sw / width)))
    proc = run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(path),
            "-vf",
            f"fps={fps},scale={sw}:{sh},format=gray",
            "-f",
            "rawvideo",
            "-",
        ],
        timeout=180,
    )
    if proc.returncode != 0:
        err = (proc.stderr or b"").decode("utf-8", "replace")[-400:]
        raise RuntimeError(f"ffmpeg could not read frames: {err}")
    raw = proc.stdout or b""
    size = sw * sh
    frames = [raw[i : i + size] for i in range(0, len(raw) - size + 1, size)]
    return frames, sw, sh, 1.0 / fps


def frame_diffs(frames: list[bytes]) -> list[float]:
    diffs = []
    for a, b in zip(frames, frames[1:]):
        total = 0
        for x, y in zip(a, b):
            total += abs(x - y)
        diffs.append(total / len(a) if a else 0.0)
    return diffs


def diff_cuts(diffs: list[float], step: float) -> list[float]:
    if len(diffs) < 3:
        return []
    mid = median(diffs)
    spread = median([abs(d - mid) for d in diffs]) or 1.0
    floor = max(12.0, mid + 4.5 * spread, mean(diffs) * 1.8)
    times = []
    for i, d in enumerate(diffs):
        left = diffs[i - 1] if i else 0
        right = diffs[i + 1] if i + 1 < len(diffs) else 0
        if d >= floor and d >= left and d >= right:
            times.append((i + 1) * step)
    return times


def merge_cuts(groups: list[list[float]], duration: float, gap: float = 0.18) -> list[float]:
    times = sorted(t for group in groups for t in group if 0.12 < t < duration - 0.08)
    merged: list[float] = []
    for t in times:
        if not merged or t - merged[-1] >= gap:
            merged.append(round(t, 3))
        else:
            merged[-1] = round((merged[-1] + t) / 2, 3)
    return merged


def shots_from_cuts(cuts: list[float], duration: float) -> list[dict]:
    bounds = [0.0] + cuts + [duration]
    shots = []
    for i in range(len(bounds) - 1):
        start, end = bounds[i], bounds[i + 1]
        shots.append(
            {
                "index": i + 1,
                "start": round(start, 3),
                "end": round(end, 3),
                "duration": round(end - start, 3),
            }
        )
    return shots


def pacing(shots: list[dict], duration: float) -> dict:
    lengths = [s["duration"] for s in shots]
    n_cuts = max(0, len(shots) - 1)
    return {
        "cuts": n_cuts,
        "shots": len(shots),
        "cuts_per_min": round(n_cuts / duration * 60, 2) if duration else 0.0,
        "median_shot": round(median(lengths), 3),
        "avg_shot": round(mean(lengths), 3),
        "shortest_shot": round(min(lengths), 3) if lengths else 0.0,
        "longest_shot": round(max(lengths), 3) if lengths else 0.0,
    }


def find_cuts(path: Path, meta: dict) -> dict:
    frames, sw, sh, step = gray_frames(path, meta["width"], meta["height"])
    diffs = frame_diffs(frames)
    scene = scene_cuts(path)
    diff = diff_cuts(diffs, step)
    cuts = merge_cuts([scene, diff], meta["duration"])
    shots = shots_from_cuts(cuts, meta["duration"])
    return {
        "cuts": cuts,
        "scene_cuts": scene,
        "diff_cuts": [round(t, 3) for t in diff],
        "shots": shots,
        "pacing": pacing(shots, meta["duration"]),
        "sample": {"fps": SAMPLE_FPS, "width": sw, "height": sh, "frames": len(frames)},
        "_frames": frames,
        "_diffs": diffs,
        "_step": step,
        "_size": (sw, sh),
    }


def _clean(times: list[float]) -> list[float]:
    out = []
    for t in times:
        if not out or t - out[-1] >= 0.08:
            out.append(t)
    return out
