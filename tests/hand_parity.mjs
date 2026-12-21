// Checks that web/hand.js (browser) gives the same features and movement as the Python server.
// Run: node tests/hand_parity.mjs     (prints "ok N" or exits 1)
import { readFileSync } from "node:fs";
import { features, Movement, poseHand, POSES } from "../web/hand.js";

const samples = JSON.parse(readFileSync(new URL("./fixtures/movement_samples.json", import.meta.url)));
const model = new Movement(JSON.parse(readFileSync(new URL("../web/models/movement.json", import.meta.url))));
let bad = 0;
for (const s of samples) {
  const f = features(s.landmarks);
  const maxDiff = Math.max(...f.map((v, i) => Math.abs(v - s.features[i])));
  const pred = model.predict(s.landmarks).movement;
  if (maxDiff > 1e-4 || pred !== s.predicted) { bad++; console.error("mismatch", s.label, maxDiff, pred, s.predicted); }
}
// Demo-mode poses must be recognised as themselves
for (const [name, pose] of Object.entries(POSES)) {
  const got = model.predict(poseHand(pose)).movement;
  if (got !== name) { bad++; console.error("demo pose", name, "->", got); }
}
if (bad) process.exit(1);
console.log("ok", samples.length + Object.keys(POSES).length);
