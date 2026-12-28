// Finds text in the picture of a tall video, and checks if the buttons and captions of TikTok, Instagram Reels or YouTube Shorts would cover it.
// No AI and no reading: letters are small shapes in one colour that stand in a row. Which words they make is unknown.
(() => {
  const WIDE = 360, TALL = 640; // the size a picture is looked at
  const REACH = 14; // how far around a pixel we look to call it brighter or darker than its surroundings
  const STANDS_OUT = 30; // by how much (0 to 255)
  const LOW = 7, HIGH = 80; // height of a letter in pixels

  function shapes(rgba, w, h) {
    const n = w * h, p = new Float32Array(n), sum = new Float64Array((w + 1) * (h + 1));
    for (let i = 0, k = 0; i < n; i++, k += 4) p[i] = 0.299 * rgba[k] + 0.587 * rgba[k + 1] + 0.114 * rgba[k + 2];
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += p[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; } }
    const side = new Int8Array(n), seen = new Uint8Array(n), stack = new Int32Array(n), out = [];
    for (let y = 0; y < h; y++) { const top = Math.max(0, y - REACH), end = Math.min(h, y + REACH + 1); for (let x = 0; x < w; x++) {
      const left = Math.max(0, x - REACH), right = Math.min(w, x + REACH + 1);
      const mean = (sum[end * (w + 1) + right] - sum[top * (w + 1) + right] - sum[end * (w + 1) + left] + sum[top * (w + 1) + left]) / ((end - top) * (right - left));
      const d = p[y * w + x] - mean; side[y * w + x] = d > STANDS_OUT ? 1 : d < -STANDS_OUT ? -1 : 0;
    } }
    for (let start = 0; start < n; start++) {
      const s = side[start];
      if (!s || seen[start]) continue;
      let size = 1, area = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, r = 0, g = 0, b = 0, light = 0, square = 0, rim = 0, gap = 0;
      stack[0] = start; seen[start] = 1;
      while (size) {
        const i = stack[--size], x = i % w, y = (i - x) / w;
        area++; r += rgba[4 * i]; g += rgba[4 * i + 1]; b += rgba[4 * i + 2]; light += p[i]; square += p[i] * p[i];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const [ok, j] of [[x > 0, i - 1], [x < w - 1, i + 1], [y > 0, i - w], [y < h - 1, i + w]]) {
          if (!ok) continue;
          if (side[j] === s) { if (!seen[j]) { seen[j] = 1; stack[size++] = j; } } else { rim++; const far = 2 * j - i; gap += Math.abs(p[i] - p[far >= 0 && far < n ? far : j]); }
        }
      }
      const wide = x1 - x0 + 1, tall = y1 - y0 + 1;
      if (tall < LOW || tall > HIGH || wide < 2 || wide > 4 * tall || area < 12) continue;
      out.push({ s, x0, x1, y0, y1, wide, tall, area, fill: area / (wide * tall), thick: 2 * area / rim, color: [r / area, g / area, b / area], spread: Math.sqrt(Math.max(0, square / area - (light / area) ** 2)), edge: gap / rim });
    }
    return out;
  }
  const middle = (list) => { const s = [...list].sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };

  function lines(rgba, w, h) {
    const all = shapes(rgba, w, h).filter((c) => c.thick < 0.36 * c.tall + 1 && c.fill > 0.18 && c.fill < 0.95 && c.edge > 45 && c.spread < 40), up = all.map((_, i) => i);
    const root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    all.sort((a, b) => a.x0 - b.x0);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j], big = Math.max(a.tall, b.tall);
      if (b.x0 - a.x1 > 80) continue;
      if (a.s !== b.s || big > 1.9 * Math.min(a.tall, b.tall) || b.x0 - a.x1 > 0.9 * big || b.x0 - a.x1 < -0.3 * big) continue;
      if (Math.abs(a.y1 - b.y1) > 0.3 * big || Math.hypot(...a.color.map((n, k) => n - b.color[k])) > 60) continue;
      up[root(j)] = root(i);
    }
    const groups = new Map();
    all.forEach((c, i) => { const r = root(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(c); });
    return [...groups.values()].filter((g) => g.length >= 3).map((g) => {
      const x0 = Math.min(...g.map((c) => c.x0)), x1 = Math.max(...g.map((c) => c.x1)) + 1, y0 = Math.min(...g.map((c) => c.y0)), y1 = Math.max(...g.map((c) => c.y1)) + 1, tall = middle(g.map((c) => c.tall)), base = middle(g.map((c) => c.y1));
      return { x0, x1, y0, y1, letters: g.length, tall, base, fill: middle(g.map((c) => c.fill)), thick: middle(g.map((c) => c.thick / c.tall)), edge: middle(g.map((c) => c.edge)), level: g.filter((c) => Math.abs(c.y1 - base) <= 0.12 * tall + 1).length / g.length, light: g[0].s > 0, color: [0, 1, 2].map((k) => Math.round(middle(g.map((c) => c.color[k])))) };
    });
  }

  // Captions and titles sit still on the screen, also when the camera moves, and they come back in the same place after a cut.
  // Signs, windows and glasses in the scene do not. So a row of letters counts when the row before or after it, or one in another shot, has the same height, size and side.
  const EVERY = 3; // every third picture, so every 0.3 seconds
  const NEAR = 0.45; // seconds between two looks that count as next to each other
  const like = (a, b) => a.light === b.light && Math.abs(a.base - b.base) <= 3 && Math.abs(a.tall - b.tall) <= 0.3 * Math.min(a.tall, b.tall) && (Math.abs(a.x0 + a.x1 - b.x0 - b.x1) <= 12 || Math.abs(a.x0 - b.x0) <= 4);
  const pct = (n, of) => Math.round(1000 * n / of) / 10;

  // How many different texts a place shows, each in this many looks or more. Captions change their words and stay where they are. A sign does not.
  function texts(rows, looks) {
    const wide = [];
    for (const { x0, x1 } of rows) { const one = wide.find((w) => Math.abs(w.size - (x1 - x0)) <= 8); if (one) one.n++; else wide.push({ size: x1 - x0, n: 1 }); }
    return wide.filter((w) => w.n >= looks).length;
  }
  // Fast captions change before the next look. Then the line they stand on gives them away: strong letters at the same height, in many looks, with other words each time.
  const strong = (l) => l.edge >= 150 && l.level >= 0.7;
  const lined = (all, l) => {
    const row = all.filter((m) => strong(m) && m.light === l.light && Math.abs(m.base - l.base) <= 4 && Math.abs(m.tall - l.tall) <= 0.3 * Math.min(m.tall, l.tall));
    return new Set(row.map((m) => m.at)).size >= 8 && texts(row, 1) >= 5;
  };

  // A caption that moves out of the way for one shot stands at a height of its own, so its place says nothing. Its looks do: the same colour, size and
  // thickness as many captions we already know, with sharp edges, and in the middle of the picture like them. A sign in the scene hardly ever has all of that.
  const twin = (a, b) => a.light === b.light && Math.abs(a.tall - b.tall) <= 0.3 * Math.min(a.tall, b.tall) && Math.abs(a.thick - b.thick) <= 0.3 * Math.min(a.thick, b.thick) && Math.abs(a.edge - b.edge) <= 0.25 * b.edge && Math.hypot(...a.color.map((n, k) => n - b.color[k])) <= 30;
  const centred = (all, l) => { const row = all.filter((m) => m.at === l.at && m.light === l.light && Math.abs(m.base - l.base) <= 4); return Math.abs(Math.min(...row.map((m) => m.x0)) + Math.max(...row.map((m) => m.x1)) - WIDE) <= 0.12 * WIDE; };
  const styled = (all, known, l) => {
    const row = known.filter((m) => twin(l, m));
    return new Set(row.map((m) => m.at)).size >= 8 && texts(row, 1) >= 5 && centred(all, l);
  };

  // looks: [{ at, lines }], in order. Gives the text that stays: { from, to, left, right, top, bottom }, places in percent of the picture.
  function film(looks, cuts, seconds) {
    const shot = (t) => cuts.filter((c) => c <= t + 0.05).length, all = looks.flatMap(({ at, lines }) => lines.filter((l) => l.level >= 0.6 && l.edge >= 60).map((l) => ({ ...l, at, shot: shot(at) })));
    const steady = new Set(all.filter((l) => all.some((m) => m.at !== l.at && Math.abs(m.at - l.at) <= NEAR && like(l, m))));
    const kept = all.filter((l) => {
      const same = all.filter((m) => like(l, m)), still = same.filter((m) => steady.has(m));
      return (still.length >= 4 && (new Set(same.map((m) => m.shot)).size >= Math.min(3, cuts.length + 1) || texts(still, 2) >= 3)) || (strong(l) && lined(all, l));
    });
    const known = kept.filter(strong), sure = new Set(kept), found = all.filter((l) => sure.has(l) || (strong(l) && styled(all, known, l)));
    const out = [], gap = looks.length > 1 ? looks[1].at - looks[0].at : seconds;
    for (const l of found) {
      const last = out.findLast((s) => l.at - s.last <= NEAR && like(s.line, l) && Math.abs(s.line.x0 - l.x0) <= 8 && Math.abs(s.line.x1 - l.x1) <= 8 && s.last !== l.at);
      if (last) last.last = l.at; else out.push({ line: l, from: l.at, last: l.at });
    }
    // A look every few tenths can't say when a caption came or went. If there is a cut in between, it was that moment.
    const starts = (t) => cuts.findLast((c) => c > t - gap && c <= t) ?? t, ends = (t) => cuts.find((c) => c > t && c < t + gap) ?? Math.min(seconds, t + gap);
    return out.map(({ line, from, last }) => ({ from: Math.round(starts(from) * 10) / 10, to: Math.round(ends(last) * 10) / 10, left: pct(line.x0, WIDE), right: pct(line.x1, WIDE), top: pct(line.y0, TALL), bottom: pct(line.y1, TALL) }));
  }

  // Where each app puts its own things, in percent of a 9:16 picture. zones: a normal post. No app publishes those numbers, so they are our estimate from
  // several guides that do not agree (looked up on 2026-12-28). ads: what the app itself asks for in paid ads. That is much stricter.
  const px = (n) => Math.round(1000 * n / 1920) / 10, wide = (n) => Math.round(1000 * n / 1080) / 10;
  const box = (name, left, top, right, bottom) => ({ name, left, top, right, bottom });
  const around = (top, bottom, right, from) => [box("Top bar", 0, 0, 100, px(top)), box("Name and caption", 0, 100 - px(bottom), 100, 100), box("Buttons", 100 - wide(right), from, 100, 100 - px(bottom))];
  const APPS = {
    tiktok: { name: "TikTok", zones: around(130, 330, 140, 45), ads: [box("Top", 0, 0, 100, 12.5), box("Bottom", 0, 65.6, 100, 100), box("Left", 0, 12.5, 11.1, 65.6), box("Right", 88.9, 12.5, 100, 43.8), box("Buttons", 72.2, 43.8, 100, 65.6)] },
    reels: { name: "Instagram Reels", zones: around(220, 420, 130, 45), ads: [box("Bottom", 0, 65, 100, 100)] },
    shorts: { name: "YouTube Shorts", zones: around(120, 300, 130, 45), ads: [box("Top", 0, 0, 100, 15), box("Bottom", 0, 65, 100, 100), box("Left", 0, 15, 4.4, 65), box("Right", 82.2, 15, 100, 65)] },
  };
  const IDS = Object.keys(APPS);
  const PART = 0.25; // a row counts as covered from a quarter of its area on
  const TOGETHER = 3; // covered rows this close (in seconds) are one moment
  const share = (t, z) => Math.max(0, Math.min(t.right, z.right) - Math.max(t.left, z.left)) * Math.max(0, Math.min(t.bottom, z.bottom) - Math.max(t.top, z.top)) / ((t.right - t.left) * (t.bottom - t.top) || 1);
  const covers = (t, zones) => zones.filter((z) => share(t, z) > 0).reduce((sum, z) => sum + share(t, z), 0) >= PART;
  const covered = (t, app) => covers(t, APPS[app].zones);
  // Seconds in which at least one of these rows is on the screen.
  function lasts(rows) { let sum = 0, end = 0; for (const { from, to } of [...rows].sort((a, b) => a.from - b.from)) { sum += Math.max(0, to - Math.max(from, end)); end = Math.max(end, to); } return Math.round(sum * 10) / 10; }
  const tenth = (n) => Math.round(n * 10) / 10;

  // text: from film(). The seconds with text, the share of them that each app would cover, and the moments. null without text.
  function check(text) {
    const all = text?.length ? lasts(text) : 0;
    if (!all) return null;
    const of = (is) => Math.round(100 * lasts(text.filter(is)) / all);
    const apps = Object.fromEntries(IDS.map((id) => [id, { name: APPS[id].name, share: of((t) => covered(t, id)), share_as_ad: of((t) => covers(t, APPS[id].ads)) }])), moments = [];
    for (const t of [...text].sort((a, b) => a.from - b.from)) {
      const on = IDS.filter((id) => covered(t, id));
      if (!on.length) continue;
      const last = moments.at(-1), where = [...new Set(on.flatMap((id) => APPS[id].zones.filter((z) => share(t, z) > 0).map((z) => z.name)))];
      if (last && t.from - last.to <= TOGETHER) { last.to = Math.max(last.to, t.to); last.apps = IDS.filter((id) => last.apps.includes(id) || on.includes(id)); last.under = [...new Set([...last.under, ...where])]; } else moments.push({ from: t.from, to: t.to, apps: on, under: where });
    }
    const bad = text.filter((t) => IDS.some((id) => covered(t, id)));
    return { seconds: all, worst: Math.max(...IDS.map((id) => apps[id].share)), apps, moments, lowest: bad.length ? tenth(Math.max(...bad.map((t) => t.bottom))) : null, highest: bad.length ? tenth(Math.min(...bad.map((t) => t.top))) : null };
  }
  // The free room that all three apps leave: the lowest edge text may have, the highest, and the right side.
  const FREE = { top: Math.max(...IDS.map((id) => APPS[id].zones[0].bottom)), bottom: Math.min(...IDS.map((id) => APPS[id].zones[1].top)), right: Math.min(...IDS.map((id) => APPS[id].zones[2].left)) };
  const isTall = (width, height) => Math.abs(width / height - 9 / 16) <= 0.02;

  const NOTE = "ArchEnder finds rows of letters that stay in one place, such as captions and titles. It does not read them, and it can miss very small, handwritten or see-through text and words of one or two letters. Signs inside the scene are left out, and so is a title that shows in only one or two shots, unless it looks just like your captions. No app publishes how much of a normal post it covers, so the zones are our estimate. They change with the phone and with long captions.";
  globalThis.SAFE = { WIDE, TALL, EVERY, APPS, FREE, NOTE, lines, film, check, covered, isTall };
})();
