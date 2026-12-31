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
from rea_video.compose import caption_track, detect_pops, prepare_hud, shot_clip, write_composition
from rea_video.craft import _shot_type
from rea_video.speech import normalize_text, normalize_words
from rea_video.util import ReaError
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
    assert (out / "template" / "layers.json").is_file()
    assert "craft" in bp
    assert bp["craft"]["shots"]
    assert "Why these shots work" in html
    assert "What's weak" in html


def test_caption_names_and_money_pops():
    words = [
        {"start": 0.0, "end": 0.4, "text": "Flame"},
        {"start": 0.4, "end": 0.8, "text": "frags"},
        {"start": 1.9, "end": 2.2, "text": "wenbu."},
        {"start": 5.5, "end": 6.1, "text": "15"},
        {"start": 6.1, "end": 6.5, "text": "million"},
        {"start": 6.5, "end": 7.0, "text": "dollars."},
        {"start": 8.8, "end": 9.3, "text": "40"},
        {"start": 9.3, "end": 9.6, "text": "million,"},
        {"start": 25.1, "end": 25.5, "text": "loft,"},
    ]
    caps = caption_track(words, 34.3)
    texts = [c["text"] for c in caps]
    assert "FlameFrags" in texts
    assert "Wemmbu" in texts
    assert "Law" in texts
    pops = detect_pops(words)
    assert [p["text"] for p in pops] == ["15M $", "40M $"]


def test_footage_is_one_clip_per_shot():
    clips = [Path("a.mp4"), Path("b.mp4"), Path("c.mp4")]
    assert shot_clip(clips, 0, 3) == clips[0]
    assert shot_clip(clips, 2, 3) == clips[2]
    with pytest.raises(ReaError, match="one clean clip per shot"):
        shot_clip(clips[:2], 0, 3)


def test_missing_and_invalid_footage(clips, tmp_path):
    bp = analyse(clips["hard"], tmp_path / "bp", whisper=False)
    missing = tmp_path / "no-such-footage"
    with pytest.raises(ReaError, match="No footage folder"):
        write_composition(tmp_path / "t-miss", clips["hard"], bp, footage=missing, prepare_media=False)
    empty = tmp_path / "empty-footage"
    empty.mkdir()
    with pytest.raises(ReaError, match="No video clips"):
        write_composition(tmp_path / "t-empty", clips["hard"], bp, footage=empty, prepare_media=False)
    short = tmp_path / "short-footage"
    short.mkdir()
    (short / "only.mp4").write_bytes(b"not-a-real-video-but-long-enough")
    with pytest.raises(ReaError, match="one clean clip per shot"):
        write_composition(tmp_path / "t-short", clips["hard"], bp, footage=short, prepare_media=False)
    bad = tmp_path / "bad-footage"
    bad.mkdir()
    (bad / "tiny.mp4").write_bytes(b"x")
    with pytest.raises(ReaError, match="Invalid footage"):
        write_composition(tmp_path / "t-bad", clips["hard"], bp, footage=bad, prepare_media=False)


def test_name_dictionary_normalizes_creators():
    words = [
        {"start": 0.0, "end": 0.3, "text": "wenbu"},
        {"start": 0.3, "end": 0.6, "text": "Jude"},
        {"start": 0.6, "end": 0.9, "text": "Low"},
        {"start": 0.9, "end": 1.2, "text": "DoomedCow"},
        {"start": 1.2, "end": 1.5, "text": "shadow"},
        {"start": 1.5, "end": 1.8, "text": "mct"},
        {"start": 1.8, "end": 2.1, "text": "ClownPierce"},
        {"start": 2.1, "end": 2.4, "text": "UnstableBox"},
        {"start": 2.4, "end": 2.7, "text": "beacon"},
        {"start": 2.7, "end": 3.0, "text": "wackisalami"},
        {"start": 3.0, "end": 3.3, "text": "Last"},
        {"start": 3.3, "end": 3.6, "text": "Shard"},
        {"start": 3.6, "end": 4.0, "text": "FlameFrags"},
    ]
    got = [w["text"] for w in normalize_words(words)]
    assert got == [
        "Wemmbu",
        "JudeLow",
        "DoomedCow",
        "ShadowMCT",
        "ClownPierce",
        "UnstableBox",
        "beakon",
        "wackisalami",
        "Last Shard",
        "FlameFrags",
    ]
    assert normalize_text("wenbu vs Flame frags") == "Wemmbu vs FlameFrags"


def test_caption_switches_on_word_boundaries():
    words = [
        {"start": 1.00, "end": 1.18, "text": "is"},
        {"start": 1.20, "end": 1.55, "text": "stronger"},
        {"start": 14.00, "end": 14.22, "text": "only"},
        {"start": 16.00, "end": 16.30, "text": "PvP"},
    ]
    caps = caption_track(words, 34.3)
    by_text = {c["text"]: c for c in caps}
    assert by_text["is"]["start"] == 1.0
    assert by_text["is"]["end"] == 1.2
    assert by_text["stronger"]["start"] == 1.2
    assert by_text["only"]["start"] == 14.0
    assert by_text["only"]["end"] == 16.0
    assert by_text["PvP"]["start"] == 16.0
    assert by_text["PvP"]["end"] == 16.3


def test_hud_pov_and_stakes(tmp_path):
    spec = {
        "povs": [
            {"start": 0.0, "end": 2.0, "name": "Karl"},
            {"start": 2.0, "end": 4.0, "name": "Wemmbu"},
        ],
        "stakes": {
            "label": "Players Left",
            "timer": {"from": 90, "direction": "down"},
            "counter": [{"at": 0.0, "value": 12}, {"at": 2.0, "value": 11}],
        },
    }
    plan = prepare_hud(spec, tmp_path, 4.0)
    assert [b["name"] for b in plan["badges"]] == ["Karl", "Wemmbu"]
    assert plan["badges"][1]["start"] == 2.0
    assert plan["ticks"][0]["timer"] == "1:30"
    assert plan["ticks"][0]["count"] == 12
    assert plan["ticks"][2]["timer"] == "1:28"
    assert plan["ticks"][2]["count"] == 11
    html_dir = tmp_path / "hud-template"
    bp = {
        "source": {
            "name": "hud.mp4",
            "width": 1280,
            "height": 720,
            "fps": 10,
            "duration": 4.0,
            "portrait": False,
        },
        "shots": [{"index": 1, "start": 0.0, "duration": 4.0, "framing": "full-bleed"}],
        "speech": {"words": []},
    }
    src = tmp_path / "src.mp4"
    src.write_bytes(b"placeholder-source-bytes-for-link")
    write_composition(html_dir, src, bp, hud=spec, prepare_media=False)
    html = (html_dir / "index.html").read_text()
    assert 'class="clip pov"' in html
    assert "Karl" in html and "Wemmbu" in html
    assert "Players Left" in html
    assert "1:30" in html
    assert "guy" not in html
    assert "armor" not in html


def test_craft_flags_static_repeat_and_reads_hard_cuts(clips, tmp_path):
    hard = analyse(clips["hard"], tmp_path / "craft-hard", whisper=False)
    types = {row["type"] for row in hard["craft"]["shots"]}
    assert hard["craft"]["shots"]
    assert types
    still = tmp_path / "still-loop.mp4"
    ffmpeg(
        "-f",
        "lavfi",
        "-i",
        "color=c=gray:s=320x240:r=10:d=4",
        "-f",
        "lavfi",
        "-i",
        "sine=f=440:r=48000:d=4",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-shortest",
        str(still),
    )
    flat = analyse(still, tmp_path / "craft-still", whisper=False)
    assert flat["craft"]["shots"]
    assert any(row["motion"] < 6 for row in flat["craft"]["shots"])
    assert any("barely move" in line or "flat" in line or "still" in line for line in flat["craft"]["weak"])
    menu = _shot_type(
        {"index": 31, "duration": 6.45, "framing": "full-bleed"},
        41.7,
        25.6,
        0.031,
        4.0,
        3.0,
        0.03,
        {"portrait": False},
    )
    assert menu == "ui-card"
    armor = _shot_type(
        {"index": 4, "duration": 2.85, "framing": "full-bleed"},
        30.0,
        24.0,
        0.04,
        5.0,
        3.0,
        16.78,
        {"portrait": True},
    )
    assert armor != "ui-card"
    wide = _shot_type(
        {"index": 1, "duration": 3.25, "framing": "full-bleed"},
        114.0,
        61.3,
        0.245,
        36.2,
        13.6,
        1.09,
        {"portrait": False},
        39.26,
        20.46,
    )
    assert wide == "wide-establishing"


def test_silent_clip_still_writes_a_report(tmp_path):
    silent = tmp_path / "silent.mp4"
    ffmpeg(
        "-f",
        "lavfi",
        "-i",
        "color=c=blue:s=320x240:r=10:d=2",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        str(silent),
    )
    out = tmp_path / "silent-out"
    bp = analyse(silent, out, whisper=False)
    assert bp["source"]["has_audio"] is False
    from rea_video.write import write_all

    write_all(out, silent, bp)
    html = (out / "template" / "index.html").read_text()
    assert "source-audio" not in html
    assert (out / "report.html").is_file()


def test_whisper_fallback_note(clips, tmp_path, monkeypatch):
    monkeypatch.setenv("REA_WHISPER", "off")
    out = tmp_path / "nowhisper"
    bp = analyse(clips["hard"], out, whisper=True)
    assert bp["speech"]["available"] is False
    assert "Whisper" in bp["speech"]["note"]


def test_missing_file():
    assert main(["/no/such/rea-video-file.mp4", "--out", "/tmp/rea-missing"]) == 2
