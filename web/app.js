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
  const fig = plateFor(id, true); if (fig) c.appendChild(fig); // the textbook plate
  seen("wrist:" + id, s.name);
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
let explore = null; // the 3D view loads only when first opened (three.js is 670 KB)
let bodyApi = null; // Body live loads only when first opened (pose model is 5.6 MB)
// after a new deploy an open tab can ask for a file that changed: reload once instead of failing
const loadMod = (p) => import(p).catch((e) => { if (!sessionStorage.getItem("medsono-reloaded")) { sessionStorage.setItem("medsono-reloaded", "1"); location.reload(); } throw e; });
addEventListener("load", () => setTimeout(() => sessionStorage.removeItem("medsono-reloaded"), 5000));
document.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => showTab(b.dataset.go)));
async function showTab(name) {
  const tabName = name === "body" ? "live" : name; // Body live sits under the Live tab
  document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("on", x.dataset.tab === tabName));
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("on", p.id === name));
  document.querySelectorAll(".card-float:not(.key):not(.rec)").forEach((c) => (c.hidden = true)); // a card never stays over a new screen
  const lv = await liveApi;
  if (name === "live") lv?.show(); else lv?.hide();
  if (name === "body") { bodyApi ||= loadMod("./body.js").then((m) => m.initBody({ $, open })); (await bodyApi).show(); }
  else if (bodyApi) (await bodyApi).hide();
  if (name === "x3d" && !explore) {
    const { initExplore } = await loadMod("./explore3d.js");
    explore = initExplore({ $, onLearn: show3dCard }).catch((e) => { $("gest").textContent = "3D could not start: " + e.message; });
  }
  history.replaceState(null, "", "#" + name);
}
document.querySelectorAll(".tab").forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));

// open any thing from anywhere: a wrist structure, a hand part in 3D, a movement in the lab
async function open(view, id) {
  if (view === "wrist") { await showTab("info"); if (id && state.items.some((s) => s.id === id)) select(id); }
  else if (view === "hand3d") { await showTab("x3d"); const ex = await explore; await ex?.showRegion("hand"); ex?.focus(id); }
  else if (view?.startsWith("region:")) { await showTab("x3d"); const ex = await explore; await ex?.showRegion(view.slice(7), id); }
  else if (view === "lab") { await showTab("live"); }
  else { await showTab("topics"); if (id) (await topicsApi)?.showChapter(id); }
}

function show3dCard(id, info, finger) {
  seen("3d:" + id, info.name);
  const c = $("card3d"); c.replaceChildren(); c.hidden = false;
  c.classList.remove("in"); void c.offsetWidth; c.classList.add("in");
  const x = document.createElement("button"); x.className = "x"; x.textContent = "×"; x.title = "Close"; x.setAttribute("aria-label", "Close");
  x.onclick = () => (c.hidden = true); c.appendChild(x);
  const add = (tag, text, cls) => { if (!text) return; const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; c.appendChild(n); };
  add("span", (finger ? finger + " · " : "") + info.type, "badge");
  add("h3", info.name);
  add("p", info.summary);
  add("p", info.action && "Action: " + info.action);
  add("p", typeof info.ultrasound === "string" ? "On ultrasound: " + info.ultrasound : info.ultrasound?.look && "On ultrasound: " + info.ultrasound.look);
  add("p", info.clinical, "clin");
  const fig = plateFor(id, !!info.ultrasound?.look); if (fig) c.appendChild(fig);
  if (info.chapter) { // jump to the syllabus chapter for this part
    const b = document.createElement("button"); b.className = "primary"; b.textContent = "Read the chapter";
    b.onclick = () => open("topics", info.chapter); c.appendChild(b);
  }
}
import { plateFor } from "./atlas.js";

import { initTopics } from "./topics.js";
import { seen, quiz as quizScore } from "./progress.js";
const topicsApi = initTopics({ $, open }).catch((e) => { $("chapter").hidden = false; $("chapter").textContent = "Could not load topics: " + e.message; });
const startTab = location.hash.slice(1);
let liveApi = null;
queueMicrotask(() => showTab(["live", "body", "info", "topics", "x3d", "quiz"].includes(startTab) ? startTab : "home"));
// first visit: a 3-step intro on the home page
if (!localStorage.getItem("medsono-intro")) $("home-intro").hidden = false;
$("intro-ok").onclick = () => { $("home-intro").hidden = true; localStorage.setItem("medsono-intro", "1"); };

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
        quizScore(right);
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

import { initLive } from "./live.js";
// show any error to the user instead of failing silently
const showErr = (msg) => { const s = $("errbar"); s.textContent = "Something went wrong: " + msg; s.hidden = false; };
$("errbar").onclick = () => ($("errbar").hidden = true);
addEventListener("error", (e) => showErr(e.message));
addEventListener("unhandledrejection", (e) => showErr(e.reason?.message || e.reason));
liveApi = initLive({ $ }).catch((e) => { showErr(e.message); return null; });
liveApi.then((l) => document.querySelector("#live.pane.on") && l?.show());
$("credits-btn").onclick = () => $("credits").showModal();
// Esc closes any open card
addEventListener("keydown", (e) => { if (e.key === "Escape") document.querySelectorAll(".card-float").forEach((c) => (c.hidden = true)); });
$("more3d-btn").onclick = () => {
  const open = $("more3d").hidden;
  $("more3d").hidden = !open;
  $("more3d-btn").setAttribute("aria-expanded", open);
};

// ------------------------------------------------------------------ languages
import { UI_LANGS, LABEL_LANGS, uiLang, labelLang, setUi, setLabelLang } from "./i18n.js";
for (const [sel, langs, cur, set] of [["ui-lang", UI_LANGS, uiLang(), setUi], ["label-lang", LABEL_LANGS, labelLang(), setLabelLang]]) {
  $(sel).replaceChildren(...Object.entries(langs).map(([k, v]) => Object.assign(document.createElement("option"), { value: k, textContent: (sel === "label-lang" ? "Aa · " : "") + v })));
  $(sel).value = cur;
  $(sel).onchange = (e) => set(e.target.value);
}
setUi(uiLang());

load().catch((e) => { $("card").textContent = "Could not load data: " + e.message; });
