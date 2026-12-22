// recorder.js - collect REAL hand data for training and testing our model.
// Privacy: only the 21 hand points are kept (no video, no picture, no name).
// Data stays in this browser until the user downloads it as a JSON file.
const KEY = "medsono-recordings";
export const MOVES = ["open", "hook", "tabletop", "straight_fist", "full_fist", "point", "pinch", "spread"];

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
const save = (r) => localStorage.setItem(KEY, JSON.stringify(r));
export const count = () => load().length;
export function clearAll() { localStorage.removeItem(KEY); }

// a random id per browser, so results can be split per person without knowing who it is
function personId() {
  let id = localStorage.getItem("medsono-person");
  if (!id) { id = "p" + Math.random().toString(36).slice(2, 10); localStorage.setItem("medsono-person", id); }
  return id;
}

/** Start a take: call push(hand) for each frame; it stops by itself after `secs`. */
export function take(label, secs = 3, onDone = () => {}) {
  const frames = [], t0 = performance.now();
  let lastT = 0;
  return {
    push(P, handed) {
      const now = performance.now();
      if (now - t0 > secs * 1000) return this.done();
      if (now - lastT < 90) return;               // about 10 frames a second
      lastT = now;
      // make points independent of camera size: wrist at 0, hand size = 1
      const s = Math.hypot(P[9].x - P[0].x, P[9].y - P[0].y) || 1;
      frames.push(P.map((q) => [+((q.x - P[0].x) / s).toFixed(4), +((q.y - P[0].y) / s).toFixed(4), +((q.z - P[0].z) / s).toFixed(4)]));
      this.handed = handed;
    },
    progress: () => Math.min(1, (performance.now() - t0) / (secs * 1000)),
    done() {
      if (this.finished) return; this.finished = true;
      if (frames.length >= 5) {
        const all = load();
        all.push({ person: personId(), label, handed: this.handed || null, at: new Date().toISOString(), frames });
        save(all);
      }
      onDone(frames.length);
    },
  };
}

export function download() {
  const blob = new Blob([JSON.stringify({ format: "medsono-recordings-v1", recordings: load() })], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `medsono-hands-${new Date().toISOString().slice(0, 10)}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
