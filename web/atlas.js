// atlas.js - textbook plates from Gray's Anatomy (20th ed., 1918, public domain),
// served from our own server. Each hand part shows the plate with that bone in yellow.
const G219 = "Gray's Anatomy, Fig. 219: bones of the left hand, palmar surface";
export const PLATES = {
  carpals:          { src: "/atlas/carpals.png", caption: G219 + ". Carpus in yellow." },
  scaphoid:         { src: "/atlas/scaphoid.png", caption: G219 + ". Scaphoid (navicular) in yellow." },
  metacarpal:       { src: "/atlas/metacarpal.png", caption: G219 + ". Metacarpals in yellow." },
  thumb_metacarpal: { src: "/atlas/thumb_metacarpal.png", caption: G219 + ". First metacarpal in yellow." },
  proximal_phalanx: { src: "/atlas/proximal_phalanx.png", caption: G219 + ". Proximal phalanges in yellow." },
  middle_phalanx:   { src: "/atlas/middle_phalanx.png", caption: G219 + ". Middle phalanges in yellow." },
  distal_phalanx:   { src: "/atlas/distal_phalanx.png", caption: G219 + ". Distal phalanges in yellow." },
  hand:             { src: "/atlas/hand_bones.png", caption: G219 + ". Red dotted lines mark muscle attachments." },
  wrist:            { src: "/atlas/wrist_section.png", caption: "Gray's Anatomy, Fig. 422: transverse section across the wrist, showing the carpal tunnel." },
};
// joints have no plate of their own: show the whole hand
const ALIAS = { mcp_joint: "hand", pip_joint: "hand", dip_joint: "hand", thumb_mcp_joint: "hand" };

/** A <figure> with the right plate for a part or wrist structure, or null. */
export function plateFor(id, isWristStructure = false) {
  const p = PLATES[id] || PLATES[ALIAS[id]] || (isWristStructure ? PLATES.wrist : null);
  if (!p) return null;
  const fig = document.createElement("figure");
  fig.className = "plate-fig";
  const img = document.createElement("img");
  img.src = p.src; img.alt = p.caption; img.loading = "lazy";
  img.onclick = () => fig.classList.toggle("big"); // tap to enlarge
  const cap = document.createElement("figcaption");
  cap.textContent = p.caption + " Tap to enlarge.";
  fig.append(img, cap);
  return fig;
}
