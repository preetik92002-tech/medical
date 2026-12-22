// regions3d.js - loads one body region built by tools/build_atlas.py:
// real BodyParts3D bones + nerves, vessels, tendons fitted to landmarks measured on them.
//
// File format "MSR1": [magic 4][header length u32][header JSON][Int16 xyz positions][u16/u32 indices]
import * as THREE from "./vendor/three.module.min.js";

export const KIND_COLOR = {
  bone: 0xf1e6cc, nerve: 0xf2c230, artery: 0xd33c32, vein: 0x3d6fd6, tendon: 0xe8ecf2, ligament: 0x9fc4ff,
  airway: 0xbfe0f2, gut: 0xd9907f, urinary: 0xe8c95a, organ: 0xc75b5b,
};
// which layer switch controls each kind
export const KIND_LAYER = { bone: "bone", organ: "organ", nerve: "nerve", artery: "artery", vein: "artery",
  tendon: "tendon", ligament: "tendon", airway: "organ", gut: "organ", urinary: "organ" };
const ORGAN_COLOR = { heart: 0xc0453e, kidney: 0x9b5a3c, bladder: 0xd8b04a };

export async function loadRegion(id) {
  const res = await fetch(`/atlas/regions/${id}.bin`);
  if (!res.ok) throw new Error(`region ${id} not found (${res.status})`);
  const buf = await res.arrayBuffer();
  const dv = new DataView(buf);
  if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== "MSR1") throw new Error("not a MedSono region file");
  const hl = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)));
  let off = 8 + hl;
  const q = new Int16Array(buf, off, head.nverts * 3);
  off += head.nverts * 6;
  off += (4 - (off % 4)) % 4;
  const idx = head.idx16 ? new Uint16Array(buf, off, head.nidx) : new Uint32Array(buf, off, head.nidx);
  // un-quantise positions
  const pos = new Float32Array(head.nverts * 3), { qmin, qmax } = head;
  for (let i = 0; i < pos.length; i++) { const a = i % 3; pos[i] = qmin[a] + ((q[i] + 32768) / 65535) * (qmax[a] - qmin[a]); }

  const group = new THREE.Group();
  const layers = {};
  const layer = (kind) => (layers[KIND_LAYER[kind] || "bone"] ||= group.add(new THREE.Group()).children.at(-1));
  const pickables = [];
  for (const m of head.meshes) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos.slice(m.v[0] * 3, (m.v[0] + m.v[1]) * 3), 3));
    g.setIndex(new THREE.BufferAttribute(idx.slice(m.i[0], m.i[0] + m.i[1]), 1));
    g.computeVertexNormals();
    const organ = m.kind === "organ";
    const mat = new THREE.MeshStandardMaterial({
      color: organ ? ORGAN_COLOR[m.id] || KIND_COLOR.organ : m.drawn ? 0xe3d7bb : KIND_COLOR.bone,
      roughness: organ ? 0.45 : 0.62, metalness: 0.02, transparent: true, opacity: m.opacity ?? 1,
      depthWrite: !organ, side: organ ? THREE.FrontSide : THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.userData = { id: m.id, kind: m.kind, drawn: m.drawn };
    if (organ) mesh.renderOrder = 2;
    layer(m.kind).add(mesh);
    pickables.push(mesh);
  }
  for (const c of head.curves) {
    const pts = c.pts.map((p) => new THREE.Vector3(...p));
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    const segs = Math.min(400, Math.max(24, Math.round(curve.getLength() * 120)));
    const g = new THREE.TubeGeometry(curve, segs, c.r, 10, false);
    const see = c.kind === "airway" || c.kind === "gut";
    const mat = new THREE.MeshStandardMaterial({ color: KIND_COLOR[c.kind] || 0xffffff, roughness: 0.4, metalness: 0.02,
      transparent: true, opacity: see ? 0.75 : 1 });
    const mesh = new THREE.Mesh(g, mat);
    mesh.userData = { id: c.id, kind: c.kind };
    layer(c.kind).add(mesh);
    pickables.push(mesh);
    // round end caps so cut ends look finished
    for (const p of [pts[0], pts.at(-1)]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(c.r, 10, 8), mat);
      cap.position.copy(p); cap.userData = mesh.userData;
      layer(c.kind).add(cap); pickables.push(cap);
    }
  }
  return { group, layers, pickables, info: head.info, head };
}
