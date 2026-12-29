// Puts the cuts, the sound and the movement of one video together, and points at moments worth a second look.
// Every flag is a measured fact with its time. The tip beside it is ordinary editing advice: we have not tested whether it gets views.
(() => {
  const M = globalThis.MEASURE, S = globalThis.SOUND;
  const OPENING = 3;
  const round1 = (n) => Math.round(n * 10) / 10;
  const sec = (n) => { const v = round1(n); return `${v} second${v === 1 ? "" : "s"}`; };
  const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const signed = (n) => (Math.abs(n) < 0.5 ? "As loud as the rest" : `${Math.abs(n)} dB ${n > 0 ? "louder" : "quieter"} than the rest`);
  const middle = (list) => { const s = [...list].sort((a, b) => a - b), i = s.length >> 1; return !s.length ? null : s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
  const total = (list) => list.reduce((sum, q) => sum + q.to - q.from, 0);

  // A whole measured video: { name, seconds, cuts, motion, still, focus, safe, sound }. sound is null without sound.
  // Whatever is undefined was not measured: a saved pack from before focus.js has no focus, one from before safe.js has no safe, one from before framing.js has no framing, one from before light.js has no light, and a typed list of cuts has only cuts.
  async function file(source, onProgress = () => {}) {
    const { seconds, cuts, motion, still, framing, light, focus, safe } = await M.file(source, (part) => onProgress(part * 0.95));
    const sound = await S.file(source, seconds);
    onProgress(1);
    return { name: source.name || "Video", seconds, cuts, motion, still, framing, light, focus, safe, sound };
  }

  // The usual movement: the middle of all steps, without the ones where a cut falls.
  function movement({ motion, cuts }) {
    const cut = new Set(cuts.flatMap((t) => [-1, 0, 1].map((k) => Math.round(t * 10) + k)));
    const n = middle(motion.filter((_, i) => i && !cut.has(i)));
    return n === null ? null : Math.round(n);
  }

  // The rows of the "Sound and movement" table. value: null when there is nothing to count. unit: how to write a range of values.
  const heard = (get) => (v) => (v.sound?.hook ? get(v.sound, v) : null);
  const ROWS = [
    { key: "loudness", label: "Loudness", get: heard((s) => s.lufs), show: (n) => `${n} LUFS` },
    { key: "opening_sound", label: "Sound in the first 3 seconds", get: heard((s) => s.hook.against), show: signed },
    { key: "sound_jump", label: "Biggest sound jump in the first 3 seconds", get: heard((s) => s.hook.rise), show: (n) => `${n} dB` },
    { key: "dead_air", label: "Dead air", get: heard((s) => s.quiet.length), show: (n) => count(n, "gap") },
    { key: "dead_share", label: "Dead air, share of the video", get: heard((s, v) => Math.round(100 * total(s.quiet) / v.seconds)), show: (n) => `${n}%` },
    { key: "movement", label: "Movement, share of the picture", get: (v) => (v.motion ? movement(v) : null), show: (n) => `${n}%` },
    { key: "still", label: "Nothing moves for over 4 seconds", get: (v) => (v.still ? v.still.length : null), show: (n) => count(n, "time") },
    { key: "framing", label: "Cuts that keep the framing, estimate", get: (v) => (v.framing && v.cuts.length ? Math.round((100 * v.framing.same) / v.cuts.length) : null), show: (n) => `${n}% of the cuts` },
    { key: "covered", label: "Text under app buttons, estimate", get: (v) => globalThis.SAFE.check(v.safe)?.worst ?? null, show: (n) => `${n}% of the time with text` },
    { key: "soft_back", label: "Soft background, estimate", get: (v) => v.focus?.back ?? null, show: (n) => `${n}% of the still parts` },
    { key: "smear", label: "Motion blur, estimate", get: (v) => v.focus?.smear ?? null, show: (n) => `${n}% of the moving parts` },
  ];
  // How one row is called and written, for a number that is not from a video itself, such as a middle.
  const about = (key) => { const { label, show } = ROWS.find((r) => r.key === key); return { label, format: (n) => show(round1(n)) }; };
  const SOUND_ROWS = ["loudness", "opening_sound", "sound_jump", "dead_air", "dead_share"];
  const missing = (v, key) => (key === "framing" ? (v.framing ? "No cuts" : "Not measured") : key === "covered" ? (v.safe ? "No text found" : v.safe === null ? "Not a 9:16 video" : "Not measured") : ["soft_back", "smear"].includes(key) ? (v.focus ? "Too little to judge" : v.focus === null ? "Video too small to judge" : "Not measured") : SOUND_ROWS.includes(key) && v.sound !== undefined ? (v.sound && !v.sound.hook ? "Silent" : v.sound ? "Too short" : "No sound found") : v.motion ? "Too short" : "Not measured");
  const rows = (v) => ROWS.map(({ key, label, get, show }) => { const value = get(v); return { key, label, value, show: value === null ? missing(v, key) : show(value) }; });

  // The same rows with the lowest and highest number of a pack beside them. range is "" when the pack has no such number.
  function beside(v, pack) {
    return rows(v).map((row, i) => {
      const values = pack.map((p) => ROWS[i].get(p)).filter((n) => n !== null).sort((a, b) => a - b), show = ROWS[i].show;
      const range = !values.length ? "Not measured" : values[0] === values.at(-1) ? show(values[0]) : `${show(values[0])} to ${show(values.at(-1))}`;
      return { ...row, range };
    });
  }

  const and = (words) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0]);
  const UNDER = { "Top bar": "the top bar", "Name and caption": "the name and caption", Buttons: "the buttons" };
  // Where the text can go so that none of the three apps covers it.
  function move(under) {
    const { FREE } = globalThis.SAFE, up = under.includes("Name and caption"), down = under.includes("Top bar"), whole = (n) => Math.round(n), pixels = (n) => Math.round(n * 19.2 / 10) * 10;
    return [up && `Move the text up, so that it ends at least ${whole(100 - FREE.bottom)}% above the bottom edge (${pixels(100 - FREE.bottom)} of 1920 pixels).`, down && `Move the text down, so that it starts at least ${whole(FREE.top)}% below the top edge (${pixels(FREE.top)} of 1920 pixels).`, !up && under.includes("Buttons") && `Keep the text ${whole(100 - FREE.right)}% away from the right edge, or make it narrower.`].filter(Boolean).join(" ");
  }

  function flags(v) {
    const out = [], quiet = v.sound?.quiet || [], end = v.seconds;
    if (v.sound === null) out.push({ kind: "mute", at: 0, to: end, title: "No sound found", text: "This file has no sound, or sound that this browser can't read.", fix: "Check that the sound was switched on when you exported the video." });
    else if (v.sound && !v.sound.hook) out.push({ kind: "mute", at: 0, to: end, title: "The video is silent", text: "There is a sound track, but nothing can be heard in it.", fix: "Check that the sound was switched on when you exported the video." });
    else if (v.sound) {
      for (const q of quiet) {
        const long = sec(q.to - q.from), first = q.from < 0.05, last = q.to >= end - 0.05;
        out.push({ kind: "dead", at: q.from, to: q.to, title: `Dead air for ${long}`,
          text: first ? `The first sound comes at ${sec(q.to)}.` : last ? `The sound stops ${long} before the end.` : `Nothing can be heard for ${long}.`,
          fix: first ? "Start the video at the first sound, or put a sound on the first picture." : last ? "End the video where the sound ends, or let the music run to the last picture." : "Cut the gap shorter, or keep music or room sound under it. If the silence is on purpose, leave it." });
      }
      const { flat, rise, at } = v.sound.hook, covered = quiet[0] && quiet[0].from < 0.05 && quiet[0].to >= OPENING;
      if (flat && !covered) out.push({ kind: "flat", at: 0, to: OPENING, title: "Flat sound in the first 3 seconds",
        text: flat === "low" ? "The opening never gets as loud as the rest of the video." : `The sound stays almost level. Its biggest jump is ${rise} dB${rise ? `, at ${sec(at)}` : ""}.`,
        fix: flat === "low" ? "Start on a louder moment, or turn the first words up." : "Let one thing stand out early: the first word, a hit, or the start of the music." });
    }
    for (const s of v.still || []) out.push({ kind: "still", at: s.from, to: s.to, title: `Nothing moves for ${sec(s.to - s.from)}`, text: "The picture stays the same: no cut, no zoom and no new caption.", fix: "Cut to another shot, zoom in slowly, or put new text on the screen." });
    for (const r of v.light || []) out.push({ kind: "light", at: r.from, to: r.to, title: `The light jumps back and forth for ${r.levels.length} shots`, text: `Bright and dark take turns at every cut. How light the shots are, from 0 to 100: ${r.levels.join(", ")}.`,
      fix: "Give shots of the same place and time the same light. If every jump goes to another place or time in the story, leave it." });
    const tall = Boolean(v.safe);
    for (const r of globalThis.FRAMING?.rows(v)?.look || []) {
      const change = globalThis.FRAMING.starts(r, v.cuts);
      out.push({ kind: "framing", at: r.from, to: r.to, title: `${r.shots} shots in a row with the same framing`, text: `The camera view stays almost the same through ${count(r.shots - 1, "cut")}, by our estimate.`,
        fix: tall ? "Show something new: another moment, place or thing. Sliding the crop or changing the light is no new view. If the same view is on purpose, leave it." : `Change the view in the shot${change.length === 1 ? "" : "s"} at ${and(change.map(sec))}: go closer, go wider or use another angle. If the same view is on purpose, leave it.` });
    }
    for (const m of globalThis.SAFE.check(v.safe)?.moments || []) out.push({ kind: "covered", at: m.from, to: m.to, title: "Text where the app puts its own things",
      text: `${and(m.apps.map((id) => globalThis.SAFE.APPS[id].name))} would put ${and(m.under.map((n) => UNDER[n]))} on your text here, by our estimate.`, fix: move(m.under) });
    // Pauses in the talking, only with a transcript. Where nothing at all can be heard, the dead air flag already says it.
    for (const p of globalThis.HOOK.stops(v.opening, end)?.long || []) {
      const long = p.to - p.from, silent = total(quiet.map((q) => ({ from: Math.max(q.from, p.from), to: Math.max(p.from, q.from, Math.min(q.to, p.to)) })));
      if (silent > long / 2) continue;
      out.push({ kind: "pause", at: p.from, to: p.to, title: `${v.opening.times === "line" ? "About " : ""}${sec(long)} without talking`, text: `Between “${p.after}” and “${p.before}”.${v.sound?.hook ? " There is still sound, such as music or an effect." : ""}`,
        fix: "If the picture tells the story here, leave it. If nothing happens, cut it shorter." });
    }
    return out.sort((a, b) => a.at - b.at || a.to - b.to);
  }

  // Everything the page and the report files need. null when only the cuts are known.
  function report(v, pack = null) {
    if (v.sound === undefined && !v.motion) return null;
    return { rows: pack ? beside(v, pack) : rows(v), flags: flags(v), sound: v.sound ?? null, motion: v.motion || [], still: v.still || [], ...(v.framing !== undefined && { framing: v.framing }), ...(v.light !== undefined && { light: v.light }), ...(v.focus !== undefined && { focus: v.focus }), ...(v.safe !== undefined && { safe: v.safe }) };
  }

  const NOTE = "Dead air means more than 0.6 seconds with almost no sound. A pause in the talking with music under it is not dead air. With a transcript we also point at every pause of 1.5 seconds or more. Movement is the share of the picture that changes in a tenth of a second. Soft background and motion blur are estimates from how wide the outlines are: very plain pictures, fog or a poor upload can fool them. Text under app buttons is an estimate too: we find where your captions sit, but no app says how much of a normal post it covers. The same framing is an estimate: 3 or more shots in a row where the outlines, the busy places and the light sit in the same spots. It misses about 1 in 4 repeats, and it can't know if you did it on purpose. In a 9:16 video such a row is flagged only when it is slow and almost nothing moves, because one steady view is easy to follow. The light jumps when 4 or more short shots in a row flip between bright and dark: we count how light the pictures are, and can't know if the story asks for it. The flags are measured. The tips are ordinary editing advice, and we did not test whether they get more views.";
  globalThis.SIGNALS = { file, rows, about, beside, flags, move, report, NOTE };
})();
