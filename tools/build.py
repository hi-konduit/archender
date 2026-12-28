"""Join the video lists, Gemini notes, tags, speaking numbers and measured cuts into site/library.js.

Usage: python3 tools/build.py
"""
import itertools, json, math, random, re, statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GENRES = ["story", "business", "explainer"]
CLOCK = r"\d{1,2}:\d\d"
load = lambda name: json.load(open(ROOT / "data" / name))
tags, speech = load("tags.json"), load("speech.json")
seconds = lambda clock: int(clock.split(":")[0]) * 60 + int(clock.split(":")[1])


def section(note, start, end):
    match = re.search(rf"\n[\d) *]*{start}(.*?)(?=\n[\d) *]*(?:{end})|\Z)", note, re.S | re.I)
    if not match:
        raise ValueError(f"no '{start}' part")
    return match[1]


def after_label(text):
    """Drop the rest of the label, such as ', word for word:'."""
    return re.sub(r"\s+", " ", re.sub(r"^[^:\"]*?(?:\([^)]*\))?\s*:\s*", "", text, count=1)).strip()


def change_times(text, length):
    """Every moment where the note says something new appears. A range counts once, at its start."""
    text = re.sub(rf"({CLOCK})(?:\.\d+)?\s*[–-]\s*~?{CLOCK}(?:\.\d+)?", r"\1", text)
    times = {seconds(t) for t in re.findall(rf"(?<!\d){CLOCK}(?!\d)", text)}
    return sorted({0} | {t for t in times if t < length})


def scenes(text, length):
    out = []
    for line in text.split("\n"):
        match = re.match(rf"\W*({CLOCK})(?:\.\d+)?(?:\s*[–-]\s*~?{CLOCK})?(?:\.\d+)?\W*(.*)", line.strip())
        if match and match[2] and seconds(match[1]) <= length:
            out.append([seconds(match[1]), match[2].strip()])
    return out


def video(entry):
    note = (ROOT / "data/notes" / entry["genre"] / f"{entry['id']}.md").read_text()
    length = entry["seconds"]
    scene_text = section(note, "scene changes", "caption style")
    changes = change_times(scene_text, length)
    stills = [(b - a, a) for a, b in zip(changes, changes[1:] + [length])]
    longest, longest_at = max(stills, key=lambda s: (s[0], -s[1]))
    line = after_label(section(note, "first spoken", "scene changes"))
    line = re.sub(r"\s*3\)$", "", line)
    quoted = re.match(r"[\"“](.*?)[\"”](?=\s*(?:\(|$))", line)
    spoken = None if line.lower().startswith("no speech") else (quoted[1] if quoted else line.strip('"“”'))
    said, tag = speech.get(entry["id"], {}), tags[entry["id"]]
    features = {
        "length": length,
        "gap": round(length / len(changes), 1),
        "first_change": changes[1] if len(changes) > 1 else length,
        "longest_still": longest,
        "speed": said.get("words_per_minute"),
        "pause": said.get("longest_word_gap"),
        "line_words": len(spoken.split()) if spoken else None,
        "question": int("?" in spoken) if spoken else None,
        "captions": int(tag["captions"] == "words"),
        "music": {"yes": 1, "no": 0}.get(tag["music"]),
        "ask": int(tag["ending"] == "ask"),
    }
    keep = {k: entry[k] for k in ("id", "genre", "type", "creator", "title", "views", "times_normal", "views_checked")}
    return keep | {
        "sponsored": entry.get("sponsored", False), "line": spoken, "changes": changes,
        "longest_at": longest_at, "pause_at": said.get("longest_word_gap_at"),
        "scenes": scenes(scene_text, length), "caption_kind": tag["captions"],
        "caption_note": after_label(section(note, "caption style", "music")),
        "sound_note": after_label(section(note, "music", "how it ends")),
        "end_note": after_label(re.split(r"\n\s*\(Note", section(note, "how it ends", "$^"))[0]),
    } | features, features.keys()


def ranks(values):
    order = sorted(values)
    return [order.index(v) + (order.count(v) - 1) / 2 for v in values]


def luck(groups):
    """How often would shuffled groups differ at least this much? groups: [(hit values, other values)].

    Shuffling stays inside each genre, so a genre with many cuts cannot fake a difference.
    """
    pools = []
    for hits, others in groups:
        r = ranks(hits + others)
        middle = sum(r) / len(r)
        pools.append(([x - middle for x in r], len(hits)))
    real = abs(sum(sum(r[:n]) for r, n in pools)) - 1e-9
    if len(pools) == 1:
        r, n = pools[0]
        sums = [abs(sum(c)) for c in itertools.combinations(r, n)]
    else:
        rng = random.Random(17)
        sums = [abs(sum(sum(rng.sample(r, n)) for r, n in pools)) for _ in range(20000)]
    return sum(s >= real for s in sums) / len(sums)


def compare(videos, feature, genres, counts=False):
    """counts: the values are numbers, also when all of them happen to be 0 or 1 (else those mean no and yes)."""
    groups = []
    for genre in genres:
        rows = [v for v in videos if v["genre"] == genre and v[feature] is not None]
        hits = [v[feature] for v in rows if v["type"] == "breakout"]
        others = [v[feature] for v in rows if v["type"] in ("normal", "flop")]
        if len(hits) >= 3 and len(others) >= 3:
            groups.append((hits, others))
    if not groups:
        return None
    hits, others = [sum((g[i] for g in groups), []) for i in (0, 1)]
    middle = statistics.mean if not counts and set(hits + others) <= {0, 1} else statistics.median
    return {"hits": round(middle(hits), 2), "others": round(middle(others), 2), "n_hits": len(hits),
            "n_others": len(others), "luck": round(luck(groups), 3)}


def measured_features(found):
    """The same numbers as features() in site/measure.js, rounded the same way."""
    tenth = lambda n: math.floor(n * 10 + 0.5) / 10
    length, cuts = found["seconds"], found["cuts"]
    edges = [0, *cuts, length]
    return {
        "length": length,
        "gap": tenth(length / (len(cuts) + 1)),
        "first_change": cuts[0] if cuts else length,
        "longest_still": tenth(max(b - a for a, b in zip(edges, edges[1:]))),
        "opening_cuts": sum(t <= 3 for t in cuts),
    }


SIGNALS = ("loudness", "sound_jump", "dead_share", "movement", "soft_back", "smear")


def signal_features(found):
    """Sound, movement and sharpness: the same numbers as the rows of site/signals.js, rounded the same way."""
    sound, focus, half = found["sound"], found["focus"], lambda n: math.floor(n + 0.5)
    heard = sound and sound["hook"]
    cut = {half(t * 10) + k for t in found["cuts"] for k in (-1, 0, 1)}
    steps = [n for i, n in enumerate(found["motion"]) if i and i not in cut]
    return {
        "loudness": sound["lufs"] if heard else None,
        "sound_jump": sound["hook"]["rise"] if heard else None,
        "dead_share": half(100 * sum(q["to"] - q["from"] for q in sound["quiet"]) / found["seconds"]) if heard else None,
        "movement": half(statistics.median(steps)) if steps else None,
        "soft_back": focus and focus["back"],
        "smear": focus and focus["smear"],
    }


def measured(videos):
    """The numbers counted by tools/measure.mjs. Videos that could not be measured are left out."""
    found = load("measured.json")
    rows = [{"genre": v["genre"], "type": v["type"]} | measured_features(found[v["id"]]) | signal_features(found[v["id"]]) for v in videos if v["id"] in found]
    stats = {g: {f: compare(rows, f, [g]) for f in ("gap", "first_change", "longest_still", "length", "opening_cuts")} for g in GENRES}
    signals = {g: {f: compare(rows, f, [g], counts=True) for f in SIGNALS} for g in GENRES}
    tests = sum(s is not None for part in (stats, signals) for g in part.values() for s in g.values())
    return {"videos": found, "stats": stats, "signals": signals, "tests": tests}


def main():
    built = [video(e) for g in GENRES for e in load(f"{g}-starter.json")]
    videos, features = [v for v, _ in built], list(built[0][1])
    stats = {scope: {f: compare(videos, f, GENRES if scope == "all" else [scope]) for f in features}
             for scope in ["all"] + GENRES}
    tests = sum(s is not None for scope in stats.values() for s in scope.values())
    library = {"videos": videos, "stats": stats, "tests": tests, "measured": measured(videos)}
    (ROOT / "site/library.js").write_text("globalThis.LIBRARY = " + json.dumps(library, ensure_ascii=False, separators=(",", ":")) + ";\n")
    print(len(videos), "videos,", tests, "comparisons,", len(library["measured"]["videos"]), "measured videos,", library["measured"]["tests"], "measured comparisons")
    return library


if __name__ == "__main__":
    main()
