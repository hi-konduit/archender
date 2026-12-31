"""rea-video <video_or_url> --out <dir>"""

from __future__ import annotations

import argparse
import shutil
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlparse

from rea_video import __version__
from rea_video.audio import measure_audio
from rea_video.craft import analyse_craft
from rea_video.cuts import find_cuts
from rea_video.probe import probe
from rea_video.speech import transcribe
from rea_video.util import ReaError, need, run
from rea_video.vision import analyse_frames, extract_stills
from rea_video.compose import load_hud, load_pops, load_words
from rea_video.write import write_all


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="rea-video",
        description="Measure a video on this computer and write a blueprint, a HyperFrames starter, and a visual report.",
    )
    parser.add_argument("video", help="A video file, or a URL that yt-dlp can fetch")
    parser.add_argument("--out", required=True, help="Folder for blueprint.json, report.html, thumbs and template/")
    parser.add_argument("--no-whisper", action="store_true", help="Skip speech even if Whisper is installed")
    parser.add_argument("--footage", help="Folder of clean clips to lay under the rebuilt captions")
    parser.add_argument("--words", help="JSON word list with start/end/text (overrides Whisper words)")
    parser.add_argument("--pops", help="JSON list of top stat pops: start, end, text")
    parser.add_argument("--hud", help="JSON Multi-POV HUD: povs plus stakes timer/counter")
    parser.add_argument("--version", action="version", version=f"rea-video {__version__}")
    args = parser.parse_args(argv)
    try:
        out = Path(args.out).expanduser().resolve()
        source = resolve_source(args.video, out)
        blueprint = analyse(source, out, whisper=not args.no_whisper)
        footage = Path(args.footage).expanduser().resolve() if args.footage else None
        words = load_words(Path(args.words).expanduser().resolve()) if args.words else None
        pops = load_pops(Path(args.pops).expanduser().resolve()) if args.pops else None
        hud = load_hud(Path(args.hud).expanduser().resolve()) if args.hud else None
        write_all(out, source, blueprint, footage=footage, words=words, pops=pops, hud=hud)
    except ReaError as exc:
        print(exc, file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        print("Stopped.", file=sys.stderr)
        return 130
    print(f"Wrote {out / 'blueprint.json'}")
    print(f"Wrote {out / 'report.html'}")
    print(f"Wrote {out / 'template' / 'index.html'}")
    pace = blueprint["pacing"]
    print(
        f"{pace['shots']} shots, {pace['cuts']} cuts, {pace['cuts_per_min']} cuts/min, "
        f"median shot {pace['median_shot']}s"
    )
    return 0


def resolve_source(video: str, out: Path) -> Path:
    parsed = urlparse(video)
    if parsed.scheme in ("http", "https"):
        need("ffmpeg")
        ytdlp = shutil.which("yt-dlp")
        if not ytdlp:
            raise ReaError("This is a URL. Install yt-dlp, or download the file and pass the file.")
        out.mkdir(parents=True, exist_ok=True)
        dest = out / "source.mp4"
        proc = run(
            [ytdlp, "-f", "bv*+ba/b", "--merge-output-format", "mp4", "-o", str(dest), video],
            timeout=300,
        )
        if proc.returncode != 0 or not dest.exists():
            err = (proc.stderr or b"").decode("utf-8", "replace")[-400:]
            raise ReaError(f"Could not download that URL. {err}")
        return dest
    path = Path(video).expanduser().resolve()
    if not path.is_file():
        raise ReaError(f"No file at {path}")
    return path


def analyse(source: Path, out: Path, whisper: bool = True) -> dict:
    need("ffmpeg")
    need("ffprobe")
    out.mkdir(parents=True, exist_ok=True)
    meta = probe(source)
    cut = find_cuts(source, meta)
    shots = cut["shots"]
    stills = extract_stills(source, shots, cut["cuts"], cut["_diffs"], cut["_step"], out, meta)
    framing = analyse_frames(source, meta, shots, cut["_frames"], cut["_size"], cut["_step"])
    audio = measure_audio(source, meta)
    work = Path(tempfile.mkdtemp(prefix="rea-video-"))
    try:
        if whisper:
            speech = transcribe(source, shots, work)
        else:
            speech = {
                "available": False,
                "engine": None,
                "text": "",
                "segments": [],
                "words": [],
                "note": "Speech was skipped (--no-whisper).",
            }
        craft = analyse_craft(
            source,
            meta,
            shots,
            cut["_frames"],
            cut["_size"],
            cut["_step"],
            framing,
            speech,
            work,
        )
    finally:
        shutil.rmtree(work, ignore_errors=True)
    blueprint = {
        "tool": "rea-video",
        "version": __version__,
        "source": meta,
        "pacing": cut["pacing"],
        "cuts": cut["cuts"],
        "scene_cuts": cut["scene_cuts"],
        "diff_cuts": cut["diff_cuts"],
        "shots": shots,
        "audio": audio,
        "speech": speech,
        "framing": framing,
        "craft": craft,
        "strips": stills["strips"],
        "honest": [
            "Every number here was measured from this file. Nothing was invented.",
            "Caption band and HUD regions are estimates from the pictures, not OCR and not labelled boxes.",
            "A cut finder can miss a fade and can treat a flash as a cut.",
        ],
    }
    return blueprint
