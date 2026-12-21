"""Topic search across everything MedSono knows.

Forgiving on purpose: it handles typos ("scaphiod"), short forms ("AIN", "CTS")
and everyday words ("knuckle"). Pure Python: no search server needed.
"""
import re

SYNONYMS = {
    "ain": "anterior interosseous nerve", "cts": "carpal tunnel", "fds": "flexor digitorum superficialis",
    "fdp": "flexor digitorum profundus", "fcr": "flexor carpi radialis", "fpl": "flexor pollicis longus",
    "knuckle": "mcp joint", "fingertip": "distal phalanx", "wrist": "carpal", "ok sign": "pinch anterior interosseous",
    "claw": "claw hand ulnar", "heart attack": "coronary", "mi": "coronary", "lad": "anterior interventricular",
    "acl": "anterior cruciate", "pcl": "posterior cruciate", "foot drop": "common peroneal",
    "hernia": "inguinal femoral hernia", "funny bone": "ulnar nerve", "pulse": "radial artery pulse",
}
WORD = re.compile(r"[a-z0-9]+")


def words(text):
    return WORD.findall(text.lower())


def _close(a, b):
    """True if a and b differ by at most one edit (typo), for words of 5+ letters."""
    if a == b:
        return True
    if min(len(a), len(b)) < 5 or abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        diff = [k for k in range(len(a)) if a[k] != b[k]]
        if len(diff) == 1:  # one wrong letter
            return True
        # two neighbouring letters swapped ("scaphiod")
        return len(diff) == 2 and diff[1] == diff[0] + 1 and a[diff[0]] == b[diff[1]] and a[diff[1]] == b[diff[0]]
    s, t = (a, b) if len(a) < len(b) else (b, a)  # one letter missing or extra
    return any(t[:k] + t[k + 1:] == s for k in range(len(t)))


def expand(query):
    q = query.lower().strip()
    extra = [v for k, v in SYNONYMS.items() if re.search(rf"\b{re.escape(k)}\b", q)]
    return words(" ".join([q] + extra))


def build_index(structures, hand, curriculum):
    docs = []
    for s in structures:
        docs.append({"kind": "structure", "id": s["id"], "title": s["name"], "view": "wrist",
                     "title_words": words(s["name"]), "body": words(" ".join(str(v) for v in s.values()))})
    for pid, p in hand["parts"].items():
        docs.append({"kind": "hand_part", "id": pid, "title": p["name"], "view": "hand3d",
                     "title_words": words(p["name"]), "body": words(" ".join(p.values()))})
    for mid, m in hand["movements"].items():
        docs.append({"kind": "movement", "id": mid, "title": m["name"], "view": "lab",
                     "title_words": words(m["name"]), "body": words(" ".join(v if isinstance(v, str) else " ".join(v) for v in m.values()))})
    for r in curriculum["regions"]:
        for c in r["chapters"]:
            text = " ".join([c["title"], " ".join(c["topics"]), " ".join(c["key"]), c["clinical"],
                             " ".join(v["q"] + " " + v["a"] for v in c["viva"])])
            docs.append({"kind": "chapter", "id": c["id"], "title": c["title"], "region": r["name"],
                         "view": c.get("link", {}).get("view", "topics"), "focus": c.get("link", {}).get("focus"),
                         "title_words": words(c["title"] + " " + " ".join(c["topics"])), "body": words(text)})
    return docs


def search(docs, query, limit=8):
    terms = [t for t in expand(query) if len(t) > 1 and t not in {"the", "of", "and", "in", "to", "a", "is"}]
    if not terms:
        return []
    out = []
    for d in docs:
        score = 0.0
        for t in terms:
            if t in d["title_words"]:
                score += 3
            elif any(_close(t, w) for w in d["title_words"]):
                score += 2
            elif any(w.startswith(t) for w in d["title_words"]) and len(t) >= 3:
                score += 1.5
            if t in d["body"]:
                score += 1
            elif len(t) >= 5 and any(_close(t, w) for w in d["body"]):
                score += 0.6
        if score:
            out.append((score / len(terms), d))
    out.sort(key=lambda x: -x[0])
    return [{"kind": d["kind"], "id": d["id"], "title": d["title"], "view": d["view"], "focus": d.get("focus"),
             "region": d.get("region"), "score": round(s, 2)} for s, d in out[:limit]]
