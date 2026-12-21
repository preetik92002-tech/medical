// MedSono front end. Talks to the same-origin API. No build step.
const $ = (id) => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const COLORS = { bone: "#e9dfc7", tendon: "#f3e7a1", nerve: "#f5c542", artery: "#d9453d" };
const state = { items: [], rules: [], selected: null, active: new Set() };

function el(tag, attrs = {}, parent) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

// ---------- load data ----------
async function load() {
  const list = await (await fetch("/api/structures")).json();
  state.items = await Promise.all(list.map((s) => fetch(`/api/structures/${s.id}`).then((r) => r.json())));
  state.rules = (await (await fetch("/api/rules")).json()).rules;
  drawViews();
  renderList(state.items);
  select(state.items[0].id);
}

// ---------- the two drawings ----------
function drawViews() {
  const a = $("anat"), u = $("us");
  a.replaceChildren(); u.replaceChildren();

  // body map: skin outline + shapes
  el("path", { d: "M8 20 Q50 2 92 20 L96 70 Q50 92 4 70 Z", fill: "#c98f73", stroke: "#8a5b44" }, a);
  // ultrasound: dark screen, speckle noise
  const defs = el("defs", {}, u);
  const f = el("filter", { id: "speck" }, defs);
  el("feTurbulence", { type: "fractalNoise", baseFrequency: "0.9", numOctaves: "2", result: "n" }, f);
  el("feColorMatrix", { in: "n", type: "matrix", values: "0 0 0 0 .6  0 0 0 0 .6  0 0 0 0 .6  0 0 0 .55 0" }, f);
  el("rect", { width: 100, height: 90, fill: "#0a0a0a" }, u);
  el("rect", { width: 100, height: 90, filter: "url(#speck)", opacity: ".5" }, u);

  for (const s of state.items) {
    const p = s.pos;
    // body map shape
    el("ellipse", { class: "shape", "data-id": s.id, cx: p.x, cy: p.y, rx: p.rx, ry: p.ry, fill: COLORS[s.type], stroke: "#333", "stroke-width": ".3" }, a)
      .addEventListener("click", () => select(s.id));
    // ultrasound shape
    if (s.type === "bone") {
      el("rect", { x: p.x - p.rx, y: p.y + p.ry * 0.6, width: p.rx * 2, height: 90 - p.y, fill: "#000", opacity: ".75" }, u); // shadow
    }
    const fill = s.type === "artery" ? "#020202" : s.type === "nerve" ? "#7a7a7a" : s.type === "bone" ? "#e8e8e8" : "#b9b9b9";
    const sh = el("ellipse", { class: "shape", "data-id": s.id, cx: p.x, cy: p.y, rx: p.rx, ry: s.type === "bone" ? p.ry * 0.35 : p.ry, fill, "fill-opacity": s.type === "nerve" ? ".85" : ".9", stroke: s.type === "artery" ? "#444" : "none", "stroke-width": ".4" }, u);
    sh.addEventListener("click", () => select(s.id));
    if (s.type === "nerve") { // honeycomb dots
      for (let i = 0; i < 5; i++) el("circle", { cx: p.x - p.rx * .6 + i * p.rx * .3, cy: p.y + (i % 2 ? 1 : -1) * p.ry * .3, r: .9, fill: "#222", "pointer-events": "none" }, u);
    }
    const t = el("text", { class: "lbl", x: p.x, y: p.y + p.ry + 3.5, "text-anchor": "middle" }, u);
    t.textContent = s.name.split(" (")[0].replace("Flexor ", "F. ");
  }
  setLabels();
  paint();
}

function setLabels() {
  document.querySelectorAll("#us text.lbl").forEach((t) => (t.style.display = $("labels").checked ? "" : "none"));
}

function paint() {
  document.querySelectorAll(".shape").forEach((n) => {
    const id = n.dataset.id;
    n.classList.toggle("sel", id === state.selected);
    n.classList.toggle("glow", state.active.has(id));
  });
  document.querySelectorAll("#list li").forEach((li) => li.classList.toggle("sel", li.dataset.id === state.selected));
}

// ---------- learn panel ----------
function renderList(items) {
  const ul = $("list");
  ul.replaceChildren();
  for (const s of items) {
    const li = document.createElement("li");
    li.dataset.id = s.id;
    li.textContent = s.name.split(" (")[0];
    li.onclick = () => select(s.id);
    ul.appendChild(li);
  }
  paint();
}

function select(id) {
  state.selected = id;
  const s = state.items.find((x) => x.id === id);
  const c = $("card");
  c.replaceChildren();
  const add = (tag, text, cls) => { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; c.appendChild(n); return n; };
  add("h2", s.name);
  add("p", s.summary);
  const dl = document.createElement("dl");
  const row = (k, v) => { if (!v) return; const dt = document.createElement("dt"); dt.textContent = k; const dd = document.createElement("dd"); dd.textContent = v; dl.append(dt, dd); };
  row("Origin", s.origin); row("Insertion", s.insertion); row("Nerve supply", s.innervation); row("Action", s.action);
  row("On ultrasound", s.ultrasound.look); row("Echo", s.ultrasound.echo); row("Scanning tip", s.ultrasound.tip);
  c.appendChild(dl);
  if (s.clinical) add("p", "Clinical: " + s.clinical, "clin");
  paint();
}

$("q").addEventListener("input", async (e) => {
  const q = e.target.value.trim();
  if (q.length < 2) return renderList(state.items);
  const hits = await (await fetch("/api/search?q=" + encodeURIComponent(q))).json();
  renderList(state.items.filter((s) => hits.some((h) => h.id === s.id)));
});
$("labels").addEventListener("change", setLabels);

// ---------- tabs ----------
document.querySelectorAll(".tab").forEach((b) => (b.onclick = () => {
  document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("on", x === b));
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("on", p.id === b.dataset.tab));
}));

// ---------- quiz ----------
async function newQuiz() {
  const qs = await (await fetch("/api/quiz?n=5")).json();
  const box = $("qbox"); box.replaceChildren();
  let score = 0, done = 0;
  const sc = document.createElement("p"); box.appendChild(sc);
  qs.forEach((q, i) => {
    const d = document.createElement("div");
    const h = document.createElement("p"); h.textContent = `${i + 1}. ${q.question}`; d.appendChild(h);
    q.options.forEach((o) => {
      const b = document.createElement("button"); b.className = "opt"; b.textContent = o;
      b.onclick = () => {
        if (d.dataset.done) return; d.dataset.done = 1; done++;
        const right = o === q.answer; if (right) score++;
        b.classList.add(right ? "ok" : "bad");
        if (!right) [...d.querySelectorAll("button")].find((x) => x.textContent === q.answer).classList.add("ok");
        sc.textContent = `Score ${score}/${done}`;
        select(q.id);
      };
      d.appendChild(b);
    });
    box.appendChild(d);
  });
}
$("newquiz").onclick = newQuiz;

// ---------- hand lab ----------
const FING = { index: [5, 6, 7, 8], middle: [9, 10, 11, 12], ring: [13, 14, 15, 16], pinky: [17, 18, 19, 20] };
function flexion(a, b, c) { // same math as app/angles.py
  const v1 = [a.x - b.x, a.y - b.y, a.z - b.z], v2 = [c.x - b.x, c.y - b.y, c.z - b.z];
  const n = Math.hypot(...v1) * Math.hypot(...v2);
  if (!n) return 0;
  const cos = Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]) / n));
  return 180 - (Math.acos(cos) * 180) / Math.PI;
}
const hist = [];
let smooth = { mcp: 0, pip: 0, dip: 0 };

function onHand(lm, w, h) {
  const P = lm.map((p) => ({ x: p.x * w, y: p.y * h, z: p.z * w }));
  const [m, p, d, t] = FING[$("finger").value];
  const raw = { mcp: flexion(P[0], P[m], P[p]), pip: flexion(P[m], P[p], P[d]), dip: flexion(P[p], P[d], P[t]) };
  for (const k in raw) smooth[k] = smooth[k] * 0.6 + raw[k] * 0.4; // smooth the jitter
  for (const k in smooth) { $("m-" + k).value = smooth[k]; $("v-" + k).textContent = Math.round(smooth[k]); }
  const on = state.rules.filter((r) => smooth[r.joint] >= r.min_flexion);
  state.active = new Set(on.map((r) => r.id));
  $("working").textContent = on.length ? "Working now: " + on.map((r) => `${r.muscle} (${r.why})`).join(" | ") : "Finger is straight. Bend it.";
  hist.push(smooth.pip); if (hist.length > 160) hist.shift();
  drawChart(); paint();
}

function drawChart() {
  const c = $("chart"), g = c.getContext("2d");
  g.clearRect(0, 0, c.width, c.height);
  g.strokeStyle = "#4cc2ff"; g.beginPath();
  hist.forEach((v, i) => { const x = (i / 160) * c.width, y = c.height - (v / 110) * c.height; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.stroke();
  g.fillStyle = "#8da0b3"; g.fillText("PIP angle over time", 6, 12);
}

let running = false;
$("start").onclick = async () => {
  if (running) return;
  const status = $("status");
  try {
    status.textContent = "Loading hand model (about 10 MB, first time only)...";
    const { HandLandmarker, FilesetResolver } = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs");
    const fs = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
    const model = await HandLandmarker.createFromOptions(fs, {
      baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task" },
      runningMode: "VIDEO", numHands: 1,
    });
    const video = $("video");
    video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
    await video.play();
    const cv = $("overlay"); cv.width = video.videoWidth; cv.height = video.videoHeight;
    const g = cv.getContext("2d");
    running = true; status.textContent = "Camera on. Show your hand.";
    let last = -1;
    const loop = () => {
      if (video.currentTime !== last) {
        last = video.currentTime;
        const res = model.detectForVideo(video, performance.now());
        g.clearRect(0, 0, cv.width, cv.height);
        if (res.landmarks.length) {
          const lm = res.landmarks[0];
          g.fillStyle = "#4cc2ff";
          lm.forEach((p) => { g.beginPath(); g.arc(p.x * cv.width, p.y * cv.height, 4, 0, 7); g.fill(); });
          onHand(lm, cv.width, cv.height);
        }
      }
      requestAnimationFrame(loop);
    };
    loop();
  } catch (e) {
    status.textContent = "Could not start: " + e.message + ". Allow the camera, and check your internet.";
  }
};

load().catch((e) => { $("card").textContent = "Could not load data: " + e.message; });
