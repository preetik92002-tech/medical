// explore3d.js - "3D Explore": a full 3D hand + wrist you can turn, zoom and take apart.
//
// Control it by:  mouse (drag = turn, wheel = zoom, right-drag = move)
//                 touch (1 finger = turn, 2 fingers = zoom)
//                 HAND GESTURES through the camera (our own model + pinch):
//                   pinch + move          -> turn the model
//                   two-hand pinch apart  -> zoom in / out
//                   open hand, hold 1 s   -> reset view
//                   point, hold on a part -> select it
//                 or Mirror mode: the 3D hand copies your real hand live.
import * as THREE from "./vendor/three.module.min.js";
import { FINGERS, THUMB, poseHand, POSES, Movement } from "./hand.js";
import { startCamera, drawCoach } from "./camera.js";
import { loadRegion } from "./regions3d.js";
import { partName } from "./i18n.js";

const COL = { bone: 0xf1e6cc, tendon: 0xe8ecf2, nerve: 0xf2c230, artery: 0xd33c32, joint: 0xffcf5a, ret: 0x9fc4ff };

export async function initExplore({ $, onLearn }) {
  const host = $("stage3d");
  const [PARTS, STRUCT, model] = await Promise.all([
    fetch("/api/hand/parts").then((r) => r.json()),
    fetch("/api/structures?full=true").then((r) => r.json()),
    Movement.load("/models/movement.json"),
  ]);
  const INFO = { ...PARTS, ...Object.fromEntries(STRUCT.map((s) => [s.id, s])) };

  // ---------------------------------------------------------------- scene
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(40, 1, 0.01, 50);
  scene.add(new THREE.HemisphereLight(0xfff6e5, 0x223044, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(2, 3, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fc4ff, 0.8); rim.position.set(-3, -1, -2); scene.add(rim);

  const root = new THREE.Group(); scene.add(root);
  const layers = { bone: new THREE.Group(), tendon: new THREE.Group(), nerve: new THREE.Group(), artery: new THREE.Group() };
  Object.values(layers).forEach((g) => root.add(g));
  const pickables = [];
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.02, transparent: true, opacity: 1, ...o });

  // rest pose from the same 3D hand model used for training
  const REST = poseHand(POSES.open).map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const P = REST.map((v) => v.clone()); // live joint positions (rest or mirrored)

  // bones: one tapered mesh per segment, re-aimed every frame
  const unitY = new THREE.Vector3(0, 1, 0);
  function makeBone(a, b, r, id, finger) {
    const prof = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; prof.push(new THREE.Vector2(r * (0.62 + 0.38 * Math.pow(Math.abs(2 * t - 1), 2.2)) * (t === 0 || t === 1 ? 0.6 : 1), t)); }
    const geo = new THREE.LatheGeometry(prof, 18);
    const m = new THREE.Mesh(geo, mat(COL.bone));
    m.userData = { id, finger, a, b, kind: "bone" };
    layers.bone.add(m); pickables.push(m);
    return m;
  }
  const bones = [];
  for (const [f, [mc, p, d, t]] of Object.entries(FINGERS)) {
    bones.push(makeBone(0, mc, 0.045, "metacarpal", f), makeBone(mc, p, 0.038, "proximal_phalanx", f),
               makeBone(p, d, 0.032, "middle_phalanx", f), makeBone(d, t, 0.028, "distal_phalanx", f));
  }
  bones.push(makeBone(1, 2, 0.05, "thumb_metacarpal", "thumb"), makeBone(2, 3, 0.042, "proximal_phalanx", "thumb"), makeBone(3, 4, 0.035, "distal_phalanx", "thumb"));
  // the metacarpals start at the carpus, not at the wrist point: shorten them
  const baseOf = (b) => (b.userData.a === 0 ? (v) => v.clone().lerp(P[b.userData.b], 0.32) : (v) => v);

  // joints
  const joints = [];
  for (const [f, [mc, p, d]] of Object.entries(FINGERS)) for (const [i, id] of [[mc, "mcp_joint"], [p, "pip_joint"], [d, "dip_joint"]]) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), mat(COL.joint, { opacity: 0.85 }));
    s.userData = { id, finger: f, a: i, kind: "joint" }; layers.bone.add(s); pickables.push(s); joints.push(s);
  }
  // carpals: 8 rounded stones in two rows
  const carpals = new THREE.Group(); layers.bone.add(carpals);
  [[-0.2, 0.18], [-0.07, 0.2], [0.06, 0.2], [0.17, 0.17], [-0.24, 0.32], [-0.11, 0.34], [0.02, 0.35], [0.15, 0.33]].forEach(([x, y], i) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.062, 18, 14), mat(COL.bone));
    s.scale.set(1, 0.8, 0.75); s.position.set(x, y, -0.02); s.userData = { id: "carpals", kind: "bone" };
    carpals.add(s); pickables.push(s);
  });
  // distal radius + ulna
  const fore = (x, r, id, len = 0.8) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.85, len, 22), mat(COL.bone));
    m.position.set(x, 0.1 - len / 2, -0.02); m.userData = { id, kind: "bone" }; layers.bone.add(m); pickables.push(m);
  };
  fore(-0.15, 0.1, "radius"); fore(0.17, 0.065, "ulna");
  // flexor retinaculum (roof of the carpal tunnel), see-through
  const ret = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.012), mat(COL.ret, { opacity: 0.28, depthWrite: false }));
  ret.position.set(-0.02, 0.27, 0.11); ret.userData = { id: "carpals", kind: "bone" }; layers.bone.add(ret);

  // soft tissue: tubes along curves that follow the fingers
  const tubes = [];
  function tube(layer, color, radius, id, pathFn) {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), mat(color, { roughness: 0.4 }));
    m.userData = { id, kind: layer, pathFn, radius };
    layers[layer].add(m); pickables.push(m); tubes.push(m);
  }
  const palmSide = (v, k = 0.06) => new THREE.Vector3(v.x, v.y, v.z + k);
  const arm = (x, z = 0.07) => [new THREE.Vector3(x, -0.75, z), new THREE.Vector3(x, -0.3, z)];
  for (const [f, ids] of Object.entries(FINGERS)) {
    const x = { index: -0.1, middle: -0.03, ring: 0.04, pinky: 0.1 }[f];
    tube("tendon", COL.tendon, 0.014, "fds", () => [...arm(x, 0.1), new THREE.Vector3(x, 0.27, 0.085), palmSide(P[ids[0]], 0.05), palmSide(P[ids[1]], 0.045), palmSide(P[ids[2]], 0.035)]);
    tube("tendon", COL.tendon, 0.012, "fdp", () => [...arm(x * 0.9, 0.05), new THREE.Vector3(x * 0.9, 0.27, 0.06), palmSide(P[ids[0]], 0.04), palmSide(P[ids[1]], 0.035), palmSide(P[ids[2]], 0.03), palmSide(P[ids[3]], 0.022)]);
  }
  tube("tendon", COL.tendon, 0.016, "fcr", () => [...arm(-0.2, 0.08), new THREE.Vector3(-0.22, 0.2, 0.06), P[5].clone().lerp(P[0], 0.7)]);
  tube("nerve", COL.nerve, 0.022, "median_nerve", () => [...arm(-0.02, 0.13), new THREE.Vector3(-0.02, 0.27, 0.1), new THREE.Vector3(-0.08, 0.5, 0.07), palmSide(P[5], 0.06), palmSide(P[6], 0.05)]);
  tube("nerve", COL.nerve, 0.016, "ulnar_nerve", () => [...arm(0.2, 0.1), new THREE.Vector3(0.22, 0.25, 0.09), new THREE.Vector3(0.24, 0.5, 0.06), palmSide(P[17], 0.05), palmSide(P[18], 0.045)]);
  tube("artery", COL.artery, 0.018, "radial_artery", () => [...arm(-0.28, 0.1), new THREE.Vector3(-0.3, 0.15, 0.07), new THREE.Vector3(-0.25, 0.35, 0.0), P[1].clone().lerp(P[5], 0.5)]);
  tube("artery", COL.artery, 0.016, "ulnar_artery", () => [...arm(0.14, 0.12), new THREE.Vector3(0.16, 0.27, 0.11), new THREE.Vector3(0.05, 0.6, 0.08), new THREE.Vector3(-0.15, 0.62, 0.08)]);

  // ---------------------------------------------------------------- update geometry from P
  const tmp = new THREE.Vector3();
  function updateRig() {
    for (const b of bones) {
      const a = baseOf(b)(P[b.userData.a]), c = P[b.userData.b];
      tmp.subVectors(c, a);
      const L = tmp.length();
      b.position.copy(a);
      b.quaternion.setFromUnitVectors(unitY, tmp.normalize());
      b.scale.set(1, L, 1);
    }
    for (const j of joints) j.position.copy(P[j.userData.a]);
    for (const t of tubes) {
      t.geometry.dispose();
      t.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(t.userData.pathFn()), 48, t.userData.radius, 10, false);
    }
  }
  updateRig();

  // ---------------------------------------------------------------- view control (shared by mouse, touch, gestures)
  const view = { yaw: -0.5, pitch: 0.25, dist: 4.6, target: new THREE.Vector3(0, 0.45, 0) };
  const goal = { ...view, target: view.target.clone() };
  const HOME = { yaw: -0.5, pitch: 0.25, dist: 4.6, target: new THREE.Vector3(0, 0.45, 0) };
  const clampV = () => { goal.pitch = Math.max(-1.45, Math.min(1.45, goal.pitch)); goal.dist = Math.max(0.6, Math.min(7, goal.dist)); };
  const turn = (dx, dy) => { goal.yaw -= dx; goal.pitch += dy; clampV(); };
  const zoom = (k) => { goal.dist *= k; clampV(); };
  const pan = (dx, dy) => {
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 1);
    goal.target.addScaledVector(right, -dx * goal.dist).addScaledVector(up, dy * goal.dist);
  };
  const reset = () => { Object.assign(goal, { ...HOME, target: HOME.target.clone() }); };
  function applyView() {
    view.yaw += (goal.yaw - view.yaw) * 0.18; view.pitch += (goal.pitch - view.pitch) * 0.18; view.dist += (goal.dist - view.dist) * 0.18;
    view.target.lerp(goal.target, 0.18);
    cam.position.set(view.target.x + view.dist * Math.cos(view.pitch) * Math.sin(view.yaw), view.target.y + view.dist * Math.sin(view.pitch), view.target.z + view.dist * Math.cos(view.pitch) * Math.cos(view.yaw));
    cam.lookAt(view.target);
  }

  // mouse + touch
  const el = renderer.domElement;
  el.style.touchAction = "none";
  const pts = new Map();
  let drag = null, moved = 0;
  el.addEventListener("pointerdown", (e) => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); drag = { b: e.button, x: e.clientX, y: e.clientY }; moved = 0; });
  el.addEventListener("pointermove", (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return hoverAt(e);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], d0 = Math.hypot(a.x - b.x, a.y - b.y);
      p.x = e.clientX; p.y = e.clientY;
      const [c, d] = [...pts.values()], d1 = Math.hypot(c.x - d.x, c.y - d.y);
      if (d0 && d1) zoom(d0 / d1);
      return;
    }
    const dx = (e.clientX - p.x) / el.clientWidth, dy = (e.clientY - p.y) / el.clientHeight;
    moved += Math.abs(dx) + Math.abs(dy);
    if (drag?.b === 2 || e.shiftKey) pan(dx, dy); else turn(dx * 4, dy * 3);
    p.x = e.clientX; p.y = e.clientY;
  });
  const up = (e) => { pts.delete(e.pointerId); if (moved < 0.01 && e.type === "pointerup") pickAt(e); drag = null; };
  el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  el.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  el.tabIndex = 0;
  el.addEventListener("keydown", (e) => {
    const k = { ArrowLeft: () => turn(-0.15, 0), ArrowRight: () => turn(0.15, 0), ArrowUp: () => turn(0, 0.12), ArrowDown: () => turn(0, -0.12), "+": () => zoom(0.85), "=": () => zoom(0.85), "-": () => zoom(1.18), r: reset, R: reset }[e.key];
    if (k) { e.preventDefault(); k(); }
  });

  // picking
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let hovered = null, selected = null;
  function hitFromNDC(x, y) {
    ndc.set(x, y); ray.setFromCamera(ndc, cam);
    const shown = (m) => { for (let o = m; o; o = o.parent) if (!o.visible) return false; return true; }; // hidden layers can't be picked
    const hit = ray.intersectObjects(pickables.filter(shown), false)[0];
    return hit?.object || null;
  }
  const toNDC = (e) => { const r = el.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1]; };
  function hoverAt(e) { setHover(hitFromNDC(...toNDC(e))); }
  function pickAt(e) { const m = hitFromNDC(...toNDC(e)); if (m) select(m.userData.id, m.userData.finger); }
  function setHover(m) {
    hovered = m;
    $("tip3d").hidden = !m;
    if (m) $("tip3d").textContent = (INFO[m.userData.id]?.name || m.userData.id) + (m.userData.finger ? ` · ${m.userData.finger}` : "");
  }
  function select(id, finger) {
    selected = id;
    const info = INFO[id];
    if (info) onLearn(id, info, finger);
    // fly the camera to the part
    // all visible pieces with this id (a nerve can have several branches); frame them together
    const ms = pickables.filter((x) => x.userData.id === id && (!finger || x.userData.finger === finger) && visibleObj(x));
    if (ms.length) {
      const box = new THREE.Box3();
      ms.forEach((m) => box.expandByObject(m));
      box.getCenter(goal.target);
      goal.dist = Math.max(0.7, Math.min(3.2, box.getSize(tmp).length() * 1.6));
    }
  }

  // ---------------------------------------------------------------- body regions: real bones + nerves fitted to them
  // Built by tools/build_atlas.py from BodyParts3D scans. "hand" is the moving hand model (gestures, mirror).
  const regions = {};
  let region = "hand";
  const LAYERS = ["bone", "muscle", "skin", "tendon", "nerve", "artery", "organ"];
  const handHOME = { yaw: HOME.yaw, pitch: HOME.pitch, dist: HOME.dist, target: HOME.target.clone() };
  const layerOn = (k) => !$("l3d-" + k) || $("l3d-" + k).checked;
  const visibleObj = (m) => { for (let o = m; o; o = o.parent) if (!o.visible) return false; return true; };
  function applyLayers() {
    root.visible = region === "hand";
    for (const k of Object.keys(layers)) layers[k].visible = layerOn(k);
    for (const [id, r] of Object.entries(regions)) {
      r.group.visible = id === region;
      for (const [k, g] of Object.entries(r.layers)) g.visible = layerOn(k);
    }
    const xr = $("xray").checked;
    [layers.bone, ...Object.values(regions).map((r) => r.layers.bone).filter(Boolean)].forEach((g) =>
      g.traverse((m) => { if (m.material) { m.material.opacity = xr ? 0.32 : 1; m.material.depthWrite = !xr; } }));
  }
  async function showRegion(id, focusId) {
    if (id !== "hand" && !regions[id]) {
      $("gest").textContent = "Loading the real bones...";
      const r = await loadRegion(id);
      Object.assign(INFO, r.info);
      const NOTE = { bone: "Drawn by MedSono between the real elbow and wrist, because no free scan of this bone exists.",
        muscle: "Drawn by MedSono from its origin and insertion, measured on the real bones. Shape is simplified.",
        organ: "Simple outline drawn by MedSono, placed from the real bones." };
      for (const m of r.head.meshes) if (m.drawn && NOTE[m.kind]) INFO[m.id] = { ...INFO[m.id], note: NOTE[m.kind] };
      scene.add(r.group);
      pickables.push(...r.pickables);
      regions[id] = r;
    }
    region = id;
    $("region3d").value = id;
    if (id !== "hand" && $("mirror3d").checked) { $("mirror3d").checked = false; REST.forEach((p, i) => P[i].copy(p)); updateRig(); }
    $("mirror3d").disabled = id !== "hand";
    const home = id === "hand" ? handHOME : { yaw: 0.45, pitch: 0.1, dist: 3.3, target: new THREE.Vector3() };
    Object.assign(HOME, { ...home, target: home.target.clone() });
    reset();
    applyLayers();
    $("gest").textContent = id === "hand" ? "" : "Bones: BodyParts3D © DBCLS · CC BY-SA 2.1 JP";
    clearTimeout(showRegion.t); showRegion.t = setTimeout(() => ($("gest").textContent = ""), 5000);
    if (focusId && INFO[focusId]) select(focusId);
  }
  $("region3d").onchange = (e) => showRegion(e.target.value).catch((err) => ($("gest").textContent = "Could not load this region: " + err.message));
  for (const k of LAYERS) if ($("l3d-" + k)) $("l3d-" + k).onchange = applyLayers;
  $("xray").onchange = applyLayers;
  $("reset3d").onclick = reset;
  $("spin3d").onchange = () => {};

  // ---------------------------------------------------------------- hand gestures
  const ov = $("ov3d"), og = ov.getContext("2d");
  let camRun = null, prevPinch = null, prevTwo = null, openSince = 0, pointDwell = { id: null, t: 0 };
  const pinchOf = (H) => Math.hypot(H[4].x - H[8].x, H[4].y - H[8].y) / (Math.hypot(H[9].x - H[0].x, H[9].y - H[0].y) || 1);
  async function toggleCamera() {
    const pipBox = $("video3d").parentNode;
    if (camRun) { camRun.stop(); camRun = null; pipBox.classList.remove("on"); $("cam3d").textContent = "Use hand gestures"; og.clearRect(0, 0, ov.width, ov.height); $("gest").textContent = ""; return; }
    pipBox.classList.add("on");
    $("gest").textContent = "Starting camera...";
    try {
      camRun = await startCamera($("video3d"), onHands, { lite: true });
      $("cam3d").textContent = "Stop gestures";
    } catch (e) { $("gest").textContent = "Camera not available: " + e.message; }
  }
  function onHands(hands, info) {
    ov.width = info.w; ov.height = info.h; og.clearRect(0, 0, ov.width, ov.height);
    drawCoach(og, info.coach, info.w, info.h);
    const now = performance.now();
    for (const H of hands) { og.fillStyle = "#4cc2ff"; for (const p of H) { og.beginPath(); og.arc(p.x, p.y, 5, 0, 7); og.fill(); } }
    if (!hands.length) { prevPinch = prevTwo = null; $("gest").textContent = info.coach.tips[0]?.text || ""; return; }
    if ($("mirror3d").checked) { mirror(hands[0], info); $("gest").textContent = "Mirror: the 3D hand copies yours."; return; }
    const H = hands[0], pinched = hands.map((h) => pinchOf(h) < 0.35);
    // two hands pinching: zoom by the change in distance between them
    if (hands.length > 1 && pinched[0] && pinched[1]) {
      const d = Math.hypot(hands[0][8].x - hands[1][8].x, hands[0][8].y - hands[1][8].y);
      if (prevTwo) zoom(prevTwo / d);
      prevTwo = d; prevPinch = null; $("gest").textContent = "Two-hand pinch: zoom"; return;
    }
    prevTwo = null;
    if (pinched[0]) {
      const c = { x: (H[4].x + H[8].x) / 2, y: (H[4].y + H[8].y) / 2 };
      if (prevPinch) turn(((c.x - prevPinch.x) / info.w) * 5, ((c.y - prevPinch.y) / info.h) * 4);
      prevPinch = c; $("gest").textContent = "Pinch + move: turning"; return;
    }
    prevPinch = null;
    const mv = model.predictSmooth(H.map((p) => [p.x, p.y, p.z]));
    if (mv.movement === "open" && mv.confidence > 0.7) {
      openSince ||= now;
      $("gest").textContent = `Open hand: reset in ${Math.max(0, 1 - (now - openSince) / 1000).toFixed(1)} s`;
      if (now - openSince > 1000) { reset(); openSince = now + 4000; }
      return;
    }
    openSince = 0;
    if (mv.movement === "point" && mv.confidence > 0.6) {
      const t = H[8], m = hitFromNDC((t.x / info.w) * 2 - 1, -(t.y / info.h) * 2 + 1);
      setHover(m);
      og.strokeStyle = "#ff6b5e"; og.lineWidth = 4; og.beginPath(); og.arc(t.x, t.y, 16, -Math.PI / 2, -Math.PI / 2 + Math.min(1, (now - pointDwell.t) / 800) * Math.PI * 2); og.stroke();
      if (m && pointDwell.id === m.userData.id) { if (now - pointDwell.t > 800) { select(m.userData.id, m.userData.finger); pointDwell.t = now + 1e9; } }
      else pointDwell = { id: m?.userData.id || null, t: now };
      $("gest").textContent = "Pointing: hold on a part to open it";
      return;
    }
    $("gest").textContent = "Pinch to turn · two-hand pinch to zoom · open hand to reset · point to pick";
  }
  // copy the user's hand onto the 3D model (scale + centre it on the rest pose)
  function mirror(H, info) {
    const s = 1 / (Math.hypot(H[9].x - H[0].x, H[9].y - H[0].y) || 1);
    H.forEach((p, i) => P[i].set((p.x - H[0].x) * s, -(p.y - H[0].y) * s, -(p.z - H[0].z) * s).lerp(P[i], 0.4));
    updateRig();
  }
  $("cam3d").onclick = toggleCamera;
  $("mirror3d").onchange = (e) => { if (!e.target.checked) { REST.forEach((v, i) => P[i].copy(v)); updateRig(); } };

  // ---------------------------------------------------------------- render loop
  function resize() {
    const w = host.clientWidth || 300, h = host.clientHeight || Math.round(w * 0.72); // fill the screen
    renderer.setSize(w, h, false); renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%";
    cam.aspect = w / h; cam.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- atlas labels with pointer lines
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "live-labels"); host.appendChild(svg);
  let showNames = true;
  const v3 = new THREE.Vector3();
  function anchorOf(m) {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    return m.geometry.boundingBox.getCenter(v3).applyMatrix4(m.matrixWorld);
  }
  function drawLabels() {
    const w = host.clientWidth, h = host.clientHeight, NS = "http://www.w3.org/2000/svg";
    svg.replaceChildren(); svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    if (!showNames) return;
    const seenIds = new Set(), items = [];
    for (const m of pickables) {
      const id = m.userData.id;
      if (seenIds.has(id) || m.geometry.type === "SphereGeometry" && m.userData.kind !== "joint" || !visibleObj(m) || !INFO[id]) continue;
      if (m.userData.finger && m.userData.finger !== "index" && m.userData.finger !== "thumb") continue;
      seenIds.add(id);
      const q = anchorOf(m).project(cam);
      if (q.z > 1 || Math.abs(q.x) > 1 || Math.abs(q.y) > 1) continue;
      items.push({ id, x: (q.x + 1) / 2 * w, y: (1 - q.y) / 2 * h });
    }
    const small = w < 700, fs = small ? 11 : Math.max(11, Math.min(14, w / 110)), gap = fs * 1.45;
    if (w < 640) { // phone: numbered dots, tap one to open its card
      items.forEach((a, i) => {
        const on = a.id === selected;
        const c = document.createElementNS(NS, "circle");
        c.setAttribute("cx", a.x); c.setAttribute("cy", a.y); c.setAttribute("r", on ? 10 : 8.5); c.setAttribute("class", "num-dot" + (on ? " on" : ""));
        const n = document.createElementNS(NS, "text");
        n.setAttribute("x", a.x); n.setAttribute("y", a.y + 3.6); n.setAttribute("class", "num-text"); n.textContent = i + 1;
        c.addEventListener("click", () => select(a.id));
        svg.append(c, n);
      });
      return;
    }
    const cx = items.reduce((s, a) => s + a.x, 0) / (items.length || 1);
    // label columns sit just outside the model's outline on screen
    const xs = items.map((a) => a.x);
    let left = Math.min(...xs) - 30, right = Math.max(...xs) + 30;
    const grp = region === "hand" ? root : regions[region]?.group;
    if (grp) {
      const bb = (grp.userData.bb ||= new THREE.Box3().setFromObject(grp)), sx = [];
      for (let i = 0; i < 8; i++) sx.push(((v3.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).project(cam).x + 1) / 2) * w);
      left = Math.max(170, Math.min(left, Math.min(...sx) - 14));
      right = Math.min(w - 170, Math.max(right, Math.max(...sx) + 14));
    }
    for (const side of [-1, 1]) {
      const g = items.filter((a) => (side < 0 ? a.x < cx : a.x >= cx)).sort((a, b) => a.y - b.y);
      let y = small ? 140 : 70;
      for (const a of g) {
        a.ly = Math.max(a.y, y); y = a.ly + gap;
      }
      const over = y - gap - (h - 20); // push the column up if it runs off the bottom
      if (over > 0) g.forEach((a) => (a.ly -= over));
      const tx = side < 0 ? Math.max(8, left) : Math.min(w - 8, right);
      for (const a of g) {
        const on = a.id === selected || a.id === hovered?.userData.id;
        const line = document.createElementNS(NS, "polyline");
        line.setAttribute("points", `${a.x},${a.y} ${tx - side * 10},${a.ly} ${tx - side * 2},${a.ly}`);
        line.setAttribute("class", "lead" + (on ? " on" : ""));
        const dot = document.createElementNS(NS, "circle");
        dot.setAttribute("cx", a.x); dot.setAttribute("cy", a.y); dot.setAttribute("r", on ? 3.6 : 2.2); dot.setAttribute("class", "lead-dot" + (on ? " on" : ""));
        const t = document.createElementNS(NS, "text");
        t.setAttribute("x", tx + side * 4); t.setAttribute("y", a.ly + fs * 0.35); t.setAttribute("font-size", fs);
        t.setAttribute("text-anchor", side < 0 ? "end" : "start");
        t.setAttribute("class", "lead-text" + (on ? " on" : ""));
        t.textContent = partName(a.id, INFO[a.id].name);
        t.addEventListener("click", () => select(a.id));
        svg.append(line, dot, t);
      }
    }
  }
  $("names3d").onchange = (e) => (showNames = e.target.checked);
  new ResizeObserver(resize).observe(host); resize();
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let visible = true;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(host);
  (function tick() {
    requestAnimationFrame(tick);
    if (!visible || document.hidden) return;
    if ($("spin3d").checked && !reduce && !pts.size) goal.yaw += 0.003;
    applyView();
    pickables.forEach((m) => {
      const hot = m === hovered || (selected && m.userData.id === selected);
      m.material.emissive?.setHex(hot ? 0x553300 : 0x000000);
    });
    renderer.render(scene, cam);
    drawLabels();
  })();

  return {
    focus: (id) => (INFO[id] ? select(id) : null),
    showRegion,
    snapshot: () => renderer.domElement.toDataURL("image/png"),
  };
}
