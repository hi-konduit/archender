// Finds shots in a row that keep the same camera view. No AI: it compares the small pictures of measure.js on both sides of every cut.
// Two pictures have the same framing when the outlines, the busy places and the light and dark parts sit in the same spots.
// Tuned on half of 141 pairs of real neighbouring shots that were labelled by eye. In films of the other half it found 33 of 46 repeats, with 1 false one.
(() => {
  const W = 36, T = 64; // the size of the pictures from measure.js
  const LINE = 0.64; // from here on two pictures have the same framing
  const ROW = 3; // this many shots in a row with the same framing are worth a look
  const SHIFT = 2; // pixels the camera may have moved
  // A tall 9:16 video that keeps the eye in one place through fast cuts is easy to follow, so there a row is only worth a look when it stands nearly still:
  const LONG = 12, SLOW = 4, LITTLE = 5; // at least this many seconds, this many seconds for each shot, and less than this share of the picture moving
  const WEAK = 7, STRONG = 60; // an outline under WEAK is noise, and one over STRONG counts no more

  function look(p) {
    const light = new Float32Array(W * T), x = new Float32Array(W * T), y = new Float32Array(W * T), size = new Float32Array(W * T), busy = new Float32Array(48), soft = new Float32Array(9 * 16);
    for (let i = 0; i < W * T; i++) { light[i] = p[i * 4] * 0.3 + p[i * 4 + 1] * 0.59 + p[i * 4 + 2] * 0.11; soft[(Math.floor(i / W) >> 2) * 9 + ((i % W) >> 2)] += light[i] / 16; }
    for (let r = 1; r < T - 1; r++) for (let c = 1; c < W - 1; c++) {
      const i = r * W + c;
      x[i] = light[i + 1] - light[i - 1]; y[i] = light[i + W] - light[i - W]; size[i] = Math.hypot(x[i], y[i]);
      busy[(r >> 3) * 6 + Math.floor(c / 6)] += Math.min(STRONG, size[i]);
    }
    return { x, y, size, busy, soft };
  }
  // How well two lists of numbers go up and down together: 1 is the same pattern, 0 is none.
  function together(a, b) {
    const n = a.length;
    let sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
    for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i]; aa += a[i] ** 2; bb += b[i] ** 2; ab += a[i] * b[i]; }
    return (ab - (sa * sb) / n) / Math.sqrt((aa - (sa * sa) / n) * (bb - (sb * sb) / n) || 1);
  }
  // How well the outlines lie on each other, with a small shift allowed.
  function outlines(a, b) {
    let best = -1;
    for (let dy = -SHIFT; dy <= SHIFT; dy++) for (let dx = -SHIFT; dx <= SHIFT; dx++) {
      let match = 0, u = 0, v = 0;
      for (let r = 1 + SHIFT; r < T - 1 - SHIFT; r++) for (let c = 1 + SHIFT; c < W - 1 - SHIFT; c++) {
        const i = r * W + c, j = (r + dy) * W + c + dx, p = a.size[i], q = b.size[j];
        if (p < WEAK && q < WEAK) continue;
        match += (a.x[i] * b.x[j] + a.y[i] * b.y[j]) / Math.sqrt(p * q || 1); u += p; v += q;
      }
      best = Math.max(best, match / Math.sqrt(u * v || 1));
    }
    return best;
  }
  const likeness = (p, q) => { const a = look(p), b = look(q); return 0.4 * together(a.busy, b.busy) + 0.15 * together(a.soft, b.soft) + outlines(a, b); };

  // frames: the small pictures, 10 a second. cuts: the number of the first picture of every new shot.
  // Gives same: how many cuts keep the framing, and runs: the rows of 3 or more shots, with from and to in seconds.
  function film(frames, cuts, seconds) {
    const edges = [0, ...cuts, frames.length], middle = (k) => (edges[k] + edges[k + 1] - 1) >> 1, runs = [];
    // Just before the cut next to just after it, and the middle of both shots: the better one counts.
    const alike = cuts.map((at, k) => [[Math.max(edges[k], at - 3), Math.min(edges[k + 2] - 1, at + 2)], [middle(k), middle(k + 1)]].some(([a, b]) => likeness(frames[a], frames[b]) >= LINE));
    for (let k = 0, first = 0; k <= alike.length; k++) if (!alike[k]) {
      const shots = k - first + 1;
      if (shots >= ROW) runs.push({ from: edges[first] / 10, to: k === alike.length ? seconds : edges[k + 1] / 10, shots });
      first = k + 1;
    }
    return { same: alike.filter(Boolean).length, runs };
  }

  // Which shots to change so that no row of 3 is left: every third one. Gives the moments where they start.
  const starts = (run, cuts) => cuts.filter((t) => t > run.from && t < run.to).filter((_, i) => i % ROW === ROW - 2);

  // The rows of a measured video in two lists. look: worth a look. steady: one view in a lively 9:16 video, which is fine. null: not measured.
  // safe.js looks only at 9:16 videos, so a video with a list there is a tall one.
  function rows({ framing, safe, cuts, motion }) {
    if (!framing) return null;
    const stands = (r) => {
      const moves = (motion || []).filter((_, i) => i / 10 > r.from && i / 10 < r.to && !cuts.some((t) => Math.abs(t * 10 - i) <= 1.01)).sort((a, b) => a - b);
      return r.to - r.from >= LONG && (r.to - r.from) / r.shots >= SLOW && moves.length > 0 && moves[moves.length >> 1] < LITTLE;
    };
    const look = framing.runs.filter((r) => !safe || stands(r));
    return { look, steady: framing.runs.filter((r) => !look.includes(r)) };
  }

  globalThis.FRAMING = { film, likeness, starts, rows, ROW, LONG, SLOW, LITTLE };
})();
