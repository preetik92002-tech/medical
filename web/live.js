// live.js - the main "Finger live" screen: webcam -> hand points -> joint angles -> 3D finger section.
import { createFinger, shownParts } from "./finger3d.js";
import { FINGERS, flexion, Movement } from "./hand.js";
import { startCamera, listCameras } from "./camera.js";
import { t as tr, onLang, partName } from "./i18n.js";
import * as R from "./recorder.js";

const NAMES = { index: "Index finger", middle: "Middle finger", ring: "Ring finger", pinky: "Little finger" };

export async function initLive({ $ }) {
  const f3d = createFinger($("live-stage"), $("live-labels"));
  const model = await Movement.load("/models/movement.json", (u) => fetch(u, { cache: "no-cache" })).catch(() => null);
  let MOVES = {};
  fetch("/api/movements").then((r) => r.json()).then((d) => (MOVES = d.movements)).catch(() => {});

  const ang = { mcp: 10, pip: 25, dip: 15 };
  const hist = { mcp: [], pip: [], dip: [] };
  let finger = "index", run = null, mode = "idle";

  // ---------------- readouts (top right): value + small graph per joint, and DIP/PIP ratio
  function readouts() {
    for (const k of ["mcp", "pip", "dip"]) {
      $("ro-" + k).textContent = ang[k].toFixed(1) + "°";
      hist[k].push(ang[k]); if (hist[k].length > 120) hist[k].shift();
      const c = $("sp-" + k), g = c.getContext("2d"), w = c.width, h = c.height;
      g.clearRect(0, 0, w, h);
      g.strokeStyle = getComputedStyle(c).color; g.lineWidth = 2; g.beginPath();
      hist[k].forEach((v, i) => { const x = (i / 119) * w, y = h - 2 - (v / 110) * (h - 4); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.stroke();
    }

  }
  function apply(raw, k = 0.35) {
    for (const j in raw) ang[j] += (Math.max(0, Math.min(115, raw[j])) - ang[j]) * k;
    f3d.setAngles(ang);
    readouts();
  }

  // ---------------- camera
  const pip = $("live-pip"), pg = pip.getContext("2d");
  async function cameraOn() {
    stop();
    setStatus("Starting camera…");
    try {
      run = await startCamera($("live-video"), (hands, info) => {
        pip.width = info.w; pip.height = info.h; pg.clearRect(0, 0, info.w, info.h);
        if (!hands.length) { setStatus("Show your hand · palm to the camera"); tip(info.coach); return; }
        const P = hands[0], [m, p, d, t] = FINGERS[finger], xyz = (q) => [q.x, q.y, q.z];
        apply({ mcp: flexion(xyz(P[0]), xyz(P[m]), xyz(P[p])), pip: flexion(xyz(P[m]), xyz(P[p]), xyz(P[d])), dip: flexion(xyz(P[p]), xyz(P[d]), xyz(P[t])) });
        // skeleton on the small camera picture, chosen finger highlighted
        pg.lineWidth = 3; pg.strokeStyle = "rgba(255,255,255,.6)";
        for (const ids of Object.values(FINGERS).concat([[1, 2, 3, 4]])) { pg.beginPath(); pg.moveTo(P[0].x, P[0].y); ids.forEach((i) => pg.lineTo(P[i].x, P[i].y)); pg.stroke(); }
        pg.strokeStyle = "#ff8fb3"; pg.lineWidth = 5; pg.beginPath(); pg.moveTo(P[0].x, P[0].y); [m, p, d, t].forEach((i) => pg.lineTo(P[i].x, P[i].y)); pg.stroke();
        if (rec) { rec.push(P, info.handedness?.[0]); $("rec-bar").style.width = rec.progress() * 100 + "%"; }
        const mv = model?.predictSmooth(P.map(xyz));
        const name = mv && mv.confidence > 0.6 ? MOVES[mv.movement]?.name : null;
        setStatus(`Hand found · 21 points · ${Math.round(info.fps)} fps` + (name ? ` · ${name}` : ""));
        tip(info.coach);
      }, { deviceId: $("live-cam").value || undefined });
      mode = "camera"; buttons();
      fillCams();
    } catch (e) {
      setStatus(e.name === "NotAllowedError" ? "Camera blocked · allow it in the address bar" : e.name === "NotFoundError" ? "No camera found · try Demo" : "Camera error · " + e.message);
      mode = "idle"; buttons();
    }
  }
  async function fillCams() {
    const sel = $("live-cam"), cams = await listCameras(), cur = sel.value;
    sel.replaceChildren(...cams.map((c, i) => Object.assign(document.createElement("option"), { value: c.deviceId, textContent: c.label || `Camera ${i + 1}` })));
    if (cur) sel.value = cur;
    sel.hidden = cams.length < 2;
  }

  // ---------------- demo: the finger bends by itself (tendon gliding rhythm)
  function demoOn() {
    stop();
    mode = "demo"; buttons(); setStatus("Demo · no camera");
    const t0 = performance.now();
    const loop = (now) => {
      if (mode !== "demo") return;
      const t = (now - t0) / 1000, w = (1 - Math.cos(t * 1.3)) / 2, w2 = (1 - Math.cos(t * 0.65)) / 2;
      apply({ mcp: 8 + 70 * w2 * w, pip: 5 + 90 * w, dip: 3 + 62 * w * (0.6 + 0.4 * w2) }, 0.5);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  function stop() { run?.stop(); run = null; mode = "idle"; pg.clearRect(0, 0, pip.width, pip.height); buttons(); }

  // ---------------- small UI bits
  const setStatus = (s) => ($("live-status").textContent = s);
  let tipT = 0;
  function tip(c) {
    const el = $("live-tip");
    if (c && !c.ok && c.tips.length) { el.textContent = c.tips[0].text; el.hidden = false; tipT = performance.now(); }
    else if (performance.now() - tipT > 1500) el.hidden = true;
  }
  function buttons() {
    $("live-start").textContent = tr(mode === "camera" ? "stopcam" : "start");
    $("live-demo").classList.toggle("on", mode === "demo");
    $("live-pipbox").classList.toggle("on", mode === "camera");
  }
  $("live-start").onclick = () => (mode === "camera" ? (stop(), setStatus("Stopped")) : cameraOn());
  $("live-demo").onclick = () => (mode === "demo" ? (stop(), setStatus("Stopped")) : demoOn());
  $("live-cam").onchange = () => mode === "camera" && cameraOn();
  document.querySelectorAll("#live-fingers button").forEach((b) => (b.onclick = () => {
    finger = b.dataset.f;
    document.querySelectorAll("#live-fingers button").forEach((x) => x.classList.toggle("on", x === b));
    title();
  }));
 // labels: few (6) -> all (14) -> off
  let lblMode = "few";
  $("live-lbl").onclick = () => {
    lblMode = { few: "all", all: "off", off: "few" }[lblMode];
    f3d.setLabels(lblMode);
    $("lbl-mode").textContent = lblMode === "off" ? "0" : shownParts(lblMode).length;
    $("live-lbl").classList.toggle("on", lblMode !== "off");
  };
  // first visit: 3 simple steps
  const help = (on) => ($("live-help").hidden = !on);
  if (!localStorage.getItem("medsono-help")) help(true);
  $("help-ok").onclick = () => { help(false); localStorage.setItem("medsono-help", "1"); };
  $("help-again").onclick = () => { $("credits").close(); document.querySelector('.tab[data-tab="live"]').click(); help(true); };

  // tap a label -> a small card
  f3d.onPick((p) => {
    const c = $("live-card");
    c.replaceChildren();
    const h = document.createElement("b"); h.textContent = partName(p[0], p[2]);
    const la = document.createElement("i"); la.textContent = p[1];
    const n = document.createElement("p"); n.textContent = p[6];
    const x = document.createElement("button"); x.textContent = "×"; x.className = "x"; x.onclick = () => { c.hidden = true; f3d.pick(null); };
    c.append(x, h, la, n); c.hidden = false;
  });

  // ---------------- record real data (points only) for training + testing
  let rec = null;
  const recCount = () => ($("rec-count").textContent = `${R.count()} takes saved in this browser`);
  $("rec-move").replaceChildren(...R.MOVES.map((m) => Object.assign(document.createElement("option"), { value: m, textContent: MOVES[m]?.name || m })));
  $("live-recbtn").onclick = () => { $("credits").close(); $("live-rec").hidden = false; recCount(); };
  $("rec-close").onclick = () => ($("live-rec").hidden = true);
  $("rec-ok").onchange = (e) => ($("rec-go").disabled = !e.target.checked);
  $("rec-go").onclick = () => {
    if (mode !== "camera") return setStatus("Start the camera first");
    $("rec-go").disabled = true;
    rec = R.take($("rec-move").value, 3, (n) => { rec = null; $("rec-go").disabled = false; $("rec-bar").style.width = "0"; recCount(); setStatus(n >= 5 ? `Saved ${n} frames` : "Too few frames: keep your hand in view"); });
  };
  $("rec-dl").onclick = () => R.download();
  $("rec-clear").onclick = () => { if (confirm("Delete all recordings in this browser?")) { R.clearAll(); recCount(); } };

  // ---------------- phone key: number -> part name (dots on the finger are numbered in this order)
  function fillKey() {
    $("key-list").replaceChildren(...shownParts(lblMode === "off" ? "few" : lblMode).map((p) => {
      const li = document.createElement("li");
      li.textContent = partName(p[0], p[2]);
      li.onclick = () => { $("live-key").hidden = true; f3d.pick(p[0]); };
      return li;
    }));
  }
  $("live-keybtn").onclick = () => { fillKey(); $("live-key").hidden = !$("live-key").hidden; };
  $("key-close").onclick = () => ($("live-key").hidden = true);

  const title = () => ($("live-title").textContent = tr(finger) + " · " + tr("fingerlive"));
  onLang(() => { title(); buttons(); });
  readouts();
  // the demo starts when the Live screen is opened (not on the home page: saves phone battery)
  return { stop, show: () => mode === "idle" && demoOn(), hide: () => mode === "demo" && stop() };
}
