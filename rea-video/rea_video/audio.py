"""Loudness (LUFS via loudnorm) and silence gaps longer than 0.4 s."""

from __future__ import annotations

import json
import re
from pathlib import Path

from rea_video.util import need, run

SILENCE_START = re.compile(r"silence_start:\s*([0-9.]+)")
SILENCE_END = re.compile(r"silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)")
JSON_BLOCK = re.compile(r"\{[^{}]*\"input_i\"[^{}]*\}", re.S)


def measure_audio(path: Path, meta: dict) -> dict:
    if not meta.get("has_audio"):
        return {
            "has_audio": False,
            "lufs": None,
            "true_peak": None,
            "lra": None,
            "silences": [],
            "note": "This file has no audio stream.",
        }
    need("ffmpeg")
    loud = run(
        [
            "ffmpeg",
            "-hide_banner",
            "-i",
            str(path),
            "-af",
            "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json",
            "-f",
            "null",
            "-",
        ],
        timeout=120,
    )
    text = (loud.stderr or b"").decode("utf-8", "replace")
    lufs = peak = lra = None
    match = JSON_BLOCK.search(text)
    if match:
        try:
            data = json.loads(match.group(0))
            lufs = _num(data.get("input_i"))
            peak = _num(data.get("input_tp"))
            lra = _num(data.get("input_lra"))
        except json.JSONDecodeError:
            pass
    silent = run(
        [
            "ffmpeg",
            "-hide_banner",
            "-i",
            str(path),
            "-af",
            "silencedetect=noise=-30dB:d=0.4",
            "-f",
            "null",
            "-",
        ],
        timeout=120,
    )
    st = (silent.stderr or b"").decode("utf-8", "replace")
    silences = _silences(st, meta["duration"])
    return {
        "has_audio": True,
        "lufs": lufs,
        "true_peak": peak,
        "lra": lra,
        "silences": silences,
        "silence_count": len(silences),
        "note": "LUFS is the loudnorm input integrated loudness. Silence is under -30 dB for more than 0.4 s.",
    }


def _silences(text: str, duration: float) -> list[dict]:
    starts = [float(x) for x in SILENCE_START.findall(text)]
    ends = [(float(a), float(b)) for a, b in SILENCE_END.findall(text)]
    out = []
    for i, start in enumerate(starts):
        if i < len(ends):
            end, length = ends[i]
        else:
            end, length = duration, max(0.0, duration - start)
        if length > 0.4:
            out.append({"start": round(start, 3), "end": round(end, 3), "duration": round(length, 3)})
    return out


def _num(value) -> float | None:
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    if n != n:  # NaN
        return None
    return round(n, 2)
