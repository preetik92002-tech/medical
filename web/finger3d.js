// finger3d.js - a live sagittal section of a finger (like an atlas plate) that bends
// with the joint angles you give it. Layers: skin, fat, bones, joints, extensor
// aponeurosis, FDS, FDP, A2/A4 pulleys, digital nerve + artery, pulp, nail.
//
// The finger is described along its length s (0 = MCP joint) with an offset
// "off" toward the back of the finger (+) or the palm (-). Bending only changes
// the centre line, so every layer stays in the right place at any angle.
import * as THREE from "./vendor/three.module.min.js";
import { labelLang, NAMES } from "./i18n.js";

const S0 = -1.3, S_PIP = 1.0, S_DIP = 1.62, S_END = 2.12, W = 0.16, DS = 0.02;
const R = (s) => 0.44 - 0.07 * Math.min(1, Math.max(0, s / 2.1));
const tipRound = (s) => (s < S_END - 0.34 ? 1 : Math.sqrt(Math.max(0, 1 - ((s - (S_END - 0.34)) / 0.34) ** 2)));
const smooth = (a, b, s) => { const t = Math.min(1, Math.max(0, (s - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const cap = (s, s0, s1, len = 0.05) => Math.sqrt(Math.min(1, Math.max(0, Math.min(s - s0, s1 - s) / len)));
const sk = (s) => R(s) * tipRound(s); // outer skin offset

// one bone: centre slightly toward the back, shaft thinner than the ends
const bone = (s0, s1, shaft, head) => (s) => {
  const t = (s - s0) / (s1 - s0);
  const h = (shaft + (head - shaft) * (Math.exp(-((t / 0.16) ** 2)) + Math.exp(-(((1 - t) / 0.16) ** 2)))) * cap(s, s0, s1, 0.06);
  return [0.04 - h, 0.04 + h];
};
const band = (fn) => fn; // [inner, outer] at s

// [id, s-range, (s) => [inner, outer], colour, kind]
const LAYERS = [
  ["fat", [S0, S_END], (s) => { const r = Math.max(0, sk(s) - 0.045); return [-r, r]; }, 0xf6c96a, "fat"],
  ["pulp", [1.64, S_END - 0.02], (s) => [-(Math.max(0.1, sk(s) - 0.045)) * cap(s, 1.64, S_END - 0.02, 0.12) + 0, -0.1], 0xffb347, "fat"],
  ["extensor", [S0, 1.86], (s) => { const o = mix(0.25, 0.205, smooth(1.2, 1.86, s)); return [o - 0.045, o * cap(s, S0 - 1, 1.86, 0.08) + 0.0001]; }, 0x8fd3ff, "tendon"],
  ["jMCP", [-0.08, 0.08], (s) => [0.04 - 0.16 * cap(s, -0.08, 0.08, 0.05), 0.04 + 0.16 * cap(s, -0.08, 0.08, 0.05)], 0x5ec8f2, "joint"],
  ["jPIP", [0.94, 1.06], (s) => [0.04 - 0.13 * cap(s, 0.94, 1.06, 0.04), 0.04 + 0.13 * cap(s, 0.94, 1.06, 0.04)], 0x5ec8f2, "joint"],
  ["jDIP", [1.57, 1.67], (s) => [0.04 - 0.11 * cap(s, 1.57, 1.67, 0.035), 0.04 + 0.11 * cap(s, 1.57, 1.67, 0.035)], 0x5ec8f2, "joint"],
  ["mc", [S0, -0.025], bone(S0 - 0.3, -0.025, 0.115, 0.165), 0xf4ead2, "bone"],
  ["p1", [0.025, 0.975], bone(0.025, 0.975, 0.1, 0.145), 0xf4ead2, "bone"],
  ["p2", [1.03, 1.595], bone(1.03, 1.595, 0.085, 0.12), 0xf4ead2, "bone"],
  ["p3", [1.645, 2.0], (s) => { const [a, b] = bone(1.645, 2.0, 0.07, 0.1)(s); return [a, b]; }, 0xf4ead2, "bone"],
  ["fds", [S0, 1.2], (s) => { const t = smooth(0.45, 0.85, s); return [mix(-0.305, -0.185, t), mix(-0.245, -0.13, t) * 1]; }, 0xe9f2ff, "tendon"],
  ["fdp", [S0, 1.72], (s) => { const t = smooth(0.45, 0.85, s) - smooth(1.35, 1.7, s); return [mix(-0.235, -0.31, t), mix(-0.18, -0.25, t)]; }, 0xcfe3ff, "tendon"],
  ["a2", [0.15, 0.75], (s) => [-0.365, -0.315 + 0.0 * s], 0x3f6fd8, "sheath"],
  ["a4", [1.18, 1.46], (s) => [-0.345, -0.305], 0x3f6fd8, "sheath"],
  ["nail", [1.8, S_END - 0.05], (s) => [sk(s) - 0.06, sk(s) + 0.014], 0xffe7ef, "nail"],
];
// marrow: lighter core of each bone
for (const id of ["mc", "p1", "p2", "p3"]) {
  const L = LAYERS.find((l) => l[0] === id);
  LAYERS.push([id + "_m", L[1], (s) => { const [a, b] = L[2](s), c = (a + b) / 2, h = (b - a) * 0.3; return [c - h, c + h]; }, 0xe2c08c, "marrow"]);
}

// parts with a label: [id, Latin, English, s, off, side, short note]
// the few names a beginner needs first; "All" shows every part
export const FEW = new Set(["p1", "p2", "jPIP", "jDIP", "fds", "fdp"]);
export const shownParts = (mode) => (mode === "all" ? PARTS : PARTS.filter((p) => FEW.has(p[0])));
export const PARTS = [
  ["mc", "Os metacarpi II", "2nd metacarpal", -0.75, 0.04, "top", "Palm bone of the index finger. Its head is the knuckle."],
  ["jMCP", "Art. metacarpophalangea (MCP)", "MCP joint", 0, 0.04, "top", "Knuckle. Lumbricals and interossei bend it."],
  ["p1", "Phalanx proximalis", "Proximal phalanx", 0.55, 0.04, "top", "First finger bone. The A2 pulley holds the tendons to it."],
  ["extensor", "Aponeurosis dorsalis", "Extensor hood", 0.75, 0.228, "top", "Extensor expansion on the back. Its central slip straightens the PIP."],
  ["jPIP", "Art. interphalangea proximalis (PIP)", "PIP joint", S_PIP, 0.04, "top", "Hinge joint. FDS bends it."],
  ["p2", "Phalanx media", "Middle phalanx", 1.32, 0.04, "top", "FDS inserts on its sides."],
  ["jDIP", "Art. interphalangea distalis (DIP)", "DIP joint", S_DIP, 0.04, "top", "Fingertip joint. Only FDP bends it."],
  ["fds", "Tendo m. flexoris digitorum superficialis", "FDS tendon", -0.55, -0.275, "bottom", "Bends the PIP. Splits at Camper's chiasm to let FDP through."],
  ["a2", "Pars anularis vaginae fibrosae (A2)", "A2 pulley", 0.4, -0.34, "bottom", "Most important pulley. Stops bowstringing."],
  ["fdp", "Tendo m. flexoris digitorum profundi", "FDP tendon", 0.95, -0.28, "bottom", "Bends the DIP. Torn off in jersey finger."],
  ["nerve", "N. digitalis palmaris proprius", "Digital nerve", 1.12, -0.395, "bottom", "Feeling of the fingertip. From the median nerve here."],
  ["a4", "Pars anularis vaginae fibrosae (A4)", "A4 pulley", 1.32, -0.325, "bottom", "Second key pulley, over the middle phalanx."],
  ["artery", "A. digitalis palmaris propria", "Digital artery", 1.5, -0.375, "bottom", "Runs beside the nerve on each side of the finger."],
  ["pulp", "Corpus adiposum (Pulpa digiti)", "Finger pulp", 1.9, -0.24, "bottom", "Fat in small boxes. Infection here is a felon."],
];

export function createFinger(host, svg) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  host.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x334466, 1.25));
  const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(-2, 3, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0x88bbff, 0.9); rim.position.set(3, -2, -3); scene.add(rim);
  const finger = new THREE.Group(); scene.add(finger);

  const glow = (c) => new THREE.Color(c).multiplyScalar(0.22);
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf0a3bd, roughness: 0.42, metalness: 0.05, emissive: glow(0xf0a3bd) });
  const skin = new THREE.Mesh(new THREE.BufferGeometry(), skinMat);
  finger.add(skin);
  const meshes = {}, backs = {};
  const BACK = -0.646; // just outside the skin's back face (skin spans z -0.643 .. -0.003)
  LAYERS.forEach(([id, , , col], i) => {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: col, roughness: 0.55, emissive: glow(col), side: THREE.DoubleSide }));
    m.position.z = 0.004 + i * 0.0025; m.renderOrder = i + 1; m.userData.id = id;
    finger.add(m); meshes[id] = m;
    // the same cut on the other face, so the section is labelled from both sides.
    // Layers stack the other way round there (later layer = closer to that viewer).
    const b = new THREE.Mesh(m.geometry, m.material);
    b.position.z = BACK - i * 0.0025; b.renderOrder = i + 1; b.userData.id = id;
    finger.add(b); backs[id] = b;
  });
  // nerve and artery: thin tubes just in front of the cut, along the palm side
  const tubeMat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, emissive: glow(c).multiplyScalar(1.6) });
  meshes.nerve = new THREE.Mesh(new THREE.BufferGeometry(), tubeMat(0xffd23f));
  meshes.artery = new THREE.Mesh(new THREE.BufferGeometry(), tubeMat(0xe0413a));
  finger.add(meshes.nerve, meshes.artery);
  for (const k of ["nerve", "artery"]) { backs[k] = new THREE.Mesh(meshes[k].geometry, meshes[k].material); backs[k].position.z = BACK - 0.1; finger.add(backs[k]); }

  // ------------------------------------------------ centre line from joint angles
  const N = Math.round((S_END - S0) / 0.01) + 1;
  const cx = new Float32Array(N), cy = new Float32Array(N), th = new Float32Array(N), kk = new Float32Array(N);
  function centreLine(a) {
    const rad = (d) => (d * Math.PI) / 180;
    const J = [[0, rad(a.mcp)], [S_PIP, rad(a.pip)], [S_DIP, rad(a.dip)]];
    for (let i = 0; i < N; i++) {
      const s = S0 + i * 0.01;
      let t = 0, k = 0;
      for (const [sj, ang] of J) {
        const r = (s - sj + W) / (2 * W);
        t -= ang * Math.min(1, Math.max(0, r));
        if (r > 0 && r < 1) k += ang / (2 * W);
      }
      th[i] = t; kk[i] = k;
      if (i === 0) { cx[0] = S0; cy[0] = 0; }
      else { cx[i] = cx[i - 1] + 0.01 * Math.cos((th[i] + th[i - 1]) / 2); cy[i] = cy[i - 1] + 0.01 * Math.sin((th[i] + th[i - 1]) / 2); }
    }
  }
  // a point on the section; palm-side offsets are softly limited so a bent joint never folds
  function pt(s, off) {
    const i = Math.min(N - 1, Math.max(0, Math.round((s - S0) / 0.01)));
    let o = off;
    if (off < 0 && kk[i] > 0) o = -(1 - Math.exp(off * kk[i])) / kk[i];
    return new THREE.Vector2(cx[i] - Math.sin(th[i]) * o, cy[i] + Math.cos(th[i]) * o);
  }
  function outline(s0, s1, fn) {
    const outer = [], inner = [];
    for (let s = s0; s <= s1 + 1e-6; s += DS) { const [a, b] = fn(Math.min(s, s1)); outer.push(pt(s, b)); inner.push(pt(s, a)); }
    return new THREE.Shape(outer.concat(inner.reverse()));
  }

  let last = null;
  function setAngles(a) {
    const key = `${a.mcp.toFixed(1)},${a.pip.toFixed(1)},${a.dip.toFixed(1)}`;
    if (key === last) return;
    last = key;
    centreLine(a);
    skin.geometry.dispose();
    skin.geometry = new THREE.ExtrudeGeometry(outline(S0, S_END, (s) => [-sk(s), sk(s)]), { depth: 0.36, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.03, bevelSegments: 4, curveSegments: 4 });
    skin.position.z = -0.36 - 0.14 - 0.003;
    for (const [id, [s0, s1], fn] of LAYERS) {
      meshes[id].geometry.dispose();
      meshes[id].geometry = new THREE.ShapeGeometry(outline(s0, s1, fn));
    }
    const tube = (off, s1) => { const p = []; for (let s = S0; s <= s1; s += 0.05) { const v = pt(s, off); p.push(new THREE.Vector3(v.x, v.y, 0.05)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 80, 0.017, 8); };
    meshes.nerve.geometry.dispose(); meshes.nerve.geometry = tube(-0.395, 1.98);
    meshes.artery.geometry.dispose(); meshes.artery.geometry = tube(-0.375, 1.92);
    for (const k in backs) backs[k].geometry = meshes[k].geometry; // back face shares the shapes
  }

  // ------------------------------------------------ view: drag to turn, wheel to zoom
  const view = { yaw: -0.38, pitch: 0.22, dist: 6.2 };
  const el = renderer.domElement;
  let drag = null;
  el.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", (e) => {
    if (!drag) return;
    view.yaw += (e.clientX - drag.x) * 0.006; view.pitch = Math.max(-1.2, Math.min(1.2, view.pitch + (e.clientY - drag.y) * 0.006));
    drag = { x: e.clientX, y: e.clientY };
  });
  el.addEventListener("pointerup", () => (drag = null));
  el.addEventListener("wheel", (e) => { e.preventDefault(); view.dist = Math.max(3, Math.min(12, view.dist * Math.exp(e.deltaY * 0.001))); }, { passive: false });
  el.addEventListener("dblclick", () => Object.assign(view, { yaw: -0.38, pitch: 0.22, dist: 6.2 }));

  // ------------------------------------------------ labels with leader lines (SVG over the canvas)
  let showLabels = "few", hot = null, onPick = () => {};
  const NS = "http://www.w3.org/2000/svg";
  function drawLabels(w, h) {
    svg.replaceChildren();
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    if (showLabels === "off") return;
    const faceZ = cam.position.z < -0.32 ? BACK - 0.12 : 0.06; // label the face the viewer sees
    const proj = shownParts(showLabels).map((p) => {
      const v = pt(p[3], p[4]);
      const q = new THREE.Vector3(v.x, v.y, faceZ).applyMatrix4(finger.matrixWorld).project(cam);
      return { p, x: (q.x + 1) / 2 * w, y: (1 - q.y) / 2 * h };
    });
    const fs = Math.max(11, Math.min(15, w / 90)), gap = fs * 1.7;
    if (w < 640) { // phone: numbered dots, tap one to open its card
      proj.forEach((a, i) => {
        const on = hot === a.p[0];
        const c = document.createElementNS(NS, "circle");
        c.setAttribute("cx", a.x); c.setAttribute("cy", a.y); c.setAttribute("r", on ? 10 : 8.5); c.setAttribute("class", "num-dot" + (on ? " on" : ""));
        const n = document.createElementNS(NS, "text");
        n.setAttribute("x", a.x); n.setAttribute("y", a.y + 3.6); n.setAttribute("class", "num-text"); n.textContent = i + 1;
        c.addEventListener("click", () => pick(a.p[0]));
        svg.append(c, n);
      });
      return;
    }
    for (const side of ["top", "bottom"]) {
      const g = proj.filter((a) => a.p[5] === side).sort((a, b) => a.x - b.x);
      if (!g.length) continue;
      const n = g.length, maxX = Math.max(...g.map((a) => a.x));
      const base = side === "top" ? Math.min(...g.map((a) => a.y)) - 36 : Math.max(...g.map((a) => a.y)) + 36;
      g.forEach((a, i) => {
        const row = side === "top" ? base - (n - 1 - i) * gap : base + (n - 1 - i) * gap;
        const tx = Math.min(w - 8, maxX + 34 + (side === "top" ? i : n - 1 - i) * 6);
        const on = hot === a.p[0];
        const line = document.createElementNS(NS, "polyline");
        line.setAttribute("points", `${a.x},${a.y} ${a.x},${row} ${tx - 6},${row}`);
        line.setAttribute("class", "lead" + (on ? " on" : ""));
        const dot = document.createElementNS(NS, "circle");
        dot.setAttribute("cx", a.x); dot.setAttribute("cy", a.y); dot.setAttribute("r", on ? 4 : 2.6); dot.setAttribute("class", "lead-dot" + (on ? " on" : ""));
        const t = document.createElementNS(NS, "text");
        t.setAttribute("x", tx); t.setAttribute("y", row + fs * 0.35); t.setAttribute("font-size", fs);
        t.setAttribute("class", "lead-text" + (on ? " on" : ""));
        t.textContent = labelLang() === "la" ? a.p[1] : labelLang() === "hi" ? (NAMES[a.p[0]]?.[1] || a.p[2]) : a.p[2];
        t.addEventListener("click", () => pick(a.p[0]));
        t.addEventListener("pointerenter", () => setHot(a.p[0]));
        t.addEventListener("pointerleave", () => setHot(null));
        svg.append(line, dot, t);
      });
    }
  }
  function setHot(id) {
    hot = id;
    for (const [k, m] of Object.entries(meshes)) {
      const base = m === meshes.nerve ? 0xffd23f : m === meshes.artery ? 0xe0413a : LAYERS.find((l) => l[0] === k)?.[3];
      if (base != null) m.material.emissive.copy(glow(base).multiplyScalar(k === id || k === id + "_m" ? 3.2 : 1));
    }
  }
  function pick(id) { setHot(id); onPick(PARTS.find((p) => p[0] === id)); }

  // ------------------------------------------------ render loop
  function size() {
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setSize(w, h, false); renderer.domElement.style.width = w + "px"; renderer.domElement.style.height = h + "px";
    cam.aspect = w / Math.max(1, h); cam.updateProjectionMatrix();
    return [w, h];
  }
  new ResizeObserver(size).observe(host);
  let [W_, H_] = size();
  setAngles({ mcp: 10, pip: 25, dip: 15 });
  let alive = true;
  (function tick() {
    if (!alive) return;
    requestAnimationFrame(tick);
    if (document.hidden || !host.offsetParent) return;
    [W_, H_] = [host.clientWidth, host.clientHeight];
    // keep room on the right for labels: aim the camera right of the finger's middle
    const box = new THREE.Box3().setFromObject(skin), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    const phone = W_ < 640;
    // phones: centre the finger and back off until it fits the width; wide screens: leave room for labels on the right
    const tgt = new THREE.Vector3(c.x + (phone ? 0 : 0.9), c.y - (phone ? 0.15 : 0.05), 0);
    const tanH = Math.tan((cam.fov * Math.PI) / 360);
    const fit = phone ? Math.max((sz.x / 2 + 0.25) / (tanH * cam.aspect), (sz.y / 2 + 0.3) / tanH) : 6.2;
    const d = fit * (view.dist / 6.2);
    cam.position.set(tgt.x + d * Math.sin(view.yaw) * Math.cos(view.pitch), tgt.y + d * Math.sin(view.pitch), d * Math.cos(view.yaw) * Math.cos(view.pitch));
    cam.lookAt(tgt);
    renderer.render(scene, cam);
    drawLabels(W_, H_);
  })();

  return {
    setAngles,
   setLabels: (m) => (showLabels = m),
    onPick: (f) => (onPick = f),
    pick,
    dispose: () => { alive = false; renderer.dispose(); },
  };
}
