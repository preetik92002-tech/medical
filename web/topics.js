// topics.js - the syllabus browser + "Ask a topic" + viva flashcards.
// Learn -> test yourself -> see it mastered. That last step is what makes learning feel good.
import { seen, master, isMastered, onProgress, summary } from "./progress.js";

export async function initTopics({ $, open }) {
  const data = await fetch("/api/topics").then((r) => r.json());
  const chapters = data.regions.flatMap((r) => r.chapters.map((c) => ({ ...c, region: r.name, regionId: r.id })));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  // ---------------- region tabs + chapter list
  let region = data.regions[0].id;
  function renderList() {
    const tabs = $("regions"); tabs.replaceChildren();
    for (const r of data.regions) {
      const done = r.chapters.filter((c) => isMastered(c.id)).length;
      const b = el("button", "reg" + (r.id === region ? " on" : ""), `${r.name} `);
      b.appendChild(el("small", "", `${done}/${r.chapters.length}`));
      b.onclick = () => { region = r.id; renderList(); };
      tabs.appendChild(b);
    }
    const ul = $("chapters"); ul.replaceChildren();
    chapters.filter((c) => c.regionId === region).forEach((c, i) => {
      const li = el("li", isMastered(c.id) ? "done" : "");
      li.appendChild(el("span", "num", String(i + 1)));
      li.appendChild(el("span", "", c.title));
      li.onclick = () => showChapter(c.id);
      ul.appendChild(li);
    });
  }

  // ---------------- one chapter
  function showChapter(id) {
    const c = chapters.find((x) => x.id === id);
    if (!c) return;
    seen("ch:" + c.id, c.title);
    const box = $("chapter"); box.replaceChildren(); box.hidden = false;
    box.classList.remove("in"); void box.offsetWidth; box.classList.add("in");
    box.appendChild(el("span", "badge", c.region));
    box.appendChild(el("h2", "", c.title));
    const tl = el("p", "subtopics", c.topics.join(" · ")); box.appendChild(tl);
    box.appendChild(el("h4", "", "Key points"));
    const ol = el("ol", "keys"); c.key.forEach((k) => ol.appendChild(el("li", "", k))); box.appendChild(ol);
    box.appendChild(el("p", "clin", c.clinical));
    if (c.link) {
      const go = el("button", "primary", c.link.view === "hand3d" ? "See it in 3D" : c.link.view === "wrist" ? "See it on ultrasound" : "Try it in the Hand lab");
      go.onclick = () => open(c.link.view, c.link.focus);
      box.appendChild(go);
    }
    // every chapter can open its body region in 3D (real bones + fitted nerves and vessels)
    const R3D = { upper_limb: "upper_limb", thorax: "thorax", lower_limb: "lower_limb", abdomen: "abdomen_pelvis" };
    if (R3D[c.regionId]) {
      const go3 = el("button", "", `See the ${c.region.toLowerCase()} in 3D`);
      go3.onclick = () => open("region:" + R3D[c.regionId]);
      box.appendChild(go3);
    }
    // viva flashcards: think, reveal, then be honest with yourself
    box.appendChild(el("h4", "", "Viva practice"));
    let known = 0, answered = 0;
    const result = el("p", "vivares");
    c.viva.forEach((v) => {
      const card = el("div", "flash");
      card.appendChild(el("p", "q", v.q));
      const ans = el("p", "a", v.a); ans.hidden = true; card.appendChild(ans);
      const row = el("div", "row");
      const show = el("button", "", "Show answer");
      const yes = el("button", "ok", "I knew it"), no = el("button", "bad", "Not yet");
      yes.hidden = no.hidden = true;
      show.onclick = () => { ans.hidden = false; show.hidden = true; yes.hidden = no.hidden = false; };
      const mark = (k) => () => {
        yes.disabled = no.disabled = true; answered++; if (k) known++;
        card.classList.add(k ? "knew" : "revise");
        if (answered === c.viva.length) {
          if (known === c.viva.length) {
            const first = master(c.id, c.title);
            result.textContent = first ? `Chapter mastered! ${summary().mastered} chapters done.` : "Still mastered. Well done.";
            result.className = "vivares win"; celebrate(box);
            renderList();
          } else { result.textContent = `${known}/${c.viva.length} known. Read the key points again, then retry.`; result.className = "vivares"; }
        }
      };
      yes.onclick = mark(true); no.onclick = mark(false);
      row.append(show, yes, no); card.appendChild(row); box.appendChild(card);
    });
    box.appendChild(result);
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function celebrate(box) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ring = el("div", "ring"); box.appendChild(ring);
    setTimeout(() => ring.remove(), 1400);
  }

  // ---------------- Ask a topic (smart search)
  let t = null;
  $("ask").addEventListener("input", (e) => {
    clearTimeout(t);
    const q = e.target.value.trim();
    if (q.length < 2) { $("answers").replaceChildren(); return; }
    t = setTimeout(async () => {
      const { results } = await fetch("/api/ask?q=" + encodeURIComponent(q)).then((r) => r.json());
      const ul = $("answers"); ul.replaceChildren();
      if (!results.length) { ul.appendChild(el("li", "none", "Nothing yet. Try another word, like 'scaphoid' or 'OK sign'.")); return; }
      const kinds = { chapter: "Chapter", structure: "Wrist · ultrasound", hand_part: "Hand · 3D", movement: "Movement · Hand lab" };
      for (const r of results) {
        const li = el("li");
        li.appendChild(el("b", "", r.title));
        li.appendChild(el("small", "", " " + (kinds[r.kind] || r.kind) + (r.region ? " · " + r.region : "")));
        li.onclick = () => (r.kind === "chapter" ? showChapter(r.id) : open(r.view, r.id));
        ul.appendChild(li);
      }
    }, 180);
  });
  $("ask").addEventListener("keydown", (e) => { if (e.key === "Enter") $("answers").firstChild?.click(); });

  // ---------------- progress banner
  onProgress((s) => {
    $("prog").textContent = `${s.parts} explored · ${s.mastered} chapters mastered · ${s.streak}-day streak` + (s.quiz.total ? ` · quiz ${s.quiz.right}/${s.quiz.total}` : "");
    const td = $("todaylist"); td.replaceChildren();
    s.today.slice(-8).forEach((x) => td.appendChild(el("li", "", x)));
    $("today").hidden = !s.today.length;
  });

  renderList();
  return { showChapter };
}
