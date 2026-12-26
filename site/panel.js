// Draws the hook and pacing scores, the cut timeline and the save buttons for a checked video.
// A score is speed, not quality: the panel only shows the numbers that report.js counted.
(() => {
  const OPENING = 3; // the first 3 seconds are the opening, same as report.js
  const round1 = (n) => Math.round(n * 10) / 10;
  // 0:07.2. Rounds in tenths first, so 59.96 is 1:00.0 and never 0:60.0.
  function clock(seconds) {
    const t = Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * 10)), tenths = t % 10, whole = (t - tenths) / 10;
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}.${tenths}`;
  }
  const tickClock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const word = (n) => { const v = round1(n); return `${v} second${v === 1 ? "" : "s"}`; };
  // Tick labels every 5 seconds on a wide bar, every 10 on a phone, every 20 for long videos, so they never overlap.
  const tickStep = (seconds, width) => {
    const per5 = width / Math.max(1, seconds) * 5; // pixels for 5 seconds; a label like "0:45" is about 30px
    return per5 >= 34 ? 5 : per5 * 2 >= 34 ? 10 : 20;
  };
  const at = (node, prop, value) => { node.style.setProperty(prop, value); return node; };

  function part(el, p) {
    return el("div", { className: "part" },
      el("dt", {}, p.label),
      el("dd", { className: "show" }, p.show),
      el("dd", { className: "against" }, `Breakouts ${p.showHits} · Others ${p.showOthers}`),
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

  // The player, the cut bar, its ticks and the line that says which cut is chosen.
  function timeline(el, d, previewUrl) {
    const seconds = Math.max(Number.isFinite(d.seconds) && d.seconds > 0 ? d.seconds : 1, 0.001), cuts = d.cuts || [];
    const pct = (t) => Math.max(0, Math.min(100, (t / seconds) * 100));
    const video = el("video", { controls: true, muted: true, playsInline: true, preload: "metadata", src: previewUrl, "aria-label": "Preview of your video" });
    const head = el("div", { className: "timeline-head" }, el("span", { className: "opening-label" }, "Opening"));
    const bar = el("div", { className: "cutbar" }), shot = (d.shots || []).find((s) => s.longest);
    bar.append(at(el("span", { className: "opening" }), "width", `${d.opening ? pct(d.opening.seconds) : pct(OPENING)}%`));
    if (shot) {
      const x = pct(shot.to);
      bar.append(at(at(el("span", { className: "longest-shot" }), "left", `${pct(shot.from)}%`), "width", `${x - pct(shot.from)}%`));
      head.append(at(el("span", { className: "longest-label" }, `Longest shot ${round1(shot.seconds)} s`),
        "left", `max(60px, min(calc(${x}% - 42px), calc(100% - 128px)))`)); // sits right of the "Opening" label, near the line
    }
    const playhead = el("span", { className: "playhead" }), status = el("p", { className: "note cutstatus", role: "status" },
      cuts.length ? "Press a line to jump to that cut." : "We found no cuts in this video.");
    const ticks = el("div", { className: "ticks" });
    const drawTicks = () => {
      const width = bar.clientWidth || 300, step = tickStep(seconds, width), key = `${step}:${Math.round(width)}`;
      if (ticks.dataset.key === key) return;
      ticks.dataset.key = key;
      const list = [];
      for (let t = 0; t <= seconds + 1e-6; t += step) {
        if (t > 0 && pct(t) > 88 && width * (1 - t / seconds) < 34) continue; // the end label would sit on the one before it
        const x = pct(t), tick = el("span", { className: "tick" }, tickClock(t));
        tick.style.left = `${x}%`;
        if (x > 94) tick.style.transform = "translateX(-100%)"; else if (x > 0) tick.style.transform = "translateX(calc(-50% + 1.5px))"; // 1.5px keeps the first and second label apart
        list.push(tick);
      }
      ticks.replaceChildren(...list);
    };
    drawTicks();
    const marks = [];
    const pick = (i) => {
      const time = cuts[i], next = cuts[i + 1] ?? seconds;
      video.pause();
      if (video.readyState >= 1) video.currentTime = time;
      else { video.currentTime = time; video.addEventListener("loadedmetadata", () => { video.currentTime = time; }, { once: true }); }
      marks.forEach((m, j) => { m.setAttribute("aria-pressed", String(j === i)); m.tabIndex = j === i ? 0 : -1; });
      playhead.style.left = `${pct(time)}%`;
      status.textContent = `Cut ${i + 1} of ${cuts.length}, at ${clock(time)}. This shot lasts ${word(Math.max(0, next - time))}.`;
    };
    // Roving tabindex: the group is one Tab stop, and Left/Right move between marks.
    const focusAt = (i) => {
      const j = Math.max(0, Math.min(marks.length - 1, i));
      marks.forEach((m, k) => { m.tabIndex = k === j ? 0 : -1; });
      marks[j].focus();
    };
    cuts.forEach((time, i) => {
      const mark = at(el("button", { className: "cutmark", type: "button", "data-time": String(time),
        "aria-label": `Cut ${i + 1} at ${clock(time)}`, "aria-pressed": "false", tabIndex: i === 0 ? 0 : -1 }), "left", `${pct(time)}%`);
      mark.onclick = () => pick(i);
      mark.onkeydown = (e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); focusAt(i + (e.key === "ArrowRight" ? 1 : -1)); }
        else if (e.key === "Home" || e.key === "End") { e.preventDefault(); focusAt(e.key === "Home" ? 0 : marks.length - 1); }
      };
      marks.push(mark);
      bar.append(mark);
    });
    bar.append(playhead);
    // The touch area follows the spacing between marks, never under 14px and never over 22px.
    const fit = () => {
      const w = Math.max(14, Math.min(22, bar.clientWidth / Math.max(1, marks.length)));
      marks.forEach((m) => { m.style.width = `${w}px`; });
      drawTicks();
    };
    if (globalThis.ResizeObserver) new ResizeObserver(fit).observe(bar); else fit();
    const follow = () => { playhead.style.left = `${pct(video.currentTime)}%`; };
    video.addEventListener("timeupdate", follow);
    video.addEventListener("seeked", follow);
    return el("section", { className: "card timeline-card" }, el("h2", {}, "Cut timeline"),
      el("div", { className: "cut-layout" }, video,
        el("div", { className: "timeline" }, head, bar, ticks, status)));
  }

  function diagnosis(d, previewUrl) {
    if (!d) return null;
    const { el } = globalThis.UI;
    return el("div", { className: "diagnosis" },
      el("div", { className: "scores" }, score(el, "hook", d), score(el, "pacing", d)),
      d.meaning ? el("p", { className: "note meaning" }, d.meaning) : "",
      timeline(el, d, previewUrl));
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
