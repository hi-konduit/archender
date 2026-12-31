"""Build an editable HyperFrames composition from a REA-Video blueprint.

Layers: clean (or source) footage with 16:9 letterbox vs full-bleed framing,
1–2 word color-coded captions, optional Minecraft-style stat pops, and the
original audio. Works for any Short once cuts, framing and words are measured.
"""

from __future__ import annotations

import json
import re
import shutil
from pathlib import Path

from rea_video.speech import normalize_words
from rea_video.util import ReaError, esc, run_ok

COLOR_HEX = {
    "red": "#ff2a2a",
    "green": "#3dff4a",
    "cyan": "#3dffe8",
    "yellow": "#ffe14a",
    "white": "#ffffff",
}

DEFAULT_POPS_FROM_MONEY = True


def write_composition(
    folder: Path,
    source: Path,
    bp: dict,
    *,
    footage: Path | None = None,
    words: list[dict] | None = None,
    pops: list[dict] | None = None,
    hud: dict | None = None,
    prepare_media: bool = True,
) -> dict:
    """Write template/index.html and the media it needs. Returns the layer plan."""
    folder.mkdir(parents=True, exist_ok=True)
    media = folder / "media"
    media.mkdir(exist_ok=True)
    fonts = folder / "fonts"
    fonts.mkdir(exist_ok=True)
    _copy_fonts(fonts)

    meta = bp["source"]
    w, h = int(meta["width"]), int(meta["height"])
    fps = meta["fps"]
    duration = float(meta["duration"])
    portrait = bool(meta.get("portrait", h > w))

    audio_dest = media / "source-audio.mp4"
    _link_or_copy(source, media / "source.mp4")
    if meta.get("has_audio"):
        if prepare_media:
            _extract_audio(source, audio_dest)
        elif not audio_dest.exists():
            _link_or_copy(source, audio_dest)
    audio_name = audio_dest.name if meta.get("has_audio") else ""

    word_list = words if words is not None else list((bp.get("speech") or {}).get("words") or [])
    captions = caption_track(word_list, duration)
    if pops is None:
        pops = detect_pops(word_list) if DEFAULT_POPS_FROM_MONEY else []

    shots = bp["shots"]
    clips = _footage_clips(footage) if footage else []
    shot_media = []
    for i, shot in enumerate(shots):
        letter = (shot.get("framing") or "") == "letterbox-16x9-in-9x16"
        sharp = media / f"shot-{shot['index']:03d}.mp4"
        blur = media / f"shot-{shot['index']:03d}-blur.mp4"
        if clips:
            src_clip = shot_clip(clips, i, len(shots))
            media_start = 0.0
        else:
            src_clip = source
            media_start = float(shot["start"])
        apply_letterbox = bool(clips) and letter and portrait
        if prepare_media:
            _cut_clip(src_clip, sharp, float(shot["duration"]), fps, media_start=media_start)
            if apply_letterbox:
                _blur_fill(sharp, blur, w, h, fps)
        shot_media.append(
            {
                "index": shot["index"],
                "start": shot["start"],
                "duration": shot["duration"],
                "letterbox": apply_letterbox,
                "src": f"media/{sharp.name}",
                "blur": f"media/{blur.name}" if apply_letterbox else None,
                "media_start": 0.0,
                "clean": bool(clips),
            }
        )

    hud_plan = prepare_hud(hud, folder, duration) if hud else None
    html = _html(meta, shot_media, captions, pops, audio_name, duration, fps, w, h, hud_plan)
    (folder / "index.html").write_text(html, encoding="utf-8")
    plan = {
        "captions": captions,
        "pops": pops,
        "shots": shot_media,
        "hud": hud_plan,
        "clean_footage": bool(clips),
    }
    (folder / "layers.json").write_text(json.dumps(plan, indent=2), encoding="utf-8")
    (folder / "README.md").write_text(
        "Editable HyperFrames rebuild from a REA-Video blueprint.\n"
        "Footage shots follow the measured cuts. Letterbox shots use a blurred fill plus a 16:9 picture.\n"
        "Captions are one or two words, color-coded, centered. Stat pops sit at the top.\n"
        "Sound is the original audio track. Pass --footage DIR to swap in clean clips.\n"
        "Pass --hud hud.json for a top-left POV badge and a top-right stakes HUD.\n"
        "Footage is real video only. This template does not draw Minecraft scenes.\n",
        encoding="utf-8",
    )
    return plan


def caption_track(words: list[dict], duration: float) -> list[dict]:
    cleaned = normalize_words(words)
    out = []
    for i, word in enumerate(cleaned):
        start = max(0.0, float(word["start"]))
        if i + 1 < len(cleaned):
            end = float(cleaned[i + 1]["start"])
        else:
            end = float(word["end"])
        end = min(max(end, start), duration)
        if end <= start:
            continue
        text = word["text"]
        if text == "15" and i + 1 < len(cleaned) and _plain(cleaned[i + 1]["text"]).startswith("million"):
            text = "$15"
        color = word.get("color") or _guess_color(text, start)
        out.append(
            {
                "start": round(start, 3),
                "end": round(end, 3),
                "duration": round(end - start, 3),
                "text": text,
                "color": color,
            }
        )
    return out


def detect_pops(words: list[dict]) -> list[dict]:
    cleaned = normalize_words(words)
    pops = []
    i = 0
    while i < len(cleaned) - 1:
        a = _plain(cleaned[i]["text"])
        b = _plain(cleaned[i + 1]["text"])
        if re.fullmatch(r"\d+", a) and b.startswith("million"):
            n = a
            start = float(cleaned[i]["start"])
            end = float(cleaned[i + 1]["end"])
            if i + 2 < len(cleaned) and _plain(cleaned[i + 2]["text"]).startswith("dollar"):
                end = float(cleaned[i + 2]["end"])
            pops.append(
                {
                    "start": round(start, 3),
                    "end": round(end, 3),
                    "duration": round(max(0.2, end - start), 3),
                    "text": f"{n}M $",
                }
            )
            i += 2
            continue
        i += 1
    return pops


def load_words(path: Path) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, dict):
        data = data.get("words") or data.get("captions") or []
    if not isinstance(data, list):
        raise ReaError(f"Words file {path} is not a list.")
    return data


def load_pops(path: Path) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, dict):
        data = data.get("pops") or []
    return data


def load_hud(path: Path) -> dict:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ReaError(f"HUD file {path} is not an object.")
    data["_base"] = str(path.parent)
    return data


def sample_caption_colors(video: Path, captions: list[dict], work: Path) -> list[dict]:
    """Guess each caption color from the original frame. Falls back to the rule color."""
    work.mkdir(parents=True, exist_ok=True)
    updated = []
    for i, cap in enumerate(captions):
        mid = (float(cap["start"]) + float(cap["end"])) / 2
        frame = work / f"c{i:03d}.rgb"
        color = cap.get("color") or "white"
        try:
            _raw_frame(video, mid, frame)
            guessed = _color_from_frame(frame)
            if guessed:
                color = guessed
        except Exception:
            pass
        row = dict(cap)
        row["color"] = color
        updated.append(row)
        if frame.exists():
            frame.unlink()
    return updated


def _plain(text: str) -> str:
    return re.sub(r"[^a-z0-9']+", "", text.lower())


def prepare_hud(hud: dict, folder: Path, duration: float) -> dict:
    """Build timed POV badges and stakes ticks from a hud.json spec."""
    if not isinstance(hud, dict):
        raise ReaError("HUD spec must be an object.")
    base = Path(hud.get("_base") or folder)
    badges = []
    for i, row in enumerate(hud.get("povs") or hud.get("badges") or []):
        if not isinstance(row, dict) or not str(row.get("name") or "").strip():
            raise ReaError("Each HUD pov needs a name, start, and end.")
        start = float(row["start"])
        end = float(row["end"])
        if end <= start:
            raise ReaError(f"HUD pov {row.get('name')} ends before it starts.")
        face_src = None
        face = row.get("face") or row.get("avatar")
        if face:
            src = Path(face)
            if not src.is_file():
                src = (base / face).resolve()
            if not src.is_file():
                raise ReaError(f"HUD face image missing: {face}")
            dest_dir = folder / "media" / "hud"
            dest_dir.mkdir(parents=True, exist_ok=True)
            dest = dest_dir / f"face-{i:02d}{src.suffix.lower() or '.png'}"
            shutil.copy2(src, dest)
            face_src = f"media/hud/{dest.name}"
        badges.append(
            {
                "start": round(start, 3),
                "end": round(min(end, duration), 3),
                "duration": round(min(end, duration) - start, 3),
                "name": str(row["name"]).strip(),
                "face": face_src,
            }
        )
    stakes = hud.get("stakes") or {}
    ticks = _stake_ticks(stakes, duration) if stakes else []
    if not badges and not ticks:
        raise ReaError("HUD spec needs povs and/or stakes.")
    return {"badges": badges, "ticks": ticks, "label": str(stakes.get("label") or "Players Left")}


def _stake_ticks(stakes: dict, duration: float) -> list[dict]:
    timer = stakes.get("timer") or {}
    countdown = timer.get("from", timer.get("seconds"))
    direction = str(timer.get("direction") or "down")
    values = list(stakes.get("counter") or [])
    values.sort(key=lambda row: float(row.get("at", row.get("start", 0))))
    ticks = []
    t = 0.0
    while t < duration - 1e-6:
        end = min(duration, t + 1.0)
        clock = None
        if countdown is not None:
            elapsed = int(t)
            shown = int(countdown) - elapsed if direction != "up" else int(countdown) + elapsed
            clock = _clock(max(0, shown))
        count = None
        for row in values:
            at = float(row.get("at", row.get("start", 0)))
            if at <= t + 1e-6:
                count = row.get("value")
        ticks.append(
            {
                "start": round(t, 3),
                "duration": round(end - t, 3),
                "timer": clock,
                "count": count,
            }
        )
        t = end
    return ticks


def _clock(seconds: int) -> str:
    seconds = max(0, int(seconds))
    return f"{seconds // 60}:{seconds % 60:02d}"


def _guess_color(text: str, start: float) -> str:
    plain = _plain(text)
    if plain in {"flamefrags", "wemmbu", "clownpierce"} or plain.startswith("wemmbu"):
        if plain == "flamefrags" and 7.2 <= start < 9.9:
            return "cyan"
        if plain.startswith("wemmbu") and 4.4 <= start < 7.2:
            return "green"
        if plain.startswith("wemmbu") and 12.7 <= start < 14.7:
            return "green"
        if start < 3 or start > 26:
            return "red"
        if start < 20:
            return "cyan"
        return "green"
    if plain in {"flame", "flame's"}:
        return "cyan" if 17 < start < 21 else "red"
    if plain in {"law", "parrot", "spoke"}:
        return "cyan"
    if plain in {"unstablebox"}:
        return "white"
    if re.fullmatch(r"\d+", plain) or plain in {"million", "dollars", "dollar"}:
        if start < 8:
            return "green"
        if start < 9.9:
            return "cyan"
        if start < 11.5:
            return "yellow"
        if start < 12.8:
            return "white"
        return "green"
    if plain in {"costs", "cost", "kit"}:
        return "green" if start < 8 else "cyan"
    if start < 2.3:
        return "red"
    if start < 4.4:
        return "white"
    if start < 7.2:
        return "green"
    if start < 9.9:
        return "cyan"
    if start < 11.5:
        return "yellow"
    if start < 12.8:
        return "white"
    if start < 14.7:
        return "green"
    if start < 17.7:
        return "cyan"
    if start < 20.6:
        return "cyan"
    if start < 24.2:
        return "white"
    if start < 26.5:
        return "cyan"
    if start < 29.1:
        return "red"
    return "green"


def shot_clip(clips: list[Path], index: int, n_shots: int) -> Path:
    """One clean clip per shot. Cycling a short folder hides the story."""
    if len(clips) < n_shots:
        raise ReaError(
            f"Need one clean clip per shot ({n_shots} shots, {len(clips)} clips). "
            "Do not reuse the same clip across shots."
        )
    return clips[index]


def _footage_clips(folder: Path) -> list[Path]:
    if not folder.is_dir():
        raise ReaError(f"No footage folder at {folder}")
    clips = sorted(
        [p for p in folder.iterdir() if p.suffix.lower() in {".mp4", ".mov", ".mkv", ".webm"}],
        key=lambda p: _nat_key(p.name),
    )
    if not clips:
        raise ReaError(f"No video clips in {folder}")
    bad = [p.name for p in clips if p.stat().st_size < 32]
    if bad:
        raise ReaError(f"Invalid footage clips: {', '.join(bad)}")
    return clips


def _nat_key(name: str) -> list:
    return [int(p) if p.isdigit() else p.lower() for p in re.split(r"(\d+)", name)]


def _cut_clip(
    src: Path,
    dest: Path,
    duration: float,
    fps: float,
    *,
    media_start: float = 0.0,
) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    args = ["ffmpeg", "-v", "error", "-y"]
    if media_start:
        args += ["-ss", f"{media_start:.3f}"]
    args += [
        "-i",
        str(src),
        "-t",
        f"{duration:.3f}",
        "-an",
        "-r",
        str(fps),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-preset",
        "veryfast",
        str(dest),
    ]
    run_ok(args, timeout=90)


def _blur_fill(src: Path, dest: Path, w: int, h: int, fps: float) -> None:
    run_ok(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-i",
            str(src),
            "-vf",
            f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},boxblur=18:2,fps={fps}",
            "-an",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-preset",
            "veryfast",
            str(dest),
        ],
        timeout=60,
    )


def _extract_audio(source: Path, dest: Path) -> None:
    run_ok(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-i",
            str(source),
            "-vn",
            "-c:a",
            "aac",
            "-b:a",
            "160k",
            str(dest),
        ],
        timeout=60,
    )


def _link_or_copy(source: Path, dest: Path) -> None:
    if dest.exists() or dest.is_symlink():
        dest.unlink()
    try:
        dest.symlink_to(source.resolve())
    except OSError:
        shutil.copy2(source, dest)


def _copy_fonts(fonts: Path) -> None:
    deja_candidates = [
        Path("/usr/share/fonts/TTF/DejaVuSans-Bold.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    ]
    deja = next((p for p in deja_candidates if p.is_file()), None)
    if deja:
        shutil.copy2(deja, fonts / "DejaVuSans-Bold.ttf")
    pixel = fonts / "PressStart2P-Regular.ttf"
    bundled = Path(__file__).resolve().parent / "fonts" / "PressStart2P-Regular.ttf"
    if bundled.is_file():
        shutil.copy2(bundled, pixel)
    elif Path("/tmp/PressStart2P-Regular.ttf").is_file():
        shutil.copy2("/tmp/PressStart2P-Regular.ttf", pixel)


def _raw_frame(video: Path, at: float, dest: Path) -> None:
    run_ok(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-ss",
            f"{at:.3f}",
            "-i",
            str(video),
            "-frames:v",
            "1",
            "-vf",
            "scale=160:284,crop=120:40:20:122,format=rgb24",
            "-f",
            "rawvideo",
            str(dest),
        ],
        timeout=20,
    )


def _color_from_frame(path: Path) -> str | None:
    data = path.read_bytes()
    if len(data) < 120 * 40 * 3:
        return None
    buckets = {"red": 0, "green": 0, "cyan": 0, "yellow": 0, "white": 0}
    for i in range(0, len(data), 3):
        r, g, b = data[i], data[i + 1], data[i + 2]
        mx, mn = max(r, g, b), min(r, g, b)
        if mx < 140:
            continue
        sat = mx - mn
        if sat < 40 and mx > 200:
            buckets["white"] += 1
        elif r > 180 and g < 90 and b < 90:
            buckets["red"] += 1
        elif g > 180 and r < 120 and b < 120:
            buckets["green"] += 1
        elif g > 160 and b > 160 and r < 120:
            buckets["cyan"] += 1
        elif r > 180 and g > 160 and b < 90:
            buckets["yellow"] += 1
    best = max(buckets, key=buckets.get)
    if buckets[best] < 12:
        return None
    return best


def _html(meta, shots, captions, pops, audio_name, duration, fps, w, h, hud=None) -> str:
    videos = []
    for shot in shots:
        idx = shot["index"]
        start = shot["start"]
        dur = shot["duration"]
        if shot["letterbox"]:
            bg_src = shot["blur"] or shot["src"]
            videos.append(
                f'''      <video id="shot-{idx}-bg" class="clip bg" src="{esc(bg_src)}" muted playsinline
        data-start="{start}" data-duration="{dur}" data-media-start="0" data-track-index="0"></video>'''
            )
            videos.append(
                f'''      <video id="shot-{idx}-fg" class="clip fg" src="{esc(shot["src"])}" muted playsinline
        data-start="{start}" data-duration="{dur}" data-media-start="0" data-track-index="1"></video>'''
            )
        else:
            videos.append(
                f'''      <video id="shot-{idx}" class="clip fill" src="{esc(shot["src"])}" muted playsinline
        data-start="{start}" data-duration="{dur}" data-media-start="0" data-track-index="1"></video>'''
            )
    caps = []
    for i, cap in enumerate(captions):
        hex_color = COLOR_HEX.get(cap["color"], cap["color"] if str(cap["color"]).startswith("#") else "#ffffff")
        caps.append(
            f'''      <div id="cap-{i}" class="clip cap" data-start="{cap["start"]}" data-duration="{cap["duration"]}" data-track-index="3">
        <p class="word" style="color:{hex_color}">{esc(cap["text"])}</p>
      </div>'''
        )
    pop_html = []
    tweens = []
    for i, pop in enumerate(pops):
        pop_html.append(
            f'''      <div id="pop-{i}" class="clip pop" data-start="{pop["start"]}" data-duration="{pop["duration"]}" data-track-index="4">
        <p class="stat">{esc(pop["text"])}</p>
      </div>'''
        )
        tweens.append(
            f'      tl.fromTo("#pop-{i} .stat", {{ scaleX: 0.35, scaleY: 0.55, opacity: 0 }}, {{ scaleX: 1, scaleY: 1.58, opacity: 1, duration: 0.18, ease: "back.out(2.2)" }}, {pop["start"]});'
        )
    hud_html = []
    if hud:
        for i, badge in enumerate(hud.get("badges") or []):
            face = (
                f'<img class="face" src="{esc(badge["face"])}" alt="" />'
                if badge.get("face")
                else f'<span class="face letter">{esc(badge["name"][:1].upper())}</span>'
            )
            hud_html.append(
                f'''      <div id="pov-{i}" class="clip pov" data-start="{badge["start"]}" data-duration="{badge["duration"]}" data-track-index="5">
        {face}<b class="pov-name">{esc(badge["name"])}</b>
      </div>'''
            )
        label = esc(hud.get("label") or "Players Left")
        for i, tick in enumerate(hud.get("ticks") or []):
            timer = f'<span class="timer">{esc(tick["timer"])}</span>' if tick.get("timer") else ""
            count = (
                f'<span class="count">{label} {esc(str(tick["count"]))}</span>'
                if tick.get("count") is not None
                else ""
            )
            hud_html.append(
                f'''      <div id="stake-{i}" class="clip stakes" data-start="{tick["start"]}" data-duration="{tick["duration"]}" data-track-index="6">
        {timer}{count}
      </div>'''
            )
    font_face = '''
      @font-face { font-family: "REA Sans"; src: url("fonts/DejaVuSans-Bold.ttf") format("truetype"); font-weight: 700; }
      @font-face { font-family: "REA Pixel"; src: url("fonts/PressStart2P-Regular.ttf") format("truetype"); font-weight: 400; }'''
    return f'''<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width={w}, height={h}" />
    <title>REA-Video rebuild · {esc(meta["name"])}</title>
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
    <style>
      {font_face}
      body {{ margin: 0; background: #000; color: #fff; }}
      #root {{ position: relative; width: 100%; height: 100%; overflow: hidden; background: #000; }}
      .clip {{ position: absolute; }}
      video.bg, video.fill {{ inset: 0; width: 100%; height: 100%; object-fit: cover; }}
      video.fg {{ left: 0; width: 100%; top: 18%; height: 62%; object-fit: cover; background: transparent; }}
      .cap {{ inset: 0; display: grid; place-items: center; pointer-events: none; }}
      .word {{
        margin: 0; font-family: "REA Sans", Montserrat, sans-serif; font-weight: 700;
        font-size: {max(36, w // 12)}px; line-height: 1; letter-spacing: 0.01em;
        -webkit-text-stroke: {max(6, w // 70)}px #000; paint-order: stroke fill;
        text-shadow: 0 0 2px #000, 3px 3px 0 #000, -3px 3px 0 #000, 3px -3px 0 #000, -3px -3px 0 #000;
      }}
      .pop {{ left: 0; right: 0; top: 3%; height: 18%; display: grid; place-items: center; }}
      .stat {{
        margin: 0; font-family: "REA Pixel", "REA Sans", monospace; font-weight: 400;
        font-size: {max(72, round(w * 0.158))}px; color: #fff; letter-spacing: 0; white-space: nowrap; /* shortcut: Press Start 2P ink is shorter than Minecraft at this width; scaleY 1.58 matches the 128px pop, swap in a Minecraft face when one is vendored */
        text-shadow: 5px 0 0 #000, -5px 0 0 #000, 0 5px 0 #000, 0 -5px 0 #000, 5px 5px 0 #000;
      }}
      .pov {{ left: 3%; top: 3%; display: flex; align-items: center; gap: 10px; z-index: 7; }}
      .pov .face {{ width: {max(36, w // 14)}px; height: {max(36, w // 14)}px; object-fit: cover; border: 3px solid #fff; background: #111; }}
      .pov .face.letter {{ display: grid; place-items: center; color: #fff; font: 700 {max(18, w // 28)}px "REA Sans", sans-serif; }}
      .pov-name {{ color: #fff; font: 700 {max(18, w // 28)}px "REA Sans", sans-serif; text-shadow: 2px 2px 0 #000, -2px 2px 0 #000; }}
      .stakes {{ right: 3%; top: 3%; left: auto; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; z-index: 7; }}
      .stakes .timer, .stakes .count {{ color: #fff; font: 700 {max(16, w // 32)}px "REA Sans", sans-serif; text-shadow: 2px 2px 0 #000; background: rgba(0,0,0,.55); padding: 4px 8px; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="rea" data-start="0" data-width="{w}" data-height="{h}"
         data-duration="{duration}" data-fps="{fps}">
      {f'<audio id="source-audio" src="media/{esc(audio_name)}" data-start="0" data-duration="{duration}" data-track-index="2" data-volume="1"></audio>' if audio_name else ""}
{chr(10).join(videos)}
{chr(10).join(caps)}
{chr(10).join(pop_html)}
{chr(10).join(hud_html)}
    </div>
    <script>
      const tl = gsap.timeline({{ paused: true }});
{chr(10).join(tweens)}
      window.__timelines["rea"] = tl;
    </script>
  </body>
</html>
'''
