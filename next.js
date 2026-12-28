// "What to research & fix next": turns the measurements of one video into an ordered list of edits, videos to study,
// and an honest list of what these numbers cannot see. Pure code: the page, the saved reports and the MCP server all use it.
// Every number is counted. The advice beside it is ordinary editing advice, and nothing here promises views.
(() => {
  const E = globalThis.ENGINE, C = globalThis.CHECK, M = globalThis.MEASURE, R = globalThis.REPORT;
  const SLOW = 35; // a rank under this is slow next to the videos it is compared with
  const FINE = 50; // a rank from here on needs no work
  const SPLITS = 4; // the most new cuts one step asks for
  const OPENING = 3, SHORTEST = 1; // no shot shorter than 1 second is suggested
  const MOMENTS = 5; // the most moments one step names
  const ABOUT = "The facts and times are measured. What to do about them is ordinary editing advice: we did not test whether it gets more views. A score says how fast a video is cut, not how good it is.";
  // For an AI that reads the plan. Each rule is here because a test agent broke it (a made-up fix for a video without gaps, a score given to the wrong step, "this keeps viewers").
  const RULES = [
    "Use only what is written here. Copy titles, times and scores exactly.",
    "Do the fixes in order, one at a time. If there are no fixes, say that nothing was measured to fix. Do not make one up.",
    "A score belongs only to the step that names it. Most steps change no score.",
    "Ask the person the question of a step before you do that step. Steps without a question need none.",
    "Everything under “not measured” is unknown, also where viewers leave. Say so, and do not guess it.",
    "Do not promise views, viewers or retention. A “choice” only makes the video faster.",
  ];
  const round1 = (n) => Math.round(n * 10) / 10;
  const sec = (n) => `${round1(n)} second${round1(n) === 1 ? "" : "s"}`;
  const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const cutsIn = (n) => `${round1(n)} cut${round1(n) === 1 ? "" : "s"}`; // the middle of several videos can be 1.5
  const clock = (t) => { const n = Math.max(0, Math.round(t * 10)), whole = Math.floor(n / 10); return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}.${n % 10}`; };
  const list = (words) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0] || "");
  const at = (spans) => `${list(spans.slice(0, MOMENTS).map((s) => clock(s.from ?? s.at)))}${spans.length > MOMENTS ? ` and ${spans.length - MOMENTS} more` : ""}`;
  const span = ({ from, at: start, to }) => ({ from: from ?? start, to });

  // The score after the change, from the same code that gave the first one.
  const scored = (key, seconds, cuts, bench, library) => R.diagnose({ seconds, cuts }, bench, library)[key].score;

  // New cuts in the middle of the longest shots, one at a time, until the pacing is no longer slow.
  function split({ seconds, cuts }, bench, library) {
    let now = [...cuts];
    const added = [];
    while (added.length < SPLITS) {
      const longest = R.shots({ seconds, cuts: now }).find((s) => s.longest), middle = round1((longest.from + longest.to) / 2);
      if (longest.to - longest.from < SHORTEST * 2) break;
      added.push(middle);
      now = [...now, middle].sort((a, b) => a - b);
      if (scored("pacing", seconds, now, bench, library) >= FINE) break;
    }
    return { added: added.sort((a, b) => a - b), cuts: now };
  }

  // The ordered list. kind "problem": a measured moment that is worth a look in any video. kind "choice": only if you want the pace of the videos you compare with.
  function fixes(v, d, signals, bench, library) {
    const out = [], flags = signals?.flags || [], of = (kind) => flags.filter((f) => f.kind === kind);
    const add = (gap, kind, title, fact, action, check, more = {}) => out.push({ gap, kind, title, fact, action, check, moments: [], ask_first: null, caution: null, score: null, ...more });

    if (of("mute").length) add("sound", "problem", of("mute")[0].title, of("mute")[0].text, of("mute")[0].fix, "The report shows a loudness in LUFS.");
    const dead = of("dead"), first = dead.find((f) => f.at < 0.05);
    if (first) add("silence", "problem", "Start on the first sound", first.text, `Cut the first ${sec(first.to)}, or put a sound on the first picture.`, "No dead air is flagged at 0:00.0.", { moments: [span(first)] });
    if (of("flat").length) {
      const h = signals.sound.hook, low = h.flat === "low";
      add("opening_sound", "problem", low ? "Make the opening as loud as the rest" : "Let one sound stand out early", of("flat")[0].text, of("flat")[0].fix,
        "No flat sound is flagged in the first 3 seconds.", { moments: [span(of("flat")[0])] });
    }
    const gaps = dead.filter((f) => f !== first);
    if (gaps.length) add("silence", "problem", gaps.length === 1 ? "Look at the silent gap" : `Look at ${count(gaps.length, "silent gap")}`,
      `Nothing can be heard at ${at(gaps)}. The longest gap is ${sec(Math.max(...gaps.map((f) => f.to - f.at)))}.`,
      "Shorten each gap, or keep music or room sound under it. Leave a silence that is there on purpose.", "Only the silences you want are still flagged.",
      { moments: gaps.map(span), ask_first: "Is the silence on purpose?" });
    const still = of("still");
    if (still.length) add("still_picture", "problem", still.length === 1 ? "Move the still picture" : `Move ${count(still.length, "still picture")}`,
      `The picture stays the same at ${at(still)}. The longest time is ${sec(Math.max(...still.map((f) => f.to - f.at)))}.`,
      "Cut to another shot, zoom in slowly, or put new text on the screen.", "No still picture is flagged.", { moments: still.map(span), ask_first: "Is the still picture on purpose?" });

    if (!d) return out;
    const next = d.pack ? `the videos in “${d.pack}”` : `our breakout ${E.GENRES[d.genre].name}`, middle = (p) => (d.pack ? p.middle : p.hits);
    // A slow edit is not a mistake: say what the library knows about it.
    const caution = (parts) => (d.pack ? "This only brings you closer to the speed of the pack." : parts.some((p) => d.separates.includes(p.key)) ? "Breakouts and the others differ a little here. That is a weak hint, no proof." : "In our videos, this speed does not separate the breakouts from the others. Do it only if you want a faster video.");
    if (d.hook.score < SLOW) {
      const [opening, start] = d.hook.parts, aim = middle(start), soon = Math.max(SHORTEST, Math.min(aim, OPENING));
      // When the others open slowly too, one cut before 3 seconds is all there is to win.
      if (round1(soon) < v.seconds - SHORTEST && !v.cuts.some((t) => Math.abs(t - soon) < SHORTEST)) {
        const when = round1(soon), to = scored("hook", v.seconds, [...v.cuts, when].sort((a, b) => a - b), bench, library);
        if (to > d.hook.score) add("hook_pacing", "choice", "Change the picture sooner", `${v.cuts.length ? `Your first cut is at ${sec(v.cuts[0])}` : "Your video has no cuts"}, with ${cutsIn(opening.value)} in the first 3 seconds. The middle of ${next}: ${sec(aim)}, with ${cutsIn(middle(opening))}.`,
          `Add a cut near ${clock(when)}: a closer view, a new angle or the thing you talk about.`, `The first cut is at ${sec(when)} or sooner.`,
          { moments: [{ from: when, to: when }], caution: caution(d.hook.parts), score: { name: "hook", now: d.hook.score, after: to } });
      }
    }
    if (d.pacing.score < SLOW) {
      const [gap, longest] = d.pacing.parts, plan = split(v, bench, library), to = scored("pacing", v.seconds, plan.cuts, bench, library), long = d.shots.find((s) => s.longest);
      if (plan.added.length) add("pacing", "choice", `Break up the longest ${plan.added.length === 1 ? "shot" : "shots"}`,
        `You show a new shot about every ${sec(gap.value)}, and your longest shot runs ${sec(longest.value)}, from ${clock(long.from)} to ${clock(long.to)}. The middle of ${next}: every ${sec(middle(gap))}, and ${sec(middle(longest))} for the longest shot.`,
        `Add ${plan.added.length === 1 ? "a cut" : `${plan.added.length} cuts`} near ${list(plan.added.map(clock))}, where it fits what is said.`, `The longest shot is ${sec(M.features({ seconds: v.seconds, cuts: plan.cuts }).longest_still)} or shorter.`,
        { moments: plan.added.map((t) => ({ from: t, to: t })), caution: caution(d.pacing.parts), score: to > d.pacing.score ? { name: "pacing", now: d.pacing.score, after: to } : null }); // far behind: the first few cuts do not move the score yet
    }
    // Sound and movement outside the range of a pack. The library has no such numbers.
    if (d.pack && signals && typeof bench === "object") {
      const outside = (key) => {
        const mine = signals.rows.find((r) => r.key === key), theirs = bench.videos.map((p) => globalThis.SIGNALS.rows(p).find((r) => r.key === key)).filter((r) => r.value !== null).sort((a, b) => a.value - b.value);
        return mine && mine.value !== null && theirs.length > 1 && mine.value < theirs[0].value ? { mine, low: theirs[0], high: theirs.at(-1) } : null;
      };
      const quiet = outside("loudness"), calm = outside("movement");
      if (quiet) add("loudness", "choice", "Turn the whole video up", `Your loudness is ${quiet.mine.show}. The videos in “${d.pack}” go from ${quiet.low.show} to ${quiet.high.show}.`, `Raise the sound by about ${round1(quiet.low.value - quiet.mine.value)} dB, and check that nothing crackles.`, `Loudness is ${quiet.low.show} or louder.`);
      if (calm) add("movement", "choice", "Put more movement in the shots", `About ${calm.mine.show} of your picture changes in a tenth of a second. In “${d.pack}” it goes from ${calm.low.show} to ${calm.high.show}.`, "Add slow zooms, let things move in front of the camera, or animate the captions.", `Movement is ${calm.low.show} or more.`);
    }
    return out;
  }

  // What to look for, for each gap. best: the library videos that do it most. null: the library never measured it.
  const STUDY = {
    hook_pacing: { best: (a, b) => a.now.first_change - b.now.first_change || b.now.opening_cuts - a.now.opening_cuts, field: "first_change", look: "What is on the first picture, what the first cut shows, and which word it lands on.", search: "short video hook first 3 seconds editing",
      shows: (v) => `${v.cuts.length ? `First cut at ${sec(v.now.first_change)}` : "No cuts"}, ${cutsIn(v.now.opening_cuts)} in the first 3 seconds` },
    pacing: { best: (a, b) => a.now.gap - b.now.gap, field: "gap", look: "What makes each new shot worth cutting to, and where they let a shot stay.", search: "short video pacing when to cut",
      shows: (v) => `New shot every ${sec(v.now.gap)}, longest shot ${sec(v.now.longest_still)}` },
    still_picture: { best: (a, b) => a.now.longest_still - b.now.longest_still, field: "longest_still", look: "What moves or changes while somebody talks: zooms, captions, hands, things on screen.", search: "keep a talking shot moving zoom captions",
      shows: (v) => `Longest shot ${sec(v.now.longest_still)}` },
    silence: { look: "What you hear between two sentences: music, room sound, or nothing on purpose.", search: "room tone J cut L cut dialogue editing" },
    opening_sound: { look: "The first sound, how soon it comes, and what gets louder in the first 3 seconds.", search: "sound design first seconds short video" },
    sound: { look: "What you hear in the first 3 seconds.", search: "video export has no sound" },
    loudness: { look: "How loud the voice is next to the music.", search: "loudness LUFS short video" },
    movement: { look: "How the camera, the people and the captions move inside one shot.", search: "camera movement slow zoom short video" },
    first_line: { look: "The first line, and what question it leaves open.", search: "short video first line hook writing",
      shows: (v) => (v.line ? `First line: “${v.line.length > 110 ? `${v.line.slice(0, v.line.slice(0, 110).lastIndexOf(" "))}…` : v.line}”` : "") },
  };
  const WORDS = { hook_pacing: "the first cut", pacing: "how often the picture changes", still_picture: "long still shots", silence: "silent gaps", opening_sound: "the sound of the opening", sound: "missing sound", loudness: "loudness", movement: "movement inside a shot", first_line: "the first line" };
  const isHit = (v) => v.type === "breakout";
  const card = (v, shows) => ({ id: v.id, title: v.title, creator: v.creator, type: v.type, genre: v.genre, times_normal: v.times_normal, link: `https://www.youtube.com/shorts/${v.id}`, shows });

  function research(steps, genre, pack, library) {
    const gaps = [...new Set(steps.map((s) => s.gap))].filter((g) => g !== "sound").slice(0, 4); // a missing sound track needs an export, no study
    if (!gaps.length) gaps.push("first_line");
    const kinds = Object.keys(E.GENRES).map((g) => ({ genre: g, hits: C.measured(g, library).filter(isHit) })).filter((k) => k.hits.length);
    const pool = genre ? kinds.find((k) => k.genre === genre)?.hits || [] : kinds.flatMap((k) => k.hits);
    return gaps.map((gap) => {
      const s = STUDY[gap], out = { gap, topic: WORDS[gap], look_for: s.look, videos: [], niche: null, from_pack: [], search: s.search, note: "" };
      if (s.best) {
        const picks = [...pool].sort(s.best).slice(0, 3);
        const middles = kinds.map((k) => ({ genre: k.genre, n: k.hits.length, value: C.middle(k.hits.map((v) => v.now[s.field])) })).sort((a, b) => a.value - b.value), [fast] = middles;
        const what = { first_change: "have their first cut soonest", gap: "change the picture most often", longest_still: "leave a shot up the shortest" }[s.field];
        if (fast && middles[1]?.value !== fast.value) out.niche = { genre: fast.genre, name: E.GENRES[fast.genre].name, value: fast.value, text: `Of our ${middles.length} kinds, breakout ${E.GENRES[fast.genre].name} ${what} (middle of ${fast.n}: ${sec(fast.value)}).${fast.genre === genre ? "" : " Borrow from them."}` };
        const other = out.niche && genre && out.niche.genre !== genre ? [...kinds.find((k) => k.genre === out.niche.genre).hits].sort(s.best)[0] : null;
        out.videos = (other ? [...picks.slice(0, 2), other] : picks).map((v) => card(v, s.shows(v)));
        if (pack) out.from_pack = [...pack.videos].map((v) => ({ ...v, now: M.features(v) })).sort(s.best).slice(0, 2).map((v) => ({ name: v.name, shows: s.shows(v) }));
      } else if (gap === "first_line") {
        out.videos = pool.filter((v) => v.line).sort((a, b) => b.times_normal - a.times_normal).slice(0, 3).map((v) => card(v, s.shows(v)));
        out.note = "Your numbers show no gap, so look at the idea and the words next.";
      } else {
        out.videos = pool.filter((v) => v.sound_note && !/^cannot tell/i.test(v.sound_note)).sort((a, b) => b.times_normal - a.times_normal).slice(0, 2).map((v) => card(v, "We have notes on its sound, but no measurements"));
        out.note = "Our library has no sound or movement numbers. Put 2 to 5 videos you admire in a reference pack to get them.";
      }
      return out;
    });
  }

  // The moment inside a shot when most of the picture moves. Not next to a cut.
  function busiest({ motion, cuts }) {
    let best = -1;
    (motion || []).forEach((n, i) => { if (i && n > (motion[best] ?? 0) && !cuts.some((t) => Math.abs(t * 10 - i) <= 2)) best = i; });
    return best < 0 ? [] : [round1(best / 10)];
  }

  // What nobody can read from these numbers, with a way to find out. An agent must not fill these in by itself.
  function unknowns(v, d, signals) {
    const long = R.shots(v).find((s) => s.longest), flagged = (signals?.flags || []).filter((f) => f.kind !== "mute").map((f) => f.at);
    const times = [...new Set([round1(long.from), ...flagged, ...(v.cuts.length ? [v.cuts[0]] : [])])].sort((a, b) => a - b).slice(0, 6);
    return [
      ...(signals ? [] : [{ topic: "Sound and movement", how: "Only the cuts are known. Check the video file under Check mine in ArchEnder to measure these too.", times: [] }]),
      { topic: "Where viewers leave", how: "This file does not know it. Open the retention graph in YouTube Studio after you post. Compare its drops with the times here.", times },
      { topic: "Motion blur and depth of field", how: "Pause on the busiest moment and look at it full size.", times: busiest(v) },
      { topic: "If a silence is planned", how: "Only the person who made the video knows. Ask them before you cut it.", times: (signals?.flags || []).filter((f) => f.kind === "dead").map((f) => f.at).slice(0, 6) },
      { topic: "The idea, the story and the captions", how: "Show it to somebody who has not seen it, and ask what they remember.", times: [] },
    ];
  }

  // video: { seconds, cuts, motion?, still?, sound? }. bench: a genre, a pack (see packs.js) or null.
  function plan(video, bench, library) {
    const pack = bench && typeof bench === "object" ? bench : null, genre = pack ? null : bench || null;
    const signals = globalThis.SIGNALS.report(video), d = genre || pack ? R.diagnose(video, bench, library) : null;
    const steps = fixes(video, d, signals, bench, library).map((f, i) => ({ priority: i + 1, ...f }));
    const keep = [
      ...(d ? ["hook", "pacing"].filter((k) => d[k].score >= FINE).map((k) => `${k === "hook" ? "The speed of your opening" : "How often you cut"}: ${d[k].score} out of 100, so it needs no more speed.`) : []),
      ...(signals?.sound?.hook && !signals.sound.quiet.length ? ["The sound has no dead air."] : []),
      ...(signals?.motion.length && !signals.still.length ? ["The picture never stays still for over 4 seconds."] : []),
    ];
    const do_first = steps.length ? `${steps[0].title}. ${steps[0].action}` : null;
    const summary = steps.length ? `${count(steps.length, "thing")} to look at, the first one first.` : signals ? "We measured no problem to fix. The numbers can't judge the idea or the story." : "The cuts show no gap. The sound and the movement were not measured.";
    return { rules: RULES, summary, do_first, fixes: steps, keep, research: research(steps, genre, pack, library), not_measured: unknowns(video, d, signals), loop: "Make the first change, save the video, measure it again, and compare the check of that step. Then do the next one.", about: ABOUT };
  }

  // The plan as Markdown lines. text: makes words from people and titles safe (export.js).
  const GENRE = { story: "Story", business: "Small business", explainer: "Explainer" };
  function lines(p, text = String) {
    if (!p) return [];
    const out = ["## What to research & fix next", "", text(p.summary), "", "### If you are an AI agent", "", ...p.rules.map((t) => `- ${text(t)}`), "", "### Fix", ""];
    if (!p.fixes.length) out.push("Nothing was measured to fix, so there is no first step, no time and no score here.");
    for (const f of p.fixes) out.push(`${f.priority}. **${text(f.title)}** (${f.kind === "problem" ? "measured problem" : "your choice"})`, `   - Measured: ${text(f.fact)}`, `   - Ask first: ${f.ask_first ? text(f.ask_first) : "nothing"}`, `   - Do: ${text(f.action)}`, ...(f.caution ? [`   - Keep in mind: ${text(f.caution)}`] : []), `   - Then check: ${text(f.check)}${f.score ? ` The ${f.score.name} score would go from ${f.score.now} to ${f.score.after}.` : " This step changes no score."}`);
    if (p.keep.length) out.push("", "### Keep", "", ...p.keep.map((t) => `- ${text(t)}`));
    out.push("", "### Research", "");
    for (const r of p.research) {
      out.push(`- **${text(r.topic)}**: ${text(r.look_for)}`, ...(r.note ? [`  - ${text(r.note)}`] : []),
        ...r.from_pack.map((v) => `  - From your pack: ${text(v.name)}. ${text(v.shows)}.`), ...r.videos.map((v) => `  - [${text(v.title)}](${v.link}) by ${text(v.creator)} (${GENRE[v.genre]}). ${text(v.shows)}.`),
        ...(r.niche ? [`  - ${text(r.niche.text)}`] : []), `  - Search for: ${text(r.search)}`);
    }
    out.push("", "### Not measured", "", ...p.not_measured.map((n) => `- **${text(n.topic)}**: ${text(n.how)}${n.times.length ? ` Look at ${list(n.times.map(clock))}.` : ""}`), "", text(p.loop), "", text(p.about), "");
    return out;
  }

  globalThis.NEXT = { plan, lines, clock };
})();
