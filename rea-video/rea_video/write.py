"""Write blueprint.json, the HyperFrames starter, and the visual report."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

from rea_video.util import esc, stamp


SAFE_9_16 = {"top": 0.12, "bottom": 0.22, "right": 0.13, "left": 0.0}


def write_all(out: Path, source: Path, blueprint: dict) -> None:
    out.mkdir(parents=True, exist_ok=True)
    (out / "blueprint.json").write_text(json.dumps(_public(blueprint), indent=2), encoding="utf-8")
    write_template(out / "template", source, blueprint)
    write_report(out / "report.html", blueprint)


def write_template(folder: Path, source: Path, bp: dict) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    media = folder / "media"
    media.mkdir(exist_ok=True)
    dest = media / "source.mp4"
    if dest.exists() or dest.is_symlink():
        dest.unlink()
    try:
        dest.symlink_to(source.resolve())
    except OSError:
        shutil.copy2(source, dest)
    meta = bp["source"]
    w, h = meta["width"], meta["height"]
    fps = meta["fps"]
    duration = meta["duration"]
    portrait = meta["portrait"]
    clips = []
    labels = []
    for shot in bp["shots"]:
        sid = f"shot-{shot['index']}"
        clips.append(
            f'''      <video id="{sid}" class="clip" src="media/source.mp4" muted playsinline
        data-start="{shot["start"]}" data-duration="{shot["duration"]}"
        data-media-start="{shot["start"]}" data-track-index="0"
        style="width:100%;height:100%;object-fit:cover"></video>'''
        )
        labels.append(
            f'''      <div id="label-{shot["index"]}" class="clip" data-start="{shot["start"]}" data-duration="{shot["duration"]}" data-track-index="2">
        <p class="shot-label">Shot {shot["index"]} · {stamp(shot["start"])}–{stamp(shot["end"])} · {esc(shot.get("framing") or "")}</p>
      </div>'''
        )
    safe = ""
    if portrait:
        safe = f'''      <div id="safe-zones" class="clip" data-start="0" data-duration="{duration}" data-track-index="3">
        <div class="zone top"></div>
        <div class="zone bottom"></div>
        <div class="zone right"></div>
        <p class="zone-note">Safe-zone estimate: keep text 12% from the top, 22% from the bottom, 13% from the right.</p>
      </div>'''
    html = f'''<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width={w}, height={h}" />
    <title>REA-Video starter · {esc(meta["name"])}</title>
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
    <style>
      body {{ margin: 0; background: #0b0f14; color: #f4f7fb; font-family: ui-sans-serif, system-ui, sans-serif; }}
      #root {{ position: relative; width: 100%; height: 100%; overflow: hidden; background: #000; }}
      .clip {{ position: absolute; inset: 0; }}
      .shot-label {{
        position: absolute; left: 4%; top: 4%; margin: 0; padding: 6px 10px;
        background: rgba(8,12,18,.72); border-radius: 8px; font-size: {max(18, w // 28)}px;
      }}
      .zone {{ position: absolute; background: rgba(255, 80, 80, .18); pointer-events: none; }}
      .zone.top {{ left: 0; right: 0; top: 0; height: {SAFE_9_16["top"] * 100}%; }}
      .zone.bottom {{ left: 0; right: 0; bottom: 0; height: {SAFE_9_16["bottom"] * 100}%; }}
      .zone.right {{ top: 0; bottom: 0; right: 0; width: {SAFE_9_16["right"] * 100}%; }}
      .zone-note {{
        position: absolute; left: 4%; bottom: 24%; margin: 0; max-width: 70%;
        font-size: {max(14, w // 36)}px; color: #ffd0d0;
      }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="rea" data-start="0" data-width="{w}" data-height="{h}"
         data-duration="{duration}" data-fps="{fps}">
      <audio id="source-audio" src="media/source.mp4" data-start="0" data-duration="{duration}" data-track-index="1"></audio>
{chr(10).join(clips)}
{chr(10).join(labels)}
{safe}
    </div>
    <script>
      const tl = gsap.timeline({{ paused: true }});
      window.__timelines["rea"] = tl;
    </script>
  </body>
</html>
'''
    (folder / "index.html").write_text(html, encoding="utf-8")
    (folder / "README.md").write_text(
        "HyperFrames starter wired to the measured cuts of the source video.\n"
        "Each shot is a muted clip of the original. Sound is one audio track.\n"
        "Safe-zone overlays appear on 9:16 videos. Edit the HTML; the times come from blueprint.json.\n",
        encoding="utf-8",
    )


def write_report(path: Path, bp: dict) -> None:
    meta = bp["source"]
    pace = bp["pacing"]
    audio = bp["audio"]
    speech = bp["speech"]
    framing = bp["framing"]
    shots_html = []
    for shot in bp["shots"]:
        words = " ".join(
            seg["text"]
            for seg in speech.get("segments") or []
            if seg["end"] > shot["start"] and seg["start"] < shot["end"]
        )
        shots_html.append(
            f'''<article class="shot">
  <img src="{esc(shot.get("thumb") or "")}" alt="Shot {shot["index"]} at {stamp(shot.get("keyframe_at") or shot["start"])}" />
  <div>
    <h3>Shot {shot["index"]}</h3>
    <p>{stamp(shot["start"])} → {stamp(shot["end"])} · {shot["duration"]:.2f}s · {esc(shot.get("framing") or "framing unknown")}</p>
    <p class="words">{esc(words) if words else "No speech lined up with this shot."}</p>
  </div>
</article>'''
        )
    strips = []
    for strip in bp.get("strips") or []:
        imgs = "".join(f'<img src="{esc(f)}" alt="Around cut {stamp(strip["cut"])}" />' for f in strip["frames"])
        strips.append(f'<figure class="strip"><figcaption>Cut at {stamp(strip["cut"])}</figcaption><div>{imgs}</div></figure>')
    silences = audio.get("silences") or []
    silence_txt = ", ".join(f'{stamp(s["start"])}–{stamp(s["end"])}' for s in silences) or "none longer than 0.4 s"
    switches = framing.get("switches") or []
    switch_txt = "; ".join(
        f'{stamp(s["at"])} from {s["from"].replace("letterbox-16x9-in-9x16", "16:9 letterbox")} to {s["to"].replace("letterbox-16x9-in-9x16", "16:9 letterbox")}'
        for s in switches
    ) or "none"
    cap = framing.get("captions") or {}
    cap_txt = "not found"
    if cap.get("band"):
        n = cap.get("switch_count", len(cap.get("switches") or []))
        cap_txt = f'band y {cap["band"]["y0"]:.2f}–{cap["band"]["y1"]:.2f}, {n} switches'
    hud = framing.get("hud") or {}
    hud_txt = f'{len(hud.get("regions") or [])} estimated regions' if hud.get("regions") else "none estimated"
    lufs = audio.get("lufs")
    lufs_txt = f"{lufs} LUFS" if lufs is not None else "not measured"
    transcript = speech.get("text") or speech.get("note") or ""
    summary = json.dumps(_public(bp), indent=2)
    html = f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>REA-Video · {esc(meta["name"])}</title>
  <style>
    :root {{ color-scheme: dark; }}
    * {{ box-sizing: border-box; }}
    body {{ margin: 0; font: 16px/1.45 ui-sans-serif, system-ui, sans-serif; background: #0e1218; color: #e8eef6; }}
    main {{ max-width: 980px; margin: 0 auto; padding: 20px 16px 48px; }}
    h1 {{ font-size: 1.45rem; margin: 0 0 6px; }}
    h2 {{ font-size: 1.1rem; margin: 28px 0 10px; }}
    .muted {{ color: #9aabc0; }}
    .stats {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }}
    .card {{ background: #18202b; border: 1px solid #2a3646; border-radius: 12px; padding: 12px; }}
    .card b {{ display: block; font-size: 1.2rem; }}
    .shot {{ display: grid; grid-template-columns: 120px 1fr; gap: 12px; background: #18202b; border-radius: 12px; padding: 10px; margin: 8px 0; }}
    .shot img {{ width: 120px; height: auto; border-radius: 8px; background: #000; }}
    .words {{ color: #c5d4e6; }}
    .strip div {{ display: flex; gap: 6px; overflow-x: auto; }}
    .strip img {{ height: 92px; width: auto; border-radius: 6px; background: #000; }}
    pre {{ white-space: pre-wrap; word-break: break-word; background: #10161e; border: 1px solid #2a3646; border-radius: 12px; padding: 12px; font-size: 12px; }}
    @media (max-width: 520px) {{
      .shot {{ grid-template-columns: 1fr; }}
      .shot img {{ width: 100%; }}
    }}
  </style>
</head>
<body>
  <main>
    <h1>REA-Video breakdown</h1>
    <p class="muted">{esc(meta["name"])} · {meta["width"]}×{meta["height"]} · {meta["fps"]} fps · {stamp(meta["duration"])} · measured on this computer, no cloud.</p>
    <section class="stats">
      <div class="card"><span class="muted">Cuts</span><b>{pace["cuts"]}</b></div>
      <div class="card"><span class="muted">Cuts / min</span><b>{pace["cuts_per_min"]}</b></div>
      <div class="card"><span class="muted">Median shot</span><b>{pace["median_shot"]}s</b></div>
      <div class="card"><span class="muted">Average shot</span><b>{pace["avg_shot"]}s</b></div>
      <div class="card"><span class="muted">Loudness</span><b>{esc(lufs_txt)}</b></div>
      <div class="card"><span class="muted">Shots</span><b>{pace["shots"]}</b></div>
    </section>
    <h2>Framing, captions, HUD</h2>
    <p>Framing counts: {esc(json.dumps(framing.get("counts") or {}))}. Switches: {esc(switch_txt)}.</p>
    <p>Captions: {esc(cap_txt)}. HUD: {esc(hud_txt)}.</p>
    <p class="muted">{esc((framing.get("captions") or {}).get("note") or "")} {esc((framing.get("hud") or {}).get("note") or "")}</p>
    <h2>Sound and speech</h2>
    <p>Silence gaps: {esc(silence_txt)}.</p>
    <p>{esc(transcript)}</p>
    <p class="muted">{esc(speech.get("note") or "")}</p>
    <h2>Shots</h2>
    {"".join(shots_html)}
    <h2>Transition strips</h2>
    {"".join(strips) or "<p class='muted'>No cuts, so no transition strips.</p>"}
    <h2>Blueprint summary</h2>
    <p class="muted">Select the text to copy it.</p>
    <pre>{esc(summary)}</pre>
  </main>
</body>
</html>
'''
    path.write_text(html, encoding="utf-8")


def _public(bp: dict) -> dict:
    skip = {k for k in bp if k.startswith("_")}
    out = {k: v for k, v in bp.items() if k not in skip}
    return out
