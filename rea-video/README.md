# REA-Video

Local reverse-engineering of one video. `$0`. The file stays on this computer.

```
python3 rea-video path/to/video.mp4 --out ./out
```

A URL works when `yt-dlp` is installed:

```
python3 rea-video 'https://…' --out ./out
```

Writes:

- `blueprint.json` — cuts, pacing, shots, loudness, silence, speech, framing, shot craft
- `report.html` — dark, phone-friendly dashboard with thumbnails
- `template/index.html` — HyperFrames rebuild: real shot clips on the measured cuts, letterbox vs full-bleed when clean landscape footage is given, color-coded word captions, money pops, optional Multi-POV HUD, original audio. Overlays only; no drawn Minecraft scenes.

```
python3 rea-video path/to/short.mp4 --out ./out --footage ./clean-clips --words ./words.json --hud ./hud.json
`--footage` needs one clip per shot, in shot order. The rebuild will not loop a short folder.
`--hud` adds a top-left POV badge and a top-right stakes timer/counter on the real footage.
```

Needs `ffmpeg` and `ffprobe`. Speech uses local Whisper when it is installed (`faster-whisper` or the `whisper` command). Creator names such as Wemmbu, FlameFrags, JudeLow and Last Shard are normalized after Whisper. Caption switches sit on the spoken word starts. Without Whisper the rest still runs. Pass `--words` when you already have timed words.

```
python3 -m pytest
```

Caption bands, HUD regions and shot craft are estimates from the pictures. They are not OCR.
