// Finds the cuts in a video file. Nothing is uploaded: the browser reads the file and this looks at the pictures.
// The library videos (tools/measure.mjs) and a person's own file go through this same code.
(() => {
  const RATE = 10; // pictures looked at per second
  const WIDE = 36, TALL = 64; // every picture is shrunk to this
  const READERS = 4; // parts of the video read at the same time
  const LONGEST = 180;
  const round = (n) => Math.round(n * 10) / 10;

  const REACH = 4; // how far a piece of the picture may move and still be found again
  const SAME = 18; // colour difference (0 to 255) that still counts as the same piece
  const SUSPECT = 0.35; // share of the picture that has to change to count as a big step
  const GLANCE = 0.25; // the same for a closer look: two shots in the same place and light can share most of the picture
  const ALONE = 0.2; // how much more a cut changes than the steps next to it. Fast movement changes every step.
  const RELIT = 0.3; // share of the changed pieces that keep their pattern when only the light changes
  const NEWS = 0.8; // share of new pieces plus share of new colours that shows a new shot by itself
  const LINE = 55; // colour difference between neighbouring pixels that counts as an outline
  const STAYED = 0.8; // share of outlines left in place, above which the shot is the same one
  const QUIET = 0.2; // most that may change just before and just after a moment to call it quiet around it
  const CALM = 0.88; // the same as STAYED, for a moment that is quiet on both sides
  const TINT = 0.05; // share of new colours such a moment has to bring. A copied piece of the picture brings none.
  const PATTERN = 30; // how much the brightness (red, green and blue together) varies in a piece that shows something, not plain sky or wall
  const PLACED = 12; // colour difference (0 to 255) that still counts as the same thing in the same place
  const ENOUGH = 8; // pieces with a pattern needed to judge by them
  const GONE = 0.2; // most of those pieces that may still be in their place after a cut to a similar shot
  const HERE = 0.35; // share of them still in their place that shows it is the same shot, with somebody in another pose
  const SCREEN = 0.45; // share of new colours that shows a new picture over half of the screen, even when the other half stays
  const STAYS = 0.28; // how much of the room, and of its outlines, is still there when a glove leaves the picture
  const LINED = 0.4, LINED_LATER = 0.35; // how well the outlines must match, right after a step and a moment later, when only a lamp went on or off
  const LAMP = 0.12; // share of new colours a lamp brings at least
  const ROOM = 0.2; // how well they still match when a punch or a jerk of the camera moved everything
  const LOOSE = 0.45; // most of the pieces with a pattern that stay in place while such a movement goes on
  const WHITE = 235; // mean brightness (0 to 255) of a picture that is a white flash
  const AFTER = 8; // pictures after a flash in which the old shot may come back
  const BACK = 0.2; // most new colours that picture may have to count as the old shot
  const BLEND = 5; // how exactly a picture must be a mix of two others to be a fade (colour difference)
  const TOGETHER = 2; // cuts this close (in tenths) are one transition, such as a flash between two shots
  const FADING = 5; // the same for a fade

  const MOVED = 30; // colour difference (red, green and blue together) that counts as a changed pixel
  const SAME_PICTURE = 5; // most of the picture, in percent, that may change while it still counts as standing still
  const STILL = 4; // seconds without movement that get a flag (it has to be longer than this)

  // How well the piece of picture b at x, y fits in picture a, at most reach pixels away: the smallest colour difference, or just over limit.
  function nearest(a, b, x, y, reach, limit) {
    let best = limit + 1;
    for (let top = Math.max(0, y - reach); top <= Math.min(TALL - 8, y + reach); top++) {
      for (let left = Math.max(0, x - reach); left <= Math.min(WIDE - 6, x + reach); left++) {
        let sum = 0;
        for (let j = 0; j < 8 && sum < best; j++) for (let i = 0; i < 6; i++) {
          const p = ((top + j) * WIDE + left + i) * 4, q = ((y + j) * WIDE + x + i) * 4;
          sum += Math.abs(a[p] - b[q]) + Math.abs(a[p + 1] - b[q + 1]) + Math.abs(a[p + 2] - b[q + 2]);
        }
        if (sum < best) best = sum;
      }
    }
    return best;
  }

  // How much of picture b is new: the share of its 48 pieces that are not in a, near the same place.
  // Moving things and small captions change a few pieces. A cut changes most of them.
  function changed(a, b) {
    let fresh = 0;
    for (let y = 0; y < TALL; y += 8) for (let x = 0; x < WIDE; x += 6) if (nearest(a, b, x, y, REACH, SAME * 144) > SAME * 144) fresh++;
    return fresh / 48;
  }

  // Moments that may be a cut. They get a closer look.
  const suspects = (frames) => frames.map((_, i) => i).filter((i) => i && changed(frames[i - 1], frames[i]) >= GLANCE);

  // Is m a mix of a and b, or one flat colour? Then the picture is fading, not moving.
  function mix(a, b, m) {
    let aa = 0, bb = 0, ab = 0, am = 0, bm = 0, sa = 0, sb = 0, sm = 0, n = 0;
    for (let i = 0; i < m.length; i++) {
      if (i % 4 === 3) continue;
      n++; sa += a[i]; sb += b[i]; sm += m[i];
      aa += a[i] * a[i]; bb += b[i] * b[i]; ab += a[i] * b[i]; am += a[i] * m[i]; bm += b[i] * m[i];
    }
    aa -= sa * sa / n; bb -= sb * sb / n; ab -= sa * sb / n; am -= sa * sm / n; bm -= sb * sm / n;
    const whole = aa * bb - ab * ab || 1, u = (am * bb - bm * ab) / whole, v = (bm * aa - am * ab) / whole;
    const rest = (sm - u * sa - v * sb) / n;
    let off = 0;
    for (let i = 0; i < m.length; i++) if (i % 4 !== 3) off += Math.abs(m[i] - u * a[i] - v * b[i] - rest);
    return off / n;
  }

  // Did only the light change? Then most changed pieces still show the same pattern, brighter or darker.
  function relit(a, b) {
    let fresh = 0, kept = 0;
    for (let y = 0; y < TALL; y += 8) for (let x = 0; x < WIDE; x += 6) {
      let off = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
      for (let j = 0; j < 8; j++) for (let i = 0; i < 6; i++) {
        const p = ((y + j) * WIDE + x + i) * 4, u = a[p] + a[p + 1] + a[p + 2], v = b[p] + b[p + 1] + b[p + 2];
        off += Math.abs(a[p] - b[p]) + Math.abs(a[p + 1] - b[p + 1]) + Math.abs(a[p + 2] - b[p + 2]);
        sa += u; sb += v; aa += u * u; bb += v * v; ab += u * v;
      }
      if (off <= SAME * 144) continue;
      fresh++;
      if ((ab - sa * sb / 48) / Math.sqrt((aa - sa * sa / 48) * (bb - sb * sb / 48) || 1) >= 0.85) kept++;
    }
    return fresh > 0 && kept / fresh >= RELIT;
  }

  // A cut happens in one step. Movement is spread over the steps around it too.
  // before and after are the steps next to these, if we know them. least: how much a cut has to change.
  function sudden(parts, before = 0, after = 0, least = SUSPECT) {
    const most = Math.max(...parts), at = parts.indexOf(most), sides = [parts[at - 1] ?? before, parts[at + 1] ?? after];
    return most >= least && (most - Math.max(...sides) >= ALONE || (most >= 0.7 && most - Math.min(...sides) >= 0.5));
  }

  // Some cuts fall on two steps, because the picture in between shows a bit of both shots or the camera is already moving.
  // Then two big steps stand out together, with quieter ones before and after.
  // line: seven steps, two before this moment, its own three and two after it. pictures: the ones from its first step on.
  // The pair may be two of its own steps, or its last one and the next.
  const split = (line, pictures) => [0, 1, 2].some((k) => {
    const [before, one, two, after] = line.slice(k + 1, k + 5), low = Math.min(one, two);
    return low >= SUSPECT && low - Math.max(before, after) >= ALONE && !relit(pictures[k], pictures[k + 2])
      && (held(pictures[k], pictures[k + 2]) ?? 0) < HERE; // a glove that leaves the picture in two steps uncovers the same room
  });

  // How much of the colour is new, from 0 to 1. Where things are does not matter, only how much there is of each of 64 colours.
  // A hand or a box that comes close covers much of the picture, but the room keeps its colours. A new shot mostly brings its own.
  function recoloured(a, b) {
    const count = new Int32Array(64), colour = (p, i) => (p[i] >> 6) * 16 + (p[i + 1] >> 6) * 4 + (p[i + 2] >> 6);
    for (let i = 0; i < a.length; i += 4) { count[colour(a, i)]++; count[colour(b, i)]--; }
    return count.reduce((sum, n) => sum + Math.abs(n), 0) / (2 * WIDE * TALL);
  }

  // Where the outlines are: the pixels that differ clearly from the one to the right or below.
  function outlines(p) {
    const on = new Uint8Array(WIDE * TALL);
    const step = (i, j) => Math.abs(p[i] - p[j]) + Math.abs(p[i + 1] - p[j + 1]) + Math.abs(p[i + 2] - p[j + 2]);
    for (let y = 0; y < TALL - 1; y++) for (let x = 0; x < WIDE - 1; x++) {
      const i = (y * WIDE + x) * 4;
      on[y * WIDE + x] = step(i, i + 4) > LINE || step(i, i + WIDE * 4) > LINE;
    }
    return on;
  }

  // How many outlines are still in their place, give or take a pixel. Asked both ways, and the lower answer counts.
  // A hand or a box that comes close leaves most of them. A new drawing on the same background does not.
  function stayed(a, b) {
    const one = outlines(a), two = outlines(b), near = [-WIDE - 1, -WIDE, -WIDE + 1, -1, 0, 1, WIDE - 1, WIDE, WIDE + 1];
    const share = (from, to) => {
      let all = 0, found = 0;
      from.forEach((on, i) => {
        if (!on) return;
        all++;
        if (near.some((n) => to[i + n])) found++;
      });
      return all ? found / all : 1;
    };
    return Math.min(share(one, two), share(two, one));
  }

  // How well the outlines of two pictures match, from about 0 (another shot) to 1. They must be in the same place and point the same way.
  // Brightness and colour hardly matter, so a lamp that goes out keeps most of the match.
  function lined(a, b) {
    const light = (p, i) => p[i] + p[i + 1] + p[i + 2], down = WIDE * 4;
    let match = 0, one = 0, two = 0;
    for (let y = 1; y < TALL - 1; y++) for (let x = 1; x < WIDE - 1; x++) {
      const i = (y * WIDE + x) * 4;
      const ax = light(a, i + 4) - light(a, i - 4), ay = light(a, i + down) - light(a, i - down), bx = light(b, i + 4) - light(b, i - 4), by = light(b, i + down) - light(b, i - down);
      const m = Math.hypot(ax, ay), n = Math.hypot(bx, by);
      if (m < 20 && n < 20) continue; // plain sky or wall
      match += (ax * bx + ay * by) / Math.sqrt(m * n || 1);
      one += m; two += n;
    }
    return match / Math.sqrt(one * two || 1);
  }

  const white = (p) => p.reduce((sum, n, i) => (i % 4 === 3 ? sum : sum + n), 0) / (3 * WIDE * TALL) >= WHITE;

  // Which share of the pieces with a pattern is still in its place, give or take a pixel? Asked both ways, and the lower answer counts.
  // Somebody who changes pose or a caption leaves the trees, bricks and windows behind them where they were.
  // A cut to another shot in the same place moves them all, even when the light and the colours are alike.
  function held(a, b) {
    const share = (from, to) => {
      let all = 0, found = 0;
      for (let y = 0; y < TALL; y += 8) for (let x = 0; x < WIDE; x += 6) {
        let sum = 0, squares = 0;
        for (let j = 0; j < 8; j++) for (let i = 0; i < 6; i++) {
          const p = ((y + j) * WIDE + x + i) * 4, v = from[p] + from[p + 1] + from[p + 2];
          sum += v; squares += v * v;
        }
        if (squares / 48 - (sum / 48) ** 2 < PATTERN * PATTERN) continue;
        all++;
        if (nearest(to, from, x, y, 1, PLACED * 144) <= PLACED * 144) found++;
      }
      return all >= ENOUGH ? found / all : null;
    };
    const one = share(a, b), two = share(b, a);
    return one === null || two === null ? null : Math.min(one, two);
  }

  // A fade: within half a second the picture turns into another one, and every picture on the way is a mix of the two.
  // A light that goes on or off looks the same, but keeps the pattern of the picture.
  function fades(frames, i) {
    for (let from = Math.max(0, i - FADING + 1); from < i; from++) for (let to = Math.max(i, from + 2); to <= from + FADING && to < frames.length; to++) {
      if (frames.slice(from + 1, to).every((f) => mix(frames[from], frames[to], f) <= BLEND) && changed(frames[from], frames[to]) >= 0.6 && !relit(frames[from], frames[to])) return true;
    }
    return false;
  }

  // frames: ten pictures a second. closer: for each suspect i, the two pictures between i - 1 and i.
  // Gives the numbers of the pictures that start a new shot.
  function findCuts(frames, closer = {}) {
    const groups = [], look = suspects(frames), parts = {}, steps = {};
    for (const i of look) {
      steps[i] = [frames[i - 1], ...(closer[i] || []), frames[i]];
      parts[i] = steps[i].slice(1).map((f, k) => changed(steps[i][k], f));
    }
    // A hand that comes close is moving before and after too. When everything around a big step is still, it is more likely a cut:
    // two shots in the same place share many outlines.
    const quiet = (i) => changed(frames[Math.max(0, i - 2)], frames[i - 1]) <= QUIET && changed(frames[i], frames[i + 1] || frames[i]) <= QUIET;
    for (const i of look) {
      const at = parts[i].indexOf(Math.max(...parts[i])), step = steps[i].slice(at, at + 2);
      const before = frames[i - 1], after = frames[i + 1] || frames[i], sides = [parts[i - 1]?.at(-1), parts[i + 1]?.[0]];
      const light = relit(...step), still = held(...step);
      const most = parts[i][at], fresh = recoloured(...step), later = Math.max(...[0, 1, 2, 3].map((k) => (frames[i + k] ? lined(before, frames[i + k]) : 0)));
      // A cut in one step has to bring a new shot: much that is new and in other colours, or outlines in other places.
      // A glove that leaves the picture shows much that is new, but the room behind it stays, also a moment later.
      const room = (still ?? 0) >= STAYS && later >= STAYS && (held(before, frames[i + 2] || after) ?? 0) >= GONE && recoloured(before, after) < SCREEN;
      const one = sudden(parts[i], ...sides) && !light && ((parts[i][at] + recoloured(before, after) >= NEWS && !room)
        || ((still ?? 0) < HERE && stayed(before, after) < (quiet(i) && recoloured(before, after) >= TINT ? CALM : room ? 0 : STAYED)));
      // A cut to a similar shot brings less that is new, but everything with a pattern is somewhere else.
      // This one step has to change more than the whole tenth of a second before it and after it. When the camera swings around, it does not.
      const similar = still !== null && still <= GONE && sudden(parts[i], ...sides, GLANCE) && !light
        && parts[i][at] >= Math.max(changed(frames[Math.max(0, i - 2)], before), changed(frames[i], after));
      const line = [...(parts[i - 1]?.slice(1) || [0, 0]), ...parts[i], ...(parts[i + 1]?.slice(0, 2) || [0, 0])];
      // A lamp that goes on or off gives everything another colour, also with other shadows, but the outlines stay.
      const lamp = most < 0.9 && fresh >= LAMP && later >= LINED_LATER && stayed(...step) >= 0.75 && lined(...step) >= LINED;
      // A punch or a jerk of the camera: calm before, still moving after, few new colours, and part of the room is still where it was.
      const jerk = most < 0.7 && fresh < 0.2 && most + fresh < NEWS && later >= ROOM && stayed(...step) >= 0.65 && (held(frames[Math.max(0, i - 2)], before) ?? 0) >= 0.5 && (held(frames[i], after) ?? 1) < LOOSE;
      const cut = !lamp && !jerk && (one || similar || (closer[i] && split(line, [...steps[i], steps[i + 1]?.[1]])));
      if (!cut && !fades(frames, i)) continue;
      const last = groups.at(-1);
      if (last && i - last.end <= (cut && last.cut ? TOGETHER : FADING)) Object.assign(last, { end: i, cut, start: cut && !last.cut && last.shaken ? i : last.start });
      else groups.push({ start: i, end: i, cut, shaken: lamp || jerk });
    }
    // A white flash on a punch: the picture goes white, and then the same colours come back, even if somebody moved.
    // Drawings on white paper are white all the time, so the picture before must not be white.
    const flash = ({ start, end }) => !white(frames[start - 1]) && frames.slice(start - 1, end + 1).some(white) && frames.slice(end + 1, end + AFTER).some((f) => !white(f) && recoloured(frames[start - 1], f) < BACK);
    // A very short shot between two halves of another one, such as a flashback: it stands still, shows something, and shares nothing with what is around it.
    const insert = ({ start, end }) => end - start === TOGETHER && changed(frames[start], frames[end - 1]) <= 0.1 && held(frames[start], frames[end - 1]) !== null
      && [frames[start - 1], frames[end]].every((f) => changed(f, frames[start]) >= 0.8 && lined(f, frames[start]) < ROOM && !relit(f, frames[start]));
    // Any other change that ends on the same shot is not a cut.
    const same = ({ start, end }) => end > start && [0, 1, 2].some((k) => frames[end + k] && changed(frames[start - 1], frames[end + k]) < SUSPECT);
    // The first and last pictures are not shots of their own. Many videos open on one picture of the cover, or a black one.
    const inside = ({ start }) => start > TOGETHER && start < frames.length - TOGETHER;
    return groups.filter(inside).flatMap((g) => (!same(g) ? (flash(g) ? [] : [g.start]) : insert(g) ? [g.start, g.end] : []));
  }

  // How much of the picture changes, from 0 to 100: the share of its pixels that get a clearly different colour.
  function moved(a, b) {
    let count = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > MOVED) count++;
    return 100 * count / (WIDE * TALL);
  }
  // One number for every tenth of a second: how much changed since the picture before it.
  const motion = (frames) => frames.map((f, i) => (i ? Math.round(moved(frames[i - 1], f)) : 0));

  // Stretches of more than 4 seconds in which the picture stays the same as its first moment. Slow zooms, talking people and new captions change it.
  function stills(frames, seconds = frames.length / RATE) {
    const out = [];
    for (let from = 0; from < frames.length - STILL * RATE;) {
      let to = from + 1;
      while (to < frames.length && moved(frames[from], frames[to]) <= SAME_PICTURE) to++;
      const end = to === frames.length ? seconds : to / RATE;
      if (end - from / RATE > STILL) { out.push({ from: from / RATE, to: round(end) }); from = to; } else from++;
    }
    return out;
  }

  // A file the browser can't play is told apart from a file that is broken, because a fresh copy only helps the first one.
  const CANT = "The browser can't decode this video. Make a fresh copy with ffmpeg and use that one:", STUCK = "The browser got stuck on this video. Try again, or make a fresh copy with ffmpeg and use that one:";
  const BROKEN = "I can't read this file. It is not a video, or it is damaged or not complete. Try an MP4 file.";
  // The command for a file name or path. A name that a terminal could read as something else is left out of it.
  function command(name = "") {
    const plain = /^(?:[A-Za-z]:[\\/])?[\p{L}\p{N}_./~\\][\p{L}\p{M}\p{N} _.,()+@/~\\-]*$/u.test(name), copy = plain ? `${name.replace(/\.[^./\\]*$/, "")}-fixed.mp4` : "out.mp4";
    const quote = (s) => (/^[\w./-]+$/.test(s) ? s : `"${s}"`);
    return `ffmpeg -i ${quote(plain ? name : "in.mp4")} -c:v libx264 -pix_fmt yuv420p -c:a aac ${quote(copy)}`;
  }
  // The error to show. fix: the command, only when a fresh copy can help. why: the words before it.
  function problem(why, name) { const fix = why === BROKEN ? null : command(name); return Object.assign(new Error(fix ? `${why} ${fix}` : why), { why, fix }); }
  // Files that are real videos of a kind Chromium does not open: AVI, WMV, FLV and MPEG. head: the first bytes.
  const VIDEO = [[0x52, 0x49, 0x46, 0x46], [0x30, 0x26, 0xb2, 0x75], [0x46, 0x4c, 0x56, 0x01], [0, 0, 1, 0xba], [0x47, 0x40]];
  const isOther = (head) => VIDEO.some((mark) => mark.every((b, i) => head[i] === b));
  // error: the MediaError of the video element, or null when it never answered.
  const reason = (error) => (!error ? STUCK : error.code === 4 && /COULD_NOT_OPEN/.test(error.message) ? BROKEN : CANT);

  const wait = (video, event, start) => new Promise((resolve, reject) => {
    const done = (result, value) => {
      clearTimeout(timer);
      video.removeEventListener(event, good);
      video.removeEventListener("error", bad);
      result(value);
    };
    const good = () => done(resolve);
    const bad = () => done(reject, problem(reason(video.error)));
    const timer = setTimeout(bad, 20000);
    if (video.error && event === "seeked") return bad(); // it broke between two jumps: no new event comes
    video.addEventListener(event, good);
    video.addEventListener("error", bad);
    start();
  });

  async function open(url) {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    await wait(video, "loadeddata", () => { video.src = url; video.load(); });
    if (!video.videoWidth) throw problem(CANT); // only the sound can be played
    // Some recordings do not say how long they are until you jump to the end.
    if (video.duration === Infinity) await wait(video, "seeked", () => { video.currentTime = 1e7; });
    return video;
  }

  // The small picture shown at every tenth of a second.
  async function read(url, onProgress = () => {}) {
    const videos = [];
    try {
      videos.push(await open(url));
      const { duration, videoWidth: width, videoHeight: height } = videos[0];
      if (duration > LONGEST + 1) throw new Error("This video is longer than 3 minutes. Pick a shorter one.");
      const count = Math.max(1, Math.ceil(duration * RATE - 0.2));
      while (videos.length < Math.min(READERS, count)) videos.push(await open(url));
      const F = globalThis.FOCUS, size = F?.size(width, height), looks = []; // some pictures are also looked at in a bigger size, for focus.js
      const T = globalThis.SAFE?.isTall(width, height) ? globalThis.SAFE : null, texts = []; // and in tall videos, for the text (safe.js)
      const pictures = async (times, from, to, every = 0, read = false) => {
        let ready = 0;
        return (await Promise.all(videos.map(async (video, part) => {
          const canvas = document.createElement("canvas"), out = [];
          canvas.width = WIDE; canvas.height = TALL;
          const paint = canvas.getContext("2d", { willReadFrequently: true });
          paint.imageSmoothingQuality = "medium";
          let big = null;
          if (size && every) {
            const canvas = document.createElement("canvas");
            canvas.width = size.width; canvas.height = size.height;
            big = canvas.getContext("2d", { willReadFrequently: true });
            big.imageSmoothingQuality = "medium";
          }
          let page = null;
          if (T && read) {
            const canvas = document.createElement("canvas");
            canvas.width = T.WIDE; canvas.height = T.TALL;
            page = canvas.getContext("2d", { willReadFrequently: true });
            page.imageSmoothingQuality = "high";
          }
          const first = Math.floor(times.length * part / videos.length);
          for (const [k, time] of times.slice(first, Math.floor(times.length * (part + 1) / videos.length)).entries()) {
            await wait(video, "seeked", () => { video.currentTime = time + 0.01; });
            paint.drawImage(video, 0, 0, WIDE, TALL);
            out.push(paint.getImageData(0, 0, WIDE, TALL).data);
            if (big && (first + k) && (first + k) % every === 0) {
              big.drawImage(video, 0, 0, size.width, size.height);
              looks.push({ i: first + k, widths: F.look(big.getImageData(0, 0, size.width, size.height).data, size.width, size.height) });
            }
            if (page && (first + k) % T.EVERY === 0) {
              page.drawImage(video, 0, 0, T.WIDE, T.TALL);
              texts.push({ at: (first + k) / RATE, lines: T.lines(page.getImageData(0, 0, T.WIDE, T.TALL).data, T.WIDE, T.TALL) });
            }
            onProgress(from + (to - from) * ++ready / times.length);
          }
          return out;
        }))).flat();
      };
      const frames = await pictures(Array.from({ length: count }, (_, i) => i / RATE), 0, 0.8, F?.step(count), true);
      const look = suspects(frames), extra = await pictures(look.flatMap((i) => [(i - 2 / 3) / RATE, (i - 1 / 3) / RATE]), 0.8, 1);
      const closer = Object.fromEntries(look.map((i, k) => [i, extra.slice(2 * k, 2 * k + 2)]));
      onProgress(1);
      return { frames, closer, seconds: round(duration), width, height, looks: size ? looks.sort((a, b) => a.i - b.i) : null, texts: T ? texts.sort((a, b) => a.at - b.at) : null };
    } finally {
      for (const video of videos) { video.removeAttribute("src"); video.load(); }
    }
  }

  async function file(source, onProgress) {
    const url = typeof source === "string" ? source : URL.createObjectURL(source);
    try {
      const { frames, closer, seconds, width, height, looks, texts } = await read(url, onProgress), cuts = findCuts(frames, closer).map((i) => i / RATE);
      const framing = globalThis.FRAMING?.film(frames, cuts.map((t) => Math.round(t * RATE)), seconds); // shots in a row with the same camera view (framing.js)
      const light = globalThis.LIGHT?.film(frames, cuts.map((t) => Math.round(t * RATE)), seconds); // shots in a row that flip between bright and dark (light.js)
      // focus: how soft the picture is (focus.js). null when the video is too small to judge.
      const focus = looks && globalThis.FOCUS.film(looks.map((l) => ({ ...l, moves: globalThis.FOCUS.moves(frames[l.i - 1], frames[l.i]) })), cuts);
      return { seconds, cuts, width, height, motion: motion(frames), still: stills(frames, seconds), framing, light, focus, safe: texts && globalThis.SAFE.film(texts, cuts, seconds) }; // safe: where captions sit. null when the video is not 9:16.
    } catch (e) {
      if (!e.why) throw e;
      const head = e.why === BROKEN && source.slice ? new Uint8Array(await source.slice(0, 4).arrayBuffer().catch(() => new ArrayBuffer(0))) : [];
      throw problem(isOther(head) ? CANT : e.why, source.name);
    } finally {
      if (url !== source) URL.revokeObjectURL(url);
    }
  }

  // The same numbers as in tools/build.py.
  function features({ seconds, cuts }) {
    const edges = [0, ...cuts, seconds];
    return {
      length: seconds,
      gap: round(seconds / (cuts.length + 1)),
      first_change: cuts.length ? cuts[0] : seconds,
      longest_still: round(Math.max(...edges.slice(1).map((t, i) => t - edges[i]))),
      opening_cuts: cuts.filter((t) => t <= 3).length, // in the first 3 seconds
    };
  }

  globalThis.MEASURE = { file, problem, command, read, findCuts, features, changed, motion, stills, WIDE, TALL };
})();
