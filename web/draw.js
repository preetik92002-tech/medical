// draw.js - builds the two SVG views (body map + ultrasound) from the data.
// Every shape gets data-id, so one click can select the same part in both views.

const NS = "http://www.w3.org/2000/svg";
export function el(tag, attrs = {}, parent) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

// Draw order: deep things first, so shallow things sit on top.
const ORDER = { bone: 0, tendon: 1, nerve: 2, artery: 3 };
const byDepth = (items) => [...items].sort((a, b) => ORDER[a.type] - ORDER[b.type]);

// A soft "blob" path around an ellipse, so shapes look organic, not perfect ovals.
function blob(cx, cy, rx, ry, seed = 1, wobble = 0.08) {
  const pts = [];
  const N = 14;
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    const k = 1 + wobble * Math.sin(t * 3 + seed) * Math.cos(t * 2 + seed * 1.7);
    pts.push([cx + Math.cos(t) * rx * k, cy + Math.sin(t) * ry * k]);
  }
  // smooth closed curve through the points (Catmull-Rom -> cubic Bezier)
  let d = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < N; i++) {
    const p0 = pts[(i - 1 + N) % N], p1 = pts[i], p2 = pts[(i + 1) % N], p3 = pts[(i + 2) % N];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(2)},${c1[1].toFixed(2)} ${c2[0].toFixed(2)},${c2[1].toFixed(2)} ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`;
  }
  return d + "Z";
}
const seedOf = (id) => [...id].reduce((s, c) => s + c.charCodeAt(0), 0) % 10;

// ------------------------------------------------------------------ body map
export function drawAnatomy(svg, items, onPick) {
  svg.replaceChildren();
  const defs = el("defs", {}, svg);
  const grad = (id, stops, r = true) => {
    const g = el(r ? "radialGradient" : "linearGradient", r ? { id, cx: "35%", cy: "30%", r: "75%" } : { id, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    stops.forEach(([o, c]) => el("stop", { offset: o, "stop-color": c }, g));
  };
  grad("g-skin", [[0, "#e6b394"], [1, "#b97a5c"]]);
  grad("g-fat", [[0, "#f6e3a8"], [1, "#e9cf83"]]);
  grad("g-muscle", [[0, "#c8574e"], [1, "#8f2f2a"]]);
  grad("g-bone", [[0, "#fffaf0"], [0.7, "#e6dcc2"], [1, "#b9a985"]]);
  grad("g-tendon", [[0, "#ffffff"], [0.6, "#eef0f3"], [1, "#b8c0cc"]]);
  grad("g-nerve", [[0, "#fff2a8"], [1, "#d9a521"]]);
  grad("g-artery", [[0, "#ff6b5e"], [1, "#a81d16"]]);
  const sh = el("filter", { id: "f-shadow", x: "-20%", y: "-20%", width: "140%", height: "140%" }, defs);
  el("feDropShadow", { dx: ".4", dy: ".6", stdDeviation: ".5", "flood-opacity": ".35" }, sh);

  // skin, fat and muscle layers (outer to inner)
  el("path", { d: "M6 18 Q50 0 94 18 L97 70 Q50 94 3 70 Z", fill: "url(#g-skin)" }, svg);
  el("path", { d: "M9 20 Q50 4 91 20 L93.5 68.5 Q50 90 6.5 68.5 Z", fill: "url(#g-fat)", opacity: ".9" }, svg);
  el("path", { d: "M12 23 Q50 9 88 23 L90 67 Q50 86 10 67 Z", fill: "url(#g-muscle)", opacity: ".85" }, svg);
  // flexor retinaculum hint
  el("path", { d: "M30 27 Q50 18 72 30", fill: "none", stroke: "#f4f4f4", "stroke-width": ".6", "stroke-dasharray": "1.2 .8", opacity: ".7" }, svg);

  for (const s of byDepth(items)) {
    const p = s.pos, seed = seedOf(s.id);
    const g = el("g", { class: "shape", "data-id": s.id, tabindex: 0, role: "button", "aria-label": s.name, filter: "url(#f-shadow)" }, svg);
    el("path", { class: "outline", d: blob(p.x, p.y, p.rx, p.ry, seed, 0.06), fill: `url(#g-${s.type})`, stroke: "#3b2a22", "stroke-width": ".3" }, g);
    if (s.type === "bone") el("path", { d: blob(p.x, p.y, p.rx * 0.62, p.ry * 0.55, seed + 2, 0.1), fill: "#d8a46a", opacity: ".55" }, g); // marrow
    if (s.type === "nerve") for (let i = 0; i < 6; i++) el("circle", { cx: p.x + (i % 3 - 1) * p.rx * 0.45, cy: p.y + (i < 3 ? -1 : 1) * p.ry * 0.3, r: Math.min(p.rx, p.ry) * 0.22, fill: "#f7d76a", stroke: "#b38214", "stroke-width": ".15" }, g);
    if (s.type === "artery") el("circle", { cx: p.x, cy: p.y, r: p.rx * 0.55, fill: "#5a0b07" }, g); // lumen
    if (s.type === "tendon") el("path", { d: blob(p.x - p.rx * 0.2, p.y - p.ry * 0.3, p.rx * 0.45, p.ry * 0.3, seed, 0), fill: "#fff", opacity: ".55" }, g); // shine
    bind(g, s, onPick);
  }
  compass(svg);
}

// ------------------------------------------------------------------ ultrasound
export function drawUltrasound(svg, items, onPick) {
  svg.replaceChildren();
  const defs = el("defs", {}, svg);

  // speckle: fractal noise, grey only. Its seed is changed over time to look "live".
  const f = el("filter", { id: "speck", x: 0, y: 0, width: "100%", height: "100%" }, defs);
  el("feTurbulence", { id: "turb", type: "fractalNoise", baseFrequency: "1.6 0.9", numOctaves: 3, seed: 1, result: "n" }, f);
  el("feColorMatrix", { in: "n", type: "matrix", values: "0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.4 -.45" }, f);
  // depth fade: the deeper, the darker (sound gets weaker)
  const lg = el("linearGradient", { id: "depth", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  [[0, "#2a2a2a"], [0.15, "#3b3b3b"], [0.6, "#1d1d1d"], [1, "#070707"]].forEach(([o, c]) => el("stop", { offset: o, "stop-color": c }, lg));
  // bone shadow fades downward
  const bs = el("linearGradient", { id: "shadow", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  [[0, "#000", 0.95], [1, "#000", 0.7]].forEach(([o, c, a]) => el("stop", { offset: o, "stop-color": c, "stop-opacity": a }, bs));
  // brightness under arteries (posterior acoustic enhancement)
  const pe = el("linearGradient", { id: "enh", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  [[0, "#fff", 0.28], [1, "#fff", 0]].forEach(([o, c, a]) => el("stop", { offset: o, "stop-color": c, "stop-opacity": a }, pe));
  // tendon fibres: thin bright lines
  const fib = el("pattern", { id: "fib", width: 3, height: 0.9, patternUnits: "userSpaceOnUse" }, defs);
  el("rect", { width: 3, height: 0.9, fill: "#8d8d8d" }, fib);
  el("rect", { width: 3, height: 0.35, fill: "#e6e6e6" }, fib);
  const blur = el("filter", { id: "soft" }, defs);
  el("feGaussianBlur", { stdDeviation: ".25" }, blur);
  const clip = el("clipPath", { id: "screen" }, defs);
  el("rect", { x: 4, y: 3, width: 86, height: 84, rx: 1 }, clip);

  const screen = el("g", { "clip-path": "url(#screen)" }, svg);
  el("rect", { width: 100, height: 90, fill: "url(#depth)" }, screen);
  el("rect", { width: 100, height: 90, filter: "url(#speck)", opacity: ".55" }, screen);
  // skin + fat: bright line, then darker band
  el("path", { d: "M0 6 Q50 3 100 6", stroke: "#f2f2f2", "stroke-width": "1.1", fill: "none", filter: "url(#soft)" }, screen);
  el("path", { d: "M0 9 Q50 6 100 9", stroke: "#9a9a9a", "stroke-width": ".4", fill: "none", opacity: ".7" }, screen);
  el("path", { d: "M28 26 Q50 18 74 30", stroke: "#d0d0d0", "stroke-width": ".6", fill: "none", opacity: ".8", filter: "url(#soft)" }, screen); // retinaculum

  const layer = el("g", { filter: "url(#soft)" }, screen);
  for (const s of byDepth(items)) {
    const p = s.pos, seed = seedOf(s.id);
    const g = el("g", { class: "shape us", "data-id": s.id, tabindex: 0, role: "button", "aria-label": s.name }, layer);
    if (s.type === "bone") {
      // only the top surface reflects, everything under it is in shadow
      el("path", { d: `M${p.x - p.rx} ${p.y + p.ry * 0.2} L${p.x - p.rx * 0.9} 90 L${p.x + p.rx * 0.9} 90 L${p.x + p.rx} ${p.y + p.ry * 0.2} Z`, fill: "url(#shadow)" }, g);
      el("path", { class: "outline", d: `M${p.x - p.rx} ${p.y + p.ry * 0.25} Q${p.x} ${p.y - p.ry * 0.9} ${p.x + p.rx} ${p.y + p.ry * 0.25}`, stroke: "#fbfbfb", "stroke-width": "1.6", fill: "none", "stroke-linecap": "round" }, g);
      el("path", { d: `M${p.x - p.rx} ${p.y + p.ry * 0.25} Q${p.x} ${p.y - p.ry * 0.9} ${p.x + p.rx} ${p.y + p.ry * 0.25} L${p.x + p.rx} ${p.y + p.ry} L${p.x - p.rx} ${p.y + p.ry} Z`, fill: "transparent" }, g); // click area
    } else if (s.type === "artery") {
      el("rect", { x: p.x - p.rx, y: p.y, width: p.rx * 2, height: 18, fill: "url(#enh)" }, g);
      el("circle", { class: "outline wall", cx: p.x, cy: p.y, r: p.rx, fill: "#030303", stroke: "#bdbdbd", "stroke-width": ".45" }, g);
      el("circle", { class: "doppler", cx: p.x, cy: p.y, r: p.rx * 0.8, fill: "#e0322a", opacity: 0 }, g);
    } else if (s.type === "nerve") {
      el("path", { class: "outline", d: blob(p.x, p.y, p.rx, p.ry, seed, 0.07), fill: "#5d5d5d", stroke: "#d6d6d6", "stroke-width": ".5" }, g);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + seed;
        const r = i === 0 ? 0 : 0.55;
        el("ellipse", { cx: p.x + Math.cos(a) * p.rx * r, cy: p.y + Math.sin(a) * p.ry * r, rx: p.rx * 0.17, ry: p.ry * 0.2, fill: "#181818", "pointer-events": "none" }, g);
      }
    } else {
      el("path", { class: "outline", d: blob(p.x, p.y, p.rx, p.ry, seed, 0.09), fill: "url(#fib)", stroke: "#e8e8e8", "stroke-width": ".3", "stroke-opacity": ".6" }, g);
    }
    bind(g, s, onPick);
  }

  // labels with leader lines
  const labels = el("g", { id: "us-labels" }, screen);
  for (const s of items) {
    const p = s.pos;
    // label side: from the data ("above", "below", "left", "right"), else a sensible default
    const side = s.label || (s.type !== "bone" && p.y < 45 ? "above" : "below");
    let x1 = p.x, y1 = p.y, x2 = p.x, y2 = p.y, tx = p.x, ty = p.y, anchor = "middle";
    if (side === "above") { y1 = p.y - p.ry; y2 = ty = p.y - p.ry - 3; y2 += 0.6; }
    if (side === "below") { y1 = p.y + p.ry; ty = p.y + p.ry + 4.5; y2 = ty - 2.4; }
    if (side === "left")  { x1 = p.x - p.rx; x2 = p.x - p.rx - 3; tx = x2 - 0.5; ty = p.y + 1; anchor = "end"; }
    if (side === "right") { x1 = p.x + p.rx; x2 = p.x + p.rx + 3; tx = x2 + 0.5; ty = p.y + 1; anchor = "start"; }
    el("line", { x1, y1, x2, y2, stroke: "#ffe27a", "stroke-width": ".2" }, labels);
    const t = el("text", { class: "lbl", x: tx, y: ty, "text-anchor": anchor }, labels);
    t.textContent = s.short || s.name.split(" (")[0].replace("Flexor digitorum ", "FD ").replace("Flexor carpi radialis", "FCR").replace(" tendons", "").replace(" tendon", "");
  }

  // frame + depth scale (each tick = 0.5 cm, whole screen = 2.5 cm deep)
  el("rect", { x: 4, y: 3, width: 86, height: 84, rx: 1, fill: "none", stroke: "#333", "stroke-width": ".4" }, svg);
  for (let i = 0; i <= 5; i++) {
    const y = 3 + (84 / 5) * i;
    el("line", { x1: 91, y1: y, x2: 93, y2: y, stroke: "#9aa", "stroke-width": ".3" }, svg);
    const t = el("text", { x: 94, y: y + 1, class: "tick" }, svg);
    t.textContent = (i * 0.5).toFixed(1);
  }
  const cm = el("text", { x: 94, y: 89.5, class: "tick" }, svg); cm.textContent = "cm";
  const mk = el("text", { x: 5.5, y: 7.5, class: "tick mark" }, svg); mk.textContent = "R";  // orientation marker
  compass(svg, true);
}

function compass(svg, us = false) {
  const t = el("text", { x: us ? 6 : 4, y: 88, class: "tick" }, svg);
  t.textContent = us ? "radial ◂ ▸ ulnar" : "lateral ◂ palmar ▸ medial";
}

function bind(g, s, onPick) {
  g.addEventListener("click", () => onPick(s.id));
  g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(s.id); } });
  const tip = document.getElementById("tip");
  g.addEventListener("pointerenter", () => { tip.textContent = s.name; tip.hidden = false; });
  g.addEventListener("pointermove", (e) => { tip.style.left = e.clientX + 12 + "px"; tip.style.top = e.clientY + 12 + "px"; });
  g.addEventListener("pointerleave", () => (tip.hidden = true));
}

// ------------------------------------------------------------------ live speckle
// Changes the noise seed a few times a second so the scan looks alive.
export function startSpeckle() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let seed = 1;
  setInterval(() => {
    const t = document.getElementById("turb");
    if (t && !document.hidden) t.setAttribute("seed", (seed = (seed % 50) + 1));
  }, 140);
}
