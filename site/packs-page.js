// The page where people make, save, share and delete reference packs, and the "Compare it with" list on the other pages.
(() => {
  const L = globalThis.LIBRARY, P = globalThis.PACKS;
  const IDEAS = ["Minecraft SMP", "Gaming", "Vlogs", "Cooking", "Edits", "Tech"];
  const pad = (n) => String(n).padStart(2, "0");
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const cutsOf = (n) => `${n} cut${n === 1 ? "" : "s"}`;
  const done = new WeakMap(); // measured files, so a second try does not measure them again

  // A video of a pack as a row. One from the library links to its page; your own has no picture, because we don't keep any.
  const asRow = (v) => (v.id ? UI.same({ ...L.videos.find((x) => x.id === v.id), seconds: v.seconds, cuts: v.cuts, now: MEASURE.features(v) }) : { ...v, type: "normal", changes: v.cuts, length: v.seconds });
  const row = (v, longest, i) => UI.el("div", { className: "card row packrow" }, UI.el("span", { className: "packtile", "aria-hidden": "true" }, String(i + 1)), UI.el("span", { className: "body" },
    UI.el("span", { className: "top" }, UI.el("span", { className: "title" }, v.name)),
    UI.strip(v, longest), UI.scale(`${cutsOf(v.cuts.length)} · New shot every ${MEASURE.features(v).gap} s`, `${UI.clock(v.seconds)} long`)));

  // The "Compare it with" list. It follows the saved packs.
  function select(id) {
    const node = UI.el("select", { id, className: "pick" });
    let touched = false;
    const option = (value, text) => UI.el("option", { value }, text), group = (label, options) => (options.length ? [UI.el("optgroup", { label }, ...options)] : []);
    const fill = () => {
      const before = node.value, own = P.own();
      node.replaceChildren(
        ...group("Your packs", own.map((p) => option(p.id, p.name))),
        ...group("Real Shorts from the library", Object.entries({ story: "Story videos", business: "Small business videos", explainer: "Explainers" }).map(([g, n]) => option(g, n))),
        ...group("Starter packs", P.starters(L).map((p) => option(p.id, p.name))),
        ...group("No comparison", [option("none", "Just measure my video")]));
      const still = [...node.options].some((o) => o.value === before);
      node.value = touched && still ? before : own[0]?.id || "story"; // your newest pack first
    };
    node.onchange = () => { touched = true; };
    node.choose = (value) => { if (![...node.options].some((o) => o.value === value)) return false; node.value = value; touched = true; return true; };
    fill();
    addEventListener("packschange", fill);
    P.ready();
    return node;
  }
  const choose = (node, value) => P.ready().then(() => node?.choose(value));

  function save(pack) {
    const url = URL.createObjectURL(new Blob([P.write(pack)], { type: "application/json" })), link = UI.el("a", { href: url, download: EXPORT.filename(`pack ${pack.name}`, "json") });
    link.style.display = "none";
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return link.download;
  }

  // The middle and the range of every number, so you see what these videos have in common.
  const profile = (pack) => UI.el("details", { className: "how packprofile" }, UI.el("summary", {}, "What these videos have in common"),
    UI.el("table", { className: "vstable" }, UI.el("caption", { className: "hidden" }, `The numbers of “${pack.name}”`),
      UI.el("thead", {}, UI.el("tr", {}, UI.el("th", { scope: "col" }, UI.el("span", { className: "hidden" }, "Measure")), UI.el("th", { scope: "col" }, "Middle"), UI.el("th", { scope: "col" }, "Lowest to highest"))),
      UI.el("tbody", {}, ...REPORT.profile(pack.videos).map((r) => UI.el("tr", { "data-row": r.key }, UI.el("th", { scope: "row" }, r.label), UI.el("td", {}, r.middle), UI.el("td", {}, r.range, r.of < pack.videos.length ? UI.el("span", { className: "note" }, ` (${r.of} of ${pack.videos.length} videos)`) : ""))))),
    UI.el("p", {}, "These are counts, not rules. With so few videos, one odd video moves them a lot."));

  // Rename, take out and add. Every change is saved at once, and the card is drawn again.
  const changing = new Set(), told = new Map(); // packs that are open for a change, and what to say in their card
  function changer(pack, saved) {
    const id = `name-${pack.id}`, field = UI.el("input", { id, maxLength: P.NAME, autocomplete: "off", value: pack.name, className: "packname" }), room = P.MOST - pack.videos.length, few = pack.videos.length <= P.LEAST;
    const bar = UI.el("progress", { max: 1, value: 0, hidden: true, "aria-label": "Measuring the videos" }), box = UI.el("div", { className: "packchange" });
    const work = async (what, change) => {
      const buttons = [...box.querySelectorAll("button, input")].filter((b) => !b.disabled);
      buttons.forEach((b) => (b.disabled = true));
      let text = "";
      try { const next = await change(); text = next ? what(next) : saved.textContent; } catch (err) { UI.complain(saved, err); }
      buttons.forEach((b) => (b.disabled = false)); bar.hidden = true;
      if (!text) return;
      told.set(pack.id, text);
      dispatchEvent(new Event("packschange")); // draws the card again, with the words
      told.delete(pack.id);
      document.querySelector(`[data-pack="${pack.id}"] [data-act=change]`)?.focus();
    };
    const pick = UI.el("input", { type: "file", id: `add-${pack.id}`, accept: "video/*", multiple: true, className: "hidden", disabled: !room, onchange: () => {
      const all = [...pick.files], files = all.filter((f) => !f.type || f.type.startsWith("video/")).slice(0, room), left = all.length - files.length;
      pick.value = "";
      if (!files.length) { saved.textContent = "Those are not video files. Choose others."; return; }
      let more = [];
      work((next) => `${more.length === 1 ? `“${more[0].name}” is added` : `${more.length} videos are added`}. The pack now has ${next.videos.length}.${left ? ` ${left} left out: a pack holds up to ${P.MOST} videos, and only video files.` : ""}`, async () => {
        bar.hidden = false;
        for (const [i, file] of files.entries()) {
          saved.textContent = `Measuring video ${i + 1} of ${files.length}: ${file.name}. Long or sharp videos can take a minute.`;
          if (!done.has(file)) done.set(file, await SIGNALS.file(file, (part) => { bar.value = (i + part) / files.length; }));
          more.push(done.get(file));
        }
        more = more.filter((v) => !pack.videos.some((x) => x.name === v.name && x.seconds === v.seconds && x.cuts.join() === v.cuts.join()));
        if (!more.length) throw new Error("This pack has that video already.");
        return P.change(pack.id, { videos: [...pack.videos, ...more] });
      });
    } });
    box.append(UI.el("form", { className: "packrename", onsubmit: (e) => { e.preventDefault(); if (field.value.trim() === pack.name) return; work((next) => `The pack is now called “${next.name}”.`, () => P.change(pack.id, { name: field.value })); } },
      UI.el("label", { htmlFor: id }, "Name"), field, UI.el("button", { className: "plain" }, "Save name")),
    UI.el("ul", { className: "chosen" }, ...pack.videos.map((v, i) => UI.el("li", {}, UI.el("span", {}, v.name), UI.el("button", { type: "button", className: "plain", "aria-label": `Take out ${v.name}`, disabled: few, onclick: () => work((next) => `“${v.name}” is out. The pack now has ${next.videos.length} videos.`, () => P.change(pack.id, { videos: pack.videos.filter((_, k) => k !== i) })) }, "Take out")))),
    few ? UI.el("p", { className: "note" }, `A pack needs at least ${P.LEAST} videos. Add one before you take one out.`) : "",
    UI.el("div", { className: "acts" }, pick, room ? UI.el("label", { className: "plain", htmlFor: pick.id }, "Add videos") : UI.el("p", { className: "note" }, `This pack is full: ${P.MOST} videos.`)), bar);
    return box;
  }

  function card(pack, say) {
    const longest = Math.max(...pack.videos.map((v) => v.seconds)), heard = pack.videos.some((v) => v.sound?.hook), moved = pack.videos.some((v) => v.motion);
    const facts = [`${pack.videos.length} videos`, `${pack.starter ? "from the library, " : ""}${heard && moved ? "cuts, sound and movement" : moved ? "cuts and movement" : "cuts only"}`];
    const saved = UI.el("p", { className: "note", role: "status" }, told.get(pack.id) || ""); // next to the button, because the list can be longer than the screen
    const remove = pack.starter ? "" : UI.el("button", { className: "plain", type: "button", "data-act": "delete", onclick: async () => {
      if (!remove.dataset.sure) { // a second press deletes
        remove.dataset.sure = "1"; remove.textContent = "Yes, delete it";
        remove.onblur = () => { delete remove.dataset.sure; remove.textContent = "Delete"; };
        return;
      }
      try { await P.remove(pack.id); say.textContent = `“${pack.name}” is deleted.`; } catch (e) { say.textContent = e.message; }
    } }, "Delete");
    const edit = pack.starter ? "" : changer(pack, saved), change = pack.starter ? "" : UI.el("button", { className: "plain", type: "button", "data-act": "change", onclick: () => { edit.hidden = !edit.hidden; edit.hidden ? changing.delete(pack.id) : changing.add(pack.id); change.setAttribute("aria-expanded", String(!edit.hidden)); } }, "Change");
    if (edit) { edit.hidden = !changing.has(pack.id); change.setAttribute("aria-expanded", String(!edit.hidden)); }
    return UI.el("details", { className: "card pack", "data-pack": pack.id }, UI.el("summary", {}, UI.el("span", { className: "title" }, pack.name), UI.el("span", { className: "meta" }, facts.join(" · "))),
      UI.el("div", { className: "packvideos" }, ...pack.videos.map((v) => UI.el("div", {},
        UI.el("p", { className: "vstop" }, v.id ? UI.el("a", { className: "title", href: `#video/${v.id}` }, v.name) : UI.el("span", { className: "title" }, v.name)),
        UI.strip({ type: "normal", changes: v.cuts, length: v.seconds }, longest), UI.scale(cutsOf(v.cuts.length), `${UI.clock(v.seconds)} long`)))),
      profile(pack), edit,
      UI.el("div", { className: "acts" }, UI.el("a", { className: "go", href: `#check/${pack.id}` }, "Check mine against this"),
        UI.el("button", { className: "plain", type: "button", "data-act": "export", onclick: () => { saved.textContent = `Saved ${save(pack)}.`; } }, "Save as a file"), change, remove, saved));
  }

  function open() {
    const box = document.getElementById("packs");
    if (box.childElementCount) return;
    let files = [], busy = false;
    const say = UI.el("p", { className: "note", role: "status" }), listSay = UI.el("p", { className: "note", role: "status" });
    const bar = UI.el("progress", { max: 1, value: 0, hidden: true, "aria-label": "Measuring the videos" });
    const name = UI.el("input", { id: "pack-name", maxLength: P.NAME, autocomplete: "off", placeholder: "Minecraft SMP" });
    const input = UI.el("input", { type: "file", id: "pack-files", accept: "video/*", multiple: true, className: "hidden", onchange: () => { add(input.files); input.value = ""; } });
    const chosen = UI.el("ul", { className: "chosen" }), go = UI.el("button", { className: "go" }, "Measure and save");
    const drop = UI.el("label", { className: "drop", htmlFor: "pack-files" }, input, UI.el("strong", {}, "Choose 2 to 5 videos, or drop them here"), UI.el("span", { className: "note" }, "Up to 3 minutes each. The videos stay on this computer, and only their numbers are saved."));
    function list() {
      chosen.replaceChildren(...files.map((f) => UI.el("li", {}, UI.el("span", {}, f.name),
        UI.el("button", { type: "button", className: "plain", "aria-label": `Take out ${f.name}`, disabled: busy, onclick: () => { files = files.filter((x) => x !== f); say.textContent = ""; list(); } }, "Take out"))));
    }
    function add(more) {
      if (busy) return;
      const all = [...more], videos = all.filter((f) => !f.type || f.type.startsWith("video/")).filter((f) => !files.some((x) => x.name === f.name && x.size === f.size)), room = P.MOST - files.length;
      files = [...files, ...videos.slice(0, room)];
      say.textContent = videos.length > room ? `A pack holds ${P.MOST} videos, so the rest was left out.` : all.length && !videos.length ? "Those are not new video files. Choose others." : "";
      list();
    }
    const over = (e) => { e.preventDefault(); drop.classList.toggle("over-it", e.type === "dragover"); };
    for (const type of ["dragover", "drop"]) addEventListener(type, (e) => { if (!box.hidden) e.preventDefault(); }); // a missed drop must not open the video instead of this page
    Object.assign(box, { ondragover: over, ondragleave: over, ondrop: (e) => { over(e); add(e.dataTransfer.files); } });

    const form = UI.el("form", { className: "card checkform", onsubmit: async (e) => {
      e.preventDefault();
      if (busy) return;
      if (!name.value.trim()) { say.textContent = "Give the pack a name first."; name.focus(); return; }
      if (files.length < P.LEAST) { say.textContent = `Choose at least ${P.LEAST} videos.`; return; }
      const label = name.value, picked = [...files];
      busy = go.disabled = input.disabled = name.disabled = true; bar.hidden = false; bar.value = 0; list();
      let now = "";
      try {
        const videos = [];
        for (const [i, file] of picked.entries()) {
          now = file.name;
          say.textContent = `Measuring video ${i + 1} of ${picked.length}: ${file.name}. Long or sharp videos can take a minute.`;
          if (!done.has(file)) done.set(file, await SIGNALS.file(file, (part) => { bar.value = (i + part) / picked.length; }));
          videos.push(done.get(file));
        }
        now = "";
        const pack = await P.save({ name: label, videos, made: today() });
        files = []; name.value = "";
        say.textContent = P.kept() ? `“${pack.name}” is saved in this browser.` : `“${pack.name}” is ready, but this browser won't keep it. Save it as a file before you close the page.`;
        const made = box.querySelector(`[data-pack="${pack.id}"]`);
        if (made) { made.open = true; if (!box.hidden) made.scrollIntoView({ block: "center" }); }
      } catch (err) { UI.complain(say, err, now ? `${now}: ` : ""); }
      busy = go.disabled = input.disabled = name.disabled = false; bar.hidden = true; list();
    } },
    UI.el("h2", {}, "Make a pack"),
    UI.el("div", {}, UI.el("label", { htmlFor: "pack-name" }, "Name"), name,
      UI.el("div", { className: "ideas" }, ...IDEAS.map((text) => UI.el("button", { type: "button", onclick: () => { if (!busy) name.value = text; } }, text)))),
    drop, chosen, go, bar, say);

    const own = UI.el("div", {}), load = UI.el("input", { type: "file", id: "pack-import", accept: ".json,application/json", className: "hidden", onchange: async () => {
      const file = load.files[0];
      if (!file) return;
      try {
        if (file.size > 8_000_000) throw new Error("This file is too big to be a pack.");
        const pack = await P.save(P.read(await file.text()));
        listSay.textContent = `“${pack.name}” is added.`;
      } catch (err) { listSay.textContent = err.message; }
      load.value = "";
    } });
    const fill = () => {
      const wide = new Set([...own.querySelectorAll("details.pack[open]")].map((d) => d.dataset.pack)), packs = P.own();
      own.replaceChildren(...(packs.length ? packs.map((p) => card(p, listSay)) : [UI.el("p", { className: "note" }, "You have no packs yet.")]));
      own.querySelectorAll("details.pack").forEach((d) => { d.open = wide.has(d.dataset.pack); });
    };
    box.replaceChildren(UI.el("h1", { className: "small" }, "Reference packs"),
      UI.el("p", { className: "lead" }, "Pick a few videos from a creator you admire, in any niche. ArchEnder measures them here, so you can compare your own edits with theirs."), VERSUS.switchLinks("packs"), form,
      UI.el("h2", { className: "over" }, "Your packs"), own,
      UI.el("div", { className: "acts packload" }, load, UI.el("label", { className: "plain", htmlFor: "pack-import" }, "Add a pack from a file"), listSay),
      UI.el("h2", { className: "over" }, "Starter packs"), UI.el("p", { className: "note over" }, "Real Shorts from the library, measured the same way."), ...P.starters(L).map((p) => card(p, listSay)));
    fill();
    addEventListener("packschange", fill);
    P.ready();
  }

  globalThis.PACKPAGE = { open, select, choose, asRow, row };
})();
