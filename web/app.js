// app.js - page logic. Loads data from our own API, wires the tabs,
// and runs the hand lab. Nothing is loaded from any outside website.
import { drawAnatomy, drawUltrasound, startSpeckle } from "./draw.js";

const $ = (id) => document.getElementById(id);
const state = { items: [], rules: [], selected: null, active: new Set(), doppler: false };
// always ask the server for fresh data (never an old browser copy)
const fetch = (url) => window.fetch(url, { cache: "no-cache" });

// ------------------------------------------------------------------ data
async function load() {
  const list = await (await fetch("/api/structures")).json();
  state.items = await Promise.all(list.map((s) => fetch(`/api/structures/${s.id}`).then((r) => r.json())));
  state.rules = (await (await fetch("/api/rules")).json()).rules;
  drawAnatomy($("anat"), state.items, select);
  drawUltrasound($("us"), state.items, select);
  startSpeckle();
  setLabels();
  renderList(state.items);
  select("median_nerve");
  heartbeat();
}

// ------------------------------------------------------------------ selection
function paint() {
  document.querySelectorAll(".shape").forEach((n) => {
    n.classList.toggle("sel", n.dataset.id === state.selected);
    n.classList.toggle("glow", state.active.has(n.dataset.id));
    n.classList.toggle("dim", !!state.selected && n.dataset.id !== state.selected && !state.active.has(n.dataset.id) && $("focus").checked);
  });
  document.querySelectorAll("#list li").forEach((li) => li.classList.toggle("sel", li.dataset.id === state.selected));
}

function select(id) {
  state.selected = id;
  const s = state.items.find((x) => x.id === id);
  const c = $("card");
  c.classList.remove("in"); void c.offsetWidth; c.classList.add("in"); // replay fade-in
  c.replaceChildren();
  const add = (tag, text, cls) => { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; c.appendChild(n); return n; };
  add("span", s.type, "badge " + s.type);
  add("h2", s.name);
  add("p", s.summary, "sum");
  const dl = document.createElement("dl");
  const row = (k, v) => { if (!v) return; const dt = document.createElement("dt"); dt.textContent = k; const dd = document.createElement("dd"); dd.textContent = v; dl.append(dt, dd); };
  row("Origin", s.origin); row("Insertion", s.insertion); row("Nerve supply", s.innervation); row("Action", s.action);
  row("On ultrasound", s.ultrasound.look); row("Echo", s.ultrasound.echo); row("Scanning tip", s.ultrasound.tip);
  c.appendChild(dl);
  if (s.clinical) add("p", s.clinical, "clin");
  paint();
}

function renderList(items) {
  const ul = $("list");
  ul.replaceChildren();
  for (const s of items) {
    const li = document.createElement("li");
    li.dataset.id = s.id; li.className = s.type;
    li.textContent = s.name.split(" (")[0];
    li.onclick = () => select(s.id);
    ul.appendChild(li);
  }
  paint();
}

$("q").addEventListener("input", async (e) => {
  const q = e.target.value.trim();
  if (q.length < 2) return renderList(state.items);
  const hits = await (await fetch("/api/search?q=" + encodeURIComponent(q))).json();
  renderList(state.items.filter((s) => hits.some((h) => h.id === s.id)));
});
function setLabels() { $("us-labels").style.display = $("labels").checked ? "" : "none"; }
$("labels").addEventListener("change", setLabels);
$("focus").addEventListener("change", paint);
$("doppler").addEventListener("change", (e) => (state.doppler = e.target.checked));

// arteries pulse about 72 times a minute; with Doppler on they flash red
function heartbeat() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const t0 = performance.now();
  const tick = (now) => {
    const ph = ((now - t0) / 833) % 1;                 // 833 ms = 72 bpm
    const beat = Math.exp(-((ph - 0.15) ** 2) / 0.006); // sharp rise, slow fall
    document.querySelectorAll(".us[data-id$='artery']").forEach((g) => {
      const wall = g.querySelector(".wall"), dop = g.querySelector(".doppler");
      const r0 = +wall.dataset.r || (wall.dataset.r = wall.getAttribute("r"));
      wall.setAttribute("r", (r0 * (1 + 0.12 * beat)).toFixed(3));
      dop.setAttribute("opacity", state.doppler ? (0.25 + 0.65 * beat).toFixed(2) : 0);
    });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// ------------------------------------------------------------------ colour theme (saved in this browser)
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  localStorage.setItem("medsono-theme", t);
  document.querySelectorAll(".themes button").forEach((b) => b.classList.toggle("on", b.dataset.t === t));
}
document.querySelectorAll(".themes button").forEach((b) => (b.onclick = () => setTheme(b.dataset.t)));
setTheme(new URLSearchParams(location.search).get("theme") || localStorage.getItem("medsono-theme") || "night");

// ------------------------------------------------------------------ tabs
document.querySelectorAll(".tab").forEach((b) => (b.onclick = () => {
  document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("on", x === b));
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("on", p.id === b.dataset.tab));
}));

// ------------------------------------------------------------------ quiz
async function newQuiz() {
  const qs = await (await fetch("/api/quiz?n=5")).json();
  const box = $("qbox"); box.replaceChildren();
  let score = 0, done = 0;
  const sc = document.createElement("p"); sc.className = "score"; box.appendChild(sc);
  qs.forEach((q, i) => {
    const d = document.createElement("div"); d.className = "qcard";
    const h = document.createElement("p"); h.textContent = `${i + 1}. ${q.question}`; d.appendChild(h);
    q.options.forEach((o) => {
      const b = document.createElement("button"); b.className = "opt"; b.textContent = o;
      b.onclick = () => {
        if (d.dataset.done) return; d.dataset.done = 1; done++;
        const right = o === q.answer; if (right) score++;
        b.classList.add(right ? "ok" : "bad");
        if (!right) [...d.querySelectorAll("button")].find((x) => x.textContent === q.answer).classList.add("ok");
        sc.textContent = `Score ${score} / ${done}`;
        select(q.id);
      };
      d.appendChild(b);
    });
    box.appendChild(d);
  });
}
$("newquiz").onclick = newQuiz;

// ------------------------------------------------------------------ hand lab
// MediaPipe's 21 points: 0 wrist, then 4 per finger (base -> tip).
const FING = { thumb: [1, 2, 3, 4], index: [5, 6, 7, 8], middle: [9, 10, 11, 12], ring: [13, 14, 15, 16], pinky: [17, 18, 19, 20] };
const BONES = [[0, 1], [0, 5], [0, 17], [5, 9], [9, 13], [13, 17], ...Object.values(FING).flatMap((f) => [[f[0], f[1]], [f[1], f[2]], [f[2], f[3]]])];

// flexion at b = 180 - angle between (b->a) and (b->c). Same formula as app/angles.py
function flexion(a, b, c) {
  const v1 = [a.x - b.x, a.y - b.y, a.z - b.z], v2 = [c.x - b.x, c.y - b.y, c.z - b.z];
  const n = Math.hypot(...v1) * Math.hypot(...v2);
  if (!n) return 0;
  const cos = Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]) / n));
  return 180 - (Math.acos(cos) * 180) / Math.PI;
}

const hist = { mcp: [], pip: [], dip: [] };
const HMAX = 200;
let smooth = { mcp: 0, pip: 0, dip: 0 };

function onHand(P) {
  const [m, p, d, t] = FING[$("finger").value];
  const raw = { mcp: flexion(P[0], P[m], P[p]), pip: flexion(P[m], P[p], P[d]), dip: flexion(P[p], P[d], P[t]) };
  for (const k in raw) smooth[k] += (raw[k] - smooth[k]) * 0.35; // low-pass filter: removes shake
  for (const k in smooth) {
    $("v-" + k).textContent = smooth[k].toFixed(1);
    $("b-" + k).style.width = Math.min(100, (smooth[k] / 110) * 100) + "%";
    hist[k].push(smooth[k]); if (hist[k].length > HMAX) hist[k].shift();
  }
  const on = state.rules.filter((r) => smooth[r.joint] >= r.min_flexion);
  state.active = new Set(on.map((r) => r.id));
  $("working").textContent = on.length ? "Working: " + on.map((r) => r.muscle.split(" (")[0]).join(" + ") : "Finger straight. Bend it.";
  // tendons slide when the finger bends (real FDS/FDP move a few mm)
  document.querySelectorAll(".us[data-id='fds'] .outline, .us[data-id='fdp'] .outline").forEach((n) => {
    const k = n.parentNode.dataset.id === "fds" ? smooth.pip : smooth.dip;
    n.style.transform = `translateY(${(k / 110) * 1.2}px)`;
  });
  drawChart(); paint();
  return { m, p, d, t };
}

function drawHand(g, P, w, h, joints) {
  g.clearRect(0, 0, w, h);
  g.lineCap = "round";
  g.lineWidth = 4; g.strokeStyle = "rgba(255,255,255,.55)";
  for (const [a, b] of BONES) { g.beginPath(); g.moveTo(P[a].x, P[a].y); g.lineTo(P[b].x, P[b].y); g.stroke(); }
  const sel = [0, joints.m, joints.p, joints.d, joints.t];
  g.lineWidth = 6; g.strokeStyle = "#4cc2ff";
  g.beginPath(); sel.forEach((i, k) => (k ? g.lineTo(P[i].x, P[i].y) : g.moveTo(P[i].x, P[i].y))); g.stroke();
  P.forEach((pt, i) => { g.beginPath(); g.fillStyle = sel.includes(i) ? "#ffcf5a" : "#fff"; g.arc(pt.x, pt.y, sel.includes(i) ? 6 : 4, 0, 7); g.fill(); });
  // angle labels beside each joint
  g.font = "bold 15px system-ui"; g.fillStyle = "#ffcf5a";
  [["mcp", joints.m], ["pip", joints.p], ["dip", joints.d]].forEach(([k, i]) => g.fillText(Math.round(smooth[k]) + "°", P[i].x + 10, P[i].y - 8));
}

function drawChart() {
  const c = $("chart"), g = c.getContext("2d"), W = c.width, H = c.height;
  g.clearRect(0, 0, W, H);
  g.strokeStyle = "rgba(90,74,56,.18)"; g.lineWidth = 1; g.font = "italic 12px Georgia, serif"; g.fillStyle = "#8a7a62";
  for (let a = 0; a <= 100; a += 25) { const y = H - (a / 110) * H; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.fillText(a + "°", 4, y - 3); }
  const css = getComputedStyle(document.documentElement); // follow the theme colours
  const col = { mcp: css.getPropertyValue("--ink"), pip: css.getPropertyValue("--gold"), dip: css.getPropertyValue("--red") };
  for (const k of ["mcp", "pip", "dip"]) {
    g.strokeStyle = col[k]; g.lineWidth = 2; g.beginPath();
    hist[k].forEach((v, i) => { const x = (i / (HMAX - 1)) * W, y = H - (v / 110) * H; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke();
  }
}

// --- camera mode (MediaPipe files are served by our own server, see web/vendor/NOTICE.md)
let stopLoop = null;
async function startCamera() {
  stop();
  const status = $("status");
  try {
    status.textContent = "Loading hand model from this server...";
    const { HandLandmarker, FilesetResolver } = await import("./vendor/vision_bundle.mjs");
    const fs = await FilesetResolver.forVisionTasks(new URL("./vendor/wasm", location.href).href);
    const model = await HandLandmarker.createFromOptions(fs, {
      baseOptions: { modelAssetPath: "/vendor/models/hand_landmarker.task" }, runningMode: "VIDEO", numHands: 1,
    });
    const video = $("video");
    video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
    await video.play();
    const cv = $("overlay"); cv.width = video.videoWidth; cv.height = video.videoHeight;
    const g = cv.getContext("2d");
    status.textContent = "Camera on. Video stays on this computer.";
    let last = -1, alive = true, raf;
    const loop = () => {
      if (!alive) return;
      if (video.currentTime !== last) {
        last = video.currentTime;
        const res = model.detectForVideo(video, performance.now());
        if (res.landmarks.length) {
          // mirror x so it moves like a mirror; scale z like x so angles stay true
          const P = res.landmarks[0].map((q) => ({ x: (1 - q.x) * cv.width, y: q.y * cv.height, z: q.z * cv.width }));
          drawHand(g, P, cv.width, cv.height, onHand(P));
        } else g.clearRect(0, 0, cv.width, cv.height);
      }
      raf = requestAnimationFrame(loop);
    };
    loop();
    stopLoop = () => { alive = false; cancelAnimationFrame(raf); video.srcObject?.getTracks().forEach((t) => t.stop()); video.srcObject = null; model.close(); };
  } catch (e) {
    status.textContent = "Could not start camera: " + e.message + ". Try Demo mode.";
  }
}

// --- demo mode: a drawn hand bends its finger by itself (no camera needed)
function demoHand(t, w, h) {
  // build a 2D hand with forward kinematics: each joint turns the next bone
  const P = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  P[0] = { x: w * 0.5, y: h * 0.92, z: 0 };
  const sel = $("finger").value;
  const base = { thumb: [-0.95, 0.30, [0.35, 0.3, 0.25]], index: [-0.28, 0.48, [0.27, 0.17, 0.12]], middle: [-0.05, 0.5, [0.3, 0.19, 0.13]], ring: [0.17, 0.47, [0.27, 0.17, 0.12]], pinky: [0.38, 0.42, [0.21, 0.13, 0.1]] };
  const wave = (Math.sin(t / 900) + 1) / 2; // 0..1
  for (const [name, [ang, reach, segs]] of Object.entries(base)) {
    const idx = FING[name];
    let a = -Math.PI / 2 + ang;
    const root = { x: P[0].x + Math.cos(a) * h * reach * 0.6, y: P[0].y + Math.sin(a) * h * reach * 0.6, z: 0 };
    P[idx[0]] = root;
    const bend = name === sel ? [70, 95, 60].map((m) => m * wave) : [8, 10, 6];
    let cur = root;
    // flexion curls the finger toward the palm (out of the screen, the z axis).
    // From the front, a curled finger looks shorter. That is what you see.
    let pitch = 0;
    for (let k = 0; k < 3; k++) {
      pitch += (bend[k] * Math.PI) / 180;
      const L = h * segs[k] * 0.62;
      const nx = cur.x + Math.cos(a) * L * Math.cos(pitch);
      const ny = cur.y + Math.sin(a) * L * Math.cos(pitch);
      const nz = cur.z - L * Math.sin(pitch);
      cur = { x: nx, y: ny, z: nz };
      P[idx[k + 1]] = cur;
    }
  }
  return P;
}
function startDemo() {
  stop();
  $("status").textContent = "Demo: the index finger bends by itself. Switch fingers above.";
  const cv = $("overlay"); cv.width = 640; cv.height = 480;
  const g = cv.getContext("2d");
  let raf, alive = true;
  const loop = (t) => { if (!alive) return; const P = demoHand(t, cv.width, cv.height); drawHand(g, P, cv.width, cv.height, onHand(P)); raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);
  stopLoop = () => { alive = false; cancelAnimationFrame(raf); };
}
function stop() {
  if (stopLoop) stopLoop();
  stopLoop = null;
  state.active.clear(); paint();
}
$("start").onclick = startCamera;
$("demo").onclick = startDemo;
$("stop").onclick = () => { stop(); $("overlay").getContext("2d").clearRect(0, 0, 9999, 9999); $("status").textContent = "Stopped."; };

load().catch((e) => { $("card").textContent = "Could not load data: " + e.message; });
