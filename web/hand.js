// hand.js - everything about the hand, with no page (DOM) code, so node can test it.
//  1. features()  : 21 landmarks -> 25 numbers   (same as app/movement.py)
//  2. Movement    : our own trained neural net   (weights in /models/movement.json)
//  3. poseHand()  : a 3D hand from joint angles  (same model as ml/train.py) for Demo mode
//  4. parts()     : which bone/joint lies between which landmarks, for AR + point-to-learn

export const FINGERS = { index: [5, 6, 7, 8], middle: [9, 10, 11, 12], ring: [13, 14, 15, 16], pinky: [17, 18, 19, 20] };
export const THUMB = [1, 2, 3, 4];
const TIPS = [4, 8, 12, 16, 20];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (v) => Math.hypot(v[0], v[1], v[2]);
function angle(u, v) {
  const n = norm(u) * norm(v);
  if (!n) return 0;
  const c = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / n;
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}
export const flexion = (a, b, c) => 180 - angle(sub(a, b), sub(c, b));

export function features(p) {
  const palm = norm(sub(p[9], p[0])) || 1;
  const f = [flexion(p[0], p[1], p[2]), flexion(p[1], p[2], p[3]), flexion(p[2], p[3], p[4])];
  for (const [m, q, d, t] of Object.values(FINGERS)) f.push(flexion(p[0], p[m], p[q]), flexion(p[m], p[q], p[d]), flexion(p[q], p[d], p[t]));
  f.push(angle(sub(p[4], p[2]), sub(p[5], p[0])), angle(sub(p[6], p[5]), sub(p[10], p[9])),
         angle(sub(p[10], p[9]), sub(p[14], p[13])), angle(sub(p[14], p[13]), sub(p[18], p[17])));
  const out = f.map((x) => x / 100);
  out.push(norm(sub(p[4], p[8])) / palm);
  for (const t of TIPS) out.push(norm(sub(p[t], p[0])) / palm);
  return out;
}

export class Movement {
  constructor(m) { Object.assign(this, m); this.avg = null; }
  static async load(url = "/models/movement.json", fetcher = fetch) { return new Movement(await (await fetcher(url)).json()); }
  predict(p) {
    let x = features(p).map((v, i) => (v - this.mean[i]) / this.std[i]);
    this.layers.forEach((L, li) => {
      const out = L.b.slice();
      for (let i = 0; i < x.length; i++) { const xi = x[i], row = L.W[i]; for (let j = 0; j < out.length; j++) out[j] += xi * row[j]; }
      x = li < this.layers.length - 1 ? out.map((v) => Math.max(0, v)) : out;
    });
    const mx = Math.max(...x), e = x.map((v) => Math.exp(v - mx)), s = e.reduce((a, b) => a + b, 0);
    const probs = e.map((v) => v / s);
    const best = probs.indexOf(Math.max(...probs));
    return { movement: this.classes[best], confidence: probs[best], probs };
  }
  // smoothed over frames, so the label does not flicker
  predictSmooth(p, k = 0.25) {
    const r = this.predict(p);
    this.avg = this.avg ? this.avg.map((v, i) => v + (r.probs[i] - v) * k) : r.probs.slice();
    const best = this.avg.indexOf(Math.max(...this.avg));
    return { movement: this.classes[best], confidence: this.avg[best], probs: this.avg };
  }
}

// ---------------------------------------------------------------- 3D hand (Demo mode)
const MCP = { index: [-0.32, 0.92], middle: [-0.08, 1.0], ring: [0.15, 0.95], pinky: [0.36, 0.83] };
const LEN = { index: [0.42, 0.25, 0.19], middle: [0.46, 0.29, 0.2], ring: [0.43, 0.27, 0.19], pinky: [0.33, 0.2, 0.17] };
const SPLAY = { index: -8, middle: 0, ring: 7, pinky: 14 }, SPREAD_K = { index: -1, middle: 0, ring: 0.6, pinky: 1.2 };
const rad = (d) => (d * Math.PI) / 180;

// middle of each training range (see ml/train.py), used to animate Demo mode
export const POSES = {
  open:          { f: [5, 5, 4], t: [52, 8, 5], s: 2 },
  hook:          { f: [8, 90, 68], t: [45, 12, 10], s: 2 },
  tabletop:      { f: [80, 8, 5], t: [40, 12, 10], s: 2 },
  straight_fist: { f: [80, 90, 8], t: [18, 30, 30], s: 0 },
  full_fist:     { f: [85, 100, 68], t: [10, 35, 40], s: 0 },
  point:         { f: [85, 100, 68], idx: [5, 5, 4], t: [10, 35, 40], s: 0 },
  pinch:         { f: [28, 35, 20], idx: [40, 48, 25], t: null, s: 0 },
  spread:        { f: [5, 5, 4], t: [68, 5, 4], s: 17 },
};

export function poseHand(pose) {
  const P = Array.from({ length: 21 }, () => [0, 0, 0]);
  for (const [name, ids] of Object.entries(FINGERS)) {
    const ang = name === "index" && pose.idx ? pose.idx : pose.f;
    const base = [MCP[name][0], MCP[name][1], 0];
    const a = rad(SPLAY[name] + SPREAD_K[name] * pose.s);
    const u = [Math.sin(a), Math.cos(a), 0];
    let cur = base, th = 0;
    P[ids[0]] = base;
    ang.forEach((bend, k) => {
      th += rad(bend);
      const L = LEN[name][k];
      cur = [cur[0] + L * Math.cos(th) * u[0], cur[1] + L * Math.cos(th) * u[1], cur[2] + L * Math.sin(th)];
      P[ids[k + 1]] = cur;
    });
  }
  P[1] = [-0.22, 0.22, 0.05];
  if (pose.t) {
    const p = rad(pose.t[0]), s = rad(pose.t[1]);
    const u = [-Math.sin(p) * Math.cos(s), Math.cos(p) * Math.cos(s), Math.sin(s)], w = [0.7071, 0, 0.7071];
    let cur = P[1], th = 0;
    [pose.t[2], pose.t[2], pose.t[2]].forEach((bend, k) => {
      th += rad(bend);
      const d = [0, 1, 2].map((i) => Math.cos(th) * u[i] + Math.sin(th) * w[i]), n = norm(d), L = [0.3, 0.25, 0.2][k];
      cur = [0, 1, 2].map((i) => cur[i] + (L * d[i]) / n);
      P[2 + k] = cur;
    });
  } else { // pinch: thumb tip meets index tip
    const tip = P[8], mid = [0, 1, 2].map((i) => (P[1][i] + tip[i]) / 2 + [-0.18, -0.05, 0.08][i]);
    P[2] = [0, 1, 2].map((i) => P[1][i] + (mid[i] - P[1][i]) * 0.75);
    P[3] = [0, 1, 2].map((i) => mid[i] + (tip[i] - mid[i]) * 0.5);
    P[4] = tip.slice();
  }
  return P;
}

export function lerpPose(a, b, t) {
  const L = (x, y) => x.map((v, i) => v + (y[i] - v) * t);
  return { f: L(a.f, b.f), idx: L(a.idx || a.f, b.idx || b.f), t: a.t && b.t ? L(a.t, b.t) : t < 0.5 ? a.t : b.t, s: a.s + (b.s - a.s) * t };
}

// project to the screen: turn the hand a little so curling is visible
export function project(P, w, h, yaw = 28, pitch = -12) {
  const cy = Math.cos(rad(yaw)), sy = Math.sin(rad(yaw)), cp = Math.cos(rad(pitch)), sp = Math.sin(rad(pitch));
  const S = h * 0.36;
  return P.map(([x, y, z]) => {
    const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
    const y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    return { x: w * 0.5 + x1 * S, y: h * 0.86 - y1 * S, z: z2 * S };
  });
}

// ---------------------------------------------------------------- anatomy on the hand
// Each bone runs between two landmarks. Joints sit on one landmark.
export function parts() {
  const list = [];
  for (const [f, [m, p, d, t]] of Object.entries(FINGERS)) {
    list.push({ id: "metacarpal", finger: f, a: 0, b: m, kind: "bone", r: 0.55 },
              { id: "proximal_phalanx", finger: f, a: m, b: p, kind: "bone", r: 0.5 },
              { id: "middle_phalanx", finger: f, a: p, b: d, kind: "bone", r: 0.44 },
              { id: "distal_phalanx", finger: f, a: d, b: t, kind: "bone", r: 0.38 },
              { id: "mcp_joint", finger: f, a: m, kind: "joint" }, { id: "pip_joint", finger: f, a: p, kind: "joint" },
              { id: "dip_joint", finger: f, a: d, kind: "joint" });
  }
  list.push({ id: "thumb_metacarpal", finger: "thumb", a: 1, b: 2, kind: "bone", r: 0.55 },
            { id: "proximal_phalanx", finger: "thumb", a: 2, b: 3, kind: "bone", r: 0.5 },
            { id: "distal_phalanx", finger: "thumb", a: 3, b: 4, kind: "bone", r: 0.42 },
            { id: "thumb_mcp_joint", finger: "thumb", a: 2, kind: "joint" },
            { id: "carpals", finger: null, a: 0, kind: "region" });
  return list;
}

function distToSeg(q, a, b) {
  const vx = b.x - a.x, vy = b.y - a.y, L = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, ((q.x - a.x) * vx + (q.y - a.y) * vy) / L));
  return Math.hypot(q.x - (a.x + t * vx), q.y - (a.y + t * vy));
}

// which part of the hand is under point q (screen pixels)? joints win over bones.
export function hitTest(P, q, unit) {
  let best = null, bd = Infinity;
  for (const pt of parts()) {
    let d;
    if (pt.kind === "joint") d = Math.hypot(q.x - P[pt.a].x, q.y - P[pt.a].y) - unit * 0.25;
    else if (pt.kind === "region") {
      const c = carpalCentre(P);
      d = Math.hypot(q.x - c.x, q.y - c.y) - unit * 0.9;
    } else d = distToSeg(q, P[pt.a], P[pt.b]) - unit * pt.r * 0.5;
    if (d < bd) { bd = d; best = pt; }
  }
  return bd < unit * 0.35 ? best : null;
}

export function carpalCentre(P) {
  return { x: P[0].x * 0.55 + (P[5].x + P[17].x) * 0.225, y: P[0].y * 0.55 + (P[5].y + P[17].y) * 0.225 };
}
