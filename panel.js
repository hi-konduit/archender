// Draws the hook and pacing scores, the sound and movement numbers and the save buttons for a checked video.
// A score is speed, not quality: the panel only shows the numbers that report.js counted.
(() => {
  const at = (node, prop, value) => { node.style.setProperty(prop, value); return node; };
  function part(el, p) {
    return el("div", { className: "part" },
      el("dt", {}, p.label),
      el("dd", { className: "show" }, p.show),
      el("dd", { className: "against" }, p.showRange ? `This pack: ${p.showRange}` : `Breakouts ${p.showHits} · Others ${p.showOthers}`),
      el("dd", { className: "rank" }, `Faster than ${p.rank} of 100`));
  }

  // One white score card: title, big number, a bar in ink, and the two parts it is made from.
  function score(el, key, d) {
    const s = d[key], isHook = key === "hook", rate = d.opening?.rate;
    return el("section", { className: "card score", "data-score": key },
      el("h2", {}, isHook ? "Hook score" : "Pacing score"),
      el("p", { className: "score-for" }, isHook ? "The first 3 seconds" : "The whole video"),
      el("p", { className: "score-top" }, el("span", { className: "score-num" }, String(s.score)), el("span", { className: "score-out" }, "out of 100")),
      el("div", { className: "score-bar", "aria-hidden": "true" }, at(el("span", { className: "score-fill" }), "width", `${Math.max(0, Math.min(100, s.score))}%`)),
      isHook && rate !== undefined ? el("p", { className: "score-rate" }, `${rate} cut${rate === 1 ? "" : "s"} a second in the opening`) : "",
      el("dl", { className: "score-parts" }, ...s.parts.map((p) => part(el, p))));
  }

  // Sound and movement in numbers, with the range of the pack beside them.
  function signalTable(el, signals, pack) {
    return el("section", { className: "card" }, el("h2", {}, "Sound and movement"),
      el("table", { className: "vstable signals" }, el("caption", { className: "hidden" }, "Sound and movement of your video"),
        el("thead", {}, el("tr", {}, el("th", { scope: "col" }, el("span", { className: "hidden" }, "Measure")), el("th", { scope: "col" }, "Your video"), pack ? el("th", { scope: "col" }, pack) : null)),
        el("tbody", {}, ...signals.rows.map((r) => el("tr", { "data-row": r.key }, el("th", { scope: "row" }, r.label), el("td", {}, r.show), pack ? el("td", {}, r.range) : null)))),
      el("p", { className: "note" }, "LUFS is loudness as ears hear it. Closer to 0 is louder."),
      el("details", { className: "how" }, el("summary", {}, "How this is counted"), el("p", {}, globalThis.SIGNALS.NOTE)));
  }

  // d: from report.js, or null without a comparison. video: { seconds, cuts }, only needed without d. signals: from signals.js.
  function diagnosis(d, previewUrl, video = null, signals = null, viewers = null) {
    if (!d && !video) return null;
    const { el } = globalThis.UI, shown = d || { ...video, shots: globalThis.REPORT.shots(video) };
    return el("div", { className: "diagnosis" },
      d ? el("div", { className: "scores" }, score(el, "hook", d), score(el, "pacing", d)) : "",
      d?.meaning ? el("p", { className: "note meaning" }, d.meaning) : "",
      globalThis.TIMELINE.draw(shown, signals, previewUrl, viewers),
      signals ? signalTable(el, signals, d?.pack) : "");
  }

  // "What to research & fix next", from next.js: the edits in order, what is fine, what to study and what nobody can read from the numbers.
  function next(plan, box) {
    const { el } = globalThis.UI, { clock } = globalThis.NEXT, item = (name, ...inside) => el("p", {}, el("b", {}, `${name}: `), ...inside);
    // A time jumps to that moment in the player above.
    const jump = (t) => el("button", { className: "plain jump", type: "button", "aria-label": `Show ${clock(t)} in the player`, onclick: () => {
      const player = box.querySelector(".cut-layout video");
      if (!player) return;
      player.pause(); player.currentTime = t; player.scrollIntoView({ block: "center" });
    } }, clock(t));
    const jumps = (times) => (times.length ? el("p", { className: "jumps" }, "Look at ", ...times.slice(0, 6).map(jump)) : "");
    const say = el("p", { className: "note copy-say", role: "status" });
    const copy = el("button", { className: "plain", type: "button", "data-copy": "next", onclick: async () => {
      try { await navigator.clipboard.writeText(globalThis.NEXT.lines(plan).join("\n")); say.textContent = "Copied. Paste it into the chat of your AI."; }
      catch { say.textContent = "Your browser did not allow copying. Save the report below: the plan is in it."; }
    } }, "Copy this plan for an AI");
    return el("section", { className: "card next" }, el("h2", {}, "What to research & fix next"), el("p", {}, plan.summary),
      plan.fixes.length ? el("ol", { className: "fixes" }, ...plan.fixes.map((f) => el("li", { "data-gap": f.gap },
        el("h3", {}, f.title), el("span", { className: `mark ${f.kind === "problem" ? "proven" : "guess"}` }, f.kind === "problem" ? "Measured" : "Your choice"), f.drops?.length ? el("span", { className: "mark dropmark" }, `Viewers drop ${f.drops.map((x) => `${x.before}% to ${x.after}%`).join(", ")}`) : "",
        el("p", {}, f.fact), f.ask_first ? item("Ask yourself first", f.ask_first) : "", item("Do", f.action), f.caution ? el("p", { className: "note" }, f.caution) : "",
        item("Then check", f.check, f.score ? ` The ${f.score.name} score would go from ${f.score.now} to ${f.score.after}.` : ""), jumps(f.moments.map((m) => m.from))))) : "",
      plan.keep.length ? el("div", { className: "part" }, el("h3", {}, "Keep this"), el("ul", {}, ...plan.keep.map((t) => el("li", {}, t)))) : "",
      plan.estimates?.length ? el("div", { className: "part", "data-part": "estimates" }, el("h3", {}, "Estimates"), el("ul", {}, ...plan.estimates.map((e) => el("li", {}, el("b", {}, `${e.topic}: `), e.text)))) : "",
      el("div", { className: "part" }, el("h3", {}, "Research this"), ...plan.research.map((r) => el("div", { className: "study", "data-gap": r.gap },
        el("p", {}, el("b", {}, `${r.topic[0].toUpperCase()}${r.topic.slice(1)}. `), r.look_for), r.numbers ? el("p", { className: "numbers" }, r.numbers) : "", r.note ? el("p", { className: "note" }, r.note) : "",
        el("ul", {}, ...r.from_pack.map((v) => el("li", {}, `${v.name}, from your pack. ${v.shows}.`)),
          ...r.videos.map((v) => el("li", {}, el("a", { href: `#video/${v.id}` }, globalThis.UI.clean(v.title)), ` by ${v.creator}. ${v.shows}.`))),
        r.niche ? el("p", {}, r.niche.text) : "", el("p", { className: "note" }, `Search for: ${r.search}`)))),
      el("details", { className: "how" }, el("summary", {}, "What we can't measure"), ...plan.not_measured.map((n) => el("div", {}, item(n.topic, n.how), jumps(n.times)))),
      el("p", { className: "note" }, plan.loop), el("p", { className: "note" }, plan.about), el("div", { className: "acts" }, copy, say));
  }

  // The form for the retention numbers. now: what is in use, or null. use(data or null) draws the result again.
  function retention(seconds, now, use) {
    const { el } = globalThis.UI, say = el("p", { className: "note", role: "status" }), id = "retention-text", clock = globalThis.TIMELINE.clock;
    const text = el("textarea", { id, rows: 3, spellcheck: false, placeholder: "0:03 68%, 0:12 42%", value: now?.typed_text || "" });
    const read = () => {
      try { const data = globalThis.RETENTION.parse(text.value, seconds); use({ ...data, typed_text: text.value }); } catch (e) { say.textContent = e.message; }
    };
    const pick = el("input", { type: "file", id: "retention-file", accept: ".csv,.json,.txt,.tsv,text/csv,application/json,text/plain", className: "hidden", onchange: async () => {
      const file = pick.files[0];
      pick.value = "";
      if (!file) return;
      if (file.size > 1_000_000) { say.textContent = "This file is too big for one retention graph."; return; }
      text.value = await file.text();
      read();
    } });
    return el("details", { className: "card viewerform", open: Boolean(now) }, el("summary", {}, "Add your viewer retention"),
      el("p", {}, "Already posted this video? Add how many viewers are still watching, and see what happens in the video right before they leave."),
      el("form", { onsubmit: (e) => { e.preventDefault(); read(); } }, el("label", { htmlFor: id }, "Times and percentages"), text,
        el("p", { className: "note" }, "From YouTube Studio or the retention graph in Instagram. Type a few points, or choose a CSV or JSON file. It stays on this computer."),
        el("div", { className: "acts" }, el("button", { className: "go" }, now ? "Update the drops" : "Show the drops"), pick, el("label", { className: "plain", htmlFor: "retention-file" }, "Choose a file"),
          now ? el("button", { className: "plain", type: "button", "data-act": "forget", onclick: () => use(null) }, "Take it out") : ""), say),
      now ? el("p", { className: "note", "data-part": "read" }, `Using ${now.points.length - (now.assumed_start ? 1 : 0)} points, from ${clock(now.points[now.assumed_start ? 1 : 0].at)} to ${clock(now.points.at(-1).at)}.${now.assumed_start ? " They start later than 0:00, so we took 100% as the start (the dashed line)." : ""} ${globalThis.RETENTION.ABOUT}`) : "");
  }

  // The form for what is said. now: { words, times, typed_text } or null. use(data or null) draws the result again.
  function opening(plan, now, use, seconds) {
    const { el } = globalThis.UI, stops = globalThis.HOOK.stops(now, seconds), o = plan.opening_line, id = "said-text", say = el("p", { className: "note", role: "status" });
    const text = el("textarea", { id, rows: 3, spellcheck: false, placeholder: "1\n00:00:00,000 --> 00:00:01,700\nIn this town, nobody can lie.", value: now?.typed_text || "" });
    const read = () => { try { use({ ...globalThis.HOOK.read(text.value), typed_text: text.value }); } catch (e) { say.textContent = e.message; } };
    const pick = el("input", { type: "file", id: "said-file", accept: ".srt,.vtt,.json,.txt,text/vtt,application/json,text/plain", className: "hidden", onchange: async () => {
      const file = pick.files[0];
      pick.value = "";
      if (!file) return;
      if (file.size > 2_000_000) { say.textContent = "This file is too big for one transcript."; return; }
      text.value = await file.text();
      read();
    } });
    const fact = (name, value) => el("div", { className: "part" }, el("dt", {}, name), el("dd", { className: "show" }, value));
    const timed = o && o.ends !== null, about = o?.times === "line" ? "about " : "";
    return el("section", { className: "card opening-line" }, el("h2", {}, "Your opening line"),
      ...(o ? [el("p", { className: "quote" }, `“${o.line}”`), el("dl", { className: "score-parts" }, fact("Words in the line", String(o.words)),
        fact(timed ? "The line ends at" : "Time at a normal speed", timed ? `${about}${o.ends.toFixed(1)} s` : `about ${o.estimated_seconds} s`), ...(timed ? [fact("Words in the first 3 seconds", String(o.words_in_opening))] : []),
        fact("Speed in those seconds", o.pace ? `${about}${o.pace.words_per_second} words a second, ${o.pace.words_per_minute} a minute` : "Add times to see it"), ...(stops ? [fact("Longest pause in the talking", stops.longest ? `${about}${(stops.longest.to - stops.longest.from).toFixed(1)} s, after “${stops.longest.after}”` : "Under 0.6 s")] : []), fact("Leaves something open", o.opens ? `Yes: “${o.opens.words}”` : "Nothing found")),
        el("p", {}, o.facts.slice(timed ? 2 : 1).join(" ")), o.tips.length ? el("ul", {}, ...o.tips.map((t) => el("li", {}, el("b", {}, `${t.title}. `), t.text))) : el("p", {}, "We found nothing to change by these rules."),
        el("details", { className: "how" }, el("summary", {}, "How this is counted"), el("p", {}, o.about))] : [el("p", {}, "Add what you say in the video. You see how many words fit in the first 3 seconds, how fast you say them, and how to make the line stronger.")]),
      el("details", { className: "how saidform", open: Boolean(now?.typed_text) }, el("summary", {}, "Add your subtitles or a transcript"),
        el("form", { onsubmit: (e) => { e.preventDefault(); read(); } }, el("label", { htmlFor: id }, "What you say, with times"), text,
          el("p", { className: "note" }, "SRT, VTT or the JSON from Whisper. Plain text works too, without the speed. It stays on this computer."),
          el("div", { className: "acts" }, el("button", { className: "go" }, "Look at my opening"), pick, el("label", { className: "plain", htmlFor: "said-file" }, "Choose a file"),
            now?.typed_text ? el("button", { className: "plain", type: "button", "data-act": "forget-said", onclick: () => use(null) }, "Take it out") : ""), say)));
  }

  // Save buttons: the file is built here from the report and downloaded on this computer only.
  function exports(report) {
    const { el } = globalThis.UI;
    const say = el("p", { className: "note export-say", role: "status" });
    function save(ext) {
      const E = globalThis.EXPORT;
      const name = report.kind === "versus"
        ? `${report.versus?.a?.name || "Video A"} vs ${report.versus?.b?.name || "Video B"}`
        : report.kind === "diff" ? `diff ${report.diff.new.name}` : report.name;
      const file = E.filename(name, ext), text = ext === "json" ? E.json(report) : ext === "html" ? E.html(report) : E.markdown(report);
      const url = URL.createObjectURL(new Blob([text], { type: { json: "application/json", html: "text/html" }[ext] || "text/markdown" }));
      const link = el("a", { href: url, download: file });
      link.style.display = "none";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      say.textContent = `Saved ${file}.`;
    }
    return el("div", { className: "acts" },
      el("button", { className: "plain", type: "button", "data-export": "html", onclick: () => save("html") }, "Save as web page"),
      el("button", { className: "plain", type: "button", "data-export": "md", onclick: () => save("md") }, "Save as Markdown"),
      el("button", { className: "plain", type: "button", "data-export": "json", onclick: () => save("json") }, "Save as JSON"),
      say);
  }

  globalThis.PANEL = { diagnosis, next, retention, opening, exports };
})();
