(() => {
  const L = globalThis.LIBRARY, E = globalThis.ENGINE, A = globalThis.AI, C = globalThis.CHECK, $ = (id) => document.getElementById(id);
  const EXAMPLES = ["What spacing do story videos have?", "How should I start an explainer?", "Why do small business videos go viral?", "Should I ask people to follow?"];
  const COMMAND = "npx --allow-git=root github:hi-konduit/archender";
  const TYPE = { breakout: "Breakout", famous: "Famous creator", normal: "Normal", flop: "Flop" };
  const PAGES = ["answer", "library", "video", "check", "versus", "packs", "connect"]; // versus.js and packs-page.js draw their page, app.js shows it
  const TOPIC = { opening: "the opening", ending: "the ending", captions: "captions", sound: "sound", length: "length", editing: "editing and spacing", why: "why some get popular" };
  const byId = (id) => L.videos.find((v) => v.id === id);
  const clean = (title) => title.replace(/#\S+/g, "").replace(/\s+/g, " ").trim() || title;
  const clock = (time) => { const t = Math.round(time); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
  const views = (n) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
  const times = (n) => (n >= 10 ? Math.round(n) : n >= 1 ? n.toFixed(1) : n.toFixed(2));

  // Small helper: every text goes in as text, never as HTML.
  function el(tag, props = {}, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k in node ? (node[k] = v) : node.setAttribute(k, v);
    node.append(...kids.filter((k) => k !== null && k !== ""));
    return node;
  }

  // The edit as a strip: one line for every moment where something new appears.
  function strip(v, longest = v.length) {
    const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", `strip ${v.type}`); svg.setAttribute("viewBox", "0 0 1000 20"); svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("role", "img"); svg.setAttribute("aria-label", `${v.changes.length} changes in ${Math.round(v.length)} seconds`);
    const rect = (cls, x, w) => { const r = document.createElementNS(ns, "rect"); for (const [k, n] of Object.entries({ class: cls, x, y: 0, width: w, height: 20 })) r.setAttribute(k, n); svg.append(r); };
    const scale = 1000 / longest;
    rect("bar", 0, v.length * scale);
    v.changes.forEach((t) => rect("cut", t * scale, 3));
    return svg;
  }

  // Shorts have a tall picture. A few only have the wide one, so that is the fallback.
  const picture = (v) => el("img", { src: `https://i.ytimg.com/vi/${v.id}/oardefault.jpg`, alt: "", loading: "lazy",
    onload: (e) => { if (e.target.naturalWidth <= 120) e.target.src = `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`; } }); // a missing picture comes as a small gray one
  const scale = (left, right) => el("span", { className: "scale" }, el("span", {}, left), el("span", {}, right));

  function row(v, longest) {
    return el("a", { className: `card row ${v.type}`, href: `#video/${v.id}` }, picture(v),
      el("span", { className: "body" },
        el("span", { className: "top" }, el("span", { className: "title" }, clean(v.title)), el("span", { className: "pill" }, `${times(v.times_normal)}x normal views`)),
        el("span", { className: "meta" }, `${v.creator} · ${TYPE[v.type]}`),
        strip(v, longest), scale(`New ${v.measured ? "shot" : "picture"} every ${v.gap} s`, `${clock(v.length)} long`)));
  }
  const rows = (videos) => { const longest = Math.max(...videos.map((v) => v.length)); return el("div", { className: "rows" }, ...videos.map((v) => row(v, longest))); };
  const claims = (list) => el("ul", { className: "claims" }, ...list.map((c) => el("li", {}, el("span", { className: `mark ${c.mark}` }, c.mark === "proven" ? "Proven" : "Guess"), el("span", {}, c.text))));
  const SCOPE = { all: "All Shorts", story: "Story videos", business: "Small business videos", explainer: "Explainers" };

  function paint(a, notes = []) {
    $("answer").replaceChildren(
      el("div", { className: "card" },
        a.topic ? el("h2", {}, `${SCOPE[a.scope]}: ${TOPIC[a.topic]}`) : "",
        a.text ? el("p", { className: "say" }, a.text) : "",
        a.claims.length ? claims(a.claims) : "",
        ...[a.scopeNote, a.luckNote, ...notes].filter(Boolean).map((t) => el("p", { className: "note" }, t))),
      ...(a.videos?.length ? [el("h2", { className: "over" }, "The videos behind it"), el("p", { className: "note over" }, "Each line in a strip is a moment when something new appears."), rows(a.videos.map(byId))] : []));
  }

  let turn = 0; // so a slow AI answer never replaces a newer question
  async function showAnswer(question) {
    const mine = ++turn, a = E.answer(question, L);
    if (a.kind === "video") return showVideo(a.id);
    show("answer");
    let ready = false;
    try { ready = await A.ready(); } catch { /* the program was closed: use the counts */ }
    if (mine !== turn) return;
    if (!ready) return paint(a, a.kind === "none" ? ["Connect a Hack Club AI key to ask in your own words."] : []);
    $("answer").replaceChildren(el("div", { className: "card wait" }, el("p", { className: "say" }, "Looking through the 60 videos…")));
    try {
      const smart = await A.ask(question, L);
      if (mine === turn) paint(smart, smart.kind === "ai" ? ["AI picked these facts and wrote the guesses. The facts are counted from the videos.", smart.dropped ? "A guess was left out because the videos don't back it up." : ""] : []);
    } catch (e) {
      if (mine === turn) paint(a, [`${e.message} This is the answer without AI.`]);
    }
  }

  function showVideo(id) {
    const v = byId(id);
    if (!v) return show("ask");
    const { odd, why } = E.explainVideo(id, L), link = `https://www.youtube.com/shorts/${id}`;
    const facts = [["Views", views(v.views)], ["Next to their normal", `${times(v.times_normal)}x`], ["Length", clock(v.length)], ["New picture every", `${v.gap} s`],
      ["Longest wait", `${v.longest_still} s at ${clock(v.longest_at)}`], v.speed && ["Talking speed", `${v.speed} words a minute`], v.pause && ["Longest pause", `${v.pause} s at ${clock(v.pause_at)}`]].filter(Boolean);
    const part = (title, text) => el("div", { className: "card" }, el("h2", {}, title), el("p", {}, text));
    $("video").replaceChildren(
      el("div", { className: `one ${v.type}` },
        el("a", { className: "frame", href: link, target: "_blank", rel: "noopener" }, picture(v), el("span", { className: "play" }, "Watch on YouTube")),
        el("div", {},
          el("div", { className: "acts" }, el("button", { className: "plain", type: "button", onclick: () => (history.length > 1 ? history.back() : (location.hash = "library")) }, "Back"),
            L.measured?.videos?.[id] ? el("a", { className: "plain", href: `#versus/${id}` }, "Compare mine with this") : ""),
          el("h1", { className: "small" }, clean(v.title)),
          el("p", { className: "lead" }, `${v.creator} · ${TYPE[v.type]}${v.sponsored ? " · Sponsored or gifted" : ""}`),
          el("dl", { className: "facts" }, ...facts.map(([k, n]) => el("div", { className: "card" }, el("dt", {}, k), el("dd", {}, n)))))),
      el("div", { className: `card big ${v.type}` }, el("h2", {}, "How it was cut"), strip(v), scale("0:00", clock(v.length)), el("p", { className: "note" }, "Each line is a moment when something new appears.")),
      el("div", { className: "card" }, el("h2", {}, "Why it did this well or badly"), claims([...odd.map((t) => ({ mark: "proven", text: `Unusual ${t}.` })), { mark: "guess", text: why }])),
      el("div", { className: "parts" }, part("First line", v.line ? `“${v.line}”` : "Nobody speaks."), part("Captions", v.caption_note), part("Sound (not checked)", v.sound_note), part("Ending", v.end_note)),
      el("div", { className: "card" }, el("h2", {}, "Scene by scene"),
        el("ol", { className: "scenes", tabIndex: 0 }, ...v.scenes.map(([t, text]) => el("li", {}, el("a", { href: `https://www.youtube.com/watch?v=${id}&t=${t}s`, target: "_blank", rel: "noopener" }, clock(t)), el("span", {}, text)))),
        el("p", { className: "note" }, `Gemini described this video without seeing its views. Views checked on ${v.views_checked}.`)));
    show("video");
  }

  async function showConnect(problem = "") {
    const box = $("connect"), link = (href, text) => el("a", { href, target: "_blank", rel: "noopener" }, text);
    const free = el("p", { className: "note" }, "Hack Club AI is free for teens 18 and under: $3.00 of AI each day. It resets at midnight UTC.");
    let ready = null;
    try { ready = A.LOCAL ? await A.ready() : null; } catch { problem = "ArchEnder was closed. Start it again, then reload this page."; }
    if (!A.LOCAL) box.replaceChildren(el("div", { className: "card panel" }, el("h1", { className: "small" }, "Connect AI"),
      el("p", {}, "Hack Club AI doesn't take keys from websites. So to use your own key, run ArchEnder on your computer. Your key goes straight from there to Hack Club."),
      el("ol", { className: "steps" }, el("li", {}, "Install ", link("https://nodejs.org", "Node.js"), "."), el("li", {}, "Open a terminal and run this:", el("code", {}, COMMAND)), el("li", {}, "ArchEnder opens. Choose Connect AI there and paste your key.")),
      el("p", {}, "No key? This page still answers from the counted videos."), free));
    else {
      const input = el("input", { id: "key", type: "password", autocomplete: "off", spellcheck: false, required: true, placeholder: "Paste your key" }), say = el("p", { className: "note", role: "status" }, problem);
      const save = el("button", { className: "go" }, "Save key");
      box.replaceChildren(el("div", { className: "card panel" }, el("h1", { className: "small" }, ready ? "AI is connected" : "Connect AI"),
        ready ? el("p", {}, "You can now ask in your own words. Every answer is checked against the 60 videos.")
          : el("form", { className: "keyform", onsubmit: async (e) => {
            e.preventDefault(); save.disabled = true; say.textContent = "Checking your key…";
            try { await A.connect(input.value); input.value = ""; await showConnect(); } catch (err) { say.textContent = err.message; save.disabled = false; }
          } }, el("div", { className: "scale" }, el("label", { htmlFor: "key" }, "Hack Club AI key"), link("https://ai.hackclub.com", "Get a key")), input, save),
        say,
        ready ? el("div", { className: "acts" }, el("a", { className: "go", href: "#" }, "Ask a question"), el("button", { className: "plain", type: "button", onclick: async () => { try { await A.forget(); } catch { /* a closed program has already forgotten it */ } showConnect(); } }, "Forget my key")) : "",
        el("p", { className: "note" }, "Your key stays in ArchEnder's memory on this computer until you close it. It is only sent to Hack Club."), free));
    }
    if (location.hash === "#connect") show("connect");
  }

  // Check mine. The page is built once, so your result is still there when you come back to it.
  const KIND = { story: "Story", business: "Small business", explainer: "Explainer" };
  const same = (v) => ({ ...v, changes: v.cuts, length: v.seconds, gap: v.now.gap, measured: true }); // the row of a library video, with the cuts counted like yours
  let showIdeas = null;
  globalThis.UI = { el, strip, row, claims, scale, clock, clean, times, same, KIND }; // for the other files that draw a part of the page

  function showCheck() {
    show("check");
    if ($("check").childElementCount) return showIdeas?.();
    let file = null, busy = false, preview = "";
    const input = el("input", { type: "file", id: "file", accept: "video/*", className: "hidden", onchange: () => choose(input.files[0]) });
    const name = el("strong", {}, "Choose a video, or drop it here"), line = el("input", { id: "line", maxLength: 300, autocomplete: "off", placeholder: "In this town, nobody can lie." });
    const start = el("button", { className: "go" }, "Check my video"), say = el("p", { className: "note", role: "status" }), bar = el("progress", { max: 1, value: 0, hidden: true, "aria-label": "Measuring your video" });
    const result = el("div", { "aria-live": "polite" });
    function choose(next) {
      if (!next || busy) return;
      file = next; name.textContent = next.name; say.textContent = "";
    }
    const drop = el("label", { className: "drop", htmlFor: "file" }, input, name, el("span", { className: "note" }, "Up to 3 minutes. Your video stays on this computer."));
    const against = PACKPAGE.select("bench"), kinds = el("div", { className: "libpick" }, el("label", { htmlFor: "bench" }, "Compare it with"), against,
      el("p", { className: "note" }, "Not your kind of video? ", el("a", { href: "#packs" }, "Make a reference pack"), " from 2 to 5 videos you admire."));
    const form = el("form", { className: "card checkform", onsubmit: async (e) => {
      e.preventDefault();
      if (busy) return;
      if (!file) { say.textContent = "Choose a video file first."; return; }
      if (file.type && !file.type.startsWith("video/")) { say.textContent = "That is not a video file. Choose another one."; return; }
      const picked = file, kind = PACKS.bench(against.value, L), typed = line.value;
      busy = start.disabled = input.disabled = true; bar.hidden = false; bar.value = 0; say.textContent = "Measuring your video on this computer…"; result.replaceChildren(); showIdeas = null;
      try {
        if (!globalThis.MEASURE) throw new Error("The measuring code did not load. Reload this page.");
        const video = await SIGNALS.file(picked, (part) => { bar.value = part; });
        if (preview) URL.revokeObjectURL(preview);
        preview = URL.createObjectURL(picked);
        paintCheck(result, C.compare({ seconds: video.seconds, cuts: video.cuts }, kind, typed, L), video, picked, preview);
        say.textContent = "Done. Your result is below.";
        if (location.hash === "#check") result.scrollIntoView({ block: "start" });
      } catch (err) { say.textContent = err.message; }
      busy = start.disabled = input.disabled = false; bar.hidden = true;
    } }, drop, kinds, el("div", {}, el("label", { htmlFor: "line" }, "First spoken line (you can skip this)"), line), start, bar, say);

    const url = el("input", { id: "link", maxLength: 300, autocomplete: "off", placeholder: "https://youtube.com/shorts/…" }), found = el("p", { className: "note", role: "status" });
    const paste = el("form", { className: "card linkform", onsubmit: (e) => {
      e.preventDefault();
      const { video, text } = C.link(url.value.trim(), L);
      found.replaceChildren(text, ...(video ? [" ", el("a", { href: `#video/${video.id}` }, `Open “${clean(video.title)}”`)] : []));
    } }, el("label", { htmlFor: "link" }, "Only have a YouTube link?"), el("div", {}, url, el("button", { className: "plain" }, "Look it up")), found);

    const over = (e) => { e.preventDefault(); drop.classList.toggle("over-it", e.type === "dragover"); };
    for (const type of ["dragover", "drop"]) addEventListener(type, (e) => { if (!$("check").hidden) e.preventDefault(); }); // a missed drop must not open the video instead of this page
    Object.assign($("check"), { ondragover: over, ondragleave: over, ondrop: (e) => { over(e); choose(e.dataTransfer.files[0]); } });
    $("check").replaceChildren(el("h1", { className: "small" }, "Check mine"), el("p", { className: "lead" }, "See how the edit of your Short compares with real ones, or with creators you admire."), globalThis.VERSUS?.switchLinks("check"), form, result, paste);
  }

  function paintCheck(box, mine, video, file, preview, ideas = el("div", {})) {
    const signals = SIGNALS.report(video, mine.pack?.videos);
    const shown = mine.pack ? mine.pack.videos.map(PACKPAGE.asRow) : mine.examples.map(same), longest = Math.max(mine.seconds, ...shown.map((v) => v.length)), cuts = mine.cuts.length;
    const yours = el("div", { className: "card row mine" }, el("video", { src: `${preview}#t=0.1`, muted: true, playsInline: true, preload: "metadata", "aria-hidden": "true" }),
      el("span", { className: "body" },
        el("span", { className: "top" }, el("span", { className: "title" }, file.name), el("span", { className: "pill" }, "Your video")),
        el("span", { className: "meta" }, `${mine.genre ? `${KIND[mine.genre]} · ` : ""}${cuts} cut${cuts === 1 ? "" : "s"}`),
        strip({ type: "mine", changes: mine.cuts, length: mine.seconds }, longest), scale(mine.now && cuts ? `New shot every ${mine.now.gap} s` : "", `${clock(mine.seconds)} long`)));
    const diagnosis = globalThis.REPORT.diagnose({ seconds: mine.seconds, cuts: mine.cuts }, mine.pack || mine.genre, L);
    const said = video.opening || (mine.line && /[\p{L}\p{N}]/u.test(mine.line) ? globalThis.HOOK.read(mine.line) : null);
    const next = globalThis.NEXT.plan({ ...video, ...(said && { opening: said }), seconds: mine.seconds, cuts: mine.cuts }, mine.missing ? null : mine.pack || mine.genre, L);
    const today = new Date(), pad = (n) => String(n).padStart(2, "0");
    const report = { kind: "check", name: file.name, seconds: mine.seconds, cuts: mine.cuts, genre: mine.genre, ...(mine.pack && { pack: mine.pack.name }), alone: !mine.genre && !mine.pack, signals, ...(video.retention && { retention: video.retention }), line: mine.line, ...(said && { opening: { times: said.times, words: said.words } }),
      made: `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`, diagnosis, next, claims: mine.claims, notes: mine.notes, examples: mine.examples };
    box.replaceChildren(el("h2", { className: "over" }, mine.pack ? `Your edit next to “${mine.pack.name}”` : shown.length ? "Your edit next to real Shorts" : "Your edit"),
      el("p", { className: "note over" }, `Each line is a cut.${shown.length ? " All strips use the same time scale." : ""}`),
      el("div", { className: "rows" }, yours, ...shown.map((v, i) => (v.id ? row(v, longest) : PACKPAGE.row(v, longest, i)))),
      globalThis.PANEL.diagnosis(diagnosis, preview, video, signals, next.retention),
      globalThis.PANEL.opening(next, video.opening || null, (opening) => {
        paintCheck(box, mine, { ...video, opening: opening || undefined }, file, preview, ideas);
        box.querySelector(".opening-line").scrollIntoView({ block: "start" });
      }),
      globalThis.PANEL.retention(mine.seconds, video.retention || null, (retention) => {
        paintCheck(box, mine, { ...video, retention: retention || undefined }, file, preview, ideas);
        box.querySelector(retention ? ".timeline-card" : ".viewerform").scrollIntoView({ block: "start" });
      }),
      globalThis.PANEL.next(next, box),
      el("div", { className: "card" }, el("h2", {}, "What the numbers say"), mine.missing ? el("p", {}, mine.text) : claims(mine.claims), ...mine.notes.map((t) => el("p", { className: "note" }, t))),
      el("div", { className: "card" }, el("h2", {}, "Keep this report"), el("p", {}, "The file is made on this computer. Nothing is uploaded."), globalThis.PANEL.exports(report)),
      ideas);
    showIdeas = mine.missing || !mine.genre ? null : () => offerIdeas(ideas, { ...mine, next }, file);
    showIdeas?.();
  }

  // Asking the AI is a separate choice: nothing is sent before the click.
  async function offerIdeas(box, mine, file) {
    if (!A.LOCAL || box.dataset.busy || box.dataset.done) return;
    let ready = false;
    try { ready = await A.ready(); } catch { /* the program was closed: the counts are still there */ }
    if (box.dataset.busy || box.dataset.done) return;
    if (!ready) return box.replaceChildren(el("p", { className: "note" }, "Want ideas from AI too? ", el("a", { href: "#connect" }, "Connect AI"), " first, then come back here."));
    const say = el("p", { className: "note", role: "status" }), ask = el("button", { className: "go", type: "button", onclick: async () => {
      ask.disabled = true; box.dataset.busy = "1"; say.textContent = "Making the pictures…";
      try {
        const pictures = await stills(file, mine.seconds);
        say.textContent = "The AI is looking at the pictures…";
        const a = await A.look(mine, pictures, L), by = new Map(C.measured(mine.genre, L).map((v) => [v.id, same(v)]));
        if (!a.claims.length) throw new Error("None of the AI's ideas passed our checks. You can try again.");
        const rowsOf = a.videos.map((id) => by.get(id)), longest = Math.max(mine.seconds, ...rowsOf.map((v) => v.length));
        box.dataset.done = "1";
        box.replaceChildren(el("div", { className: "card" }, el("h2", {}, "Ideas from AI"),
          claims(a.claims),
          el("p", { className: "note" }, `AI wrote these guesses from ${pictures.length} still pictures and the numbers above. It did not hear your video or see it move.`),
          a.dropped ? el("p", { className: "note" }, "A guess was left out because it did not pass our checks.") : ""),
          ...(rowsOf.length ? [el("h2", { className: "over" }, "The videos it used"), el("div", { className: "rows" }, ...rowsOf.map((v) => row(v, longest)))] : []));
      } catch (err) { say.textContent = err.message; ask.disabled = false; }
      delete box.dataset.busy;
    } }, "Send pictures and get ideas");
    box.replaceChildren(el("div", { className: "card" }, el("h2", {}, "Want ideas from AI?"),
      el("p", {}, `This sends about 12 small still pictures from your video to Hack Club AI, with the numbers above${mine.line ? " and the first line you typed" : ""}. It costs a few cents of your daily AI. The video file and its sound stay on this computer.`),
      el("div", { className: "acts" }, ask), say));
  }

  // Small JPEGs, spread evenly over the video.
  async function stills(file, seconds, count = 12) {
    const video = el("video", { muted: true, playsInline: true, preload: "auto" }), url = URL.createObjectURL(file), out = [];
    const wait = (event, start) => new Promise((resolve, reject) => {
      const bad = () => reject(new Error("The pictures could not be made. Try again.")), timer = setTimeout(bad, 20000);
      video[`on${event}`] = () => { clearTimeout(timer); resolve(); }; video.onerror = () => { clearTimeout(timer); bad(); };
      start();
    });
    try {
      await wait("loadeddata", () => { video.src = url; });
      const small = Math.min(1, 480 / Math.max(video.videoWidth, video.videoHeight)), canvas = el("canvas", { width: Math.round(video.videoWidth * small), height: Math.round(video.videoHeight * small) });
      for (let i = 0; i < count; i++) {
        const time = Math.round((i + .5) * seconds / count * 10) / 10;
        await wait("seeked", () => { video.currentTime = time; });
        canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
        out.push({ time, url: canvas.toDataURL("image/jpeg", .7) });
      }
      return out;
    } finally { video.onerror = null; video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url); }
  }

  let genre = "story";
  function showLibrary() {
    const names = { story: "Story", business: "Small business", explainer: "Explainers" };
    $("library").replaceChildren(el("h1", { className: "small" }, "All 60 videos"),
      el("div", { className: "filters" }, ...Object.entries(names).map(([g, n]) => el("button", { type: "button", "aria-pressed": String(g === genre), onclick: () => { genre = g; showLibrary(); } }, n))),
      rows(L.videos.filter((v) => v.genre === genre)));
    show("library");
  }

  function show(id) {
    for (const s of PAGES) $(s).hidden = s !== id;
    $("ask").hidden = !["ask", "answer"].includes(id);
    document.body.classList.toggle("asked", id === "answer");
    const tab = { answer: "ask", video: "library", versus: "check", packs: "check" }[id] || id;
    document.querySelectorAll("nav a").forEach((a) => (a.dataset.page === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
    document.querySelectorAll(".switch a").forEach((a) => (!["check", "versus", "packs"].includes(id) ? a.removeAttribute("aria-current") : a.getAttribute("href") === `#${id}` ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  }

  function route() {
    turn++;
    const [page, ...rest] = location.hash.slice(1).split("/");
    let value = rest.join("/");
    try { value = decodeURIComponent(value); } catch { /* a broken link stays as it is */ }
    if (page === "q" && value) { $("q").value = value; showAnswer(value); }
    else if (page === "video") { showVideo(value); scrollTo(0, 0); }
    else if (page === "library") { showLibrary(); scrollTo(0, 0); }
    else if (page === "check") { showCheck(); if (value) PACKPAGE.choose($("bench"), value); scrollTo(0, 0); }
    else if (page === "packs") { show("packs"); PACKPAGE.open(); scrollTo(0, 0); }
    else if (page === "versus") { show("versus"); globalThis.VERSUS?.open(value); scrollTo(0, 0); }
    else if (page === "connect") { showConnect(); scrollTo(0, 0); }
    else { $("q").value = ""; show("ask"); }
  }
  const go = (question) => { const hash = `#q/${encodeURIComponent(question)}`; location.hash === hash ? route() : (location.hash = hash); };
  $("form").addEventListener("submit", (e) => { e.preventDefault(); const q = $("q").value.trim() || $("q").placeholder; go(q); });
  $("examples").append(...EXAMPLES.map((q) => el("button", { type: "button", onclick: () => go(q) }, q)));
  addEventListener("hashchange", route);
  route();
})();
