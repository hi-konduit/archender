// Turns a question into a short answer. No AI writes the answer: every number comes from the library.
// "proven" = counted from the videos, so anyone can check it. "guess" = what the numbers may mean.
(() => {
  const GENRES = {
    story: { name: "story videos", words: /\b(stor(y|ies)|roblox|in this (town|world)|tales?|fiction|drama|narrat\w*)\b/ },
    business: { name: "small business videos", words: /\b(business(es)?|shops?|stores?|sell(ing|s)?|products?|orders?|pack(ing|age)?|brands?|slime|cand(y|ies)|soap|stickers?|handmade|etsy|small biz)\b/ },
    explainer: { name: "explainers", words: /\b(explain\w*|educat\w*|science|teach\w*|facts?|histor\w*|learn\w*|finance|documentar\w*)\b/ },
  };
  const TOPICS = [
    ["opening", /\b(hooks?|open(s|ing|ings|er)?|start(s|ing)?|first (line|second|sentence|words?|few seconds)|intros?|begin\w*)\b/, ["line_words", "question", "first_change"]],
    ["ending", /\b(end(s|ing|ings)?|last (line|second)|outros?|call to action|cta|subscribe|follow)\b/, ["ask"]],
    ["captions", /\b(captions?|subtitles?|on[- ]screen text|text on screen|fonts?)\b/, ["captions"]],
    ["sound", /\b(sound\w*|music|songs?|audio|sfx|voice\w*|talk\w*|speak\w*|speech|paus\w+)\b/, ["music", "speed", "pause"]],
    ["length", /\b(how long|length|duration|long should|longer|shorter|too long|too short|minutes?)\b/, ["length"]],
    ["editing", /\b(edit\w*|spac(e|ed|ing)|pac(e|ed|ing)|cuts?|cutting|scenes?|shots?|transitions?|fast|slow|speed|rhythm|visuals?|clips?|timing)\b/, ["gap", "longest_still", "captions", "speed"]],
    ["why", /\b(why|popular\w*|viral\w*|blow\w* up|blew up|break ?outs?|hits?|flop\w*|fail\w*|views?|success\w*|work(s|ed)?|algorithm|secret|difference|better)\b/, []],
  ];
  // Nobody looked at these. A fact about cuts or length would only look like an answer.
  const UNSEEN = /#\w|\b(?:hash ?tags?|thumbnails?|descriptions?|(?:post|upload|publish)(?:ing)? (?:time|schedule)|(?:when|what (?:time|day)|how often|how many times|best (?:time|day))\b.*\b(?:post|upload|publish)(?:ing)?)\b/i;
  const sec = (value, n = Math.round(value * 10) / 10) => `${n} second${n === 1 ? "" : "s"}`;
  // say: the counted fact. hint: what a real difference may mean, for more (up) or less (down).
  const FEATURES = {
    length: { label: "length", show: sec, say: (g, h, o) => `Breakout ${g} are usually ${sec(h)} long. The others are ${sec(o)}.`, up: "running longer", down: "keeping it shorter" },
    gap: { label: "spacing between changes", show: sec, say: (g, h, o) => `Breakout ${g} show something new about every ${sec(h)}. The others do it every ${sec(o)}.`, up: "giving each shot more time", down: "changing the picture faster" },
    first_change: { label: "first change", show: sec, say: (g, h, o) => `The picture first changes at ${sec(h)} in breakout ${g}, and at ${sec(o)} in the others.`, up: "holding the first shot", down: "changing the first shot sooner" },
    longest_still: { label: "longest wait", show: sec, say: (g, h, o) => `The longest wait with nothing new is usually ${sec(h)} in breakout ${g}, and ${sec(o)} in the others.`, up: "staying on one good shot", down: "never leaving a shot up for long" },
    speed: { label: "talking speed", show: (n) => `${n} words a minute`, say: (g, h, o) => `People talk at about ${h} words a minute in breakout ${g}, and ${o} in the others.`, up: "talking faster", down: "talking slower" },
    pause: { label: "longest pause", show: sec, say: (g, h, o) => `The longest gap between two words is about ${sec(h)} in breakout ${g}, and ${sec(o)} in the others.`, up: "leaving a longer pause", down: "leaving no pauses" },
    line_words: { label: "words in the first line", show: (n) => `${n} words`, say: (g, h, o) => `The first line is about ${h} words long in breakout ${g}, and ${o} in the others.`, up: "a longer first line", down: "a shorter first line" },
    question: { label: "opens with a question", rate: true, say: (g, h, o) => `${h} breakout ${g} open with a question. For the others it is ${o}.`, up: "opening with a question", down: "opening with a statement" },
    captions: { label: "captions for the spoken words", rate: true, say: (g, h, o) => `${h} breakout ${g} caption the spoken words all the way through. For the others it is ${o}.`, up: "captioning every word", down: "leaving the words off the screen" },
    music: { label: "background music", rate: true, say: (g, h, o) => `${h} breakout ${g} have background music. For the others it is ${o}. Gemini heard this, and nobody has checked it.`, up: "adding music", down: "using real sound and no music" },
    ask: { label: "ends by asking for something", rate: true, say: (g, h, o) => `${h} breakout ${g} end by asking for something, like a follow or a comment. For the others it is ${o}.`, up: "asking for a follow at the end", down: "ending on the story and not on a request" },
  };
  const LINE = 0.05; // a difference this rare by luck counts as a hint, never as proof
  const inHundred = (p) => (p < 0.01 ? "fewer than 1 time in 100" : `about ${Math.round(p * 100)} times in 100`);
  const small = (text) => text.toLowerCase().normalize("NFKD").replace(/[’]/g, "'").replace(/[^a-z0-9' -]/g, " ").replace(/\s+/g, " ").trim();

  function understand(question, library) {
    const q = small(question);
    const id = question.match(/(?:v=|shorts\/|youtu\.be\/)([\w-]{11})/)?.[1];
    if (id) return { video: library.videos.find((v) => v.id === id), link: true };
    const named = library.videos.find((v) => {
      const title = small(v.title.replace(/#\S+/g, ""));
      return title.length > 12 && q.includes(title);
    });
    if (named) return { video: named };
    const genres = Object.keys(GENRES).filter((g) => GENRES[g].words.test(q));
    let topics = TOPICS.filter(([, words]) => words.test(q)).map(([name]) => name);
    const creator = library.videos.find((v) => small(v.creator).length > 3 && q.includes(small(v.creator)))?.creator;
    if (topics.length > 1) topics = topics.filter((t) => t !== "why"); // "why do fast cuts work" is about cuts
    return { genres, topic: topics[0], creator };
  }

  function fact(feature, stat, name) {
    const f = FEATURES[feature];
    if (f.rate) return f.say(name, `${Math.round(stat.hits * stat.n_hits)} of ${stat.n_hits}`, `${Math.round(stat.others * stat.n_others)} of ${stat.n_others}`);
    if (stat.hits === stat.others) return `The ${f.label} is the same in breakout ${name} and the others: ${f.show(stat.hits)}.`;
    return f.say(name, stat.hits, stat.others);
  }

  function guess(feature, stat, name) {
    const f = FEATURES[feature];
    if (stat.luck < LINE) {
      const better = stat.hits > stat.others ? f.up : f.down;
      return `In ${name}, ${better} may help. This is a weak hint: a gap this big shows up by luck ${inHundred(stat.luck)}.`;
    }
    return null;
  }

  function pick(videos, scope, feature) {
    const of = (type) => videos.filter((v) => (scope === "all" || v.genre === scope) && v.type === type && v[feature] !== null)
      .sort((a, b) => (type === "breakout" ? b.times_normal - a.times_normal : a.times_normal - b.times_normal));
    return [...of("breakout").slice(0, 3), ...of("flop").slice(0, 2)].map((v) => v.id);
  }

  function answer(question, library) {
    const u = understand(question, library);
    if (u.video) return { kind: "video", id: u.video.id };
    if (u.link) return { kind: "none", claims: [], text: "That video is not in the library yet, so I can't say anything about it." };
    if (u.creator) {
      const ids = library.videos.filter((v) => v.creator === u.creator).map((v) => v.id);
      if (ids.length === 1) return { kind: "video", id: ids[0] };
      return { kind: "list", text: `The library has ${ids.length} videos by ${u.creator}. Open one to see how it was edited.`, claims: [], videos: ids };
    }
    if (UNSEEN.test(question) && (!u.topic || u.topic === "why")) {
      return { kind: "none", unseen: true, claims: [], text: "I can't answer that. Nobody looked at hashtags, thumbnails, descriptions or posting times for these videos. Try asking how a Short opens, gets edited, sounds or ends." };
    }
    if (!u.topic && !u.genres.length) {
      return { kind: "none", claims: [], text: "I can't answer that from these videos. I know how story, small business and explainer Shorts open, get edited, sound and end, and how their views compare." };
    }
    const scope = u.genres.length === 1 ? u.genres[0] : "all";
    const name = scope === "all" ? "Shorts" : GENRES[scope].name;
    const topic = u.topic || "why";
    const stats = library.stats[scope];
    const usable = (f) => stats[f];
    let features = TOPICS.find(([t]) => t === topic)[2].filter(usable);
    const claims = [];
    const hinted = Object.keys(FEATURES).filter((f) => stats[f] && stats[f].luck < LINE).sort((a, b) => stats[a].luck - stats[b].luck);
    if (topic === "why") features = (hinted.length ? hinted : ["length", "gap"].filter(usable)).slice(0, 2);
    for (const f of features.slice(0, 3)) claims.push({ mark: "proven", feature: f, text: fact(f, stats[f], name) });
    const hints = features.slice(0, 3).map((f) => guess(f, stats[f], name)).filter(Boolean);
    if (hints.length) claims.push(...hints.map((text) => ({ mark: "guess", text })));
    else if (features.length) claims.push({ mark: "guess", text: topic === "why"
      ? `We found no clear editing reason why some ${name} blow up. The idea, the timing or luck may matter more.`
      : `I can't say this makes ${name} blow up. With this few videos, the difference could easily be luck.` });
    if (!features.length) return { kind: "answer", scope, topic, features, claims, scopeNote: "", videos: pick(library.videos, scope, "gap"),
      text: `I can't compare the ${topic} of ${name} yet. There are too few checked notes. Open a video below to read what we have.` };
    const lead = features[0] || "gap";
    return {
      kind: "answer", scope, topic, features, claims,
      text: "",
      scopeNote: scope === "all" ? "This covers all 3 genres together. Name one genre for a sharper answer." : "",
      luckNote: hints.length ? `ArchEnder compared ${library.tests} things, so about ${Math.round(library.tests * LINE)} would look like a hint by luck alone.` : "",
      videos: pick(library.videos, scope, lead),
    };
  }

  // What is unusual about one video, next to the ones in its genre that did not break out.
  function explainVideo(id, library) {
    const v = library.videos.find((x) => x.id === id);
    const others = library.videos.filter((x) => x.genre === v.genre && x.id !== id && (x.type === "normal" || x.type === "flop"));
    const odd = Object.keys(FEATURES).filter((f) => !FEATURES[f].rate && v[f] !== null).flatMap((f) => {
      const values = others.map((x) => x[f]).filter((n) => n !== null);
      if (values.length < 5) return [];
      if (v[f] > Math.max(...values)) return [`${FEATURES[f].label}: ${FEATURES[f].show(v[f])}, more than every normal video and flop here`];
      if (v[f] < Math.min(...values)) return [`${FEATURES[f].label}: ${FEATURES[f].show(v[f])}, less than every normal video and flop here`];
      return [];
    });
    const why = {
      breakout: odd.length ? "Its editing is unusual for this genre. That may have helped, but one video can't prove it." : "Its editing looks like the videos that did not take off. The idea, the timing or luck may be the reason.",
      famous: "The creator already gets a lot of views. That may explain this video better than its editing does.",
      normal: "It did about what this creator always does, so there is nothing special to explain.",
      flop: odd.length ? "Its editing is unusual for this genre. That may have hurt, but one video can't prove it." : "Its editing looks like the other videos here. The idea, the timing or luck may be the reason.",
    }[v.type];
    return { odd, why };
  }

  globalThis.ENGINE = { answer, fact, explainVideo, understand, FEATURES, GENRES, LINE };
})();
