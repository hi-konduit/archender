// Compares two videos side by side: a file of yours and a library video or another file.
// Both sides use the numbers from measure.js, so a library video needs no file. Nothing is uploaded.
(() => {
  const L = globalThis.LIBRARY, C = globalThis.CHECK, R = globalThis.REPORT;
  const GROUPS = [["breakout", "Breakouts"], ["famous", "Famous creators"], ["normal", "Normal"], ["flop", "Flops"]];
  const BIG = ["hook", "pacing"]; // the score cells are larger
  const TYPE = { breakout: "Breakout", famous: "Famous creator", normal: "Normal", flop: "Flop" };
  const WORKING = ["Comparing your video on this computer…", "Comparing the second video on this computer…"];
  const pad = (n) => String(n).padStart(2, "0");
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }; // today's date here, not UTC
  let kind = "story", waiting = ""; // the page kind, and a library video picked by its link until the page is built; UI loads after this file
  const measured = (id) => L.videos.find((v) => v.id === id && L.measured?.videos?.[id]);
  const error = (file) => (!file ? "Choose a video file first." : file.type && !file.type.startsWith("video/") ? "That is not a video file. Choose another one." : "");

  // The measured videos of one kind as <optgroup>s. The breakout with the most views over normal is first.
  function options(g) {
    const list = C.measured(g, L), top = list.filter((v) => v.type === "breakout").sort((a, b) => b.times_normal - a.times_normal)[0];
    const out = GROUPS.map(([type, label]) => {
      const group = list.filter((v) => v.type === type);
      return group.length && UI.el("optgroup", { label }, ...group.map((v) => UI.el("option", { value: v.id }, `${UI.clean(v.title)} · ${UI.times(v.times_normal)}x normal views`)));
    }).filter(Boolean);
    return { out, first: (top || list[0])?.id };
  }

  // The small switch under the title, shaped like the pills in .filters.
  const switchLinks = (open) => UI.el("div", { className: "filters switch", role: "navigation", "aria-label": "Check pages" },
    ...[["check", "Check one video"], ["versus", "Two side by side"], ["changes", "Old and new cut"], ["packs", "Reference packs"]].map(([p, text]) => UI.el("a", { href: `#${p}`, ...(p === open ? { "aria-current": "page" } : {}) }, text)));

  // One file field, like the one on the check page. value = the chosen file.
  function picker(act, inputId, fallback, note) {
    const name = UI.el("strong", {}, fallback), input = UI.el("input", { type: "file", id: inputId, accept: "video/*", className: "hidden", "aria-label": act });
    const drop = UI.el("label", { className: "drop", htmlFor: inputId }, input, name, UI.el("span", { className: "note" }, note));
    const pick = { drop, input, value: null, over: (e) => { e.preventDefault(); drop.classList.toggle("over-it", e.type === "dragover"); } };
    pick.set = (file) => {
      if (!file) return false;
      pick.value = file; name.textContent = file.name; input.setAttribute("aria-label", `${act}: ${file.name}`); drop.classList.add("picked");
      return true;
    };
    input.onchange = () => { if (pick.set(input.files[0])) pick.after(); };
    drop.ondragover = drop.ondragleave = pick.over;
    drop.ondrop = (e) => { e.stopPropagation(); pick.over(e); if (!input.disabled && pick.set(e.dataTransfer.files[0])) pick.after(); };
    pick.after = () => {};
    return pick;
  }

  function page(box) {
    if (box.childElementCount) return;
    const say = UI.el("p", { className: "note", role: "status" }), bar = UI.el("progress", { max: 1, value: 0, hidden: true, "aria-label": "Measuring the videos" });
    let busy = false;
    const dropA = picker("Your video", "vs-file-a", "Choose a video, or drop it here", "Up to 3 minutes. Your video stays on this computer.");
    const dropB = picker("The other video", "vs-file-b", "Choose the other video, or drop it here", "Up to 3 minutes. This video stays on this computer.");
    dropA.after = dropB.after = () => (say.textContent = "");
    const select = UI.el("select", { id: "vs-ref", onchange: () => (say.textContent = "") });
    const libBox = UI.el("div", { className: "libpick" }, UI.el("label", { htmlFor: "vs-ref" }, "A Short from the library"), select);
    const fileBox = UI.el("div", { className: "libpick" }, dropB.drop);
    const SOURCES = [["library", "A Short from the library"], ["file", "Another file"], ["pack", "A video from a pack"]];
    const bench = globalThis.PACKPAGE.select("vs-bench");
    fileBox.append(UI.el("label", { htmlFor: "vs-bench" }, "Score both next to"), bench);
    const packRef = UI.el("select", { id: "vs-pack", className: "pick", onchange: () => (say.textContent = "") });
    const packBox = UI.el("div", { className: "libpick" }, UI.el("label", { htmlFor: "vs-pack" }, "A video from a pack"), packRef,
      UI.el("p", { className: "note" }, "Both videos are scored next to that pack. ", UI.el("a", { href: "#packs" }, "Make a pack"), "."));
    const fillPacks = () => {
      const before = packRef.value;
      packRef.replaceChildren(...[...PACKS.own(), ...PACKS.starters(L)].map((p) => UI.el("optgroup", { label: p.name }, ...p.videos.map((v, i) => UI.el("option", { value: `${p.id}/${i}` }, v.name)))));
      if ([...packRef.options].some((o) => o.value === before)) packRef.value = before; else packRef.selectedIndex = 0;
    };
    fillPacks();
    addEventListener("packschange", fillPacks);
    const sourceInputs = SOURCES.map(([value, text]) => UI.el("input", { type: "radio", name: "vs-source", value, checked: value === "library" }));
    const sources = UI.el("fieldset", { className: "kinds", "aria-label": "Compare it with" },
      ...sourceInputs.map((input, i) => UI.el("label", {}, input, UI.el("span", {}, SOURCES[i][1]))));
    const form = UI.el("form", { className: "card checkform" });
    const kindInputs = Object.entries(UI.KIND).map(([g, n]) => UI.el("input", { type: "radio", name: "vs-kind", value: g, checked: g === kind, onchange: () => { kind = g; fill(); } }));
    const kindsBox = UI.el("fieldset", { className: "kinds" }, UI.el("legend", {}, "What kind of videos are they?"), ...kindInputs.map((input) => UI.el("label", {}, input, UI.el("span", {}, UI.KIND[input.value]))));
    const go = UI.el("button", { className: "go" }, "Compare them"), result = UI.el("div", { className: "vsresult", "aria-live": "polite" });
    libBox.prepend(kindsBox);
    const source = () => sourceInputs.find((r) => r.checked).value, usingFile = () => source() === "file";
    const sync = () => { libBox.hidden = source() !== "library"; fileBox.hidden = !usingFile(); packBox.hidden = source() !== "pack"; };
    const setSource = (value) => { sourceInputs.forEach((r) => (r.checked = r.value === value)); sync(); };
    dropB.after = () => { if (!usingFile()) setSource("file"); say.textContent = ""; }; // a file dropped on B means the second video is a file
    sources.onchange = () => { sync(); say.textContent = ""; };
    function fill(pick) {
      const { out, first } = options(kind);
      select.replaceChildren(...out);
      const want = out.some((g) => [...g.children].some((o) => o.value === pick));
      if (want || first) select.value = want ? pick : first;
    }
    fill(waiting);
    waiting = "";
    sync();
    // A link to #versus/ID on a page that is already open: switch to the library video and its kind.
    box.vsApply = (id) => {
      const v = measured(id);
      if (!v) return;
      kind = v.genre; kindInputs.find((r) => r.value === kind).checked = true;
      setSource("library");
      fill(id); say.textContent = "";
    };

    const work = (on) => { busy = go.disabled = dropA.input.disabled = on; dropB.input.disabled = on && usingFile(); };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (busy) return;
      const from = source(), fileB = from === "file", ref = select.value, at = packRef.value.lastIndexOf("/"), pack = from === "pack" ? PACKS.bench(packRef.value.slice(0, at), L) : null;
      const useKind = fileB ? PACKS.bench(bench.value, L) : pack || kind;
      const bad = error(dropA.value) || (fileB ? (dropB.value ? error(dropB.value) : "Choose a video file first.") : from === "pack" ? (pack ? "" : "Pick a video from a pack first.") : !measured(ref) ? "Pick a library video first." : "");
      if (bad) { say.textContent = bad; return; }
      const first = dropA.value, second = dropB.value; // the files as they were when the button was pressed
      work(true); bar.hidden = false; bar.value = 0;
      try {
        if (!globalThis.MEASURE) throw new Error("The measuring code did not load. Reload this page.");
        const measure = async (file, text, from, to) => { say.textContent = text; return SIGNALS.file(file, (part) => { bar.value = from + (to - from) * part; }); };
        const gotA = await measure(first, WORKING[0], 0, fileB ? 0.5 : 1);
        const fromA = { ...gotA, name: first.name };
        let fromB, typeB, labelB;
        if (fileB) { const gotB = await measure(second, WORKING[1], 0.5, 1); fromB = { ...gotB, name: second.name }; typeB = "mine"; }
        else if (pack) { fromB = pack.videos[Number(packRef.value.slice(at + 1))]; typeB = "normal"; labelB = `From “${pack.name}”`; }
        else { const v = measured(ref); fromB = { name: UI.clean(v.title), ...L.measured.videos[ref] }; typeB = v.type; labelB = TYPE[v.type]; }
        bar.value = 1;
        paint(result, { a: fromA, b: fromB, typeB, labelB, files: [first, fileB ? second : null] }, useKind);
        say.textContent = "Done. The comparison is below.";
        if (location.hash === "#versus") result.scrollIntoView({ block: "start" });
      } catch (err) { globalThis.UI.complain(say, err); }
      work(false); bar.hidden = true;
    };
    form.append(UI.el("h2", {}, "Your video"), dropA.drop, UI.el("h2", {}, "Compare with"), sources, libBox, fileBox, packBox, go, bar, say);
    for (const type of ["dragover", "drop"]) addEventListener(type, (e) => { if (!box.hidden) e.preventDefault(); }); // a missed drop must not open the video instead of this page
    box.ondrop = (e) => dropA.drop.ondrop(e); // dropped beside both fields: it is your video
    box.replaceChildren(UI.el("h1", { className: "small" }, "Side by side"),
      UI.el("p", { className: "lead" }, "Put two edits next to each other: your video and a real Short, another file, or a video from a pack."), switchLinks("versus"), form, result);
  }

  // Two edits in one card: the players on top, and a strip with sound and movement for each, on one time scale.
  // sides: two of { tag, v, type, note, file }. v: { name, seconds, cuts, signals }. Gives { card, twin }: twin is null when there is no file to play.
  function edits(sides) {
    const longest = Math.max(...sides.map((s) => s.v.seconds)), count = (n, one, many) => `${n || "No"} ${n === 1 ? one : many}`;
    const lane = (name, text, node) => UI.el("div", { className: "vslane", "data-lane": name }, UI.el("span", { className: "lane-name" }, text), node);
    const pauses = (s) => s.flags.filter((f) => f.kind === "pause").map((f) => ({ from: f.at, to: f.to })); // only known with a transcript
    const views = (v) => globalThis.FRAMING.rows(v)?.look ?? [], light = (s) => s.light ?? [];
    const lanes = ({ signals: s, cuts }) => (!s ? [UI.el("p", { className: "note vsnone" }, "Sound and movement: not measured.")] : [
      lane("sound", s.sound ? "Sound" : "Sound: none found", s.sound ? globalThis.TIMELINE.curve("sound", s.sound.energy, longest, `Sound level. ${count(s.sound.quiet.length, "gap", "gaps")} of dead air.${pauses(s).length ? ` ${count(pauses(s).length, "pause", "pauses")} in the talking.` : ""}`, [...s.sound.quiet, ...pauses(s)]) : ""),
      lane("motion", "Movement", globalThis.TIMELINE.curve("motion", s.motion, longest, `Movement. ${count(s.still.length, "long still part", "long still parts")}.${views({ ...s, cuts }).length ? ` ${count(views({ ...s, cuts }).length, "row", "rows")} of shots with the same framing.` : ""}${light(s).length ? ` ${count(light(s).length, "row", "rows")} of shots where the light jumps.` : ""}`, [...s.still, ...views({ ...s, cuts }), ...light(s)].sort((x, y) => x.from - y.from)))]);
    const drawn = sides.map((s) => ({ ...s, name: s.v.name, seconds: s.v.seconds, track: UI.el("div", {}, UI.strip({ type: s.type, changes: s.v.cuts, length: s.v.seconds }, longest), ...lanes(s.v)) }));
    const twin = globalThis.TWIN.draw(drawn, longest);
    return { twin, card: UI.el("div", { className: "card vsstrips" }, twin ? twin.node : "", ...drawn.map((s) => UI.el("div", { className: `vsside ${s.type}` },
      UI.el("p", { className: "vstop" }, UI.el("span", { className: "pill" }, s.tag), UI.el("span", { className: "title" }, s.name)), s.track, UI.scale(s.note, `${UI.clock(s.seconds)} long`)))) };
  }

  // The result, top to bottom: strips on one time scale, the table, the rhythm, the claims, the meaning and the report card.
  let playing = null; // the players of the last result
  function paint(result, { a, b, typeB, labelB, files }, useKind) {
    const versus = R.versus(a, b, useKind, L), panel = globalThis.PANEL, meaning = versus.a.diagnosis ?? versus.b.diagnosis;
    playing?.stop();
    const { card, twin } = edits([{ tag: "A", v: versus.a, type: "mine", note: "", file: files[0] }, { tag: "B", v: versus.b, type: typeB, note: labelB || "", file: files[1] }]);
    playing = twin;
    const cell = (text, fast) => UI.el("td", {}, UI.el("span", { className: "vsval" }, text), fast ? UI.el("span", { className: "vsfast" }, "Faster") : null);
    const table = UI.el("table", { className: "vstable" },
      UI.el("caption", { className: "hidden" }, "Both videos, one row after the other. “Faster” marks the faster side."),
      UI.el("thead", {}, UI.el("tr", {}, UI.el("th", { scope: "col" }, UI.el("span", { className: "hidden" }, "Measure")), UI.el("th", { scope: "col" }, "A"), UI.el("th", { scope: "col" }, "B"))),
      UI.el("tbody", {}, ...versus.rows.map((r) => UI.el("tr", { className: BIG.includes(r.key) ? "bigscore" : "" }, UI.el("th", { scope: "row" }, r.label), cell(r.a, r.faster === "a"), cell(r.b, r.faster === "b")))));
    const keep = panel ? UI.el("div", { className: "card" }, UI.el("h2", {}, "Keep this report"), UI.el("p", {}, "The file is made on this computer. Nothing is uploaded."),
      panel.exports({ kind: "versus", made: today(), versus, alone: !useKind })) : "";
    result.replaceChildren(UI.el("div", { className: "versus" },
      UI.el("h2", { className: "over" }, "The two edits"), UI.el("p", { className: "note over" }, `Each line is a cut. Both videos use the same time scale. Press a strip to go to that moment.${[versus.a, versus.b].some((v) => v.signals?.sound?.quiet.length || v.signals?.still.length || v.signals?.framing?.runs.length) ? " The marked parts are dead air, a picture that stays still, or shots in a row with the same framing." : ""}`),
      card,
      UI.el("div", { className: "card" }, UI.el("h2", {}, "Numbers side by side"),
        UI.el("p", { className: "note" }, "The scores compare both videos with the same group. “Faster” means more cuts in the opening or shorter waits, never better."), table),
      rhythm(versus.rhythm, typeB === "breakout"),
      UI.el("div", { className: "card" }, UI.el("h2", {}, "What the numbers say"), UI.claims(versus.claims)),
      UI.el("p", { className: meaning ? "note meaning" : "note" }, meaning ? meaning.meaning : useKind ? "The measurements of the library videos are missing, so there are no scores." : "You chose no comparison, so there are no scores."),
      keep));
  }

  // One pair of bars for every 5 seconds: A in ink, B in grey, or in red when B is a breakout. Text for screen readers beside it.
  function rhythm({ step, a, b }, breakout) {
    const n = Math.max(a.length, b.length), top = Math.max(1, ...a, ...b);
    const wide = Math.min(824, innerWidth - (innerWidth <= 680 ? 72 : 96)) - (n - 1) * (innerWidth <= 680 ? 1 : 2); // width of the bars
    const every = [2, 4, 6, 8, 10, 12, 14].find((k) => k * wide / n >= 34) || 14; // labels every 10 seconds when they fit, fewer when long or narrow
    const bar = (cls, count) => UI.el("span", { className: "vsbar" }, UI.el("i", { className: cls, style: `height:${count ? 10 + 90 * count / top : 0}%` }));
    const word = (name, count) => `${name} ${count} cut${count === 1 ? "" : "s"}`;
    const chart = UI.el("div", { className: breakout ? "rhythm breakout" : "rhythm", "aria-hidden": "true" }, ...Array.from({ length: n }, (_, i) =>
      UI.el("span", { className: "vstep" }, UI.el("span", { className: "vpair" }, bar("a", a[i] || 0), bar("b", b[i] || 0)),
        UI.el("span", { className: "vstick" }, i % every ? "" : UI.clock(i * step)))));
    const legend = UI.el("p", { className: breakout ? "vslegend breakout" : "vslegend" }, UI.el("span", {}, UI.el("i", { className: "swa" }), "A"), UI.el("span", {}, UI.el("i", { className: "swb" }), breakout ? "B, a breakout" : "B"));
    return UI.el("div", { className: "card" }, UI.el("h2", {}, "Cut rhythm"),
      UI.el("p", { className: "note" }, `Cuts in every ${step} seconds of the two videos.`), legend, chart,
      UI.el("ol", { className: "hidden" }, ...Array.from({ length: n }, (_, i) => UI.el("li", {}, `${i * step} to ${(i + 1) * step} seconds: ${word("A", a[i] || 0)}, ${word("B", b[i] || 0)}.`))));
  }

  // #versus opens the page on a fresh line. #versus/ID picks that library video as B. An unknown or unmeasured id is ignored.
  function open(id = "") {
    const box = document.getElementById("versus"), v = measured(id);
    if (box.childElementCount) { if (v) box.vsApply(id); return; } // the result stays when you come back
    if (v?.genre && v.genre !== kind) kind = v.genre;
    waiting = v ? id : "";
    page(box);
  }

  globalThis.VERSUS = { page, open, switchLinks, options, picker, error, edits, today };
})();
