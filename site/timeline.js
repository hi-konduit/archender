// The edit timeline: cuts, sound and movement on one time scale, tied to the video player.
// Press or drag anywhere on it to move the player. A flag jumps to its moment and opens a tip.
(() => {
  const OPENING = 3, LOWEST = -60; // dB at the bottom of the sound lane
  const NS = "http://www.w3.org/2000/svg";
  const round1 = (n) => Math.round(n * 10) / 10;
  // 0:07.2. Rounds in tenths first, so 59.96 is 1:00.0 and never 0:60.0.
  function clock(seconds) {
    const t = Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * 10)), tenths = t % 10, whole = (t - tenths) / 10;
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}.${tenths}`;
  }
  const tickClock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const word = (n) => { const v = round1(n); return `${v} second${v === 1 ? "" : "s"}`; };
  // Tick labels every 5 seconds on a wide bar, every 10 on a phone, every 20 for long videos, so they never overlap.
  const LABEL = 32, SPACE = 4; // pixels: a label like "0:45", and the least room between two
  const tickStep = (seconds, width) => {
    const per5 = width / Math.max(1, seconds) * 5, least = LABEL * 1.5 + SPACE; // the first label starts at 0:00, the others have their time in the middle
    return per5 >= least ? 5 : per5 * 2 >= least ? 10 : 20;
  };
  const at = (node, prop, value) => { node.style.setProperty(prop, value); return node; };

  // How high a number is drawn, from 0 to 100. Small movements are drawn a bit bigger, or they would be invisible.
  const HEIGHT = {
    sound: (level) => 100 * Math.max(0, Math.min(1, (level - LOWEST) / -LOWEST)),
    motion: (share) => 100 * Math.sqrt(Math.max(0, Math.min(100, share)) / 100),
  };
  // One curve as a filled shape: one number for every tenth of a second. longest: seconds that fill the whole width. marked: stretches to point out.
  function curve(kind, values, longest, label, marked = []) {
    const svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path"), wide = Math.max(1, Math.round(longest * 10));
    for (const [k, v] of Object.entries({ class: `curve ${kind}`, viewBox: `0 0 ${wide} 100`, preserveAspectRatio: "none", ...(label ? { role: "img", "aria-label": label } : { "aria-hidden": "true" }) })) svg.setAttribute(k, v);
    path.setAttribute("d", `M0 100${values.map((n, i) => { const y = round1(100 - HEIGHT[kind](n)); return `L${i} ${y}H${i + 1}`; }).join("")}V100Z`);
    svg.append(path);
    for (const { from, to } of marked) {
      const r = document.createElementNS(NS, "rect");
      for (const [k, v] of Object.entries({ class: "marked", x: round1(from * 10), y: 0, width: round1((to - from) * 10), height: 100 })) r.setAttribute(k, v);
      svg.append(r);
    }
    return svg;
  }

  // The viewers as a filled line. The top of the lane is 100%, or the highest number when loops push it over 100%.
  function audience({ points, assumed_start }, longest) {
    const svg = document.createElementNS(NS, "svg"), top = Math.max(100, ...points.map((p) => p.percent)), xy = (p) => `${round1(p.at * 10)} ${round1(100 - p.percent / top * 100)}`, wide = Math.max(1, Math.round(longest * 10));
    for (const [k, v] of Object.entries({ class: "curve audience", viewBox: `0 0 ${wide} 100`, preserveAspectRatio: "none", role: "img", "aria-label": `Viewers still watching: ${points[0].percent}% at ${clock(points[0].at)}, ${points.at(-1).percent}% at ${clock(points.at(-1).at)}` })) svg.setAttribute(k, v);
    const path = (cls, d) => { const p = document.createElementNS(NS, "path"); p.setAttribute("class", cls); p.setAttribute("d", d); svg.append(p); };
    const known = assumed_start ? points.slice(1) : points;
    path("area", `M${round1(points[0].at * 10)} 100L${points.map(xy).join("L")}V100Z`);
    path("line", `M${known.map(xy).join("L")}`);
    if (assumed_start) path("line assumed", `M${points.slice(0, 2).map(xy).join("L")}`); // the start at 100% is not from the person
    return svg;
  }

  // What the app puts over your video, drawn on the player. text: the rows from safe.js, or [] when there are none. Gives the player, the buttons and show(time).
  const ZONES = "archender-zones"; // the app you looked at last
  function zones(video, text) {
    const { el } = globalThis.UI, S = globalThis.SAFE, put = (node, z) => { for (const [k, v] of Object.entries({ left: z.left, top: z.top, width: z.right - z.left, height: z.bottom - z.top })) node.style[k] = `${v}%`; return node; };
    const layer = el("div", { className: "zones", "aria-hidden": "true", hidden: true }), rows = el("div", {}), say = el("p", { className: "note zones-say", role: "status" }), found = S.check(text);
    let app = null, now = 0;
    const show = (time) => {
      now = time;
      rows.replaceChildren(...(app ? text.filter((t) => t.from <= time + 0.05 && t.to > time + 0.05).map((t) => put(el("span", { className: `textbox${S.covered(t, app) ? " bad" : ""}` }), t)) : []));
    };
    const pick = (id) => {
      app = id;
      buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.zones === (id || "off"))));
      layer.hidden = !id;
      layer.replaceChildren(...(id ? [...S.APPS[id].zones.map((z) => put(el("span", { className: "zone" }, z.name), z)), ...S.APPS[id].ads.map((z) => put(el("span", { className: "adzone" }), z)), rows] : []));
      const a = id && found?.apps[id];
      say.textContent = !id ? "" : `${!text.length ? "We found no captions or titles in this video." : a.share ? `${a.name} would cover your text ${a.share}% of the time it is on the screen.` : `${a.name} would leave your text free.`} Red is our estimate for a normal post. The striped part is what the app also wants free in paid ads.`;
      try { sessionStorage.setItem(ZONES, id || ""); } catch { /* it only has to be pressed again */ }
      show(now);
    };
    const buttons = [["", "Off"], ["tiktok", "TikTok"], ["reels", "Reels"], ["shorts", "Shorts"]].map(([id, name]) => el("button", { type: "button", "data-zones": id || "off", "aria-pressed": "false", onclick: () => pick(id || null) }, name));
    let last = "";
    try { last = sessionStorage.getItem(ZONES) || ""; } catch { /* no storage */ }
    pick(S.APPS[last] ? last : null);
    return { show, node: el("div", { className: "player" }, el("div", { className: "screen" }, video, layer), el("div", { className: "zonepick", role: "group", "aria-label": "Show what the app covers" }, el("span", { className: "note" }, "App buttons"), ...buttons), say) };
  }

  // video: { seconds, cuts, longest } and signals from signals.js, or null when only the cuts are known.
  // viewers: the plan's retention part (next.js), or null: a lane with the viewers, and every sharp drop shaded in all lanes.
  function draw({ seconds: length, cuts = [], shots = [] }, signals, previewUrl, viewers = null) {
    const { el } = globalThis.UI;
    const seconds = Math.max(Number.isFinite(length) && length > 0 ? length : 1, 0.001);
    const pct = (t) => Math.max(0, Math.min(100, (t / seconds) * 100));
    const video = el("video", { controls: true, playsInline: true, preload: "metadata", src: previewUrl, "aria-label": "Preview of your video" });
    const player = signals?.safe ? zones(video, signals.safe) : null; // only for a 9:16 video
    const head = el("div", { className: "timeline-head" }, el("span", { className: "opening-label" }, "Opening"));
    const lanes = el("div", { className: "lanes" }), bar = el("div", { className: "cutbar lane" }), shot = shots.find((s) => s.longest);
    const opening = () => at(el("span", { className: "opening" }), "width", `${pct(OPENING)}%`); // the first 3 seconds, shaded in every lane
    bar.append(opening());
    if (shot) {
      const x = pct(shot.to);
      bar.append(at(at(el("span", { className: "longest-shot" }), "left", `${pct(shot.from)}%`), "width", `${x - pct(shot.from)}%`));
      head.append(at(el("span", { className: "longest-label" }, `Longest shot ${round1(shot.seconds)} s`),
        "left", `max(60px, min(calc(${x}% - 42px), calc(100% - 128px)))`)); // sits right of the "Opening" label, near the line
    }
    const status = el("p", { className: "note cutstatus", role: "status" }, cuts.length ? "Press a line to jump to that cut, or drag to move through the video." : "We found no cuts in this video.");

    // The playhead is a slider: drag it, or move it with the arrow keys.
    const playhead = el("span", { className: "playhead", role: "slider", tabIndex: 0, "aria-label": "Position in the video", "aria-valuemin": 0, "aria-valuemax": round1(seconds) });
    const place = (time) => { playhead.style.left = `${pct(time)}%`; playhead.setAttribute("aria-valuenow", round1(time)); playhead.setAttribute("aria-valuetext", clock(time)); player?.show(time); };
    place(0);
    let wanted = null; // a time asked for before the player knows the video
    const seek = (time) => {
      const to = Math.max(0, Math.min(seconds, time));
      video.pause();
      if (video.readyState < 1) wanted = to;
      video.currentTime = to;
      place(to);
    };
    video.addEventListener("loadedmetadata", () => { if (wanted !== null) video.currentTime = wanted; wanted = null; });
    const follow = () => { place(video.currentTime); if (!video.paused && !video.ended && video.isConnected) requestAnimationFrame(follow); };
    video.addEventListener("play", follow);
    video.addEventListener("seeked", () => { if (!dragging) follow(); });
    playhead.onkeydown = (e) => {
      const step = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5, PageUp: 5, PageDown: -5 }[e.key], to = e.key === "Home" ? 0 : e.key === "End" ? seconds : step && Number(playhead.getAttribute("aria-valuenow")) + step;
      if (to === undefined) return;
      e.preventDefault();
      calm();
      seek(to);
      status.textContent = shotAt(Math.max(0, Math.min(seconds, to)));
    };

    // Dragging. A press on a cut or a flag stays a press on that button, until the finger or the mouse moves: then it is a drag.
    const MOVED = 5; // pixels
    let dragging = false, pressed = null, dragged = false;
    const under = (e) => { const r = lanes.getBoundingClientRect(); return (e.clientX - r.left) / r.width * seconds; };
    const shotAt = (time) => { const n = cuts.filter((t) => t <= time).length; return `${clock(time)}, in shot ${n + 1} of ${cuts.length + 1}.`; };
    const drag = (e) => { const to = Math.max(0, Math.min(seconds, under(e))); seek(to); status.textContent = shotAt(to); };
    const begin = (e) => { dragging = true; lanes.setPointerCapture(e.pointerId); calm(); drag(e); };
    lanes.onpointerdown = (e) => {
      dragged = false;
      if (e.button) return;
      if (e.target.closest("button")) pressed = { x: e.clientX, id: e.pointerId };
      else begin(e);
    };
    lanes.onpointermove = (e) => {
      if (dragging) drag(e);
      else if (pressed?.id === e.pointerId && Math.abs(e.clientX - pressed.x) > MOVED) { dragged = true; begin(e); }
    };
    lanes.onpointerup = lanes.onpointercancel = () => { dragging = false; pressed = null; };
    lanes.onpointerleave = () => { if (!dragging) pressed = null; };
    lanes.addEventListener("click", (e) => { if (dragged && e.detail) e.stopPropagation(); dragged = false; }, true); // the end of a drag is no press, but the Enter key always is

    // Cuts. The group is one Tab stop, and Left/Right move between the marks.
    const marks = [];
    const calm = (kept) => { marks.forEach((m) => m.setAttribute("aria-pressed", String(m === kept))); if (!kept) status.textContent = ""; };
    const pick = (i) => {
      openFlag(-1);
      calm(marks[i]);
      marks.forEach((m, j) => { m.tabIndex = j === i ? 0 : -1; });
      seek(cuts[i]);
      status.textContent = `Cut ${i + 1} of ${cuts.length}, at ${clock(cuts[i])}. This shot lasts ${word(Math.max(0, (cuts[i + 1] ?? seconds) - cuts[i]))}.`;
    };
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

    // Sound and movement, with the flagged stretches marked in their own lane.
    const lane = (name, node) => el("div", { className: "lane-box" }, el("span", { className: "lane-name" }, name), node);
    const fallen = (viewers?.drops || []).map((d) => ({ kind: "drop", at: d.from, to: d.to, title: `Viewers fall from ${d.before}% to ${d.after}%`, text: d.text })).sort((a, b) => a.at - b.at);
    const flags = [...fallen, ...(signals?.flags || [])], spans = [], items = [];
    const watching = el("div", { className: "lane viewers" });
    if (viewers) watching.append(audience(viewers, seconds));
    const sound = el("div", { className: "lane" }), motion = el("div", { className: "lane" });
    if (signals?.sound) sound.append(curve("sound", signals.sound.energy, seconds)); else sound.append(el("span", { className: "lane-empty" }, "No sound found"));
    if (signals) motion.append(curve("motion", signals.motion, seconds));
    if (signals?.sound) sound.append(opening());
    motion.append(opening());
    function openFlag(i, jump) {
      items.forEach((item, j) => { item.button.setAttribute("aria-expanded", String(j === i)); item.tip.hidden = j !== i; spans[j].classList.toggle("on", j === i); });
      if (i < 0 || !jump) return;
      calm();
      seek(flags[i].at);
      status.textContent = `${clock(flags[i].at)}: ${flags[i].title}.`;
      if (video.getBoundingClientRect().top < 0) video.scrollIntoView({ block: "start" }); // on a phone the player may be above the screen
    }
    flags.forEach((f, i) => {
      const toggle = () => openFlag(i, true);
      const span = at(at(el("button", { className: `flagspan ${f.kind}`, type: "button", tabIndex: -1, "aria-hidden": "true", title: `${clock(f.at)} ${f.title}`, onclick: toggle }), "left", `${pct(f.at)}%`), "width", `${pct(f.to) - pct(f.at)}%`);
      if (["framing", "light"].includes(f.kind)) bar.insertBefore(span, marks[0] ?? null); // behind the cuts it is about
      else (f.kind === "drop" ? watching : ["still", "covered"].includes(f.kind) ? motion : sound).append(span);
      spans.push(span);
      const tip = el("div", { className: "flagtip", id: `flag-${i}-${Math.random().toString(36).slice(2)}`, hidden: true }, el("p", {}, f.text), f.fix ? el("p", {}, el("b", {}, "Try this: "), f.fix) : "");
      const button = el("button", { type: "button", className: "flag", "data-flag": f.kind, "data-time": String(f.at), "aria-expanded": "false", "aria-controls": tip.id, onclick: toggle },
        el("span", { className: "flagtime" }, clock(f.at)), el("span", {}, f.title));
      items.push({ button, tip, node: el("li", {}, button, tip) });
    });
    const shade = fallen.map((f) => at(at(el("span", { className: "dropshade", "aria-hidden": "true" }), "left", `${pct(f.at)}%`), "width", `${pct(f.to) - pct(f.at)}%`));
    lanes.append(...shade, ...(viewers ? [lane("Viewers still watching", watching)] : []), signals || viewers ? lane("Cuts", bar) : bar, ...(signals ? [lane("Sound", sound), lane("Movement", motion)] : []), playhead);

    const ticks = el("div", { className: "ticks" });
    const drawTicks = () => {
      const width = lanes.clientWidth || 300, step = tickStep(seconds, width), key = `${step}:${Math.round(width)}`;
      if (ticks.dataset.key === key) return;
      ticks.dataset.key = key;
      const list = [];
      let taken = -SPACE; // where the last label ends
      for (let t = 0; t <= seconds + 1e-6; t += step) {
        const x = pct(t), left = x / 100 * width - (x > 94 ? LABEL : x > 0 ? LABEL / 2 : 0);
        if (left < taken + SPACE) continue;
        taken = left + LABEL;
        const tick = el("span", { className: "tick" }, tickClock(t));
        tick.style.left = `${x}%`;
        if (x > 94) tick.style.transform = "translateX(-100%)"; else if (x > 0) tick.style.transform = "translateX(-50%)";
        list.push(tick);
      }
      ticks.replaceChildren(...list);
    };
    // The touch area follows the spacing between marks, never under 14px and never over 22px.
    const fit = () => {
      const w = Math.max(14, Math.min(22, lanes.clientWidth / Math.max(1, marks.length)));
      marks.forEach((m) => { m.style.width = `${w}px`; });
      drawTicks();
    };
    drawTicks();
    if (globalThis.ResizeObserver) new ResizeObserver(fit).observe(lanes); else fit();
    const part = (title, list, none) => el("div", { className: "flags" }, el("h3", {}, title), list.length ? el("ol", { tabIndex: -1 }, ...list.map((i) => i.node)) : el("p", { className: "note" }, none));
    const dropped = !viewers ? "" : part(fallen.length ? `${fallen.length} sharp viewer drop${fallen.length === 1 ? "" : "s"}` : "No sharp viewer drop", items.slice(0, fallen.length), "Your viewers leave slowly, without a moment that stands out.");
    const n = flags.length - fallen.length;
    const found = !signals ? "" : part(n ? `${n} moment${n === 1 ? "" : "s"} to look at` : "Nothing flagged", items.slice(fallen.length), "We found no dead air, no flat opening, no long still picture, no repeated framing, no jumping light and no covered text.");
    return el("section", { className: "card timeline-card" }, el("h2", {}, signals ? "Edit timeline" : "Cut timeline"),
      el("div", { className: "cut-layout" }, player ? player.node : video, el("div", { className: "timeline" }, head, lanes, ticks, status, dropped, found)));
  }

  globalThis.TIMELINE = { draw, curve, clock };
})();
