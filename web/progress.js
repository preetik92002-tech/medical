// progress.js - what you have learned, saved only in this browser (localStorage).
// No account and no server: private by design.
const KEY = "medsono-progress";
const today = () => new Date().toISOString().slice(0, 10);

function load() {
  try { return { seen: {}, mastered: {}, quiz: { right: 0, total: 0 }, days: [], ...JSON.parse(localStorage.getItem(KEY) || "{}") }; }
  catch { return { seen: {}, mastered: {}, quiz: { right: 0, total: 0 }, days: [] }; }
}
let P = load();
const listeners = new Set();
function save() {
  if (!P.days.includes(today())) P.days.push(today());
  P.days = P.days.slice(-60);
  localStorage.setItem(KEY, JSON.stringify(P));
  listeners.forEach((f) => f(summary()));
}

export const onProgress = (f) => (listeners.add(f), f(summary()));
export function seen(id, title) { if (!P.seen[id]) { P.seen[id] = { title, at: Date.now() }; save(); } }
export function quiz(right) { P.quiz.total++; if (right) P.quiz.right++; save(); }
export function master(chapterId, title) { const first = !P.mastered[chapterId]; P.mastered[chapterId] = { title, at: Date.now() }; save(); return first; }
export const isMastered = (id) => !!P.mastered[id];
export function reset() { P = { seen: {}, mastered: {}, quiz: { right: 0, total: 0 }, days: [] }; save(); }

export function streak() {
  const set = new Set(P.days);
  let n = 0;
  for (let d = new Date(); set.has(d.toISOString().slice(0, 10)); d.setDate(d.getDate() - 1)) n++;
  return n;
}
export function summary() {
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const todaySeen = Object.values(P.seen).filter((s) => s.at >= +t0);
  return {
    parts: Object.keys(P.seen).length, mastered: Object.keys(P.mastered).length,
    quiz: P.quiz, streak: streak(), today: todaySeen.map((s) => s.title),
  };
}
