// lab.js - the Hand lab: camera or demo -> landmarks -> our model -> live anatomy.
//
//  camera frame ──MediaPipe──▶ 21 points ──features──▶ our neural net ──▶ movement
//        │                         │                                     │
//        └── AR bones/joints/tendons drawn on the hand        glow on Fig. 1 + Fig. 2
//
// Point-to-learn: point at a bone with the other hand's index finger (hold ~0.7 s),
// or tap / hover it with the mouse. Closer hand = more labels.
import { FINGERS, THUMB, flexion, Movement, poseHand, lerpPose, project, POSES, parts, hitTest, carpalCentre } from "./hand.js";
import { startCamera as startCamera_, drawCoach, listCameras } from "./camera.js";
import { plateFor } from "./atlas.js";

export async function initLab({ state, paint, $ }) {
  const fetchJSON = (u) => fetch(u, { cache: "no-cache" }).then((r) => r.json());
  const [model, PARTS, MOVES] = await Promise.all([
    Movement.load("/models/movement.json", (u) => fetch(u, { cache: "no-cache" })),
    fetchJSON("/api/hand/parts"),
    fetchJSON("/api/movements").then((r) => r.movements),
  ]);
  $("modelinfo").textContent = `Own model: ${model.meta.architecture}, ${model.meta.train_samples.toLocaleString()} training hands, ${(model.meta.validation_accuracy * 100).toFixed(1)}% on test hands.`;

  const cv = $("overlay"), g = cv.getContext("2d");
  const hist = { mcp: [], pip: [], dip: [] }, HMAX = 200;
  const smooth = { mcp: 0, pip: 0, dip: 0 };
  let ruleGlow = new Set(), moveGlow = new Set(), lastMove = null, glide = 0;
  let pointer = null, hover = null, dwell = { key: null, t: 0 }, picked = null;

  // ---------------------------------------------------------------- per frame
  function frame(hands, w, h, now) {
    g.clearRect(0, 0, w, h);
    if (!hands.length) { $("working").textContent = "Show your hand to the camera."; return; }
    const P = hands[0];
    // 1) joint angles of the chosen finger (rule based, exact numbers)
    const [m, p, d, t] = FINGERS[$("finger").value];
    const raw = { mcp: flexion(xyz(P[0]), xyz(P[m]), xyz(P[p])), pip: flexion(xyz(P[m]), xyz(P[p]), xyz(P[d])), dip: flexion(xyz(P[p]), xyz(P[d]), xyz(P[t])) };
    for (const k in raw) {
      smooth[k] += (raw[k] - smooth[k]) * 0.35; // low-pass filter: removes shake
      $("v-" + k).textContent = smooth[k].toFixed(1);
      $("b-" + k).style.width = Math.min(100, (smooth[k] / 110) * 100) + "%";
      hist[k].push(smooth[k]); if (hist[k].length > HMAX) hist[k].shift();
    }
    ruleGlow = new Set(state.rules.filter((r) => smooth[r.joint] >= r.min_flexion).map((r) => r.id));
    // 2) whole-hand movement from our own model
    const mv = model.predictSmooth(P.map(xyz));
    showMovement(mv);
    state.active = new Set([...ruleGlow, ...moveGlow]);
    // tendons slide in Fig. 2 while the finger bends
    document.querySelectorAll(".us[data-id='fds'] .outline, .us[data-id='fdp'] .outline").forEach((n) => {
      const k = n.parentNode.dataset.id === "fds" ? smooth.pip : smooth.dip;
      n.style.transform = `translateY(${(k / 110) * 1.2}px)`;
    });
    // 3) point-to-learn: other hand's index tip, else the mouse
    const tipPointer = hands[1] ? { x: hands[1][8].x, y: hands[1][8].y, hand: true } : null;
    const q = tipPointer || pointer;
    const unit = Math.hypot(P[9].x - P[0].x, P[9].y - P[0].y) / 2.2; // size of one bone width in px
    hover = q ? hitTest(P, q, unit) : null;
    if (tipPointer && hover) {
      const key = hover.id + hover.finger;
      if (dwell.key !== key) dwell = { key, t: now };
      if (now - dwell.t > 700 && picked !== key) { picked = key; showPart(hover); }
    } else dwell = { key: null, t: 0 };
    // 4) draw
    glide = smooth.pip + smooth.dip;
    drawAR(P, unit, w, h);
    if (tipPointer) drawPointer(tipPointer, dwell.key ? Math.min(1, (now - dwell.t) / 700) : 0);
    if (hands[1]) drawSkeleton(hands[1], "rgba(255,255,255,.35)");
    drawChart(); paint();
  }
  const xyz = (q) => [q.x, q.y, q.z];

  function showMovement(mv) {
    const info = MOVES[mv.movement];
    const sure = mv.confidence >= 0.6;
    $("mv-name").textContent = sure ? info.name : "…";
    $("mv-conf").style.width = (mv.confidence * 100).toFixed(0) + "%";
    $("mv-pct").textContent = (mv.confidence * 100).toFixed(0) + "%";
    if (sure && mv.movement !== lastMove) {
      lastMove = mv.movement;
      moveGlow = new Set(info.glow);
      $("mv-muscles").textContent = info.muscles;
      $("mv-nerve").textContent = info.nerve;
      $("mv-teach").textContent = info.teach;
      $("mv-clin").textContent = info.clinical;
      $("move").classList.remove("pop"); void $("move").offsetWidth; $("move").classList.add("pop");
    }
    $("working").textContent = sure ? `${info.name}: ${info.muscles}` : "Hold a clear position...";
  }

  function showPart(pt) {
    const info = PARTS[pt.id];
    const c = $("partcard");
    c.replaceChildren();
    const add = (tag, text, cls) => { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; c.appendChild(n); };
    add("span", (pt.finger ? pt.finger + " · " : "") + info.type, "badge");
    add("h3", info.name);
    add("p", info.summary);
    add("p", "Action: " + info.action);
    add("p", "On ultrasound: " + info.ultrasound);
    add("p", info.clinical, "clin");
    const fig = plateFor(pt.id); if (fig) c.appendChild(fig);
    c.hidden = false;
  }

  // ---------------------------------------------------------------- drawing on the hand
  const css = () => getComputedStyle(document.documentElement);
  function drawAR(P, unit, w, h) {
    const show = { bones: $("ar-bones").checked, tendons: $("ar-tendons").checked, labels: $("ar-labels").checked };
    const close = unit * 2.2 > h * 0.32; // hand is near the camera -> more detail
    $("zoomhint").textContent = close ? "Close-up: all labels on" : "Bring your hand closer for more labels";
    g.lineCap = "round"; g.lineJoin = "round";
    // carpal bones: a soft cluster at the wrist
    if (show.bones) {
      const c = carpalCentre(P);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        bone(g, { x: c.x + Math.cos(a) * unit * 0.45, y: c.y + Math.sin(a) * unit * 0.28 }, { x: c.x + Math.cos(a) * unit * 0.45 + 0.1, y: c.y + Math.sin(a) * unit * 0.28 }, unit * 0.2, isHover("carpals"));
      }
    }
    for (const pt of parts()) {
      if (pt.kind !== "bone" || !show.bones) continue;
      bone(g, P[pt.a], P[pt.b], unit * pt.r * 0.42, isHover(pt.id, pt.finger)); // real finger bones are thin
    }
    // flexor tendons: a line along each finger whose dashes slide as it bends
    if (show.tendons) {
      g.setLineDash([unit * 0.25, unit * 0.18]);
      g.lineDashOffset = -glide * unit * 0.01;
      g.strokeStyle = "rgba(255,226,140,.85)"; g.lineWidth = Math.max(2, unit * 0.12);
      for (const ids of [...Object.values(FINGERS), THUMB]) {
        g.beginPath(); g.moveTo(P[0].x, P[0].y); ids.forEach((i) => g.lineTo(P[i].x, P[i].y)); g.stroke();
      }
      g.setLineDash([]);
    }
    // joints
    for (const pt of parts()) {
      if (pt.kind !== "joint") continue;
      const q = P[pt.a], hov = isHover(pt.id, pt.finger);
      g.beginPath(); g.arc(q.x, q.y, unit * (hov ? 0.2 : 0.12), 0, 7);
      g.fillStyle = hov ? "#ff6b5e" : "rgba(255,207,90,.95)"; g.fill();
      g.lineWidth = 1.5; g.strokeStyle = "#3a2a10"; g.stroke();
    }
    // labels
    const sel = FINGERS[$("finger").value];
    g.font = `600 ${Math.max(12, unit * 0.33)}px Georgia, serif`; g.textBaseline = "middle";
    const label = (text, q, dx = 12, dy = -10, col = "#ffe9a6") => {
      g.lineWidth = 4; g.strokeStyle = "rgba(0,0,0,.75)"; g.strokeText(text, q.x + dx, q.y + dy);
      g.fillStyle = col; g.fillText(text, q.x + dx, q.y + dy);
    };
    // joint angles stacked in a small box beside the finger, so they never overlap
    const tipX = Math.max(P[sel[0]].x, P[sel[1]].x, P[sel[2]].x) + unit * 0.6, topY = Math.min(P[sel[0]].y, P[sel[1]].y, P[sel[2]].y);
    ["mcp", "pip", "dip"].forEach((k, n) => label(`${k.toUpperCase()} ${Math.round(smooth[k])}°`, { x: tipX, y: topY + n * unit * 0.45 }, 0, 0));
    // bone names only when the finger is fairly straight (in a fist they would pile up)
    if (show.labels && close && smooth.pip < 45 && smooth.mcp < 45) {
      const mid = (a, b) => ({ x: (P[a].x + P[b].x) / 2, y: (P[a].y + P[b].y) / 2 });
      label("Metacarpal", mid(0, sel[0]), 14, 0, "#fff");
      label("Proximal phalanx", mid(sel[0], sel[1]), 14, 0, "#fff");
      label("Middle phalanx", mid(sel[1], sel[2]), 14, 0, "#fff");
      label("Distal phalanx", mid(sel[2], sel[3]), 14, 0, "#fff");
      label("Carpals", carpalCentre(P), unit, unit * 0.6, "#fff");
    }
    if (hover) {
      const info = PARTS[hover.id];
      const q = hover.b != null ? { x: (P[hover.a].x + P[hover.b].x) / 2, y: (P[hover.a].y + P[hover.b].y) / 2 } : hover.kind === "region" ? carpalCentre(P) : P[hover.a];
      label(info.name + (hover.finger ? ` (${hover.finger})` : ""), q, -unit * 2, -unit * 0.8, "#ff9b8f");
    }
  }
  const isHover = (id, finger = null) => hover && hover.id === id && hover.finger === finger;

  function bone(g, a, b, r, hot) {
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    const waist = 0.62; // shaft is thinner than the ends, like a real long bone
    const pt = (t, s) => ({ x: a.x + dx * t + nx * r * s, y: a.y + dy * t + ny * r * s });
    g.beginPath();
    const A = pt(0, 1), B = pt(0.5, waist), C = pt(1, 1), D = pt(1, -1), E = pt(0.5, -waist), F = pt(0, -1);
    g.moveTo(A.x, A.y); g.quadraticCurveTo(B.x, B.y, C.x, C.y);
    g.arc(b.x, b.y, r, Math.atan2(ny, nx), Math.atan2(-ny, -nx), true);
    g.quadraticCurveTo(E.x, E.y, F.x, F.y);
    g.arc(a.x, a.y, r, Math.atan2(-ny, -nx), Math.atan2(ny, nx), true);
    const grad = g.createLinearGradient(A.x, A.y, F.x, F.y);
    grad.addColorStop(0, hot ? "rgba(255,150,130,.75)" : "rgba(245,236,214,.55)");
    grad.addColorStop(0.5, hot ? "rgba(255,190,170,.9)" : "rgba(255,250,238,.8)");
    grad.addColorStop(1, hot ? "rgba(255,150,130,.75)" : "rgba(220,206,175,.55)");
    g.fillStyle = grad; g.fill();
    g.lineWidth = 1.2; g.strokeStyle = hot ? "#ff6b5e" : "rgba(90,70,40,.8)"; g.stroke();
  }

  function drawSkeleton(P, col) {
    g.strokeStyle = col; g.lineWidth = 3;
    for (const ids of [...Object.values(FINGERS), THUMB]) { g.beginPath(); g.moveTo(P[0].x, P[0].y); ids.forEach((i) => g.lineTo(P[i].x, P[i].y)); g.stroke(); }
  }
  function drawPointer(q, k) {
    g.beginPath(); g.arc(q.x, q.y, 14, 0, 7); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke();
    if (k > 0) { g.beginPath(); g.arc(q.x, q.y, 14, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); g.strokeStyle = "#ff6b5e"; g.lineWidth = 4; g.stroke(); }
  }

  function drawChart() {
    const c = $("chart"), cg = c.getContext("2d"), W = c.width, H = c.height, s = css();
    cg.clearRect(0, 0, W, H);
    cg.strokeStyle = "rgba(128,128,128,.25)"; cg.lineWidth = 1; cg.font = "italic 12px Georgia, serif"; cg.fillStyle = s.getPropertyValue("--mute");
    for (let a = 0; a <= 100; a += 25) { const y = H - (a / 110) * H; cg.beginPath(); cg.moveTo(0, y); cg.lineTo(W, y); cg.stroke(); cg.fillText(a + "°", 4, y - 3); }
    const col = { mcp: s.getPropertyValue("--ink"), pip: s.getPropertyValue("--gold"), dip: s.getPropertyValue("--red") };
    for (const k of ["mcp", "pip", "dip"]) {
      cg.strokeStyle = col[k]; cg.lineWidth = 2; cg.beginPath();
      hist[k].forEach((v, i) => { const x = (i / (HMAX - 1)) * W, y = H - (v / 110) * H; i ? cg.lineTo(x, y) : cg.moveTo(x, y); });
      cg.stroke();
    }
  }

  // mouse / touch also works as a pointer
  const toCanvas = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * cv.width, y: ((e.clientY - r.top) / r.height) * cv.height }; };
  cv.addEventListener("pointermove", (e) => (pointer = toCanvas(e)));
  cv.addEventListener("pointerleave", () => (pointer = null));
  cv.addEventListener("click", () => { if (hover) { picked = hover.id + hover.finger; showPart(hover); } });

  // ---------------------------------------------------------------- sources
  let stopLoop = null;
  function stop() { if (stopLoop) stopLoop(); stopLoop = null; state.active.clear(); moveGlow.clear(); lastMove = null; model.avg = null; paint(); }

  async function startCamera() {
    stop();
    const status = $("status");
    try {
      status.textContent = "Loading hand tracker from this server...";
      const cam = await startCamera_(video, (hands, info) => {
        if (cv.width !== info.w) { cv.width = info.w; cv.height = info.h; }
        frame(hands, info.w, info.h, performance.now());
        drawCoach(g, info.coach, info.w, info.h);
        showCoach(info.coach, info.fps);
      }, { deviceId: $("camsel").value || undefined, lite: $("lite").checked });
      status.textContent = "Camera on. Video stays on this computer. Point at a bone with your other hand.";
      fillCameras();
      stopLoop = () => cam.stop();
    } catch (e) {
      status.textContent = (e.name === "NotAllowedError" ? "Camera blocked. Click the camera icon in the address bar and allow it." :
        e.name === "NotFoundError" ? "No camera found. Plug one in, or use Demo mode." : "Could not start camera: " + e.message) + " Demo mode works without a camera.";
    }
  }
  const video = $("video");
  function showCoach(c, fps) {
    const box = $("coach");
    box.replaceChildren();
    box.classList.toggle("good", c.ok);
    if (c.ok) { box.textContent = `Good view · ${Math.round(fps)} fps`; return; }
    for (const t of c.tips.slice(0, 2)) { const li = document.createElement("li"); li.textContent = t.text; box.appendChild(li); }
  }
  async function fillCameras() {
    const sel = $("camsel"), cams = await listCameras(), cur = sel.value;
    sel.replaceChildren(...cams.map((c, i) => { const o = document.createElement("option"); o.value = c.deviceId; o.textContent = c.label || `Camera ${i + 1}`; return o; }));
    if (cur) sel.value = cur;
    sel.hidden = cams.length < 2;
  }
  $("camsel").onchange = () => stopLoop && startCamera();
  $("lite").onchange = () => stopLoop && startCamera();

  // Demo: a 3D hand moves through every movement our model knows
  function startDemo() {
    stop();
    $("video").srcObject = null;
    cv.width = 960; cv.height = 720;
    const order = Object.keys(POSES), hold = 1400, move = 900;
    $("status").textContent = "Demo: the hand runs through all 8 movements. Hover a bone, or click it, to learn it.";
    let raf, alive = true;
    const t0 = performance.now();
    const loop = (now) => {
      if (!alive) return;
      const cyc = order.length * (hold + move);
      const T = (((now - t0) % cyc) + cyc) % cyc; // frame time can be a bit before t0: keep it positive
      const i = Math.floor(T / (hold + move)), r = T - i * (hold + move);
      const k = r < hold ? 0 : (1 - Math.cos(((r - hold) / move) * Math.PI)) / 2; // smooth ease
      const pose = lerpPose(POSES[order[i]], POSES[order[(i + 1) % order.length]], k);
      const yaw = 50 + Math.sin(now / 2600) * 12; // seen from the side a bit, so curling shows; turns slowly
      frame([project(poseHand(pose), cv.width, cv.height, yaw)], cv.width, cv.height, now);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    stopLoop = () => { alive = false; cancelAnimationFrame(raf); };
  }

  $("start").onclick = startCamera;
  $("demo").onclick = startDemo;
  $("stop").onclick = () => { stop(); g.clearRect(0, 0, cv.width, cv.height); $("status").textContent = "Stopped."; };
}
