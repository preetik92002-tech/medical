// body.js - "Body live": the camera follows your whole body (MediaPipe Pose, 33 points).
// It names the bones on you, measures shoulder, elbow, hip and knee angles,
// and shows which muscles and nerves are working as you move. Tap a bone to
// open it in 3D, the same as everywhere else in the app.
import { partName, t as tr } from "./i18n.js";

// pose point ids (MediaPipe): left side first, right side second
const P = { lsh: 11, rsh: 12, lel: 13, rel: 14, lwr: 15, rwr: 16, lhip: 23, rhip: 24, lkn: 25, rkn: 26, lan: 27, ran: 28 };
// bones drawn between two points: [id for 3D/info, a, b, region]
const BONES = [
  ["clavicle", "lsh", "rsh", "upper_limb"], ["humerus", "lsh", "lel", "upper_limb"], ["humerus", "rsh", "rel", "upper_limb"],
  ["radius", "lel", "lwr", "upper_limb"], ["radius", "rel", "rwr", "upper_limb"],
  ["pelvis", "lhip", "rhip", "abdomen_pelvis"], ["femur", "lhip", "lkn", "lower_limb"], ["femur", "rhip", "rkn", "lower_limb"],
  ["tibia", "lkn", "lan", "lower_limb"], ["tibia", "rkn", "ran", "lower_limb"],
];
const ENG = { clavicle: "Clavicle", humerus: "Humerus", radius: "Radius and ulna", pelvis: "Pelvis", femur: "Femur", tibia: "Tibia and fibula" };
// joint -> [rising angle muscles, falling angle muscles] (angle = flexion, or abduction for the shoulder)
const RULES = {
  elbow:    { up: ["Biceps brachii + Brachialis", "Musculocutaneous n. (C5-C6)"], down: ["Triceps brachii", "Radial n. (C6-C8)"] },
  shoulder: { up: ["Deltoid + Supraspinatus", "Axillary n. + Suprascapular n."], down: ["Pectoralis major + Latissimus dorsi", "Pectoral nn. + Thoracodorsal n."] },
  knee:     { up: ["Hamstrings", "Sciatic n. (tibial part)"], down: ["Quadriceps femoris", "Femoral n. (L2-L4)"] },
  hip:      { up: ["Iliopsoas + Rectus femoris", "Femoral n. + L1-L3"], down: ["Gluteus maximus + Hamstrings", "Inferior gluteal n. + Sciatic n."] },
};

const sub = (a, b) => [a.x - b.x, a.y - b.y];
const ang = (u, v) => { const n = Math.hypot(...u) * Math.hypot(...v); return n ? (Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / n))) * 180) / Math.PI : 0; };
const flex = (a, b, c) => 180 - ang(sub(a, b), sub(c, b));

export function angles(S) {
  const g = (k) => S[P[k]];
  const side = (L) => ({
    elbow: flex(g(L + "sh"), g(L + "el"), g(L + "wr")),
    shoulder: ang(sub(g(L + "el"), g(L + "sh")), sub(g(L + "hip"), g(L + "sh"))),
    hip: flex(g(L + "sh"), g(L + "hip"), g(L + "kn")),
    knee: flex(g(L + "hip"), g(L + "kn"), g(L + "an")),
  });
  return { l: side("l"), r: side("r") };
}

export async function initBody({ $, open }) {
  const cv = $("body-cv"), g = cv.getContext("2d"), video = $("body-video");
  let tracker = null, stream = null, mode = "idle", last = null, prevT = 0;
  const sm = { l: {}, r: {} }, vel = { l: {}, r: {} };
  let hits = [];

  async function camOn() {
    stop();
    status("Starting camera…");
    try {
      if (!tracker) {
        const { PoseLandmarker, FilesetResolver } = await import("./vendor/vision_bundle.mjs");
        const fs = await FilesetResolver.forVisionTasks(new URL("./vendor/wasm", location.href).href);
        const opt = (d) => ({ baseOptions: { modelAssetPath: "/vendor/models/pose_landmarker_lite.task", delegate: d }, runningMode: "VIDEO", numPoses: 1 });
        try { tracker = await PoseLandmarker.createFromOptions(fs, opt("GPU")); } catch { tracker = await PoseLandmarker.createFromOptions(fs, opt("CPU")); }
      }
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 960, height: 720 }, audio: false });
      video.srcObject = stream; await video.play();
      mode = "camera"; buttons();
      let lastT = -1;
      const loop = () => {
        if (mode !== "camera") return;
        if (video.currentTime !== lastT) {
          lastT = video.currentTime;
          const res = tracker.detectForVideo(video, performance.now());
          const L = res.landmarks?.[0];
          size(video.videoWidth, video.videoHeight);
          if (L) frame(L.map((q) => ({ x: (1 - q.x) * cv.width, y: q.y * cv.height, v: q.visibility ?? 1 })), true);
          else { g.clearRect(0, 0, cv.width, cv.height); status("Step back so your upper body is in view"); }
        }
        requestAnimationFrame(loop);
      };
      loop();
    } catch (e) {
      mode = "idle"; buttons();
      status(e.name === "NotAllowedError" ? "Camera blocked · allow it in the address bar" : "Camera error · " + e.message);
    }
  }

  // demo: a stick figure does arm curls, arm raises and squats
  function demoOn() {
    stop(); mode = "demo"; buttons(); status("Demo · no camera");
    size(960, 720);
    const t0 = performance.now();
    const loop = (now) => {
      if (mode !== "demo") return;
      const t = (now - t0) / 1000, curl = (1 - Math.cos(t * 1.6)) / 2, raise = (1 - Math.cos(t * 0.8)) / 2, sq = (1 - Math.cos(t * 0.53)) / 2;
      const W = cv.width, H = cv.height, cx = W / 2, sy = H * 0.3, hip = H * (0.56 + 0.1 * sq);
      const pt = (x, y) => ({ x, y, v: 1 });
      const S = Array.from({ length: 33 }, () => pt(cx, sy));
      const arm = (sgn, sh, abd, el) => {
        const a1 = (abd * Math.PI) / 180, e = sh, el1 = pt(e.x + sgn * Math.sin(a1) * 120, e.y + Math.cos(a1) * 120);
        const a2 = a1 + (el * Math.PI) / 180; // forearm turns up as the elbow bends
        return [el1, pt(el1.x + sgn * Math.sin(a2) * 110, el1.y + Math.cos(a2) * 110)];
      };
      S[P.lsh] = pt(cx - 80, sy); S[P.rsh] = pt(cx + 80, sy);
      [S[P.lel], S[P.lwr]] = arm(-1, S[P.lsh], 15 + 70 * raise, 15 + 120 * curl);
      [S[P.rel], S[P.rwr]] = arm(1, S[P.rsh], 15 + 70 * raise, 15 + 120 * curl);
      const kn = 60 * sq;
      S[P.lhip] = pt(cx - 55, hip); S[P.rhip] = pt(cx + 55, hip);
      S[P.lkn] = pt(cx - 60 - kn, hip + 140 - kn * 0.6); S[P.rkn] = pt(cx + 60 + kn, hip + 140 - kn * 0.6);
      S[P.lan] = pt(cx - 62, H * 0.95); S[P.ran] = pt(cx + 62, H * 0.95);
      S[0] = pt(cx, sy - 90);
      frame(S, false);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  function stop() { mode = "idle"; stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; buttons(); }
  function size(w, h) { if (cv.width !== w) { cv.width = w; cv.height = h; } }

  function frame(S, live) {
    const now = performance.now(), dt = Math.max(0.016, (now - prevT) / 1000); prevT = now;
    const A = angles(S);
    for (const s of ["l", "r"]) for (const k in A[s]) {
      const old = sm[s][k] ?? A[s][k];
      sm[s][k] = old + (A[s][k] - old) * 0.3;
      vel[s][k] = (vel[s][k] ?? 0) * 0.8 + ((sm[s][k] - old) / dt) * 0.2;
    }
    draw(S, live);
    // readouts: the side that moves more
    const side = ["l", "r"].sort((a, b) => Object.values(vel[b]).reduce((x, y) => x + Math.abs(y), 0) - Object.values(vel[a]).reduce((x, y) => x + Math.abs(y), 0))[0];
    for (const k of ["shoulder", "elbow", "hip", "knee"]) $("bro-" + k).textContent = Math.round(sm[side][k] ?? 0) + "°";
    // muscles working now: the fastest-moving joint
    let best = null;
    for (const k in vel[side]) if (Math.abs(vel[side][k]) > 25 && (!best || Math.abs(vel[side][k]) > Math.abs(vel[side][best]))) best = k;
    if (best) {
      const [mus, nerve] = RULES[best][vel[side][best] > 0 ? "up" : "down"];
      $("body-mus").textContent = mus; $("body-nerve").textContent = nerve; last = now;
    } else if (last && now - last > 1500) { $("body-mus").textContent = "Holding still"; $("body-nerve").textContent = "–"; }
    if (live) status("Body found · 33 points");
  }

  function draw(S, live) {
    const W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    if (!live) { g.fillStyle = "rgba(255,255,255,.04)"; g.fillRect(0, 0, W, H); }
    hits = [];
    const fs = Math.max(13, Math.round(W / 55));
    g.lineCap = "round";
    for (const [id, a, b] of BONES) {
      const p = S[P[a]], q = S[P[b]];
      if ((p.v ?? 1) < 0.5 || (q.v ?? 1) < 0.5) continue;
      g.strokeStyle = "rgba(244,234,210,.92)"; g.lineWidth = Math.max(8, W / 90);
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
      const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      hits.push({ id, ...m });
    }
    // spine (mid-shoulders to mid-hips) and head, so the figure reads as a body
    const mid = (a, b) => ({ x: (S[P[a]].x + S[P[b]].x) / 2, y: (S[P[a]].y + S[P[b]].y) / 2 });
    const ms = mid("lsh", "rsh"), mh = mid("lhip", "rhip");
    g.strokeStyle = "rgba(244,234,210,.55)"; g.lineWidth = Math.max(5, W / 140); g.setLineDash([10, 7]);
    g.beginPath(); g.moveTo(ms.x, ms.y); g.lineTo(mh.x, mh.y); g.stroke(); g.setLineDash([]);
    const hr = Math.hypot(S[P.lsh].x - S[P.rsh].x, S[P.lsh].y - S[P.rsh].y) * 0.32;
    g.strokeStyle = "rgba(244,234,210,.8)"; g.lineWidth = 3;
    g.beginPath(); g.arc(ms.x, ms.y - hr * 2.1, hr, 0, 7); g.stroke();
    // joints
    for (const k of ["lsh", "rsh", "lel", "rel", "lhip", "rhip", "lkn", "rkn"]) {
      const p = S[P[k]]; if ((p.v ?? 1) < 0.5) continue;
      g.fillStyle = "#5ec8f2"; g.beginPath(); g.arc(p.x, p.y, Math.max(7, W / 120), 0, 7); g.fill();
    }
    // one label per bone type, on the clearest copy, with a short leader line
    g.font = `600 ${fs}px Georgia, serif`; g.textBaseline = "middle";
    const done = new Set();
    for (const h of hits) {
      if (done.has(h.id)) continue; done.add(h.id);
      const txt = partName(h.id, ENG[h.id]), right = h.x > W / 2, x2 = h.x + (right ? 40 : -40);
      g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(h.x, h.y); g.lineTo(x2, h.y - 18); g.stroke();
      g.textAlign = right ? "left" : "right";
      g.lineWidth = 4; g.strokeStyle = "rgba(0,0,0,.75)"; g.strokeText(txt, x2 + (right ? 4 : -4), h.y - 18);
      g.fillStyle = "#fff"; g.fillText(txt, x2 + (right ? 4 : -4), h.y - 18);
      h.lx = x2; h.ly = h.y - 18;
    }
  }

  // tap a bone (or its label) -> open that bone in 3D
  cv.addEventListener("click", (e) => {
    const r = cv.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * cv.width, y = ((e.clientY - r.top) / r.height) * cv.height;
    let best = null, bd = 1e9;
    for (const h of hits) for (const [px, py] of [[h.x, h.y], [h.lx ?? h.x, h.ly ?? h.y]]) { const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = h; } }
    if (best && bd < cv.width / 12) open("region:" + BONES.find((b) => b[0] === best.id)[3], best.id);
  });

  const status = (s) => ($("body-status").textContent = s);
  function buttons() {
    $("body-start").textContent = tr(mode === "camera" ? "stopcam" : "start");
    $("body-demo").classList.toggle("on", mode === "demo");
    video.classList.toggle("on", mode === "camera");
  }
  $("body-start").onclick = () => (mode === "camera" ? (stop(), status("Stopped")) : camOn());
  $("body-demo").onclick = () => (mode === "demo" ? (stop(), status("Stopped")) : demoOn());
  return { show: () => mode === "idle" && demoOn(), hide: stop };
}
