// Plays two videos at the same time, with one button, one slider and one line over both strips.
// A side without a file (a library video, or one from a pack) has no picture here: only its line moves.
(() => {
  const NEAR = 0.04, FAR = 0.25; // seconds between the two: under NEAR is fine, over FAR we jump, between them one runs a little faster or slower
  const PUSH = 0.06; // how much faster or slower
  const FRAME = 1 / 30; // a browser does not say how many frames a video has, so one small step is this long
  const open = new Set(); // every pair on the page, to stop them when you leave

  // sides: two of { tag, name, file: File or null, seconds, track: the element with the strip and the lanes }. longest: the seconds that fill the width of a track.
  // Gives { node, seek(time), stop() }, or null when no side has a file. stop() lets go of the files.
  function draw(sides, longest) {
    const { el } = globalThis.UI, { clock } = globalThis.TIMELINE;
    const films = sides.filter((s) => s.file).map((s) => { const url = URL.createObjectURL(s.file); return { ...s, url, video: el("video", { src: url, playsInline: true, preload: "auto", muted: true, tabIndex: -1, "aria-label": `Video ${s.tag}: ${s.name}` }) }; });
    if (!films.length) return null;
    const lead = films.reduce((a, b) => (b.seconds > a.seconds ? b : a)), others = films.filter((f) => f !== lead), end = lead.seconds; // the longer video sets the time
    const both = films.length > 1, name = both ? "both" : films[0].tag, say = el("p", { className: "note", role: "status" });
    const lines = sides.map((s) => { const line = el("span", { className: "twinline", "aria-hidden": "true" }); s.track.classList.add("twintrack"); s.track.append(line); return { line, seconds: s.seconds }; });
    const button = el("button", { className: "go", type: "button", "data-act": "play" }, `Play ${name}`), time = el("span", { className: "twintime" });
    const slider = el("input", { type: "range", min: 0, max: Math.round(end * 10) / 10, step: 0.1, value: 0, "aria-label": both ? "Position in both videos" : `Position in video ${films[0].tag}` });
    let playing = false, now = 0, turn = 0; // turn: only the last press of Play may move the line

    function place(t) {
      now = Math.max(0, Math.min(end, t));
      for (const { line, seconds } of lines) line.style.left = `${Math.min(now, seconds) / longest * 100}%`; // a shorter video waits at its end
      slider.value = now; slider.setAttribute("aria-valuetext", clock(now)); time.textContent = `${clock(now)} of ${clock(end)}`;
      films.forEach((f) => f.frame?.classList.toggle("over", now > f.seconds));
    }
    const halt = () => { if (playing) place(lead.video.currentTime); playing = false; button.textContent = `Play ${name}`; films.forEach((f) => { f.video.pause(); f.video.playbackRate = 1; }); };
    // Moves all videos. They stop, so you can look at the two pictures.
    function seek(t) {
      halt();
      place(t);
      for (const f of films) f.video.currentTime = Math.min(now, Math.max(0, f.seconds - 0.05));
    }
    // Keeps the other video at the time of the longest one.
    function follow(mine) {
      if (!playing || mine !== turn || !node.isConnected) return;
      const t = lead.video.currentTime;
      for (const f of others) {
        const v = f.video, off = v.currentTime - t;
        if (t >= f.seconds - 0.05 || v.ended || v.seeking) continue;
        if (Math.abs(off) > FAR) { v.currentTime = t; v.playbackRate = 1; }
        else v.playbackRate = Math.abs(off) < NEAR ? 1 : off > 0 ? 1 - PUSH : 1 + PUSH;
        if (v.paused) v.play().catch(() => {});
      }
      place(t);
      requestAnimationFrame(() => follow(mine));
    }
    async function play() {
      if (now >= end - 0.1) seek(0);
      const mine = ++turn;
      playing = true; button.textContent = "Pause"; say.textContent = "";
      try {
        await Promise.all(films.filter((f) => f === lead || now < f.seconds - 0.05).map((f) => f.video.play()));
        follow(mine);
      } catch (e) {
        if (e.name === "AbortError" || mine !== turn) return; // paused before it could start
        halt(); say.textContent = "This browser can't play one of these videos.";
      }
    }
    button.onclick = () => (playing ? halt() : play());
    lead.video.addEventListener("ended", () => { halt(); place(end); });
    lead.video.addEventListener("pause", () => { if (playing && lead.video.paused && !lead.video.ended) halt(); }); // a media key, or the browser itself. A late message from before you pressed Play finds the video playing.
    slider.oninput = () => seek(Number(slider.value));
    for (const { track } of sides) {
      const go = (e) => { const r = track.getBoundingClientRect(); seek((e.clientX - r.left) / r.width * longest); };
      let held = false;
      track.addEventListener("pointerdown", (e) => { if (e.button) return; held = true; track.setPointerCapture(e.pointerId); go(e); });
      track.addEventListener("pointermove", (e) => { if (held) go(e); });
      for (const type of ["pointerup", "pointercancel"]) track.addEventListener(type, () => { held = false; });
      track.addEventListener("click", () => focus()); // from here on the keys work
    }

    // One sound at a time: two voices together can't be judged.
    let heard = films[0].tag;
    const voices = [...films.map((f) => f.tag), "Off"].map((tag) => el("button", { type: "button", "data-hear": tag, "aria-pressed": "false", onclick: (e) => { hear(tag); if (e.detail) focus(); } }, tag)); // after a mouse press Space must play, not press this button again
    function hear(tag) {
      heard = tag;
      films.forEach((f) => { f.video.muted = f.tag !== heard; });
      voices.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.hear === heard)));
    }
    hear(heard);

    // The keys work only while the player has the focus, so they never take a key from the rest of the page or from a screen reader.
    const told = el("p", { className: "hidden", role: "status" }), focus = () => node.focus({ preventScroll: true });
    function step(by) {
      const on = playing;
      if (on) place(lead.video.currentTime);
      seek(now + by);
      if (on && Math.abs(by) >= 1 && now < end - 0.1) play(); // a jump goes on playing, one frame stops to look
    }
    function press(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const key = e.key.toLowerCase(), voice = voices[Number(e.code.match(/^(?:Digit|Numpad)([1-9])$/)?.[1] ?? key) - 1];
      if (key === " " && e.target.closest("button")) return; // Space presses the button that has the focus
      const jump = { j: -1, l: 1, arrowleft: -FRAME, arrowright: FRAME }[key];
      if (key === " " || key === "k") { if (!e.repeat) { button.onclick(); told.textContent = playing ? "Playing" : `Paused at ${clock(now)}`; } }
      else if (jump) { step(jump); if (!e.repeat) told.textContent = clock(now); }
      else if (voice && !e.shiftKey) { hear(voice.dataset.hear); told.textContent = heard === "Off" ? "Sound off" : `Sound: ${heard}`; }
      else return;
      e.preventDefault();
    }
    button.setAttribute("aria-keyshortcuts", "Space K"); voices.forEach((b, i) => b.setAttribute("aria-keyshortcuts", String(i + 1)));
    const keys = el("p", { className: "twinkeys" }, el("span", { className: "keysoff" }, "Press a video to use the keys"), ...[[["Space"], "play"], [["J", "L"], "1 second"], [["←", "→"], "1 frame"], [voices.map((_, i) => String(i + 1)), "sound"]]
      .map(([names, what]) => el("span", {}, ...names.map((k) => el("kbd", {}, k)), ` ${what}`)));

    films.forEach((f) => { f.frame = el("figure", { className: "twinframe" }, f.video, el("figcaption", {}, el("span", { className: "pill" }, f.tag), el("span", { className: "twinend" }, "Already over"))); });
    const node = el("div", { className: "twin", tabIndex: 0, role: "group", "aria-live": "off", "aria-label": `Player for ${both ? "both videos" : `video ${films[0].tag}`}. Space plays and pauses, J and L jump 1 second, the left and right arrows go 1 frame, ${voices.map((b, i) => `${i + 1} is ${b.dataset.hear === "Off" ? "no sound" : `sound ${b.dataset.hear}`}`).join(", ")}.`, onkeydown: press }, el("div", { className: "twinscreens" }, ...films.map((f) => f.frame)),
      el("div", { className: "twinbar" }, button, slider, time), el("div", { className: "zonepick", role: "group", "aria-label": "Which sound you hear" }, el("span", { className: "note" }, "Sound"), ...voices), keys, say, told,
      both ? "" : el("p", { className: "note" }, `We only have the numbers of ${sides.find((s) => !s.file).tag}, not the video. Its line moves along on the strip.`));
    const pair = { node, seek, focus, stop: () => { halt(); open.delete(pair); films.forEach((f) => { f.video.removeAttribute("src"); f.video.load(); URL.revokeObjectURL(f.url); }); }, halt };
    open.add(pair);
    place(0);
    return pair;
  }

  globalThis.addEventListener?.("hashchange", () => open.forEach((pair) => pair.halt())); // no sound from a page you left
  globalThis.TWIN = { draw };
})();
