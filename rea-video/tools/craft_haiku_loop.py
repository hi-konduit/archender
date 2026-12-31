#!/usr/bin/env python3
"""Send REA-Video craft findings to free Haiku on breadproxy. $0. Text only."""

from __future__ import annotations

import json
import urllib.request
from pathlib import Path

URL = "http://127.0.0.1:45950/v1/chat/completions"
MODEL = "claude-haiku-5-5"
PROMPT = (
    "You are a ruthless YouTube/Shorts editor. Where is this analysis wrong, "
    "generic, or missing how the shots actually work? Name concrete shots and "
    "what the analyzer should have said. Do not invent footage you cannot see "
    "from the numbers and notes."
)


def slim(bp: dict) -> dict:
    craft = bp.get("craft") or {}
    return {
        "source": bp.get("source", {}).get("name"),
        "pacing": bp.get("pacing"),
        "speech": (bp.get("speech") or {}).get("text", "")[:500],
        "craft": {
            "works": craft.get("works"),
            "weak": craft.get("weak"),
            "flags": craft.get("flags"),
            "shots": [
                {
                    "shot": s["shot"],
                    "type": s["type"],
                    "duration": s["duration"],
                    "motion": s["motion"],
                    "light": s["light"],
                    "focus": s["focus"],
                    "hud_badge": s.get("hud_badge"),
                    "sfx": (s.get("sfx_spike") or {}).get("hit"),
                }
                for s in craft.get("shots") or []
            ],
        },
    }


def ask(payload: dict) -> str:
    body = json.dumps(
        {
            "model": MODEL,
            "messages": [
                {"role": "system", "content": PROMPT},
                {"role": "user", "content": json.dumps(payload, indent=2)},
            ],
            "max_tokens": 1200,
        }
    ).encode()
    req = urllib.request.Request(URL, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        data = json.loads(resp.read().decode())
    return data["choices"][0]["message"]["content"]


def main() -> int:
    root = Path("/home/angelo/projects/captains/proof/rea-video-v2-craft/after")
    out = Path("/home/angelo/projects/captains/proof/rea-video-v2-craft/haiku")
    out.mkdir(parents=True, exist_ok=True)
    for name in ("macery", "karl", "lastshard"):
        bp = json.loads((root / name / "blueprint.json").read_text())
        text = ask(slim(bp))
        (out / f"{name}.txt").write_text(text, encoding="utf-8")
        print(f"wrote {out / f'{name}.txt'} ({len(text)} chars)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
