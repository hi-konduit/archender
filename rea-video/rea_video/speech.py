"""Local Whisper transcript, aligned to shots. Falls back if Whisper is missing."""

from __future__ import annotations

import json
import os
import shutil
from pathlib import Path

from rea_video.util import run


def transcribe(path: Path, shots: list[dict], work: Path) -> dict:
    engine = _engine()
    if not engine:
        return {
            "available": False,
            "engine": None,
            "text": "",
            "segments": [],
            "note": "Whisper is not installed. Speech was not transcribed. Cuts, sound and pictures were still measured.",
        }
    try:
        segments = engine(path, work)
    except Exception as exc:  # noqa: BLE001 — fallback is the point
        return {
            "available": False,
            "engine": None,
            "text": "",
            "segments": [],
            "note": f"Whisper failed ({exc}). Speech was not transcribed.",
        }
    aligned = [_align(seg, shots) for seg in segments]
    text = " ".join(s["text"] for s in aligned if s["text"]).strip()
    return {
        "available": True,
        "engine": getattr(engine, "name", "whisper"),
        "text": text,
        "segments": aligned,
        "note": "Words come from local Whisper. Times are aligned to the measured shots.",
    }


def _engine():
    forced = os.environ.get("REA_WHISPER", "").strip()
    if forced == "off":
        return None
    fw = _faster_whisper()
    if fw:
        return fw
    cli = shutil.which("whisper")
    if cli:
        return lambda path, work: _whisper_cli(cli, path, work)
    return None


def _faster_whisper():
    try:
        from faster_whisper import WhisperModel  # type: ignore
    except ImportError:
        return None

    def run_fw(path: Path, work: Path) -> list[dict]:
        model_name = os.environ.get("REA_WHISPER_MODEL", "small.en")
        model = WhisperModel(model_name, device="cpu", compute_type="int8")
        audio = _wav_16k(path, work)
        pieces, _info = model.transcribe(audio, word_timestamps=False, vad_filter=True)
        out = []
        for seg in pieces:
            text = (seg.text or "").strip()
            if text:
                out.append({"start": float(seg.start), "end": float(seg.end), "text": text})
        (work / "whisper.json").write_text(json.dumps(out, indent=2), encoding="utf-8")
        return out

    run_fw.name = "faster-whisper"
    return run_fw


def _whisper_cli(cmd: str, path: Path, work: Path) -> list[dict]:
    out_dir = work / "whisper-cli"
    out_dir.mkdir(exist_ok=True)
    proc = run(
        [cmd, str(path), "--model", "small.en", "--output_dir", str(out_dir), "--output_format", "json"],
        timeout=300,
    )
    if proc.returncode != 0:
        raise RuntimeError((proc.stderr or b"").decode("utf-8", "replace")[-300:])
    files = list(out_dir.glob("*.json"))
    if not files:
        return []
    data = json.loads(files[0].read_text(encoding="utf-8"))
    segs = []
    for seg in data.get("segments") or []:
        text = str(seg.get("text") or "").strip()
        if text:
            segs.append({"start": float(seg.get("start") or 0), "end": float(seg.get("end") or 0), "text": text})
    return segs


def _wav_16k(path: Path, work: Path):
    """Decode with ffmpeg so Whisper does not need a matching PyAV build."""
    import wave

    import numpy as np

    wav = work / "speech.wav"
    proc = run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-i",
            str(path),
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "wav",
            str(wav),
        ],
        timeout=120,
    )
    if proc.returncode != 0 or not wav.exists():
        raise RuntimeError("ffmpeg could not make a 16 kHz wav for Whisper")
    with wave.open(str(wav), "rb") as fh:
        raw = fh.readframes(fh.getnframes())
        width = fh.getsampwidth()
    if width != 2:
        raise RuntimeError("expected 16-bit wav")
    samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    return samples


def _align(seg: dict, shots: list[dict]) -> dict:
    start = float(seg["start"])
    shot = next((s for s in shots if s["start"] <= start < s["end"]), shots[-1] if shots else None)
    return {
        "start": round(start, 3),
        "end": round(float(seg["end"]), 3),
        "text": seg["text"],
        "shot": shot["index"] if shot else None,
    }
