// Finds the light jumping back and forth between bright and dark from shot to shot, such as day, night, day, night. No AI: it counts how light the small pictures of measure.js are.
// Two ways to count: 4 flips in a row (5 shots) when the whole picture jumps, or 3 flips (4 shots) when the sky at the top jumps with it, as from day to night.
(() => {
  const W = 36, T = 64, SKY = 16; // the size of the pictures from measure.js, and the rows of the top quarter, where the sky mostly is
  const SHORT = 4.5; // seconds: a longer shot gives the eye time to get used to the light
  const ROW = 4; // the fewest shots in a row, each the opposite of the one before, when the sky flips too
  const ROW_ANY = 5; // and when only the whole picture does: 4 such shots also happen by chance, with one white drawing in a night scene
  const STEP = 35, SKY_STEP = 45; // how far the whole picture and its top have to jump, from 0 (black) to 255 (white)
  const LOOKS = 9; // pictures looked at in each shot
  const BLACK = 10; // darker than this is an empty picture, not a night

  const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
  function light(p) {
    let all = 0, sky = 0;
    for (let i = 0; i < W * T; i++) { const n = p[i * 4] * 0.299 + p[i * 4 + 1] * 0.587 + p[i * 4 + 2] * 0.114; all += n; if (i < W * SKY) sky += n; }
    return { all: all / (W * T), sky: sky / (W * SKY) };
  }
  const side = ({ all }) => (all < BLACK ? "" : all >= 100 ? "bright" : all <= 80 ? "dark" : "");

  // frames: the small pictures, 10 a second. cuts: the number of the first picture of every new shot.
  // Gives the rows of short shots that flip every time: from and to in seconds, and levels: how light each shot is, from 0 to 100.
  function film(frames, cuts, seconds) {
    const edges = [0, ...cuts, frames.length], shots = edges.slice(1).map((end, k) => {
      const from = edges[k], n = Math.min(LOOKS, end - from), looks = Array.from({ length: n }, (_, i) => light(frames[from + Math.floor((i + 0.5) * (end - from) / n)]));
      const s = { from: from / 10, to: k === cuts.length ? seconds : end / 10, all: n ? middle(looks.map((l) => l.all)) : 0, sky: n ? middle(looks.map((l) => l.sky)) : 0 };
      return { ...s, side: s.to - s.from <= SHORT ? side(s) : "" };
    });
    const flips = (a, b) => a.side && b.side && a.side !== b.side && Math.abs(a.all - b.all) >= STEP;
    const sky = (a, b) => Math.abs(a.sky - b.sky) >= SKY_STEP;
    const runs = [];
    for (let k = 1, first = 0; k <= shots.length; k++) if (k === shots.length || !flips(shots[k - 1], shots[k])) {
      const row = shots.slice(first, k);
      if (row.length >= ROW_ANY || (row.length >= ROW && row.every((s, i) => !i || sky(row[i - 1], s)))) runs.push({ from: row[0].from, to: row.at(-1).to, levels: row.map((s) => Math.round(s.all / 2.55)) });
      first = k;
    }
    return runs;
  }

  globalThis.LIGHT = { film, light, ROW };
})();
