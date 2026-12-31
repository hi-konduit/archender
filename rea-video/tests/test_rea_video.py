"""REA-Video tests. Clips are made with ffmpeg; no downloaded videos."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from rea_video.audio import measure_audio
from rea_video.cli import analyse, main
from rea_video.cuts import diff_cuts, merge_cuts, pacing, shots_from_cuts
from rea_video.probe import probe
from rea_video.vision import framing_of


def ffmpeg(*args: str) -> None:
    proc = subprocess.run(["ffmpeg", "-y", "-v", "error", *args], capture_output=True)
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.decode("utf-8", "replace"))


@pytest.fixture(scope="session")
def clips(tmp_path_factory):
    folder = tmp_path_factory.mktemp("clips")
    hard = folder / "hard-cuts.mp4"
    # Three solid colours, 1 s + 2 s + 1 s, with a 0.6 s silent gap in a tone.
    ffmpeg(
        "-f",
        "lavfi",
        "-i",
        "color=c=red:s=320x240:r=10:d=1",
        "-f",
        "lavfi",
        "-i",
        "color=c=blue:s=320x240:r=10:d=2",
        "-f",
        "lavfi",
        "-i",
        "color=c=green:s=320x240:r=10:d=1",
        "-f",
        "lavfi",
        "-i",
        "sine=f=440:r=48000:d=4",
        "-filter_complex",
        "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v];[3:a]volume=enable='between(t,1.5,2.2)':volume=0[a]",
        "-map",
        "[v]",
        "-map",
        "[a]",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        str(hard),
    )
    letter = folder / "letterbox.mp4"
    # 9:16 canvas, sharp 16:9 band in the middle, blurred bars: made by padding a 320x180 clip.
    ffmpeg(
        "-f",
        "lavfi",
        "-i",
        "testsrc2=s=320x180:r=10:d=2",
        "-f",
        "lavfi",
        "-i",
        "sine=f=330:r=48000:d=2",
        "-vf",
        "scale=320:180,pad=320:568:(ow-iw)/2:(oh-ih)/2:black",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-shortest",
        str(letter),
    )
    blur = folder / "letterbox-blur.mp4"
    ffmpeg(
        "-f",
        "lavfi",
        "-i",
        "testsrc2=s=320x180:r=10:d=2",
        "-f",
        "lavfi",
        "-i",
        "sine=f=330:r=48000:d=2",
        "-filter_complex",
        "[0:v]split[a][b];[a]scale=320:568,boxblur=20:2[bg];[b]scale=320:180[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2[v]",
        "-map",
        "[v]",
        "-map",
        "1:a",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-shortest",
        str(blur),
    )
    full = folder / "fullbleed.mp4"
    ffmpeg(
        "-f",
        "lavfi",
        "-i",
        "testsrc2=s=320x568:r=10:d=2",
        "-f",
        "lavfi",
        "-i",
        "sine=f=330:r=48000:d=2",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-shortest",
        str(full),
    )
    return {"hard": hard, "letter": letter, "blur": blur, "full": full, "folder": folder}


def test_pacing_math():
    shots = shots_from_cuts([1.0, 3.0], 4.0)
    assert [s["duration"] for s in shots] == [1.0, 2.0, 1.0]
    p = pacing(shots, 4.0)
    assert p["cuts"] == 2
    assert p["cuts_per_min"] == 30.0
    assert p["median_shot"] == 1.0
    assert p["avg_shot"] == pytest.approx(1.333, abs=0.01)


def test_merge_cuts_joins_near_duplicates():
    assert merge_cuts([[1.0, 2.0], [1.05, 3.0]], 4.0) == [1.025, 2.0, 3.0]


def test_diff_cuts_finds_a_spike():
    diffs = [2.0] * 10
    diffs[4] = 40.0
    times = diff_cuts(diffs, 0.1)
    assert times == [0.5]


def test_probe_and_cuts_on_hard_clip(clips):
    meta = probe(clips["hard"])
    assert meta["width"] == 320
    assert meta["height"] == 240
    assert meta["has_audio"] is True
    assert 3.8 <= meta["duration"] <= 4.2
    from rea_video.cuts import find_cuts

    found = find_cuts(clips["hard"], meta)
    # Two colour changes, near 1 s and 3 s.
    assert len(found["cuts"]) >= 2
    assert any(abs(t - 1.0) < 0.25 for t in found["cuts"])
    assert any(abs(t - 3.0) < 0.25 for t in found["cuts"])
    assert found["pacing"]["shots"] >= 3


def test_silence_and_lufs(clips):
    meta = probe(clips["hard"])
    audio = measure_audio(clips["hard"], meta)
    assert audio["has_audio"] is True
    assert audio["lufs"] is not None
    assert audio["silences"], "the muted stretch should count as silence longer than 0.4 s"
    gap = audio["silences"][0]
    assert gap["duration"] > 0.4
    assert 1.3 <= gap["start"] <= 1.8


def _gray_frame(path: Path, at: float, w: int = 160) -> tuple[bytes, int, int]:
    meta = probe(path)
    h = int(round(meta["height"] * w / meta["width"]))
    if h % 2:
        h -= 1
    proc = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-ss",
            str(at),
            "-i",
            str(path),
            "-frames:v",
            "1",
            "-vf",
            f"scale={w}:{h},format=gray",
            "-f",
            "rawvideo",
            "-",
        ],
        capture_output=True,
    )
    assert proc.returncode == 0
    return proc.stdout, w, h


def test_letterbox_vs_fullbleed(clips):
    frame, w, h = _gray_frame(clips["letter"], 0.5)
    kind = framing_of(frame, w, h, portrait=True)
    assert kind["kind"] == "letterbox-16x9-in-9x16"
    frame, w, h = _gray_frame(clips["full"], 0.5)
    kind = framing_of(frame, w, h, portrait=True)
    assert kind["kind"] == "full-bleed"
    frame, w, h = _gray_frame(clips["blur"], 0.5)
    kind = framing_of(frame, w, h, portrait=True)
    assert kind["kind"] == "letterbox-16x9-in-9x16"


def test_cli_writes_outputs(clips, tmp_path):
    out = tmp_path / "out"
    env = os.environ.copy()
    env["REA_WHISPER"] = "off"
    proc = subprocess.run(
        [sys.executable, str(ROOT / "rea-video"), str(clips["hard"]), "--out", str(out), "--no-whisper"],
        capture_output=True,
        env=env,
    )
    assert proc.returncode == 0, proc.stderr.decode()
    bp = json.loads((out / "blueprint.json").read_text())
    assert bp["pacing"]["cuts"] >= 2
    assert (out / "report.html").is_file()
    assert (out / "template" / "index.html").is_file()
    html = (out / "report.html").read_text()
    assert "REA-Video breakdown" in html
    assert "Shot 1" in html
    thumbs = list((out / "thumbs").glob("shot-*.jpg"))
    assert thumbs
    for thumb in thumbs:
        assert thumb.stat().st_size > 100
        assert thumb.name in html
    template = (out / "template" / "index.html").read_text()
    assert 'data-composition-id="rea"' in template
    assert "data-media-start" in template
    assert (out / "template" / "media" / "source.mp4").exists()


def test_whisper_fallback_note(clips, tmp_path, monkeypatch):
    monkeypatch.setenv("REA_WHISPER", "off")
    out = tmp_path / "nowhisper"
    bp = analyse(clips["hard"], out, whisper=True)
    assert bp["speech"]["available"] is False
    assert "Whisper" in bp["speech"]["note"]


def test_missing_file():
    assert main(["/no/such/rea-video-file.mp4", "--out", "/tmp/rea-missing"]) == 2
