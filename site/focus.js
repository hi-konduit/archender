// Estimates how soft the picture is: a soft background (depth of field) and smeared movement (motion blur).
// No AI. At every clear outline it blurs the picture a little more and looks how much that changes.
// A sharp outline loses a lot, an outline that is already soft loses little. This is the idea of Zhuo and Sim, 2011.
(() => {
  const SHORT = 540; // the short side of the picture that is looked at, in pixels
  const LEAST = 480; // a video smaller than this is too soft by itself to judge
  const MOST = 300; // the most pictures looked at in one video
  const ACROSS = 18, DOWN = 32, PIECES = ACROSS * DOWN; // the picture is judged in this many pieces. Each is 2 by 2 pixels of the small picture in measure.js.
  const CLEAR = 6; // how steep the brightness (0 to 255) has to change in one pixel to count as an outline
  const WIDEST = 5; // the widest outline that is written down
  const FEW = 6, FEW_SMALL = 3; // outline pixels a piece needs before it is judged, and the same in the half size picture
  const SOFT = 1.4; // an outline wider than this is soft
  const FAINT = 1.1; // an outline that only the half size picture shows counts from this width on. A thinner one is weak, not soft.
  const ONE_WAY = 1.5; // a streak: the outlines are this many times wider in one direction than in the other
  const FAST = 30, STILL = 12; // how much a piece changes (0 to 255) when something moves there, and when it hardly does
  const JUDGED_FAST = 8, JUDGED_STILL = 20, LOOKS = 3; // pieces needed to judge one picture, and pictures needed to judge a video
  const BLUR = [0.0545, 0.2442, 0.4026, 0.2442, 0.0545]; // a blur of 1 pixel

  // The size to draw a video at. null when it is too small.
  function size(width, height) {
    const short = Math.min(width, height), scale = Math.min(1, SHORT / short);
    return short < LEAST ? null : { width: Math.round(width * scale), height: Math.round(height * scale) };
  }
  // Which of the pictures (ten a second) are looked at: every second one, and fewer in a long video.
  const step = (count) => Math.max(2, Math.ceil(count / MOST));

  // How wide the outlines are in every piece, in pixels: first the ones that run up and down, then the ones that run across. null: nothing to judge there.
  function widths(p, w, h, few) {
    const a = new Float32Array(w * h), q = new Float32Array(w * h), found = Array.from({ length: 2 * PIECES }, () => []);
    const [far, near, mid] = BLUR;
    for (let y = 0; y < h; y++) for (let i = y * w + 2, end = y * w + w - 2; i < end; i++) a[i] = far * (p[i - 2] + p[i + 2]) + near * (p[i - 1] + p[i + 1]) + mid * p[i];
    for (let i = 2 * w; i < p.length - 2 * w; i++) q[i] = far * (a[i - 2 * w] + a[i + 2 * w]) + near * (a[i - w] + a[i + w]) + mid * a[i];
    const steep = (f, i) => Math.hypot(f[i + 1] - f[i - 1], f[i + w] - f[i - w]) / 2;
    for (let y = 5; y < h - 5; y++) for (let x = 5; x < w - 5; x++) {
      const i = y * w + x, gx = Math.abs(p[i + 1] - p[i - 1]), gy = Math.abs(p[i + w] - p[i - w]);
      if (gx + gy < 2 * CLEAR) continue;
      const m = steep(p, i), next = gx >= gy ? 1 : w;
      if (m < CLEAR || m < steep(p, i - next) || m <= steep(p, i + next)) continue; // only the steepest pixel of an outline
      const r = m / steep(q, i);
      found[(gx >= gy ? 0 : PIECES) + Math.floor(y * DOWN / h) * ACROSS + Math.floor(x * ACROSS / w)].push(r > 1.02 ? Math.min(WIDEST, 1 / Math.sqrt(r * r - 1)) : WIDEST);
    }
    return found.map((list) => (list.length < few ? null : Math.round(100 * list.sort((x, y) => x - y)[list.length >> 1]) / 100));
  }

  // rgba: the pixels of one picture. Looked at twice, because a very soft outline only shows up in a picture of half the size.
  function look(rgba, w, h) {
    const p = new Float32Array(w * h), W = w >> 1, H = h >> 1, small = new Float32Array(W * H);
    for (let i = 0, k = 0; i < p.length; i++, k += 4) p[i] = 0.299 * rgba[k] + 0.587 * rgba[k + 1] + 0.114 * rgba[k + 2];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 2 * (y * w + x); small[y * W + x] = (p[i] + p[i + 1] + p[i + w] + p[i + w + 1]) / 4; }
    return [...widths(p, w, h, FEW), ...widths(small, W, H, FEW_SMALL)];
  }

  // How much every piece changed between two of the small pictures of measure.js (36 by 64), from 0 to 255.
  function moves(a, b) {
    const out = new Array(PIECES);
    for (let y = 0; y < DOWN; y++) for (let x = 0; x < ACROSS; x++) {
      let sum = 0;
      for (const j of [0, 1, 36, 37]) { const k = (y * 72 + x * 2 + j) * 4; sum += Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]); }
      out[y * ACROSS + x] = Math.round(sum / 12);
    }
    return out;
  }

  const middle = (list) => { const s = [...list].sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
  const share = (list, is) => list.filter(is).length / list.length;

  // One picture: back is the share of the still pieces with soft outlines, smear the share of the moving pieces with streaks. null: too little to judge.
  // A soft background is soft in every direction. Motion blur is soft along the movement and stays sharp across it.
  function judge({ widths: found, moves: moved }) {
    const width = (k) => found[k] ?? (found[k + 2 * PIECES] >= FAINT ? 2 * found[k + 2 * PIECES] : null), still = [], moving = [];
    for (let k = 0; k < PIECES; k++) {
      const x = width(k), y = width(k + PIECES), most = Math.max(x ?? 0, y ?? 0);
      if (most && moved[k] <= STILL) still.push(most);
      if (x !== null && y !== null && moved[k] > FAST) moving.push([most, Math.min(x, y)]);
    }
    return { back: still.length < JUDGED_STILL ? null : share(still, (w) => w > SOFT), smear: moving.length < JUDGED_FAST ? null : share(moving, ([wide, thin]) => wide > SOFT && wide > ONE_WAY * thin) };
  }

  // looks: [{ i, widths, moves }], i in tenths of a second. Gives the usual picture of the video, in percent. Pictures next to a cut do not count.
  function film(looks, cuts) {
    const cut = new Set(cuts.flatMap((t) => [-1, 0, 1].map((k) => Math.round(t * 10) + k))), seen = looks.filter((l) => !cut.has(l.i)).map(judge);
    const usual = (key) => { const n = seen.map((s) => s[key]).filter((v) => v !== null); return n.length < LOOKS ? null : Math.round(100 * middle(n)); };
    return { back: usual("back"), smear: usual("smear") };
  }

  globalThis.FOCUS = { size, step, look, moves, judge, film };
})();
