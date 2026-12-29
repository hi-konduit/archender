// The opening line: how many words it has, how fast it is spoken, and if it leaves something open. No AI.
// Counting is exact when the words have times (a transcript). Looking for an open question is a list of words, not understanding, and every tip is ordinary editing advice.
(() => {
  const OPENING = 3; // seconds
  const LATE = 0.4; // a first word after this is late
  const LONG = 1.5; // a pause worth a look. In 25 story videos with a transcript, 6 of the 4,307 gaps between two words were longer than this
  const PAUSE = 0.6; // a silence this long ends a sentence that has no full stop
  const LONGEST = 40, KEPT = 120, PAUSES = 400; // words in one sentence, and words and pauses we keep
  const BAD = "I can't read this transcript. Use SRT, VTT, the JSON from Whisper, or plain text.";
  const round1 = (n) => Math.round(n * 10) / 10, round2 = (n) => Math.round(n * 100) / 100;
  const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const sec = (n) => `${round1(n)} second${round1(n) === 1 ? "" : "s"}`;
  const tidy = (s) => String(s ?? "").replace(/<[^>\n]*>/g, "").replace(/\{\\[^}\n]*\}/g, "").replace(/\[[^\]\n]*\]|\((?:music|laughs?|laughter|applause|sighs?)\)|♪/gi, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  const split = (s) => tidy(s).split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w));
  const quote = (words) => `“${words.join(" ")}”`;

  // One line of a subtitle has only a start and an end. Its words share that time by their length.
  function spread(text, from, to) {
    const words = split(text), size = words.reduce((n, w) => n + w.length + 1, 0);
    let at = from;
    return words.map((word) => { const long = (to - from) * (word.length + 1) / size, w = { word, from: round2(at), to: round2(at + long) }; at += long; return w; });
  }
  const stamp = (s) => { const p = s.trim().replace(",", ".").split(":").map(Number); return p.reduce((sum, n) => sum * 60 + n, 0); };
  function subtitles(text) {
    const cue = /((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})[ \t]*-->[ \t]*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})[^\n]*\n([\s\S]*?)(?=\n[ \t]*\n|\n[^\n]*-->|$)/g, out = [];
    let before = "";
    for (const [, from, to, body] of text.matchAll(cue)) {
      // Without an empty line between them, the number of the next subtitle ends up under this one.
      const fresh = body.split("\n").map(tidy).filter((l) => l && l !== before && !/^\d+$/.test(l)); // YouTube repeats the last line in the next subtitle
      if (fresh.length) { before = fresh.at(-1); out.push(...spread(fresh.join(" "), stamp(from), stamp(to))); }
    }
    return out;
  }
  // Whisper, faster-whisper, whisper.cpp and the OpenAI form.
  function whisper(data) {
    const time = (o) => [o.start ?? o.from ?? o.offsets?.from / 1000, o.end ?? o.to ?? o.offsets?.to / 1000].map(Number);
    if (Array.isArray(data?.words) && data.words.length) return { exact: true, words: data.words.flatMap((w) => { const [from, to] = time(w); return split(w.word ?? w.text).map((word) => ({ word, from: round2(from), to: round2(to) })); }) };
    const list = Array.isArray(data) ? data : data?.segments || data?.transcription;
    if (!Array.isArray(list) || !list.length) throw new Error(BAD);
    const parts = list.map((s) => (s?.words?.length ? whisper(s) : s?.word !== undefined ? whisper({ words: [s] }) : { exact: false, words: spread(s?.text, ...time(s || {})) }));
    return { exact: parts.every((p) => p.exact), words: parts.flatMap((p) => p.words) };
  }

  // Anything a person may have. Gives { words: [{ word, from, to }], times: "word", "line" or "none" }.
  function read(input) {
    if (typeof input === "string" && input.length > 2_000_000) throw new Error("This transcript is too long.");
    const text = typeof input === "string" ? input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim() : "";
    let words, times;
    if (typeof input !== "string" || /^[[{]\s*["{[]/.test(text)) {
      let data = input;
      if (typeof input === "string") try { data = JSON.parse(text); } catch { throw new Error(BAD); }
      const found = whisper(data); words = found.words; times = found.exact ? "word" : "line";
    } else if (text.includes("-->")) { words = subtitles(text); times = "line"; }
    else { words = split(text).map((word) => ({ word, from: null, to: null })); times = "none"; }
    if (!words.length) throw new Error(BAD);
    return keep({ words, times, ...(times !== "none" && { pauses: pauses(words) }) });
  }
  // Every stop in the talking, from the end of one word to the start of the next. Read from the whole transcript, before the words are cut down to KEPT.
  function pauses(words) {
    const out = [];
    let last = words[0];
    for (const w of words.slice(1)) {
      if (w.from - last.to > PAUSE) out.push({ from: last.to, to: w.from, after: last.word, before: w.word });
      if (w.to >= last.to) last = w;
    }
    return out.slice(0, PAUSES);
  }
  // Checks words that come from a file, and keeps only what we know.
  function keep(o) {
    const no = (bad) => { if (bad) throw new Error(BAD); };
    no(!Array.isArray(o?.words) || !o.words.length || !["word", "line", "none"].includes(o.times));
    const time = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 36000;
    let last = 0, end = 0;
    if (o.pauses !== undefined) no(o.times === "none" || !Array.isArray(o.pauses) || o.pauses.length > PAUSES);
    const stops = o.pauses?.map((p) => { no(!time(p?.from) || !time(p.to) || p.from < end || p.to <= p.from || ![p.after, p.before].every((w) => typeof w === "string")); end = p.to; return { from: p.from, to: p.to, after: tidy(p.after).slice(0, 60), before: tidy(p.before).slice(0, 60) }; });
    return { times: o.times, ...(stops && { pauses: stops }), words: o.words.slice(0, KEPT).map((w) => {
      no(typeof w?.word !== "string");
      const word = tidy(w.word).slice(0, 60);
      if (o.times === "none") return { word, from: null, to: null };
      no(!time(w.from) || !time(w.to) || w.to < w.from || w.from < last - 0.5);
      last = w.from;
      return { word, from: w.from, to: w.to };
    }) };
  }

  // The first sentence: until a full stop, a question mark or an exclamation mark, or until a pause.
  const SHORT = /^(mr|mrs|ms|dr|st|vs|no|jr|sr|prof)\.$/i;
  function sentence({ words, times }) {
    for (let i = 0; i < Math.min(words.length, LONGEST); i++) {
      if (/[.!?…]["'”’)]*$/.test(words[i].word) && !SHORT.test(words[i].word)) return words.slice(0, i + 1);
      if (times !== "none" && words[i + 1] && words[i + 1].from - words[i].to > PAUSE) return words.slice(0, i + 1);
    }
    return words.slice(0, LONGEST);
  }

  // Words that usually leave something open. The first rule that fits counts.
  const RULES = [
    ["question", /\?/, "asks a question"],
    ["question", /^(why|how|what if|what happens|guess|which|who)\b/i, "starts like a question"],
    ["rule", /^in (this|my|our) (\w+ )?(town|city|world|school|house|village|family|country|class|game|place)\b/i, "sets a strange rule for a place"],
    ["gap", /\b(until|unless|except|but|instead|even though)\b/i, "has a turn in it"],
    ["gap", /\b(secret|nobody|no one|never|mistake|wrong|weird|strange|hidden|impossible|the truth|the reason|not allowed)\b/i, "hints at something you do not know yet"],
    ["gap", /\b(i can prove|you won't believe|what happened|here's (what|why|how)|this is (why|how|what))\b/i, "promises an answer"],
  ];
  function open(text) {
    for (const [kind, rule, why] of RULES) { const m = text.match(rule); if (m) return { kind, words: m[0], why, index: m.index }; }
    return null;
  }

  const STALE = /^(?:(?:hey|hi|hello|yo|what's up|welcome(?: back)?(?: to (?:my|the|this) (?:channel|video))?|okay|ok|alright|so|um|uh|well|basically|guys|everyone|everybody|friends|today|in (?:this|today's) video)[,.!]?\s+)+/i;
  const upper = (words) => words.map((w, i) => (i ? w : w[0].toUpperCase() + w.slice(1)));
  const bare = (words) => words.map((w, i) => (i === words.length - 1 ? w.replace(/[,;:.…—–-]+$/, "") : w));

  // The library: talking speed of whole videos, and what the same word rules find in its first lines.
  function library(L) {
    const mid = (list) => { const s = list.filter((n) => typeof n === "number").sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
    const speeds = L.videos.map((v) => v.speed).filter((n) => typeof n === "number"), lines = L.videos.filter((v) => v.line), hits = lines.filter((v) => v.type === "breakout"), others = lines.filter((v) => ["normal", "flop"].includes(v.type)), opens = (list) => list.filter((v) => open(v.line)).length;
    return { speed: Math.round(mid(speeds)), slowest: Math.min(...speeds), fastest: Math.max(...speeds), speeds: speeds.length, words: mid(hits.map((v) => v.line_words)), hits: hits.length, others: others.length, open_hits: opens(hits), open_others: opens(others) };
  }

  // The pauses inside a video of this length. null when nobody knows them: plain text has no times, and a report from an older ArchEnder has no pauses.
  function stops(opening, seconds) {
    if (!opening?.pauses) return null;
    const list = opening.pauses.filter((p) => p.from < seconds).map((p) => ({ ...p, to: Math.min(p.to, seconds) }));
    return { times: opening.times, list, longest: list.reduce((a, b) => (!a || b.to - b.from > a.to - a.from ? b : a), null), long: list.filter((p) => p.to - p.from >= LONG) };
  }

  // opening: from read(). Everything the page, the plan and the reports show about the first line.
  function report(opening, L) {
    const { words, times } = opening, timed = times !== "none", first = sentence(opening), plain = first.map((w) => w.word), text = plain.join(" "), lib = library(L);
    const spoken = timed ? words.filter((w) => w.from < OPENING) : [], tips = [];
    let pace = null;
    if (spoken.length) {
      // A word that is still going at 3 seconds counts for the part before it.
      const n = spoken.reduce((sum, w) => sum + (w.to > OPENING && w.to > w.from ? (OPENING - w.from) / (w.to - w.from) : 1), 0), long = Math.min(OPENING, spoken.at(-1).to) - spoken[0].from;
      if (long >= 0.5) pace = { words_per_second: round1(n / long), words_per_minute: Math.round(60 * n / long) };
    }
    const starts = timed ? words[0].from : null, ends = timed ? first.at(-1).to : null, guess = round1(60 * plain.length / lib.speed), takes = timed ? ends : guess;
    const early = timed ? spoken.map((w) => w.word).join(" ") : text, found = open(early) || (timed ? open(text) : null);
    const at = found && timed ? words[(open(early) ? early : text).slice(0, found.index).split(" ").length - 1]?.from ?? null : null;
    const opens = found && { kind: found.kind, words: found.words, why: found.why, at, early: !timed || Boolean(open(early)) };

    const stale = text.match(STALE)?.[0], rest = stale && split(text.slice(stale.length));
    if (starts > LATE) tips.push({ title: "Start on the first word", text: `The first word comes at ${sec(starts)}. Cut to it, or show something that needs no words.` });
    if (stale && rest.length > 1) tips.push({ title: "Drop the warm-up", text: `Leave out ${quote([stale.trim()])} and start with ${quote(upper(rest))}` });
    const because = plain.findIndex((w, i) => i > 2 && /^(because|cause|since|so)$/i.test(w.replace(/[^\p{L}']/gu, "")) && i < plain.length - 1);
    const cut = because > 0 ? `${upper(bare(plain.slice(0, because))).join(" ")}.` : null;
    if (cut) tips.push({ title: "Keep the reason for later", text: `You give the reason in the same line. Try to stop at “${cut}” and tell the rest after it.` });
    if (takes > OPENING) {
      const room = timed ? first.filter((w) => w.to <= OPENING + 0.05).length : Math.floor(OPENING * lib.speed / 60), comma = plain.slice(0, room).findLastIndex((w, i) => i > 1 && /[,;:—–]$/.test(w));
      tips.push({ title: "Finish the line inside 3 seconds", text: `${timed ? `The line ends at ${sec(ends)}. By 3 seconds you have said ${room} of its ${count(plain.length, "word")}.` : `At the middle speed of our library this line takes about ${sec(guess)}.`} Cut about ${count(Math.max(1, plain.length - room), "word")}${comma > 0 && !cut ? `, or stop at “${bare(plain.slice(0, comma + 1)).join(" ")}.” and start a new line` : ""}.` });
    }
    if (!opens) tips.push({ title: "Leave one thing open", text: `Our word list found no question and no hint in this line. Say the odd part first and keep the answer for later. Shapes to fill in with your own story: “Why does …?”, “… until …”, “Nobody here can …”` });
    else if (!opens.early) tips.push({ title: "Bring the hint forward", text: `“${opens.words}” only comes at ${sec(opens.at)}. Try the line with that part first.` });
    if (pace && spoken.length > 2 && (pace.words_per_minute > lib.fastest || pace.words_per_minute < lib.slowest)) tips.push(pace.words_per_minute > lib.fastest
      ? { title: "Give the words more room", text: `You say ${pace.words_per_minute} words a minute here. That is faster than all ${lib.speeds} library videos (${lib.slowest} to ${lib.fastest}). Take out words. If you keep them, show them as captions.` }
      : { title: "Say it a bit faster, or say more", text: `You say ${pace.words_per_minute} words a minute here. That is slower than all ${lib.speeds} library videos (${lib.slowest} to ${lib.fastest}). Close the pauses between the words.` });

    const facts = [`${quote(plain)} has ${count(plain.length, "word")}. The middle of our ${lib.hits} breakouts: ${lib.words}.`,
      timed ? `It runs from ${sec(starts)} to ${sec(ends)}.${pace ? ` In the first 3 seconds you say ${count(spoken.length, "word")}, ${pace.words_per_second} a second (${pace.words_per_minute} a minute).` : ""}` : `Without times we can't measure how fast you say it. At the middle speed of our library (${lib.speed} words a minute) it takes about ${sec(guess)}.`,
      ...(pace ? [`Whole library videos go from ${lib.slowest} to ${lib.fastest} words a minute, with ${lib.speed} in the middle.`] : []),
      opens ? `It ${opens.why}: “${opens.words}”${opens.at === null ? "" : ` at ${sec(opens.at)}`}.` : "Our word list found no question and no hint in it."];
    return { line: text, words: plain.length, times, starts, ends, words_in_opening: timed ? spoken.length : null, said_in_opening: timed ? spoken.map((w) => w.word).join(" ") : null, pace, estimated_seconds: timed ? null : guess, opens, facts, tips,
      library: lib, about: `${times === "line" ? "Your transcript has times for lines, not for words, so the word times are an estimate. " : ""}The words and times are counted. Whether a line leaves something open is decided by a list of words, so it can be wrong: the program does not understand your line. The same list finds something in ${lib.open_hits} of ${lib.hits} breakouts and ${lib.open_others} of ${lib.others} normal videos and flops in our library, so it is no proof of views. The tips are ordinary writing advice.` };
  }

  globalThis.HOOK = { read, keep, report, stops, OPENING, LONG };
})();
