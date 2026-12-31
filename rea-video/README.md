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

- `blueprint.json` — cuts, pacing, shots, loudness, silence, speech, framing
- `report.html` — dark, phone-friendly dashboard with thumbnails
- `template/index.html` — HyperFrames starter on the measured cut times, with 9:16 safe-zone overlays

Needs `ffmpeg` and `ffprobe`. Speech uses local Whisper when it is installed (`faster-whisper` or the `whisper` command). Without Whisper the rest still runs.

```
python3 -m pytest
```

Caption bands and HUD regions are estimates from the pictures. They are not OCR.
