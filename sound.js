// Listens to the sound of a video on this computer: how loud it is, where it goes silent, and what the first 3 seconds do.
// No AI and no upload. The browser decodes the file and this counts.
(() => {
  const RATE = 48000; // samples a second. The browser converts every file to this.
  const STEP = RATE / 50; // 0.02 seconds: how exactly silence is timed
  const DEAD = 0.6; // seconds of silence that count as dead air (it has to be longer than this)
  const OPENING = 3;
  const UNDER = 25; // dB under the video's own loudness that counts as silent...
  const QUIETEST = -60, LOUDEST = -40; // ...but always between these two levels
  const FLOOR = -80; // the lowest level written down
  const FLAT = 5; // dB the sound has to jump in the opening, or it is flat
  const LOW = 3; // dB under the video's own loudness that the loudest moment of the opening may stay, or it is a quiet opening
  const round1 = (n) => Math.round(n * 10) / 10;
  const dB = (power) => (power > 0 ? Math.max(FLOOR, 10 * Math.log10(power)) : FLOOR);
  const mean = (list, from = 0, to = list.length) => { let sum = 0; for (let i = from; i < to; i++) sum += list[i]; return to > from ? sum / (to - from) : 0; };

  // The two filters of ITU-R BS.1770 at 48000 samples a second. They weigh sound the way ears do.
  const FILTERS = [
    [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
    [1, -2, 1, -1.99004745483398, 0.99007225036621],
  ];
  function weighed(samples) {
    let out = samples;
    for (const [b0, b1, b2, a1, a2] of FILTERS) {
      const next = new Float64Array(out.length);
      for (let i = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0; i < out.length; i++) {
        const x = out[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        next[i] = y; x2 = x1; x1 = x; y2 = y1; y1 = y;
      }
      out = next;
    }
    return out;
  }

  // Loudness of the whole video in LUFS: blocks of 0.4 seconds, without the silent and the very quiet ones. null when nothing is heard.
  function loudness(channels) {
    const hop = RATE / 10, count = Math.floor(channels[0].length / hop), power = new Float64Array(count);
    for (const samples of channels) {
      const w = weighed(samples);
      for (let k = 0; k < count; k++) { let sum = 0; for (let i = k * hop; i < (k + 1) * hop; i++) sum += w[i] * w[i]; power[k] += sum / hop; }
    }
    const lufs = (p) => -0.691 + 10 * Math.log10(p);
    let blocks = Array.from({ length: Math.max(0, count - 3) }, (_, i) => mean(power, i, i + 4)).filter((p) => p > 0 && lufs(p) > -70);
    if (!blocks.length) return null;
    const gate = lufs(mean(blocks)) - 10;
    blocks = blocks.filter((p) => lufs(p) > gate);
    return lufs(mean(blocks));
  }

  // channels: one Float32Array for each speaker, 48000 samples a second. seconds: how long the picture is.
  // energy: the level in dB for every tenth of a second. quiet: the dead air. hook: what the first 3 seconds do.
  function analyse(channels, seconds) {
    const steps = Math.max(1, Math.round(seconds * 50)), power = new Float64Array(steps); // sound that ends early leaves silence
    for (const samples of channels) for (let k = 0; k < steps; k++) {
      const from = k * STEP, to = Math.min(samples.length, from + STEP);
      let sum = 0;
      for (let i = from; i < to; i++) sum += samples[i] * samples[i];
      power[k] = Math.max(power[k], sum / STEP); // the louder speaker counts
    }
    const lufs = loudness(channels.map((s) => s.subarray(0, Math.round(seconds * RATE))));
    const energy = Array.from({ length: Math.ceil(steps / 5) }, (_, i) => Math.round(dB(mean(power, i * 5, Math.min(steps, i * 5 + 5)))));
    if (lufs === null) return { lufs, energy, quiet: [{ from: 0, to: round1(seconds) }], hook: null };

    const silent = Math.max(QUIETEST, Math.min(LOUDEST, lufs - UNDER)), quiet = [];
    for (let k = 0, from = -1; k <= steps; k++) {
      if (k < steps && dB(power[k]) < silent) { if (from < 0) from = k; continue; }
      if (from >= 0 && (k - from) / 50 > DEAD) quiet.push({ from: round1(from / 50), to: round1(k / 50) });
      from = -1;
    }
    return { lufs: round1(lufs), energy, quiet, hook: hook(power, silent) };
  }

  // rise: the biggest jump of the sound in the first 3 seconds, and when (at). start: the first sound.
  // against: how much louder the opening is than the rest. flat: "still" (no jump), "low" (never as loud as the video itself) or "".
  function hook(power, silent) {
    const end = Math.min(power.length, OPENING * 50), level = (from, to) => Math.max(silent, dB(mean(power, from, Math.min(to, power.length))));
    let rise = 0, at = 0, top = silent;
    for (let k = 10; k < end; k++) { const jump = level(k, k + 10) - level(k - 10, k); if (jump > rise) { rise = jump; at = k; } }
    for (let k = 0; k + 20 <= end; k++) top = Math.max(top, level(k, k + 20));
    const start = power.findIndex((p) => dB(p) >= silent), rest = power.subarray(end);
    const usual = level(0, power.length);
    return {
      start: round1(Math.max(0, start) / 50), rise: round1(rise), at: round1(at / 50),
      against: rest.length >= 50 ? round1(level(0, end) - level(end, power.length)) : null,
      flat: end < OPENING * 50 ? "" : top < usual - LOW ? "low" : rise < FLAT ? "still" : "",
    };
  }

  // null when the file has no sound, or sound this browser can't read. The browser does not say which.
  async function file(source, seconds) {
    const Context = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    if (!Context) return null;
    try {
      const data = await source.arrayBuffer();
      const sound = await new Context(1, 1, RATE).decodeAudioData(data);
      return analyse(Array.from({ length: Math.min(2, sound.numberOfChannels) }, (_, i) => sound.getChannelData(i)), seconds);
    } catch { return null; }
  }

  globalThis.SOUND = { file, analyse, RATE, DEAD, FLOOR };
})();
