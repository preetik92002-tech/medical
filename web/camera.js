// camera.js - one shared webcam + hand tracker for the Hand lab and the 3D view,
// plus a "coach" that checks the picture and tells the user how to fix it.
//
// Coach checks (every frame, cheap):
//   light      too dark / too bright (backlit)          -> "Face a lamp or window"
//   presence   no hand for 1 s                          -> "Show one hand, palm to camera"
//   framing    hand cut off at an edge                  -> arrow: "Move hand left/right/up/down"
//   distance   hand too small / too big                 -> "Come closer" / "Move back"
//   angle      palm seen edge-on                        -> "Turn your palm to the camera"
//   steadiness hand moving fast                         -> "Hold still for a moment"
//   speed      under 12 frames a second                 -> "Switch to Lite mode"

let tracker = null; // MediaPipe HandLandmarker, created once and reused

async function getTracker(numHands = 2) {
  if (tracker) return tracker;
  const { HandLandmarker, FilesetResolver } = await import("./vendor/vision_bundle.mjs");
  const fs = await FilesetResolver.forVisionTasks(new URL("./vendor/wasm", location.href).href);
  const opts = (delegate) => ({ baseOptions: { modelAssetPath: "/vendor/models/hand_landmarker.task", delegate }, runningMode: "VIDEO", numHands,
    minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  try { tracker = await HandLandmarker.createFromOptions(fs, opts("GPU")); }   // fast path
  catch { tracker = await HandLandmarker.createFromOptions(fs, opts("CPU")); } // works everywhere
  return tracker;
}

export async function listCameras() {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput"); }
  catch { return []; }
}

/**
 * Start the camera and call onFrame(hands, info) for every new video frame.
 * hands: array of 21-point arrays {x,y,z} in canvas pixels (mirrored if opts.mirror)
 * info:  { w, h, fps, coach: {ok, tips:[{text, dir}]}, handedness }
 */
export async function startCamera(video, onFrame, opts = {}) {
  const { deviceId, lite = false, mirror = true } = opts;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot open a camera. Use Chrome, Edge or Safari, on https or localhost.");
  const tr = await getTracker();
  const size = lite ? { width: 480, height: 360 } : { width: 960, height: 720 };
  const stream = await navigator.mediaDevices.getUserMedia({ video: deviceId ? { deviceId: { exact: deviceId }, ...size } : { facingMode: "user", ...size }, audio: false });
  video.srcObject = stream;
  await video.play();
  const w = video.videoWidth, h = video.videoHeight;
  const coach = new Coach(video);
  let last = -1, prevTs = 0, alive = true, raf, t0 = performance.now(), frames = 0, fps = 30;
  const loop = () => {
    if (!alive) return;
    // phones can hand over an empty frame (0 x 0) while the camera wakes up or turns: skip it
    if (video.currentTime !== last && video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2) {
      last = video.currentTime;
      const now = Math.max(performance.now(), prevTs + 1); prevTs = now; // MediaPipe needs rising timestamps
      let res;
      try { res = tr.detectForVideo(video, now); } catch (e) { console.warn("hand tracker skipped a frame:", e.message); raf = requestAnimationFrame(loop); return; }
      const w = video.videoWidth, h = video.videoHeight;
      const hands = res.landmarks.map((L) => L.map((q) => ({ x: (mirror ? 1 - q.x : q.x) * w, y: q.y * h, z: q.z * w })));
      const order = hands.map((H, i) => i).sort((a, b) => size2(hands[b]) - size2(hands[a])); // biggest (closest) first
      const sorted = order.map((i) => hands[i]);
      const handed = order.map((i) => res.handednesses?.[i]?.[0]?.categoryName);
      frames++;
      if (now - t0 > 1000) { fps = (frames * 1000) / (now - t0); frames = 0; t0 = now; }
      onFrame(sorted, { w, h, fps, handedness: handed, coach: coach.check(sorted, w, h, fps, now) });
    }
    raf = requestAnimationFrame(loop);
  };
  loop();
  return { w, h, stop() { alive = false; cancelAnimationFrame(raf); stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; } };
}

const size2 = (H) => Math.hypot(H[9].x - H[0].x, H[9].y - H[0].y);

export class Coach {
  constructor(video) {
    this.video = video; this.light = 128; this.lastLight = 0; this.lastSeen = performance.now(); this.prev = null; this.speed = 0;
    this.c = document.createElement("canvas"); this.c.width = 32; this.c.height = 24;
    this.g = this.c.getContext("2d", { willReadFrequently: true });
  }
  measureLight(now) {
    if (now - this.lastLight < 500) return;
    this.lastLight = now;
    try {
      this.g.drawImage(this.video, 0, 0, 32, 24);
      const d = this.g.getImageData(0, 0, 32, 24).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      this.light = s / (d.length / 4);
    } catch { /* video not ready yet */ }
  }
  check(hands, w, h, fps, now) {
    this.measureLight(now);
    const tips = [];
    if (this.light < 55) tips.push({ text: "Too dark. Face a lamp or a window.", icon: "light" });
    else if (this.light > 225) tips.push({ text: "Too bright behind you. Turn so the light is in front.", icon: "light" });
    if (!hands.length) {
      if (now - this.lastSeen > 1000) tips.push({ text: "Show one hand, palm facing the camera.", icon: "hand" });
      this.prev = null;
      return { ok: false, tips, light: this.light };
    }
    this.lastSeen = now;
    const H = hands[0];
    const xs = H.map((p) => p.x), ys = H.map((p) => p.y);
    const m = 0.03;
    const minX = Math.min(...xs) / w, maxX = Math.max(...xs) / w, minY = Math.min(...ys) / h, maxY = Math.max(...ys) / h;
    if (minX < m) tips.push({ text: "Move your hand right.", dir: "right" });
    else if (maxX > 1 - m) tips.push({ text: "Move your hand left.", dir: "left" });
    if (minY < m) tips.push({ text: "Move your hand down.", dir: "down" });
    else if (maxY > 1 - m) tips.push({ text: "Move your hand up.", dir: "up" });
    const palm = size2(H) / h;
    if (palm < 0.11) tips.push({ text: "Come closer to the camera.", icon: "closer" });
    else if (palm > 0.55) tips.push({ text: "Move back a little.", icon: "back" });
    // palm normal from wrist->index and wrist->pinky knuckles; small z part = edge-on
    const a = [H[5].x - H[0].x, H[5].y - H[0].y, H[5].z - H[0].z], b = [H[17].x - H[0].x, H[17].y - H[0].y, H[17].z - H[0].z];
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    if (Math.abs(n[2]) / (Math.hypot(...n) || 1) < 0.35) tips.push({ text: "Turn your palm toward the camera.", icon: "turn" });
    if (this.prev) {
      const v = H.reduce((s, p, i) => s + Math.hypot(p.x - this.prev[i].x, p.y - this.prev[i].y), 0) / 21 / (size2(H) || 1);
      this.speed = this.speed * 0.8 + v * 0.2;
      if (this.speed > 0.06) tips.push({ text: "Hold still for a moment.", icon: "still" });
    }
    this.prev = H;
    if (fps < 12) tips.push({ text: "Camera is slow here. Turn on Lite mode.", icon: "lite" });
    return { ok: tips.length === 0, tips, light: this.light, palm };
  }
}

// Draws a soft guide on the canvas: a target box and an arrow for the first tip.
export function drawCoach(g, coach, w, h) {
  if (!coach || coach.ok) return;
  g.save();
  g.setLineDash([12, 10]); g.lineWidth = 3; g.strokeStyle = "rgba(255,255,255,.55)";
  const bw = w * 0.42, bh = h * 0.7;
  g.strokeRect((w - bw) / 2, (h - bh) / 2, bw, bh);
  g.setLineDash([]);
  const tip = coach.tips.find((t) => t.dir) || coach.tips[0];
  if (tip?.dir) {
    const c = { x: w / 2, y: h / 2 }, d = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[tip.dir], L = Math.min(w, h) * 0.18;
    g.strokeStyle = "#ffcf5a"; g.fillStyle = "#ffcf5a"; g.lineWidth = 8; g.lineCap = "round";
    g.beginPath(); g.moveTo(c.x - d[0] * L, c.y - d[1] * L); g.lineTo(c.x + d[0] * L, c.y + d[1] * L); g.stroke();
    g.beginPath();
    g.moveTo(c.x + d[0] * (L + 26), c.y + d[1] * (L + 26));
    g.lineTo(c.x + d[0] * L - d[1] * 20, c.y + d[1] * L + d[0] * 20);
    g.lineTo(c.x + d[0] * L + d[1] * 20, c.y + d[1] * L - d[0] * 20);
    g.fill();
  }
  g.restore();
}
