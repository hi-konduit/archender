"""Shared helpers: run ffmpeg tools, parse times, escape HTML."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path


class ReaError(Exception):
    """A problem the person can fix, with a plain message."""


def need(cmd: str) -> str:
    path = shutil.which(cmd)
    if not path:
        raise ReaError(f"{cmd} is not installed. REA-Video needs ffmpeg and ffprobe on this computer.")
    return path


def run(args: list[str], timeout: int = 180) -> subprocess.CompletedProcess:
    return subprocess.run(args, capture_output=True, timeout=timeout, check=False)


def run_ok(args: list[str], timeout: int = 180) -> subprocess.CompletedProcess:
    proc = run(args, timeout=timeout)
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or b"").decode("utf-8", "replace")[-800:]
        raise ReaError(f"{args[0]} failed: {err.strip() or proc.returncode}")
    return proc


def ffprobe_json(path: Path) -> dict:
    need("ffprobe")
    proc = run_ok(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_format",
            "-show_streams",
            "-print_format",
            "json",
            str(path),
        ]
    )
    return json.loads(proc.stdout.decode("utf-8"))


def parse_rate(value: str | None) -> float:
    if not value or value in ("0/0", "N/A"):
        return 0.0
    if "/" in value:
        a, b = value.split("/", 1)
        den = float(b)
        return float(a) / den if den else 0.0
    return float(value)


def even(n: int) -> int:
    return n if n % 2 == 0 else n - 1


def clamp(n: float, lo: float, hi: float) -> float:
    return lo if n < lo else hi if n > hi else n


def median(values: list[float]) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    mid = len(s) // 2
    if len(s) % 2:
        return s[mid]
    return (s[mid - 1] + s[mid]) / 2


def mean(values: list[float]) -> float:
    return sum(values) / len(values) if values else 0.0


def esc(text: object) -> str:
    return (
        str(text)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def stamp(seconds: float) -> str:
    seconds = max(0.0, float(seconds))
    m = int(seconds // 60)
    s = seconds - m * 60
    return f"{m}:{s:04.1f}" if m else f"{s:.2f}s"
