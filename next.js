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
    "“Estimates” are rough. Say “about”, and do not call them a problem.",
    "Everything under “not measured” is unknown, also where viewers leave. Say so, and do not guess it.",
    "Do not promise views, viewers or retention. A “choice” only makes the video faster.",
  ];
  // The last rules are different when the person gave a retention graph.
  const RULES_VIEWERS = [
    ...RULES.slice(0, 5),
    "The viewer drops come from the person's own retention data. They show when viewers leave, not why. Something right before a drop is a hint: say “right before”, never “because”.",
    "Everything under “not measured” is unknown. Say so, and do not guess it.",
    "Do not promise views, viewers or retention, also not that a step makes a drop smaller.",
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
  function fixes(v, d, signals, bench, library, hook) {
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

    const jumps = of("light");
    if (jumps.length) add("lighting_whiplash", "problem", "Keep the light the same from shot to shot", `Bright and dark take turns from shot to shot at ${at(jumps)}. ${v.light.map((r) => `How light those ${r.levels.length} shots are, from 0 to 100: ${r.levels.join(", ")}.`).join(" ")}`,
      "Choose one light for each place and time in the story, and give all its shots that light.", "No light that jumps back and forth is flagged.", { moments: jumps.map(span), ask_first: "Does every jump go to another place or time in the story?", caution: "Different light is no new camera view. Do not change the light just to make shots look different." });

    const covered = of("covered"), zones = covered.length ? globalThis.SAFE.check(v.safe) : null;
    if (zones) {
      const S = globalThis.SAFE, apps = Object.values(zones.apps), hit = apps.filter((a) => a.share), under = [...new Set(zones.moments.flatMap((m) => m.under))];
      add("covered_text", "problem", "Move the text out from under the app", `Text sits where the app puts its own things at ${at(covered)}. Share of the time with text, by our estimate: ${list(apps.map((a) => `${a.name} ${a.share}%`))}. That text sits between ${zones.highest}% and ${zones.lowest}% of the height, counted from the top.`,
        globalThis.SIGNALS.move(under), `No covered text is flagged. In ArchEnder, switch the ${hit[0].name} zones on over the video to see it.`, { moments: covered.map(span), ask_first: `Will you post this on ${hit.length > 1 ? `${hit.slice(0, -1).map((a) => a.name).join(", ")} or ${hit.at(-1).name}` : hit[0].name}?`,
          caution: `No app says how much of a normal post it covers. We left ${Math.round(S.FREE.top)}% free at the top, ${Math.round(100 - S.FREE.bottom)}% at the bottom and ${Math.round(100 - S.FREE.right)}% at the right. Check it once on your own phone.` });
    }
    const same = of("framing");
    if (same.length) {
      const change = same.flatMap((f) => globalThis.FRAMING.starts({ from: f.at, to: f.to }, v.cuts)), tall = Boolean(v.safe), longest = Math.max(...globalThis.FRAMING.rows(v).look.map((r) => r.shots)), named = change.slice(0, MOMENTS);
      add("same_framing", "choice", same.length === 1 ? `Change the framing in a row of ${longest} shots` : `Change the framing in ${count(same.length, "row")} of shots`,
        `${same.length === 1 ? `${longest} shots in a row keep almost the same camera view, from ${clock(same[0].at)} to ${clock(same[0].to)}.` : `The camera view stays almost the same for 3 or more shots in a row at ${at(same)}. The longest row is ${longest} shots.`} This is an estimate.${tall ? " The shots are long and almost nothing moves in them." : ""}`,
        tall ? "Show something new in this part: another moment, place or thing. Keep the main thing in the middle." : `Give the ${change.length === 1 ? "shot that starts" : "shots that start"} at ${list(named.map(clock))}${change.length > named.length ? `, and every third shot after that,` : ""} another view: closer, wider or from another angle.`, "No row of 3 or more shots with the same framing is flagged.",
        { moments: same.map(span), ask_first: "Is the same view on purpose, such as in a tutorial or for a person who talks to the camera?", caution: "Sliding the crop left or right is no new view. Two famous creators in our library repeat a framing like this too. We did not test whether more variety gets more views." });
    }
    if (hook?.tips.length) add("first_line", "choice", hook.tips.length === 1 ? hook.tips[0].title : "Rewrite the first line", hook.facts.join(" "), hook.tips.map((t) => (hook.tips.length === 1 ? t.text : `${t.title}: ${t.text}`)).join(" "), "Read the new line out loud. A friend should want to know what comes next.",
      { moments: hook.ends === null ? [] : [{ from: Math.min(hook.starts, v.seconds), to: Math.min(hook.ends, v.seconds) }], caution: "This is ordinary writing advice from a list of words. We did not test whether it gets more views." });

    const pause = of("pause");
    if (pause.length) add("talking_pause", "choice", pause.length === 1 ? "Look at the pause in the talking" : `Look at ${count(pause.length, "pause")} in the talking`,
      `Nobody talks at ${at(pause)}. The longest pause is ${sec(Math.max(...pause.map((f) => f.to - f.at)))}.${v.opening.times === "line" ? " Your transcript has times for lines, so these times are an estimate." : ""}`,
      "Watch it. If nothing happens in the picture, cut the pause shorter.", "Only the pauses you want are still flagged.",
      { moments: pause.map(span), ask_first: "Does the picture tell something in this pause?", caution: "A pause can be good storytelling. We did not test whether shorter pauses get more views." });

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
    // Sound and movement outside the range of a pack. Next to a genre these stay research: only 5 breakouts of each kind were measured.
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

  // Puts the viewer drops beside the steps. A step about something right before a drop comes first, the biggest drop on top.
  // A drop that no step is about gets a step of its own.
  function withDrops(steps, viewers) {
    if (!viewers) return steps;
    const V = globalThis.RETENTION, out = steps.map((s) => ({ ...s, drops: [] })), short = ({ from, to, before, after, lost }) => ({ from, to, before, after, lost });
    for (const d of viewers.drops.filter((x) => !x.ending)) {
      // The step has to be about the same moment: a gap at 0:07 says nothing about a drop at 0:30.
      const about = (s, c) => s.gap === c.gap && (s.gap === "hook_pacing" || !s.moments.length || s.moments.some((m) => m.from < c.to + 0.05 && m.to > c.from - 0.05));
      const linked = out.filter((s) => d.causes.some((c) => about(s, c)));
      for (const s of linked) {
        const c = d.causes.find((x) => about(s, x));
        s.drops.push(short(d));
        s.fact += ` ${V.fall(d)} ${s.fact.includes(c.text) ? "The same is right before or during it." : `Right before or during it: ${c.text}`}`;
      }
      if (linked.length) continue;
      const c = d.causes[0], shot = c && ["slow_first_cut", "long_shot"].includes(c.kind), from = Math.max(0, round1(d.from - 2));
      // In the first shot the new picture has to come before the drop. In a long shot it goes where the shot gets long.
      const near = shot ? round1(c.kind === "slow_first_cut" ? Math.max(SHORTEST, Math.min(OPENING, c.to / 2, d.from || OPENING)) : Math.min((c.from + c.to) / 2, Math.max(c.from + SHORTEST, d.from))) : null;
      out.push({ gap: shot ? c.gap : "drop", kind: "problem", title: `Look at the drop at ${clock(d.from)}`, fact: V.explain(d),
        action: shot ? `Watch from ${clock(from)} to ${clock(d.to)}. Then try a new picture near ${clock(near)}: a cut, a closer view or new text on the screen.` : `Watch from ${clock(from)} to ${clock(d.to)}. Write down what is said and shown when people leave, and make that part shorter or clearer.`,
        check: "You can say what happens on the screen at the drop. Only new viewers can show if it gets smaller.", moments: [span(d)], ask_first: null, caution: null, score: null, drops: [short(d)] });
    }
    const most = (s) => Math.max(0, ...s.drops.map((d) => d.lost));
    return out.map((s, i) => [s, i]).sort(([a, i], [b, j]) => most(b) - most(a) || i - j).map(([s]) => s);
  }

  // What to look for, for each gap. value: the measured number of a library video, and first: 1 when the smallest comes first, -1 when the biggest does.
  // row: the same number in signals.js, for sound and movement. key and label: the same number in features() of measure.js, for cuts. most: what the kind of video with the best middle does.
  const signal = (v, key) => globalThis.SIGNALS.rows(v).find((r) => r.key === key);
  const heard = (v, key) => signal(v, key).show;
  const STUDY = {
    hook_pacing: { key: "first_change", label: "First cut", value: (v) => v.now.first_change, first: 1, then: (a, b) => b.now.opening_cuts - a.now.opening_cuts, most: "have their first cut soonest", look: "What is on the first picture, what the first cut shows, and which word it lands on.", search: "short video hook first 3 seconds editing",
      shows: (v) => `${v.cuts.length ? `First cut at ${sec(v.now.first_change)}` : "No cuts"}, ${cutsIn(v.now.opening_cuts)} in the first 3 seconds` },
    pacing: { key: "gap", label: "Time between new shots", value: (v) => v.now.gap, first: 1, most: "change the picture most often", look: "What makes each new shot worth cutting to, and where they let a shot stay.", search: "short video pacing when to cut",
      shows: (v) => `New shot every ${sec(v.now.gap)}, longest shot ${sec(v.now.longest_still)}` },
    still_picture: { row: "movement", first: -1, most: "have the most movement in the picture", look: "What moves or changes while somebody talks: zooms, captions, hands, things on screen.", search: "keep a talking shot moving zoom captions",
      shows: (v) => `Movement ${heard(v, "movement")} of the picture, longest shot ${sec(v.now.longest_still)}` },
    silence: { row: "dead_share", first: 1, most: "have the least dead air", look: "What you hear between two sentences: music, room sound, or nothing on purpose.", search: "room tone J cut L cut dialogue editing",
      shows: (v) => `Dead air ${heard(v, "dead_share")} of the video (${heard(v, "dead_air")}), loudness ${heard(v, "loudness")}` },
    opening_sound: { row: "sound_jump", first: -1, most: "have the biggest sound jump in the opening", look: "The first sound, how soon it comes, and what gets louder in the first 3 seconds.", search: "sound design first seconds short video",
      shows: (v) => `Biggest sound jump ${heard(v, "sound_jump")} at ${sec(v.sound.hook.at)}, first sound at ${sec(v.sound.hook.start)}` },
    loudness: { row: "loudness", first: -1, most: "are the loudest", look: "How loud the voice is next to the music.", search: "loudness LUFS short video", shows: (v) => `Loudness ${heard(v, "loudness")}` },
    movement: { row: "movement", first: -1, most: "have the most movement in the picture", look: "How the camera, the people and the captions move inside one shot.", search: "camera movement slow zoom short video",
      shows: (v) => `Movement ${heard(v, "movement")} of the picture` },
    covered_text: { row: "covered", first: 1, most: "keep their text clear", look: "How high the captions sit, and what is still readable under the buttons in the app itself.", search: "safe zone captions Reels TikTok Shorts",
      shows: (v) => `Text under app buttons ${heard(v, "covered")}` },
    same_framing: { row: "framing", first: 1, most: "change the framing most often", look: "How the size and the angle change at a cut: wide, close, from above, from the side.", search: "shot variety wide medium close up editing", none: "We did not measure the framing of the library videos, because we no longer have the files. Look at a few Shorts you like and write down the view of each shot.",
      shows: (v) => `The same framing after ${heard(v, "framing")}` },
    lighting_whiplash: { look: "How the light tells you where and when a shot is, and how long it stays the same.", search: "lighting continuity between shots", label: "The light", value: () => null, none: "We did not measure the light of the library videos. Look at a few Shorts you like and write down when the light changes.", shows: () => "" },
    talking_pause: { key: "pause", label: "Longest pause between two words, from YouTube's captions", value: (v) => v.pause ?? null, mine: (v) => globalThis.HOOK.stops(v.opening, v.seconds)?.longest, first: 1, most: "have the shortest pauses", look: "What you see while nobody talks: a face, a move, a new picture, or nothing.", search: "cut pauses talking video jump cut",
      shows: (v) => `Longest pause ${sec(v.pause)}${v.pause_at === undefined || v.pause_at === null ? "" : ` at ${clock(v.pause_at)}`}` },
    first_line: { look: "The first line, and what question it leaves open.", search: "short video first line hook writing",
      shows: (v) => (v.line ? `First line: “${v.line.length > 110 ? `${v.line.slice(0, v.line.slice(0, 110).lastIndexOf(" "))}…` : v.line}”` : "") },
  };
  const WORDS = { hook_pacing: "the first cut", pacing: "how often the picture changes", still_picture: "long still shots", silence: "silent gaps", opening_sound: "the sound of the opening", loudness: "loudness", movement: "movement inside a shot", first_line: "the first line", talking_pause: "pauses in the talking", covered_text: "where the captions sit", same_framing: "how the view changes at a cut", lighting_whiplash: "the light from shot to shot" };
  const isHit = (v) => v.type === "breakout", isOther = (v) => v.type === "normal" || v.type === "flop";
  const card = (v, shows) => ({ id: v.id, title: v.title, creator: v.creator, type: v.type, genre: v.genre, times_normal: v.times_normal, link: `https://www.youtube.com/shorts/${v.id}`, shows });

  // What the library measured for one number, next to yours. Counted, with the chance that the difference is luck.
  function counted(s, v, signals, genre, library) {
    const all = Object.keys(E.GENRES).filter((g) => !genre || g === genre).flatMap((g) => C.measured(g, library));
    const of = (is) => all.filter(is).map(s.value).filter((n) => n !== null).sort((a, b) => a - b), hits = of(isHit), others = of(isOther);
    if (!hits.length || !others.length) return "";
    const stop = s.mine?.(v), mine = s.mine ? stop && { value: 0, show: sec(stop.to - stop.from) } : s.row ? signals?.rows.find((r) => r.key === s.row) : { value: 0, show: s.key === "first_change" && !v.cuts.length ? "no cuts" : sec(M.features(v)[s.key]) };
    const own = mine && mine.value !== null ? ` Yours: ${mine.show}.` : "", luck = genre ? library.measured[s.row ? "signals" : "stats"]?.[genre]?.[s.row || s.key]?.luck : null;
    const name = genre ? `breakout ${E.GENRES[genre].name}` : "breakouts of all kinds";
    return `${s.label}. Our ${hits.length} ${name}: middle ${s.format(C.middle(hits))}, from ${s.format(hits[0])} to ${s.format(hits.at(-1))}. The ${others.length} normal videos and flops: middle ${s.format(C.middle(others))}.${C.middle(hits) === C.middle(others) ? " So the two groups do not differ." : typeof luck === "number" ? (luck < E.LINE ? ` The difference between these two groups is a weak hint, no proof: we made ${library.measured.tests} comparisons like it, and one or two come out this big by luck.` : " The difference between these two groups can easily be luck.") : ""}${own}`;
  }

  function research(v, steps, genre, pack, library, signals) {
    const gaps = [...new Set(steps.map((s) => s.gap))].filter((g) => g !== "sound" && g !== "drop").slice(0, 4); // a missing sound track needs an export, no study
    if (!gaps.length) gaps.push("first_line");
    const kinds = Object.keys(E.GENRES).map((g) => ({ genre: g, hits: C.measured(g, library).filter(isHit) })).filter((k) => k.hits.length);
    const pool = genre ? kinds.find((k) => k.genre === genre)?.hits || [] : kinds.flatMap((k) => k.hits);
    return gaps.map((gap) => {
      const s = STUDY[gap], out = { gap, topic: WORDS[gap], look_for: s.look, numbers: "", videos: [], niche: null, from_pack: [], search: s.search, note: "" };
      if (gap === "first_line") {
        out.videos = pool.filter((v) => v.line).sort((a, b) => b.times_normal - a.times_normal).slice(0, 3).map((v) => card(v, s.shows(v)));
        out.note = steps.some((s) => s.gap === "drop") ? "Nothing we measured fits the drop, so look at the idea and the words next." : steps.some((s) => s.gap === "first_line") ? "These are first lines of real breakouts. Read how much they leave out." : "Your numbers show no gap, so look at the idea and the words next.";
        return out;
      }
      const value = s.row ? (v) => signal(v, s.row).value : s.value, format = s.row ? globalThis.SIGNALS.about(s.row).format : sec;
      const known = (list) => list.filter((v) => value(v) !== null), best = (a, b) => s.first * (value(a) - value(b)) || (s.then ? s.then(a, b) : (b.times_normal ?? 0) - (a.times_normal ?? 0));
      out.numbers = counted({ ...s, value, format, label: s.label || globalThis.SIGNALS.about(s.row).label }, v, signals, genre, library);
      const picks = known(pool).sort(best).slice(0, 3), middles = kinds.map((k) => ({ genre: k.genre, hits: known(k.hits) })).filter((k) => k.hits.length)
        .map((k) => ({ ...k, value: C.middle(k.hits.map(value)) })).sort((a, b) => s.first * (a.value - b.value)), [top] = middles;
      if (top && middles.length > 1 && middles[1].value !== top.value) out.niche = { genre: top.genre, name: E.GENRES[top.genre].name, value: top.value, text: `Of our ${middles.length} kinds, breakout ${E.GENRES[top.genre].name} ${s.most} (middle of ${top.hits.length}: ${format(top.value)}).${top.genre === genre ? "" : " Borrow from them."}` };
      const other = out.niche && genre && top.genre !== genre ? [...top.hits].sort(best)[0] : null;
      out.videos = (other ? [...picks.slice(0, 2), other] : picks).map((v) => card(v, s.shows(v)));
      if (!picks.length && s.none) out.note = s.none;
      if (pack) out.from_pack = known(pack.videos.map((v) => ({ ...v, now: M.features(v) }))).sort(best).slice(0, 2).map((v) => ({ name: v.name, shows: s.shows(v) }));
      return out;
    });
  }

  // How soft the picture is, next to all the library videos. An estimate, so it never becomes a step.
  const BLUR = [["soft_back", "Soft background", (n) => `About ${n}% of the still parts of your picture have soft outlines.`], ["smear", "Motion blur", (n) => `About ${n}% of the moving parts of your picture have streaks.`]];
  function estimates(signals, library) {
    if (!signals?.focus) return [];
    const all = Object.keys(E.GENRES).flatMap((g) => C.measured(g, library));
    return BLUR.flatMap(([key, topic, say]) => {
      const { value } = signals.rows.find((r) => r.key === key), theirs = all.map((v) => signal(v, key).value).filter((n) => n !== null);
      return value === null ? [] : [{ topic, value, text: `${say(value)}${theirs.length ? ` That is more than in ${theirs.filter((n) => n < value).length} of the ${theirs.length} library videos we could judge. Their middle is ${Math.round(C.middle(theirs))}%.` : ""}` }];
    });
  }

  // The moment inside a shot when most of the picture moves. Not next to a cut.
  function busiest({ motion, cuts }) {
    let best = -1;
    (motion || []).forEach((n, i) => { if (i && n > (motion[best] ?? 0) && !cuts.some((t) => Math.abs(t * 10 - i) <= 2)) best = i; });
    return best < 0 ? [] : [round1(best / 10)];
  }

  // What nobody can read from these numbers, with a way to find out. An agent must not fill these in by itself.
  function unknowns(v, d, signals, viewers) {
    const long = R.shots(v).find((s) => s.longest), flagged = (signals?.flags || []).filter((f) => f.kind !== "mute").map((f) => f.at);
    const times = [...new Set([round1(long.from), ...flagged, ...(v.cuts.length ? [v.cuts[0]] : [])])].sort((a, b) => a - b).slice(0, 6);
    return [
      ...(signals ? [] : [{ topic: "Sound and movement", how: "Only the cuts are known. Check the video file under Check mine in ArchEnder to measure these too.", times: [] }]),
      viewers ? { topic: "Why viewers leave", how: `Your retention numbers show when they leave, not why.${viewers.known_until < v.seconds - 1 ? ` After ${clock(viewers.known_until)} you gave no numbers.` : ""} Watch the seconds before each drop, and ask somebody who has not seen the video.`, times: viewers.drops.map((x) => x.from).sort((a, b) => a - b).slice(0, 6) }
        : { topic: "Where viewers leave", how: "This file does not know it. Open the retention graph in YouTube Studio after you post. Compare its drops with the times here.", times },
      signals?.focus && signals.rows.some((r) => ["soft_back", "smear"].includes(r.key) && r.value !== null)
        ? { topic: "If the blur looks good", how: "The numbers only estimate how much blur there is. Pause on the busiest moment and look at it full size.", times: busiest(v) }
        : { topic: "Motion blur and depth of field", how: `${signals?.focus === null ? "This video is too small to judge it. " : signals?.focus ? "There is too little to judge in this video. " : ""}Pause on the busiest moment and look at it full size.`, times: busiest(v) },
      { topic: "If a silence is planned", how: "Only the person who made the video knows. Ask them before you cut it.", times: (signals?.flags || []).filter((f) => f.kind === "dead").map((f) => f.at).slice(0, 6) },
      ...(v.safe?.length ? [] : [{ topic: "Text under the app's buttons", how: `${v.safe === null ? "This video is not 9:16, so the zones do not fit it. " : v.safe ? "We found no captions or titles in this video. " : ""}Look at the video in the app before you post it. The buttons cover the right side and the bottom.`, times: [] }]),
      { topic: "The idea, the story and the captions", how: "Show it to somebody who has not seen it, and ask what they remember.", times: [] },
    ];
  }

  const clear = (v) => { const c = globalThis.SAFE.check(v.safe); return c && !c.moments.length; };
  // video: { seconds, cuts, motion?, still?, sound?, retention?, safe?, opening? }. opening: from HOOK.read. retention: from RETENTION.parse. bench: a genre, a pack (see packs.js) or null.
  function plan(video, bench, library) {
    const pack = bench && typeof bench === "object" ? bench : null, genre = pack ? null : bench || null;
    const signals = globalThis.SIGNALS.report(video), d = genre || pack ? R.diagnose(video, bench, library) : null;
    const hook = video.opening ? globalThis.HOOK.report(video.opening, library) : null;
    const viewers = video.retention ? globalThis.RETENTION.report(video, signals?.flags || [], video.retention) : null;
    const steps = withDrops(fixes(video, d, signals, bench, library, hook), viewers).map((f, i) => ({ priority: i + 1, ...f }));
    const steady = globalThis.FRAMING?.rows(video)?.steady.length;
    const keep = [
      ...(d ? ["hook", "pacing"].filter((k) => d[k].score >= FINE).map((k) => `${k === "hook" ? "The speed of your opening" : "How often you cut"}: ${d[k].score} out of 100, so it needs no more speed.`) : []),
      ...(signals?.sound?.hook && !signals.sound.quiet.length ? ["The sound has no dead air."] : []),
      ...(globalThis.HOOK.stops(video.opening, video.seconds)?.long.length === 0 ? [`The talking never stops for ${globalThis.HOOK.LONG} seconds or more.`] : []),
      ...(clear(video) ? ["The text stays clear of the buttons of TikTok, Reels and Shorts, by our estimate."] : []),
      ...(signals?.motion.length && !signals.still.length ? ["The picture never stays still for over 4 seconds."] : []),
      ...(video.framing && video.cuts.length > 1 && !video.framing.runs.length ? ["We found no 3 shots in a row with the same framing."] : []),
      ...(steady ? [`${count(steady, "row")} of shots ${steady === 1 ? "keeps" : "keep"} one steady view. In a lively 9:16 video that is easy to follow, so it needs no change. Do not slide the crop to break it up.`] : []),
      ...(video.light && video.cuts.length > 2 && !video.light.length ? ["The light does not jump back and forth between the shots."] : []),
    ];
    const do_first = steps.length ? `${steps[0].title}. ${steps[0].action}` : null;
    const summary = steps.length ? `${count(steps.length, "thing")} to look at, the first one first.` : signals ? "We measured no problem to fix. The numbers can't judge the idea or the story." : "The cuts show no gap. The sound and the movement were not measured.";
    const sharp = viewers && (viewers.drops.length ? `Your viewers drop sharply ${viewers.drops.length === 1 ? "once" : `${viewers.drops.length + viewers.more_drops} times`}. ` : "Your retention numbers show no sharp drop. ");
    return { rules: viewers ? RULES_VIEWERS : RULES, summary: `${sharp || ""}${summary}`, do_first, fixes: steps, keep, estimates: estimates(signals, library), ...(hook && { opening_line: hook }), ...(globalThis.SAFE.check(video.safe) && { safe_zones: { ...globalThis.SAFE.check(video.safe), about: globalThis.SAFE.NOTE } }), ...(viewers && { retention: { ...viewers, drops: viewers.drops.map((x) => ({ ...x, text: globalThis.RETENTION.explain(x) })) } }), research: research(video, steps, genre, pack, library, signals), not_measured: unknowns(video, d, signals, viewers), loop: "Make the first change, save the video, measure it again, and compare the check of that step. Then do the next one.", about: ABOUT };
  }

  // The plan as Markdown lines. text: makes words from people and titles safe (export.js).
  // Agents read this file worse than JSON when a time, a score or a name was hidden in a sentence. So every fact has its own line, with the same labels in every step, also when the answer is "none".
  const GENRE = { story: "Story", business: "Small business", explainer: "Explainer" };
  const when = (moments) => (!moments.length ? "none" : moments.map((m) => (m.to > m.from ? `${round1(m.from)} s to ${round1(m.to)} s` : `${round1(m.from)} s`)).join("; "));
  const fell = (d) => `${round1(d.from)} s to ${round1(d.to)} s, from ${d.before}% to ${d.after}%`;
  function lines(p, text = String) {
    if (!p) return [];
    const n = p.fixes.length, field = (name, value) => `- ${name}: ${value}`;
    const out = ["## What to research & fix next", "", text(p.summary), "", "### If you are an AI agent", "", ...p.rules.map((t) => `- ${text(t)}`), ""];
    out.push(n ? `### Fix list: ${count(n, "step")}, in this order` : "### Fix list: 0 steps", "");
    if (!n) out.push("Nothing was measured to fix, so there is no first step, no time and no score here.", "");
    for (const f of p.fixes) out.push(`#### Step ${f.priority} of ${n}: ${text(f.title)}`, "",
      field("Kind", f.kind === "problem" ? "measured problem" : "your choice"), field("Start times", f.moments.length ? f.moments.map((m) => `${round1(m.from)} s`).join(", ") : "none"),
      ...(f.moments.some((m) => m.to > m.from) ? [field("From and to", when(f.moments))] : []), field("Measured", text(f.fact)), ...(f.drops ? [field("Viewer drop", f.drops.length ? f.drops.map(fell).join("; ") : "none near this")] : []), field("Ask the person first", f.ask_first ? text(f.ask_first) : "nothing"), field("Do", text(f.action)),
      ...(f.caution ? [field("Keep in mind", text(f.caution))] : []), field("Check after", text(f.check)), field("Score after this step", f.score ? `${f.score.name} score ${f.score.after} (now ${f.score.now})` : "none, this step changes no score"), "");
    if (p.retention) {
      const r = p.retention;
      out.push(`### Viewer drops: ${r.drops.length}, the biggest first`, "", ...(r.drops.length ? [] : ["The retention numbers show no sharp drop.", ""]));
      r.drops.forEach((d, i) => out.push(`#### Drop ${i + 1} of ${r.drops.length}: ${fell(d)}`, "", field("Points lost", d.lost), field("Right before or during it", d.causes.length ? text(d.causes.map((c) => c.text).join(" ")) : "nothing that we measured"),
        ...(d.causes.length ? [field("Other moments that would match too", `${d.by_chance}% of the video, so this is a hint and no proof`)] : []), ...(d.wide ? [field("Exact time", "unknown, somewhere between these two times")] : []), ...(d.ending ? [field("Note", "this is the end of the video, where people leave anyway")] : []), ""));
      if (r.more_drops) out.push(`${count(r.more_drops, "smaller drop")} not listed.`, "");
      out.push(...(r.assumed_start ? ["The numbers started later than 0:00, so we took 100% as the start."] : []), text(r.about), "");
    }
    if (p.keep.length) out.push("### Keep", "", ...p.keep.map((t) => `- ${text(t)}`), "");
    if (p.estimates?.length) out.push("### Estimates", "", ...p.estimates.map((e) => field(text(e.topic), text(e.text))), "");
    if (p.opening_line) {
      const o = p.opening_line;
      out.push("### Opening line", "", field("Line", text(o.line)), field("Words", o.words), field("Spoken from and to", o.ends === null ? `unknown, about ${o.estimated_seconds} s at a normal speed` : `${round1(o.starts)} s to ${round1(o.ends)} s${o.times === "line" ? " (estimate)" : ""}`),
        field("Words in the first 3 seconds", o.words_in_opening ?? "unknown"), field("Speaking speed in the first 3 seconds", o.pace ? `${o.pace.words_per_second} words a second, ${o.pace.words_per_minute} a minute` : "unknown"),
        field("Leaves something open", o.opens ? `yes, it ${text(o.opens.why)}: “${text(o.opens.words)}”${o.opens.at === null ? "" : ` at ${round1(o.opens.at)} s`}` : "no question or hint found by our word list"),
        ...(o.tips.length ? o.tips.map((t) => field(`Tip, ${t.title[0].toLowerCase()}${t.title.slice(1)}`, text(t.text))) : [field("Tip", "none")]), "", text(o.about), "");
    }
    if (p.safe_zones) {
      const z = p.safe_zones, apps = Object.values(z.apps);
      out.push("### Text and the buttons of the app", "", "| App | Text covered in a normal post (estimate) | Text outside the app's own zone for paid ads |", "| --- | --- | --- |", ...apps.map((a) => `| ${a.name} | ${a.share}% of the time with text | ${a.share_as_ad}% |`), "",
        ...z.moments.map((m) => field(`${round1(m.from)} s to ${round1(m.to)} s`, `${list(m.apps.map((id) => z.apps[id].name))}, under: ${m.under.join(", ").toLowerCase()}`)), ...(z.moments.length ? [""] : []), text(z.about), "");
    }
    out.push(`### Research list: ${count(p.research.length, "topic")}`, "");
    p.research.forEach((r, i) => {
      const videos = [...r.from_pack.map((v) => ({ creator: "your pack", title: text(v.name), shows: v.shows })), ...r.videos.map((v) => ({ creator: text(v.creator), genre: GENRE[v.genre], title: `[${text(v.title)}](${v.link})`, shows: v.shows }))];
      out.push(`#### Topic ${i + 1} of ${p.research.length}: ${text(r.topic)}`, "", field("Look for", text(r.look_for)), ...(r.numbers ? [field("Our measurements", text(r.numbers))] : []), ...(r.note ? [field("Note", text(r.note))] : []),
        ...videos.flatMap((v, k) => [field(`Video ${k + 1}`, v.title), `  - Creator: ${v.creator}`, ...(v.genre ? [`  - Kind of video: ${v.genre}`] : []), `  - Shows: ${text(v.shows)}`]), ...(r.niche ? [field("Which kind does this most", text(r.niche.text))] : []), field("Search for", text(r.search)), "");
    });
    out.push("### Not measured", "", ...p.not_measured.map((x) => `- **${text(x.topic)}**: ${text(x.how)}${x.times.length ? ` Look at ${list(x.times.map(clock))}.` : ""}`), "", text(p.loop), "", text(p.about), "");
    return out;
  }

  globalThis.NEXT = { plan, lines, clock };
})();
