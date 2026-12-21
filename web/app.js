// app.js - page logic. Loads data from our own API, wires the tabs,
// and runs the hand lab. Nothing is loaded from any outside website.
import { drawAnatomy, drawUltrasound, startSpeckle } from "./draw.js";

const $ = (id) => document.getElementById(id);
const state = { items: [], rules: [], selected: null, active: new Set(), doppler: false };
// always ask the server for fresh data (never an old browser copy)
const fetch = (url) => window.fetch(url, { cache: "no-cache" });

// ------------------------------------------------------------------ data
async function load() {
  state.items = await (await fetch("/api/structures?full=true")).json(); // one request, not ten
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

import { initLab } from "./lab.js";
// show any error to the user instead of failing silently
const showErr = (msg) => { const s = $("status"); if (s) s.textContent = "Error: " + msg; };
addEventListener("error", (e) => showErr(e.message));
addEventListener("unhandledrejection", (e) => showErr(e.reason?.message || e.reason));
initLab({ state, paint, $ }).catch((e) => showErr(e.message));

load().catch((e) => { $("card").textContent = "Could not load data: " + e.message; });
