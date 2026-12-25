// Liquid glass: bends what is behind an element, most of all near its rounded edge.
// Only Chromium browsers can do this. Others keep the blurred glass from style.css.
(() => {
  if (!/Chrome\//.test(navigator.userAgent) || matchMedia("(prefers-reduced-transparency: reduce)").matches) return;
  const ns = "http://www.w3.org/2000/svg", EDGE = 18, BEND = 46;
  const make = (tag, attrs, parent) => { const n = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); parent.append(n); return n; };
  const defs = make("svg", { width: 0, height: 0, "aria-hidden": "true", style: "position:absolute" }, document.body);
  let count = 0;

  // Red moves the picture sideways and green moves it up or down. 128 means "stay".
  function map(w, h, radius) {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), x = c.getContext("2d"), img = x.createImageData(w, h);
    const r = Math.min(radius, w / 2, h / 2);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const px = i + .5 - w / 2, py = j + .5 - h / 2, qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      const inside = r - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0); // distance to the edge
      const push = Math.max(0, 1 - inside / EDGE) ** 2;
      let nx = qx > 0 && qy > 0 ? qx : qx > qy ? 1 : 0, ny = qx > 0 && qy > 0 ? qy : qx > qy ? 0 : 1;
      const len = Math.hypot(nx, ny) || 1, at = (j * w + i) * 4;
      nx = nx / len * Math.sign(px); ny = ny / len * Math.sign(py);
      img.data[at] = 128 - nx * push * 127; img.data[at + 1] = 128 - ny * push * 127; img.data[at + 2] = 128; img.data[at + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    return c.toDataURL();
  }

  const sizes = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const w = target.offsetWidth, h = target.offsetHeight;
      if (!w || !h || target.dataset.glass === `${w}x${h}`) continue;
      target.dataset.glass = `${w}x${h}`;
      const id = (target.dataset.lens ||= `lens${++count}`);
      document.getElementById(id)?.remove();
      const f = make("filter", { id, x: 0, y: 0, width: w, height: h, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" }, defs);
      make("feImage", { href: map(w, h, parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0), x: 0, y: 0, width: w, height: h, result: "map", preserveAspectRatio: "none" }, f);
      make("feGaussianBlur", { in: "SourceGraphic", stdDeviation: 4, result: "soft" }, f);
      make("feDisplacementMap", { in: "soft", in2: "map", scale: BEND, xChannelSelector: "R", yChannelSelector: "G" }, f);
      target.style.backdropFilter = `url(#${id}) saturate(1.35)`;
    }
  });
  document.querySelectorAll(".glass").forEach((n) => sizes.observe(n));
})();
