// body.js - "Body live": the camera follows your whole body (MediaPipe Pose, 33 points).
// Muscles are drawn ON you as atlas-style bellies with fibres. They swell and
// glow when they work, and every one carries a pointer label, the same as the
// finger section. Tap a muscle or bone to open it in 3D.
import { partName, t as tr } from "./i18n.js";

// pose point ids (MediaPipe; "l" = the person's left)
const P = { lear: 7, rear: 8, lsh: 11, rsh: 12, lel: 13, rel: 14, lwr: 15, rwr: 16, lhip: 23, rhip: 24, lkn: 25, rkn: 26, lan: 27, ran: 28 };
// bones: [id, a, b, 3D region]
const BONES = [
  ["clavicle", "lsh", "rsh", "upper_limb"], ["humerus", "lsh", "lel", "upper_limb"], ["humerus", "rsh", "rel", "upper_limb"],
  ["radius", "lel", "lwr", "upper_limb"], ["radius", "rel", "rwr", "upper_limb"],
  ["pelvis", "lhip", "rhip", "abdomen_pelvis"], ["femur", "lhip", "lkn", "lower_limb"], ["femur", "rhip", "rkn", "lower_limb"],
  ["tibia", "lkn", "lan", "lower_limb"], ["tibia", "rkn", "ran", "lower_limb"],
];
// limb muscles: [id, English, from, to, t0, t1, width (x segment length), offset (+ = away from midline), 3D region]
const LIMB = [
  ["deltoid", "Deltoid", "sh", "el", 0.0, 0.42, 0.5, 0.1, "upper_limb"],
  ["biceps_brachii", "Biceps brachii", "sh", "el", 0.22, 0.92, 0.26, -0.14, "upper_limb"],
  ["triceps_brachii", "Triceps brachii", "sh", "el", 0.18, 0.88, 0.24, 0.17, "upper_limb"],
  ["flexor_mass", "Forearm flexors", "el", "wr", 0.04, 0.66, 0.26, -0.12, "upper_limb"],
  ["extensor_mass", "Forearm extensors", "el", "wr", 0.04, 0.72, 0.22, 0.13, "upper_limb"],
  ["quadriceps", "Quadriceps femoris", "hip", "kn", 0.1, 0.95, 0.38, 0.02, "lower_limb"],
  ["adductors", "Adductors", "hip", "kn", 0.04, 0.6, 0.24, -0.24, "lower_limb"],
  ["tibialis_anterior", "Tibialis anterior", "kn", "an", 0.06, 0.78, 0.15, 0.1, "lower_limb"],
  ["gastrocnemius", "Gastrocnemius", "kn", "an", 0.02, 0.62, 0.27, -0.15, "lower_limb"],
];
const ENG = { clavicle: "Clavicle", humerus: "Humerus", radius: "Radius and ulna", pelvis: "Pelvis", femur: "Femur", tibia: "Tibia and fibula",
  pectoralis_major: "Pectoralis major", rectus_abdominis: "Rectus abdominis", sternocleidomastoid: "Sternocleidomastoid" };
for (const m of LIMB) ENG[m[0]] = m[1];
const REGION = { pectoralis_major: "upper_limb", rectus_abdominis: "abdomen_pelvis", sternocleidomastoid: "head_neck" };
for (const m of LIMB) REGION[m[0]] = m[8];
for (const b of BONES) REGION[b[0]] = b[3];

const RULES = {
  elbow:    { up: ["Biceps brachii + Brachialis", "Musculocutaneous n. (C5-C6)"], down: ["Triceps brachii", "Radial n. (C6-C8)"] },
  shoulder: { up: ["Deltoid + Supraspinatus", "Axillary n. + Suprascapular n."], down: ["Pectoralis major + Latissimus dorsi", "Pectoral nn. + Thoracodorsal n."] },
  knee:     { up: ["Hamstrings", "Sciatic n. (tibial part)"], down: ["Quadriceps femoris", "Femoral n. (L2-L4)"] },
  hip:      { up: ["Iliopsoas + Rectus femoris", "Femoral n. + L1-L3"], down: ["Gluteus maximus + Hamstrings", "Inferior gluteal n. + Sciatic n."] },
};

const sub = (a, b) => [a.x - b.x, a.y - b.y];
const ang = (u, v) => { const n = Math.hypot(...u) * Math.hypot(...v); return n ? (Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / n))) * 180) / Math.PI : 0; };
const flex = (a, b, c) => 180 - ang(sub(a, b), sub(c, b));
const clamp = (x) => Math.max(0, Math.min(1, x));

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

// how hard each muscle works (0..1), from joint angles and their speed
function activation(id, a, v) {
  switch (id) {
    case "biceps_brachii": return clamp(a.elbow / 120 + Math.max(0, v.elbow) / 160);
    case "triceps_brachii": return clamp(Math.max(0, -v.elbow) / 120 + (a.elbow < 25 ? 0.25 : 0));
    case "deltoid": return clamp(a.shoulder / 100);
    case "pectoralis_major": return clamp(Math.max(0, -v.shoulder) / 90 + 0.1);
    case "quadriceps": return clamp(a.knee / 80 + Math.max(0, -v.knee) / 150);
    case "gastrocnemius": case "tibialis_anterior": return clamp(a.knee / 140);
    case "rectus_abdominis": return clamp(a.hip / 80);
    case "adductors": return clamp(a.hip / 160);
    default: return 0.15;
  }
}

// a muscle belly: spindle between p and q, shifted sideways by `off`
function spindle(p, q, w, off, n = 14) {
  const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  const left = [], right = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, h = (w / 2) * Math.pow(Math.sin(Math.PI * t), 0.75);
    const cx = p.x + dx * t + nx * off, cy = p.y + dy * t + ny * off;
    left.push([cx + nx * h, cy + ny * h]); right.push([cx - nx * h, cy - ny * h]);
  }
  return { poly: left.concat(right.reverse()), c: { x: (p.x + q.x) / 2 + nx * off, y: (p.y + q.y) / 2 + ny * off }, p, q, nx, ny, off, w };
}

export async function initBody({ $, open }) {
  const cv = $("body-cv"), g = cv.getContext("2d"), video = $("body-video");
  let tracker = null, stream = null, mode = "idle", last = null, prevT = 0, lblMode = "muscles";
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
        if (video.currentTime !== lastT && video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2) {
          lastT = video.currentTime;
          let res;
          try { res = tracker.detectForVideo(video, performance.now()); } catch (e) { console.warn("pose skipped a frame:", e.message); requestAnimationFrame(loop); return; }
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

  // demo: a figure does arm curls, arm raises and squats
  function demoOn() {
    stop(); mode = "demo"; buttons(); status("Demo · no camera");
    size(960, 720);
    const t0 = performance.now();
    const loop = (now) => {
      if (mode !== "demo") return;
      const t = (now - t0) / 1000, curl = (1 - Math.cos(t * 1.6)) / 2, raise = (1 - Math.cos(t * 0.8)) / 2, sq = (1 - Math.cos(t * 0.53)) / 2;
      const W = cv.width, H = cv.height, cx = W / 2, sy = H * 0.3, hip = H * (0.56 + 0.08 * sq);
      const pt = (x, y) => ({ x, y, v: 1 });
      const S = Array.from({ length: 33 }, () => pt(cx, sy));
      const arm = (sgn, sh, abd, el) => {
        const a1 = (abd * Math.PI) / 180, e1 = pt(sh.x + sgn * Math.sin(a1) * 120, sh.y + Math.cos(a1) * 120);
        const a2 = a1 + (el * Math.PI) / 180;
        return [e1, pt(e1.x + sgn * Math.sin(a2) * 110, e1.y + Math.cos(a2) * 110)];
      };
      S[P.lsh] = pt(cx - 80, sy); S[P.rsh] = pt(cx + 80, sy);
      [S[P.lel], S[P.lwr]] = arm(-1, S[P.lsh], 12 + 70 * raise, 10 + 120 * curl);
      [S[P.rel], S[P.rwr]] = arm(1, S[P.rsh], 12 + 70 * raise, 10 + 120 * curl);
      const kn = 55 * sq;
      S[P.lhip] = pt(cx - 52, hip); S[P.rhip] = pt(cx + 52, hip);
      S[P.lkn] = pt(cx - 58 - kn, hip + 140 - kn * 0.6); S[P.rkn] = pt(cx + 58 + kn, hip + 140 - kn * 0.6);
      S[P.lan] = pt(cx - 60, H * 0.95); S[P.ran] = pt(cx + 60, H * 0.95);
      S[P.lear] = pt(cx - 28, sy - 78); S[P.rear] = pt(cx + 28, sy - 78); S[0] = pt(cx, sy - 70);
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
    const busy = (s) => Object.values(vel[s]).reduce((x, y) => x + Math.abs(y), 0);
    const side = busy("l") >= busy("r") ? "l" : "r";
    for (const k of ["shoulder", "elbow", "hip", "knee"]) $("bro-" + k).textContent = Math.round(sm[side][k] ?? 0) + "°";
    let best = null;
    for (const k in vel[side]) if (Math.abs(vel[side][k]) > 25 && (!best || Math.abs(vel[side][k]) > Math.abs(vel[side][best]))) best = k;
    if (best) {
      const [mus, nerve] = RULES[best][vel[side][best] > 0 ? "up" : "down"];
      $("body-mus").textContent = mus; $("body-nerve").textContent = nerve; last = now;
    } else if (last && now - last > 1500) { $("body-mus").textContent = "Holding still"; $("body-nerve").textContent = "–"; }
    if (live) status("Body found · 33 points");
  }

  function draw(S, live) {
    const W = cv.width, H = cv.height, ok = (k) => (S[P[k]].v ?? 1) >= 0.5;
    g.clearRect(0, 0, W, H);
    hits = [];
    const sw = Math.hypot(S[P.lsh].x - S[P.rsh].x, S[P.lsh].y - S[P.rsh].y) || 160; // body scale
    const mid = (a, b) => ({ x: (S[P[a]].x + S[P[b]].x) / 2, y: (S[P[a]].y + S[P[b]].y) / 2 });
    const ms = mid("lsh", "rsh"), mh = mid("lhip", "rhip");
    const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

    // 1) skin: a shaded human outline (tapered limbs, shaped trunk, neck, head, hands, feet)
    const A0 = live ? 0.34 : 0.55; // see-through on the camera, fuller in the demo
    const skin = (p, q, r) => { // light falls from the upper left
      const grd = g.createLinearGradient(p.x - r, p.y - r, p.x + r, p.y + r);
      grd.addColorStop(0, `rgba(246,205,180,${A0})`); grd.addColorStop(0.55, `rgba(222,166,138,${A0})`); grd.addColorStop(1, `rgba(160,104,84,${A0})`);
      return grd;
    };
    const taper = (p, q, r0, r1) => { // a limb: wide at the top, narrow below, round ends
      const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, a = Math.atan2(dy, dx);
      g.beginPath();
      g.moveTo(p.x + nx * r0, p.y + ny * r0);
      g.quadraticCurveTo(p.x + dx * 0.4 + nx * r0 * 1.08, p.y + dy * 0.4 + ny * r0 * 1.08, q.x + nx * r1, q.y + ny * r1);
      g.arc(q.x, q.y, r1, a + Math.PI / 2, a - Math.PI / 2, true);
      g.quadraticCurveTo(p.x + dx * 0.4 - nx * r0 * 1.08, p.y + dy * 0.4 - ny * r0 * 1.08, p.x - nx * r0, p.y - ny * r0);
      g.arc(p.x, p.y, r0, a - Math.PI / 2, a + Math.PI / 2, true);
      g.closePath(); g.fillStyle = skin(p, q, (r0 + r1) * 2); g.fill();
    };
    const pt = (k) => S[P[k]];
    for (const s of ["l", "r"]) {
      if (ok(s + "hip") && ok(s + "kn")) taper(pt(s + "hip"), pt(s + "kn"), sw * 0.2, sw * 0.12);
      if (ok(s + "kn") && ok(s + "an")) taper(pt(s + "kn"), pt(s + "an"), sw * 0.13, sw * 0.07);
      if (ok(s + "an")) { const a = pt(s + "an"); g.fillStyle = skin(a, a, sw * 0.2); g.beginPath(); g.ellipse(a.x + (a.x < ms.x ? -1 : 1) * sw * 0.04, a.y + sw * 0.05, sw * 0.12, sw * 0.06, 0, 0, 7); g.fill(); }
    }
    // trunk: shoulders -> waist -> hips, with curved sides
    const L_ = pt("lsh"), R_ = pt("rsh"), LH = pt("lhip"), RH = pt("rhip");
    const waist = (a, b, k) => ({ x: a.x + (b.x - a.x) * 0.62 + (a.x < ms.x ? 1 : -1) * sw * k, y: a.y + (b.y - a.y) * 0.62 });
    g.beginPath(); g.moveTo(L_.x, L_.y - sw * 0.04);
    g.quadraticCurveTo(ms.x, ms.y - sw * 0.12, R_.x, R_.y - sw * 0.04);
    g.quadraticCurveTo(R_.x + (R_.x - ms.x) * 0.12, (R_.y + RH.y) / 2 - sw * 0.2, waist(R_, RH, 0.1).x, waist(R_, RH, 0.1).y);
    g.quadraticCurveTo(RH.x + (RH.x - mh.x) * 0.35, RH.y, RH.x, RH.y + sw * 0.12);
    g.lineTo(LH.x, LH.y + sw * 0.12);
    g.quadraticCurveTo(LH.x + (LH.x - mh.x) * 0.35, LH.y, waist(L_, LH, 0.1).x, waist(L_, LH, 0.1).y);
    g.quadraticCurveTo(L_.x + (L_.x - ms.x) * 0.12, (L_.y + LH.y) / 2 - sw * 0.2, L_.x, L_.y - sw * 0.04);
    g.closePath(); g.fillStyle = skin(ms, mh, sw); g.fill();
    for (const s of ["l", "r"]) {
      if (ok(s + "sh") && ok(s + "el")) taper(pt(s + "sh"), pt(s + "el"), sw * 0.13, sw * 0.09);
      if (ok(s + "el") && ok(s + "wr")) taper(pt(s + "el"), pt(s + "wr"), sw * 0.09, sw * 0.055);
      if (ok(s + "wr") && ok(s + "el")) { // hand: an oval past the wrist
        const w = pt(s + "wr"), e = pt(s + "el"), d = Math.hypot(w.x - e.x, w.y - e.y) || 1;
        const h = { x: w.x + ((w.x - e.x) / d) * sw * 0.11, y: w.y + ((w.y - e.y) / d) * sw * 0.11 };
        g.fillStyle = skin(h, h, sw * 0.2); g.beginPath(); g.ellipse(h.x, h.y, sw * 0.065, sw * 0.11, Math.atan2(w.y - e.y, w.x - e.x) - Math.PI / 2, 0, 7); g.fill();
      }
    }
    const hr = sw * 0.3, head = ok("lear") && ok("rear") ? mid("lear", "rear") : { x: ms.x, y: ms.y - hr * 2.2 };
    taper({ x: head.x, y: head.y + hr * 0.6 }, { x: ms.x, y: ms.y - sw * 0.05 }, sw * 0.1, sw * 0.12); // neck
    g.fillStyle = skin(head, head, hr * 1.4); g.beginPath(); g.ellipse(head.x, head.y, hr * 0.82, hr * 1.08, 0, 0, 7); g.fill();
    g.fillStyle = `rgba(58,38,24,${A0 + 0.1})`; g.beginPath(); g.ellipse(head.x, head.y - hr * 0.42, hr * 0.86, hr * 0.7, 0, Math.PI, 0); g.fill(); // hair

    // 2) bones, thin, underneath the muscles
    g.strokeStyle = "rgba(244,234,210,.85)"; g.lineWidth = Math.max(4, sw * 0.045);
    for (const [id, a, b] of BONES) {
      if (!ok(a) || !ok(b)) continue;
      const p = S[P[a]], q = S[P[b]];
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
      hits.push({ id, kind: "bone", x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    }
    g.setLineDash([8, 6]); g.lineWidth = Math.max(3, sw * 0.03);
    g.beginPath(); g.moveTo(ms.x, ms.y); g.lineTo(mh.x, mh.y); g.stroke(); g.setLineDash([]);

    // 3) muscle bellies with fibres; working muscles swell and glow
    const muscles = [];
    for (const s of ["l", "r"]) {
      const sgnOut = S[P[s + "sh"]].x < ms.x ? -1 : 1; // which way is "away from the midline" on screen
      for (const [id, , from, to, t0, t1, wk, off] of LIMB) {
        const a = s + from, b = s + to;
        if (!ok(a) || !ok(b)) continue;
        const p0 = S[P[a]], p1 = S[P[b]], L = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        const act = activation(id, sm[s], vel[s]);
        const dir = (p1.y - p0.y) >= 0 ? 1 : -1; // keep "outward" pointing outward whichever way the limb hangs
        muscles.push({ id, s, act, sp: spindle(lerp(p0, p1, t0), lerp(p0, p1, t1), L * wk * (1 + 0.35 * act), sgnOut * dir * -off * L) });
      }
      // pectoralis major: sternum -> shoulder
      const st = lerp(ms, mh, 0.12);
      muscles.push({ id: "pectoralis_major", s, act: activation("pectoralis_major", sm[s], vel[s]), sp: spindle(st, S[P[s + "sh"]], sw * 0.42, 0) });
      // rectus abdominis: two straps beside the midline
      const off = (sgnOut * sw) / 9;
      muscles.push({ id: "rectus_abdominis", s, act: activation("rectus_abdominis", sm[s], vel[s]), sp: spindle(lerp(ms, mh, 0.3), lerp(ms, mh, 0.98), sw * 0.18, 0) });
      muscles.at(-1).sp = spindle({ x: lerp(ms, mh, 0.3).x + off, y: lerp(ms, mh, 0.3).y }, { x: mh.x + off, y: mh.y }, sw * 0.18, 0);
      // sternocleidomastoid: behind the ear -> top of the sternum
      if (ok(s + "ear")) muscles.push({ id: "sternocleidomastoid", s, act: 0.2, sp: spindle(S[P[s + "ear"]], { x: ms.x + off * 0.4, y: ms.y }, sw * 0.12, 0) });
    }
    for (const m of muscles) {
      const { poly, p, q } = m.sp, a = m.act;
      g.beginPath(); poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
      const grd = g.createLinearGradient(p.x, p.y, q.x, q.y);
      grd.addColorStop(0, `rgba(235,225,215,${0.55 + 0.3 * a})`);  // tendon end
      grd.addColorStop(0.18, `rgba(${185 + 60 * a},${62 + 20 * a},${72 + 18 * a},${0.6 + 0.3 * a})`);
      grd.addColorStop(0.82, `rgba(${185 + 60 * a},${62 + 20 * a},${72 + 18 * a},${0.6 + 0.3 * a})`);
      grd.addColorStop(1, `rgba(235,225,215,${0.55 + 0.3 * a})`);
      g.fillStyle = grd;
      g.shadowColor = a > 0.45 ? "rgba(255,90,110,.8)" : "transparent"; g.shadowBlur = a > 0.45 ? 14 * a : 0;
      g.fill(); g.shadowBlur = 0;
      g.strokeStyle = `rgba(255,190,200,${0.25 + 0.4 * a})`; g.lineWidth = 1; g.stroke();
      // fibres
      g.strokeStyle = `rgba(255,220,225,${0.18 + 0.25 * a})`; g.lineWidth = 0.8;
      for (const f of [-0.28, 0, 0.28]) {
        g.beginPath();
        for (let i = 2; i <= 12; i++) {
          const t = i / 14, h = (m.sp.w / 2) * Math.pow(Math.sin(Math.PI * t), 0.75) * f * 2;
          const x = p.x + (q.x - p.x) * t + m.sp.nx * (m.sp.off + h), y = p.y + (q.y - p.y) * t + m.sp.ny * (m.sp.off + h);
          i === 2 ? g.moveTo(x, y) : g.lineTo(x, y);
        }
        g.stroke();
      }
      hits.push({ id: m.id, kind: "muscle", x: m.sp.c.x, y: m.sp.c.y, s: m.s });
    }

    // 4) joints
    for (const k of ["lsh", "rsh", "lel", "rel", "lhip", "rhip", "lkn", "rkn"]) {
      if (!ok(k)) continue;
      g.fillStyle = "#5ec8f2"; g.beginPath(); g.arc(S[P[k]].x, S[P[k]].y, Math.max(5, sw * 0.04), 0, 7); g.fill();
    }

    // 5) atlas labels: left half to a left column, right half to a right column, no crossing lines
    if (lblMode === "off") return;
    const want = lblMode === "bones" ? "bone" : "muscle";
    const seen = new Set(), items = [];
    for (const h of hits) {
      if (h.kind !== want) continue;
      const side = h.x < ms.x ? "L" : "R", key = h.id + side;
      if (seen.has(h.id + "L") && seen.has(h.id + "R")) continue;
      if (seen.has(key) || (want === "muscle" && seen.has(h.id + (side === "L" ? "R" : "L")))) continue; // one label per muscle
      seen.add(key); items.push({ ...h, side });
    }
    const fs = Math.max(12, Math.round(W / 62)), gap = fs * 1.5;
    const xs = hits.map((h) => h.x), minX = Math.min(...xs), maxX = Math.max(...xs);
    g.font = `500 ${fs}px Georgia, serif`; g.textBaseline = "middle";
    for (const side of ["L", "R"]) {
      const col = items.filter((a) => a.side === side).sort((a, b) => a.y - b.y);
      let y = H * 0.08;
      for (const a of col) { a.ly = Math.max(a.y, y); y = a.ly + gap; }
      const over = y - gap - H * 0.96; if (over > 0) col.forEach((a) => (a.ly -= over));
      const tx = side === "L" ? Math.max(fs * 9, minX - sw * 0.55) : Math.min(W - fs * 9, maxX + sw * 0.55);
      for (const a of col) {
        g.strokeStyle = "rgba(235,240,248,.7)"; g.lineWidth = 1;
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(tx + (side === "L" ? 12 : -12), a.ly); g.lineTo(tx, a.ly); g.stroke();
        g.fillStyle = "#fff"; g.beginPath(); g.arc(a.x, a.y, 2.6, 0, 7); g.fill();
        const txt = partName(a.id, ENG[a.id]);
        g.textAlign = side === "L" ? "right" : "left";
        g.fillStyle = "#eef2f8"; g.fillText(txt, tx + (side === "L" ? -6 : 6), a.ly);
        a.lx = tx; hits.push({ id: a.id, kind: "label", x: tx, y: a.ly });
      }
    }
  }

  // tap a muscle, bone or label -> open it in 3D
  cv.addEventListener("click", (e) => {
    const r = cv.getBoundingClientRect(), sc = Math.min(r.width / cv.width, r.height / cv.height);
    const ox = (r.width - cv.width * sc) / 2, oy = (r.height - cv.height * sc) / 2; // object-fit: contain
    const x = (e.clientX - r.left - ox) / sc, y = (e.clientY - r.top - oy) / sc;
    let best = null, bd = 1e9;
    for (const h of hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < bd) { bd = d; best = h; } }
    if (best && bd < cv.width / 14 && REGION[best.id]) open("region:" + REGION[best.id], best.id);
  });

  const status = (s) => ($("body-status").textContent = s);
  function buttons() {
    $("body-start").textContent = tr(mode === "camera" ? "stopcam" : "start");
    $("body-demo").classList.toggle("on", mode === "demo");
    video.classList.toggle("on", mode === "camera");
  }
  $("body-start").onclick = () => (mode === "camera" ? (stop(), status("Stopped")) : camOn());
  $("body-demo").onclick = () => (mode === "demo" ? (stop(), status("Stopped")) : demoOn());
  $("body-lbl").onclick = () => {
    lblMode = { muscles: "bones", bones: "off", off: "muscles" }[lblMode];
    $("body-lbl-mode").textContent = tr(lblMode === "muscles" ? "muscles" : lblMode === "bones" ? "bones" : "off");
  };
  return { show: () => mode === "idle" && demoOn(), hide: stop };
}
