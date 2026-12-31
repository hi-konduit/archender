"""Read duration, size, frame rate and streams from a video file."""

from __future__ import annotations

from pathlib import Path

from rea_video.util import ReaError, ffprobe_json, parse_rate


def probe(path: Path) -> dict:
    data = ffprobe_json(path)
    video = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), None)
    audio = next((s for s in data.get("streams", []) if s.get("codec_type") == "audio"), None)
    if not video:
        raise ReaError(f"{path.name} has no video stream.")
    fmt = data.get("format") or {}
    duration = float(fmt.get("duration") or video.get("duration") or 0)
    if duration <= 0:
        raise ReaError(f"Could not read the length of {path.name}.")
    fps = parse_rate(video.get("avg_frame_rate")) or parse_rate(video.get("r_frame_rate")) or 30.0
    width = int(video.get("width") or 0)
    height = int(video.get("height") or 0)
    if width < 2 or height < 2:
        raise ReaError(f"Could not read the picture size of {path.name}.")
    return {
        "path": str(path),
        "name": path.name,
        "duration": round(duration, 3),
        "width": width,
        "height": height,
        "fps": round(fps, 3),
        "aspect": f"{width}:{height}",
        "portrait": height > width,
        "video_codec": video.get("codec_name"),
        "audio_codec": audio.get("codec_name") if audio else None,
        "has_audio": bool(audio),
        "sample_rate": int(audio["sample_rate"]) if audio and audio.get("sample_rate") else None,
        "channels": int(audio["channels"]) if audio and audio.get("channels") else None,
        "bitrate": int(fmt["bit_rate"]) if fmt.get("bit_rate") else None,
    }
