// The page "Old and new cut": two versions of the same video, which measured problems are fixed or new, both players in step, and every number.
// What counts as fixed or new is decided in changes.js.
(() => {
  const L = globalThis.LIBRARY, V = globalThis.VERSUS;
  const MARK = { fixed: "good", smaller: "good", new: "guess", bigger: "guess", same: "open", unknown: "open" };
  const seen = new WeakMap(); // measured files, so swapping them or another comparison takes no time
  let playing = null; // the players of the last result

  const jump = (t, seek) => UI.el("button", { className: "plain jump", type: "button", "aria-label": `Show ${TIMELINE.clock(t)} in the players`, onclick: () => seek(t) }, TIMELINE.clock(t));
  // One measured problem: what it was in the old cut and what it is now. A time moves both players.
  function row(p, seek) {
    const side = (name, s) => UI.el("div", {}, UI.el("span", { className: "note" }, name), UI.el("span", { className: "vsval" }, s.show),
      s.moments.length ? UI.el("p", { className: "jumps" }, ...s.moments.slice(0, 6).map((m) => jump(m.from, seek))) : "");
    return UI.el("li", { "data-problem": p.key, "data-result": p.result }, UI.el("p", { className: "changetop" }, UI.el("span", { className: `mark ${MARK[p.result]}` }, CHANGES.RESULT[p.result]), UI.el("b", {}, p.label)),
      UI.el("div", { className: "changepair" }, side("Old", p.old), side("New", p.new)), p.note ? UI.el("p", { className: "note" }, p.note) : "");
  }

  function paint(result, videos, files, bench) {
    const diff = CHANGES.changes(...videos, bench), fixes = CHANGES.fixesOf(diff);
    playing?.stop();
    const { card, twin } = V.edits(videos.map((v, i) => ({ tag: ["Old", "New"][i], v: { ...v, signals: SIGNALS.report(v) }, type: i ? "mine" : "normal", note: "", file: files[i] })));
    playing = twin;
    const seek = (t) => { twin.seek(t); twin.node.scrollIntoView({ block: "center" }); twin.focus(); };
    const jumps = (moments) => UI.el("p", { className: "jumps" }, ...moments.slice(0, 6).map((m) => jump(m.from, seek)), moments.length > 6 ? UI.el("span", { className: "note" }, `and ${moments.length - 6} more`) : "");
    const part = (id, title, none, ...results) => { const found = diff.problems.filter((p) => results.includes(p.result));
      return found.length || none ? UI.el("div", { className: "part", "data-part": id }, UI.el("h3", {}, title), found.length ? UI.el("ul", { className: "changelist" }, ...found.map((p) => row(p, seek))) : UI.el("p", {}, none)) : ""; };
    const views = CHANGES.framingSides(diff);
    const value = (text, more) => UI.el("td", {}, UI.el("span", { className: "vsval" }, text), more ? UI.el("span", { className: "vsfast" }, more) : null);
    result.replaceChildren(UI.el("div", { className: "changed" }, UI.el("h2", { className: "over" }, "What changed"),
      UI.el("div", { className: "card" }, UI.el("p", { className: "say" }, diff.summary),
        part("improved", "What improved", "No measured problem got smaller.", "fixed", "smaller"), part("worse", "What got worse", "No measured problem is new or bigger.", "new", "bigger"), part("open", "Still open", "", "same", "unknown"),
        UI.el("p", { className: "note" }, diff.about)),
      UI.el("div", { className: "card", "data-part": "next" }, UI.el("h2", {}, "Fix next in the new cut"), fixes.some((f) => f.kind === "problem") ? "" : UI.el("p", {}, CHANGES.NONE_LEFT),
        UI.el("ol", { className: "nextlist" }, ...fixes.map((f) => UI.el("li", {}, UI.el("div", {}, UI.el("p", {}, UI.el("b", {}, f.title), " ", UI.el("span", { className: "pill" }, CHANGES.KIND[f.kind])), UI.el("p", {}, f.fact), f.ask_first ? UI.el("p", {}, UI.el("b", {}, "Ask yourself first: "), f.ask_first) : "", UI.el("p", {}, UI.el("b", {}, "Do: "), f.action), f.moments.length ? jumps(f.moments) : "")))),
        diff.more_fixes ? UI.el("p", { className: "note" }, CHANGES.moreFixes(diff)) : ""),
      UI.el("div", { className: "card", "data-part": "silences" }, UI.el("h2", {}, "Silent moments and pauses"), UI.el("ul", { className: "changelist" }, ...CHANGES.silenceRows(diff).map((r) => UI.el("li", { "data-silence": r.key }, UI.el("p", { className: "changetop" }, UI.el("b", {}, r.label)),
        UI.el("div", { className: "changepair" }, ...[["Old", r.old], ["New", r.new]].map(([name, s]) => UI.el("div", {}, UI.el("span", { className: "note" }, name), s.moments.length ? jumps(s.moments) : UI.el("span", { className: "vsval" }, s.none))))))), UI.el("p", { className: "note" }, CHANGES.SILENCE_NOTE)),
      views ? UI.el("div", { className: "card", "data-part": "framing" }, UI.el("h2", {}, "Shots with the same framing"), UI.el("div", { className: "changepair" }, ...[["Old", views.old], ["New", views.new]].map(([name, s]) => UI.el("div", {}, UI.el("span", { className: "note" }, name), UI.el("span", { className: "vsval" }, s.text || s.none), s.moments.length ? jumps(s.moments) : ""))), UI.el("p", { className: "note" }, CHANGES.FRAMING_NOTE)) : "",
      UI.el("h2", { className: "over" }, "Watch them together"), UI.el("p", { className: "note over" }, "Both cuts use the same time scale. Press a strip to go to that moment. After a part you cut out, the two no longer show the same scene at the same time."), card,
      UI.el("div", { className: "card" }, UI.el("h2", {}, "Every number"), UI.el("p", { className: "note" }, diff.compared_with ? `The scores stand next to ${diff.compared_with}.` : "You chose no comparison, so there are no scores."),
        UI.el("table", { className: "vstable" }, UI.el("caption", { className: "hidden" }, "The old and the new cut, with the change under the new number"),
          UI.el("thead", {}, UI.el("tr", {}, UI.el("th", { scope: "col" }, UI.el("span", { className: "hidden" }, "Measure")), UI.el("th", { scope: "col" }, "Old"), UI.el("th", { scope: "col" }, "New"))),
          UI.el("tbody", {}, ...diff.numbers.map((r) => UI.el("tr", { "data-row": r.key, className: ["hook", "pacing"].includes(r.key) ? "bigscore" : "" }, UI.el("th", { scope: "row" }, r.label), value(r.old.show), value(r.new.show, ["same", "can't compare"].includes(r.show) ? "" : r.show)))))),
      UI.el("div", { className: "card" }, UI.el("h2", {}, "Keep this report"), UI.el("p", {}, "The file is made on this computer. Nothing is uploaded."), PANEL.exports({ kind: "diff", made: V.today(), diff, videos }))));
  }

  function open() {
    const box = document.getElementById("changes");
    if (box.childElementCount) return; // the result stays when you come back
    let busy = false;
    const old = V.picker("The old cut", "ch-old", "Choose the old cut, or drop it here", "The version from before your edit."), next = V.picker("The new cut", "ch-new", "Choose the new cut, or drop it here", "The version you have now.");
    const say = UI.el("p", { className: "note", role: "status" }), bar = UI.el("progress", { max: 1, value: 0, hidden: true, "aria-label": "Measuring the videos" }), result = UI.el("div", { className: "vsresult", "aria-live": "polite" });
    const words = ["old", "new"].map((which) => UI.el("input", { type: "file", id: `ch-said-${which}`, accept: ".srt,.vtt,.json,.txt" }));
    const bench = PACKPAGE.select("ch-bench"), go = UI.el("button", { className: "go" }, "Show what changed");
    const swap = UI.el("button", { className: "plain", type: "button", "data-act": "swap", hidden: true, onclick: () => { const [a, b] = [old.value, next.value]; if (busy) return; const said = words.map((w) => w.files); words[0].files = said[1]; words[1].files = said[0]; old.set(b); next.set(a); say.textContent = "Swapped. Press “Show what changed” again."; } }, "Swap old and new");
    old.after = next.after = () => { say.textContent = ""; swap.hidden = !old.value || !next.value; };
    const form = UI.el("form", { className: "card checkform", onsubmit: async (e) => {
      e.preventDefault();
      if (busy) return;
      const files = [old.value, next.value], bad = !files[0] ? "Choose the old cut first." : !files[1] ? "Choose the new cut first." : V.error(files[0]) || V.error(files[1]);
      if (bad) { say.textContent = bad; return; }
      const against = PACKS.bench(bench.value, L), said = [];
      for (const [i, input] of words.entries()) {
        const file = input.files[0];
        try { if (file?.size > 2_000_000) throw new Error("This transcript is too long."); said[i] = file ? HOOK.read(await file.text()) : null; } catch (err) { say.textContent = `${file.name}: ${err.message}`; return; }
      }
      busy = go.disabled = swap.disabled = old.input.disabled = next.input.disabled = true; bar.hidden = false; bar.value = 0;
      let now = "";
      try {
        for (const [i, file] of files.entries()) {
          now = file.name;
          say.textContent = `Measuring the ${i ? "new" : "old"} cut on this computer. Long or sharp videos can take a minute.`;
          if (!seen.has(file)) seen.set(file, await SIGNALS.file(file, (part) => { bar.value = (i + part) / 2; }));
        }
        now = "";
        paint(result, files.map((f, i) => ({ ...seen.get(f), name: f.name, ...(said[i] && { opening: said[i] }) })), files, against);
        say.textContent = "Done. The comparison is below.";
        if (location.hash === "#changes") result.scrollIntoView({ block: "start" });
      } catch (err) { UI.complain(say, err, now ? `${now}: ` : ""); }
      busy = go.disabled = swap.disabled = old.input.disabled = next.input.disabled = false; bar.hidden = true;
    } }, UI.el("h2", {}, "The old cut"), old.drop, UI.el("h2", {}, "The new cut"), next.drop, UI.el("div", { className: "libpick" }, UI.el("label", { htmlFor: "ch-bench" }, "Score both next to"), bench),
      UI.el("details", { className: "changesaid" }, UI.el("summary", {}, "Add what is said, to find pauses in the talking"), UI.el("p", { className: "note" }, "Subtitles or a transcript with times: SRT, VTT, or the JSON from Whisper. The files stay on this computer."), ...words.map((input, i) => UI.el("div", {}, UI.el("label", { htmlFor: input.id }, `Transcript of the ${i ? "new" : "old"} cut`), input))),
      UI.el("div", { className: "acts" }, go, swap), bar, say);
    for (const type of ["dragover", "drop"]) addEventListener(type, (e) => { if (!box.hidden) e.preventDefault(); }); // a missed drop must not open the video instead of this page
    // Dropped beside the fields: two files are the old and the new cut, one file goes in the first empty field.
    box.ondrop = (e) => { const files = [...e.dataTransfer.files]; if (busy || !files.length) return; if (files.length > 1) { old.set(files[0]); next.set(files[1]); } else (old.value ? next : old).set(files[0]); old.after(); };
    box.replaceChildren(UI.el("h1", { className: "small" }, "Old and new cut"),
      UI.el("p", { className: "lead" }, "Did your edit work? Give the version from before and the version you have now. You see which measured problems are gone, which are new, and what to do next."), V.switchLinks("changes"), form, result);
  }

  globalThis.CHANGESPAGE = { open };
})();
