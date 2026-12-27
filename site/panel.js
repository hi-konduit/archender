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
  function diagnosis(d, previewUrl, video = null, signals = null) {
    if (!d && !video) return null;
    const { el } = globalThis.UI, shown = d || { ...video, shots: globalThis.REPORT.shots(video) };
    return el("div", { className: "diagnosis" },
      d ? el("div", { className: "scores" }, score(el, "hook", d), score(el, "pacing", d)) : "",
      d?.meaning ? el("p", { className: "note meaning" }, d.meaning) : "",
      globalThis.TIMELINE.draw(shown, signals, previewUrl),
      signals ? signalTable(el, signals, d?.pack) : "");
  }

  // Save buttons: the file is built here from the report and downloaded on this computer only.
  function exports(report) {
    const { el } = globalThis.UI;
    const say = el("p", { className: "note export-say", role: "status" });
    function save(ext) {
      const E = globalThis.EXPORT;
      const name = report.kind === "versus"
        ? `${report.versus?.a?.name || "Video A"} vs ${report.versus?.b?.name || "Video B"}`
        : report.name;
      const file = E.filename(name, ext), text = ext === "json" ? E.json(report) : E.markdown(report);
      const url = URL.createObjectURL(new Blob([text], { type: ext === "json" ? "application/json" : "text/markdown" }));
      const link = el("a", { href: url, download: file });
      link.style.display = "none";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      say.textContent = `Saved ${file}.`;
    }
    return el("div", { className: "acts" },
      el("button", { className: "plain", type: "button", "data-export": "md", onclick: () => save("md") }, "Save as Markdown"),
      el("button", { className: "plain", type: "button", "data-export": "json", onclick: () => save("json") }, "Save as JSON"),
      say);
  }

  globalThis.PANEL = { diagnosis, exports };
})();
