"""Test our movement model on REAL recorded hands (not synthetic ones).

Run:  python -m ml.evaluate data/real            (a folder of medsono-hands-*.json files)

Reports what a reviewer asks for:
  * accuracy per frame and per take (majority vote over a take's frames)
  * a confusion table (rows = true movement)
  * accuracy per person (does it work for everyone, or only some people?)
  * calibration: ECE, the gap between how sure the model is and how often it is right
Writes ml/report.json so the numbers can go into the README.
"""
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

from app.movement import MovementModel

ROOT = Path(__file__).resolve().parent.parent


def load_takes(folder):
    takes = []
    for f in sorted(Path(folder).glob("*.json")):
        d = json.loads(f.read_text(encoding="utf-8"))
        takes += d.get("recordings", d if isinstance(d, list) else [])
    return [t for t in takes if t.get("frames")]


def ece(pairs, bins=10):
    """Expected calibration error from (confidence, correct) pairs."""
    tot, err = len(pairs), 0.0
    for b in range(bins):
        lo, hi = b / bins, (b + 1) / bins
        sel = [(c, ok) for c, ok in pairs if lo < c <= hi or (b == 0 and c == 0)]
        if sel:
            err += len(sel) / tot * abs(sum(c for c, _ in sel) / len(sel) - sum(ok for _, ok in sel) / len(sel))
    return err


def evaluate(takes, model=None):
    model = model or MovementModel()
    classes = model.classes
    conf = {c: Counter() for c in classes}
    per_person = defaultdict(lambda: [0, 0])
    frame_right = frame_all = take_right = 0
    pairs = []
    for t in takes:
        votes = Counter()
        for P in t["frames"]:
            r = model.predict(P)
            ok = r["movement"] == t["label"]
            frame_right += ok; frame_all += 1
            pairs.append((r["confidence"], ok))
            votes[r["movement"]] += 1
        pred = votes.most_common(1)[0][0]
        conf.setdefault(t["label"], Counter())[pred] += 1
        take_right += pred == t["label"]
        pp = per_person[t.get("person", "?")]
        pp[0] += pred == t["label"]; pp[1] += 1
    n = len(takes)
    return {
        "takes": n, "frames": frame_all, "people": len(per_person),
        "frame_accuracy": round(frame_right / max(1, frame_all), 4),
        "take_accuracy": round(take_right / max(1, n), 4),
        "ece": round(ece(pairs), 4),
        "per_person": {p: round(a / b, 3) for p, (a, b) in per_person.items()},
        "confusion": {c: dict(conf.get(c, {})) for c in classes},
    }


def main():
    if len(sys.argv) < 2:
        raise SystemExit("usage: python -m ml.evaluate <folder of recordings>")
    takes = load_takes(sys.argv[1])
    if not takes:
        raise SystemExit("no recordings found")
    rep = evaluate(takes)
    print(f"{rep['takes']} takes, {rep['frames']} frames, {rep['people']} people")
    print(f"take accuracy {rep['take_accuracy']:.1%}   frame accuracy {rep['frame_accuracy']:.1%}   ECE {rep['ece']:.3f}")
    print("confusion (rows = true):")
    for c, row in rep["confusion"].items():
        if row:
            print(f"  {c:14s} " + "  ".join(f"{k}:{v}" for k, v in row.items()))
    (ROOT / "ml" / "report.json").write_text(json.dumps(rep, indent=2), encoding="utf-8")
    print("wrote ml/report.json")


if __name__ == "__main__":
    main()
