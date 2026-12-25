"""Turn YouTube caption files into speaking numbers. The words themselves are not saved.

Usage: python3 tools/speech.py FOLDER_WITH_JSON3_FILES
"""
import glob, json, re, sys, os

out = {}
for path in sorted(glob.glob(os.path.join(sys.argv[1], "*.json3"))):
    vid = os.path.basename(path)[:11]
    words, timed = [], False
    for event in json.load(open(path))["events"]:
        for seg in event.get("segs", []):
            text = re.sub(r"\[.*?\]|\(.*?\)|>>|♪", "", seg.get("utf8", "")).strip()
            timed = timed or "tOffsetMs" in seg
            for word in re.findall(r"[^\W_][\w'’-]*", text):
                words.append((event["tStartMs"] + seg.get("tOffsetMs", 0)) / 1000)
    if len(words) < 10:
        continue
    span = words[-1] - words[0]
    out[vid] = {"words": len(words), "words_per_minute": round(len(words) / span * 60)}
    # Only automatic captions time every word, so only they can show pauses.
    if timed:
        gap, at = max((b - a, a) for a, b in zip(words, words[1:]))
        out[vid]["longest_word_gap"] = round(gap, 1)
        out[vid]["longest_word_gap_at"] = round(at)
json.dump(out, open("data/speech.json", "w"), indent=1)
print(len(out), "videos,", sum("longest_word_gap" in v for v in out.values()), "with word times")
