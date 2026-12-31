"""Local Whisper transcript, aligned to shots. Falls back if Whisper is missing."""

from __future__ import annotations

import json
import os
import re
import shutil
from pathlib import Path

from rea_video.util import run

# Canonical creator / series spellings. Keys are lowercase, punctuation stripped.
CREATOR_NAMES = {
    "wenbu": "Wemmbu",
    "wemmbu": "Wemmbu",
    "flamefrags": "FlameFrags",
    "flamefrag": "FlameFrags",
    "judelow": "JudeLow",
    "judelo": "JudeLow",
    "doomedcow": "DoomedCow",
    "shadowmct": "ShadowMCT",
    "clownpierce": "ClownPierce",
    "clownpierc": "ClownPierce",
    "unstablebox": "UnstableBox",
    "beakon": "beakon",
    "beacon": "beakon",
    "wackisalami": "wackisalami",
    "wacky salami": "wackisalami",
    "lastshard": "Last Shard",
    "loft": "Law",
    "parrot": "Parrot",
    "spoke": "Spoke",
}

PAIR_NAMES = (
    (("flame", "frags"), "FlameFrags"),
    (("flame", "frag"), "FlameFrags"),
    (("jude", "low"), "JudeLow"),
    (("doomed", "cow"), "DoomedCow"),
    (("shadow", "mct"), "ShadowMCT"),
    (("clown", "pierce"), "ClownPierce"),
    (("unstable", "box"), "UnstableBox"),
    (("last", "shard"), "Last Shard"),
    (("wacky", "salami"), "wackisalami"),
)


def transcribe(path: Path, shots: list[dict], work: Path) -> dict:
    engine = _engine()
    if not engine:
        return {
            "available": False,
            "engine": None,
            "text": "",
            "segments": [],
            "words": [],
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
            "words": [],
            "note": f"Whisper failed ({exc}). Speech was not transcribed.",
        }
    aligned = [_align(seg, shots) for seg in segments]
    words = normalize_words(list(getattr(engine, "words", []) or []))
    for seg in aligned:
        seg["text"] = normalize_text(seg["text"])
    text = " ".join(s["text"] for s in aligned if s["text"]).strip()
    return {
        "available": True,
        "engine": getattr(engine, "name", "whisper"),
        "text": text,
        "segments": aligned,
        "words": words,
        "note": "Words come from local Whisper. Creator names are normalized. Times stay on the spoken word boundaries.",
    }


def normalize_words(words: list[dict]) -> list[dict]:
    """Fix creator names and keep each token on its own start/end."""
    raw = []
    for item in words:
        text = str(item.get("text") or "").strip()
        if not text:
            continue
        raw.append(
            {
                "start": float(item["start"]),
                "end": float(item["end"]),
                "text": text,
                "color": item.get("color"),
            }
        )
    raw.sort(key=lambda w: w["start"])
    merged = []
    i = 0
    while i < len(raw):
        if i + 1 < len(raw):
            pair = (_plain(raw[i]["text"]), _plain(raw[i + 1]["text"]))
            hit = next((name for keys, name in PAIR_NAMES if pair == keys), None)
            if hit:
                merged.append(
                    {
                        "start": raw[i]["start"],
                        "end": raw[i + 1]["end"],
                        "text": hit,
                        "color": raw[i].get("color") or raw[i + 1].get("color"),
                    }
                )
                i += 2
                continue
        merged.append({**raw[i], "text": fix_token(raw[i]["text"])})
        i += 1
    return merged


def normalize_text(text: str) -> str:
    parts = re.findall(r"\S+", text or "")
    if not parts:
        return ""
    fake = [{"start": float(i), "end": float(i) + 0.4, "text": p} for i, p in enumerate(parts)]
    return " ".join(w["text"] for w in normalize_words(fake))


def fix_token(text: str) -> str:
    plain = _plain(text)
    if plain in CREATOR_NAMES:
        return CREATOR_NAMES[plain]
    if plain.endswith("'s") and plain[:-2] in CREATOR_NAMES:
        return CREATOR_NAMES[plain[:-2]] + "'s"
    core = text.strip(".,!?")
    if _plain(core) in CREATOR_NAMES:
        return CREATOR_NAMES[_plain(core)]
    return core or text


def _plain(text: str) -> str:
    return re.sub(r"[^a-z0-9']+", "", text.lower())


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
        pieces, _info = model.transcribe(audio, word_timestamps=True, vad_filter=True)
        out = []
        words = []
        for seg in pieces:
            text = (seg.text or "").strip()
            if text:
                out.append({"start": float(seg.start), "end": float(seg.end), "text": text})
            for word in seg.words or []:
                token = (word.word or "").strip()
                if token:
                    words.append({"start": float(word.start), "end": float(word.end), "text": token})
        (work / "whisper.json").write_text(json.dumps({"segments": out, "words": words}, indent=2), encoding="utf-8")
        run_fw.words = words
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
