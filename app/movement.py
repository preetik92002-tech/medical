"""Hand movement recognition with our OWN trained model.

Pipeline:  21 hand landmarks  ->  25 features (angles + distances)  ->  small neural net  ->  movement

The features do not change when the hand moves, turns or changes size,
so a model trained on our synthetic hands also works on real webcam hands.
The same feature code runs in training (ml/train.py), on this server, and in
the browser (web/hand.js). tests/test_movement.py checks they agree.
Pure Python on purpose: the server needs no numpy.
"""
import json
import math
from pathlib import Path

MODEL_PATH = Path(__file__).resolve().parent.parent / "web" / "models" / "movement.json"

# landmark ids (MediaPipe order)
THUMB = (1, 2, 3, 4)
FINGERS = {"index": (5, 6, 7, 8), "middle": (9, 10, 11, 12), "ring": (13, 14, 15, 16), "pinky": (17, 18, 19, 20)}
TIPS = (4, 8, 12, 16, 20)

FEATURE_NAMES = (
    ["thumb_cmc", "thumb_mcp", "thumb_ip"]
    + [f"{f}_{j}" for f in FINGERS for j in ("mcp", "pip", "dip")]
    + ["spread_thumb_index", "spread_index_middle", "spread_middle_ring", "spread_ring_pinky"]
    + ["pinch_gap"]
    + [f"tip_{n}" for n in ("thumb", "index", "middle", "ring", "pinky")]
)


def _sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _norm(v):
    return math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])


def _angle(u, v):
    n = _norm(u) * _norm(v)
    if n == 0:
        return 0.0
    c = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / n
    return math.degrees(math.acos(max(-1.0, min(1.0, c))))


def flexion(a, b, c):
    """Flexion at b in degrees. Straight = 0."""
    return 180.0 - _angle(_sub(a, b), _sub(c, b))


def features(p):
    """25 numbers that describe the hand shape. p = 21 points [x, y, z]."""
    if len(p) != 21:
        raise ValueError("Need exactly 21 landmarks")
    palm = _norm(_sub(p[9], p[0])) or 1.0  # wrist -> middle knuckle = hand size
    f = [flexion(p[0], p[1], p[2]), flexion(p[1], p[2], p[3]), flexion(p[2], p[3], p[4])]
    for m, q, d, t in FINGERS.values():
        f += [flexion(p[0], p[m], p[q]), flexion(p[m], p[q], p[d]), flexion(p[q], p[d], p[t])]
    f.append(_angle(_sub(p[4], p[2]), _sub(p[5], p[0])))
    f.append(_angle(_sub(p[6], p[5]), _sub(p[10], p[9])))
    f.append(_angle(_sub(p[10], p[9]), _sub(p[14], p[13])))
    f.append(_angle(_sub(p[14], p[13]), _sub(p[18], p[17])))
    out = [x / 100.0 for x in f]  # degrees -> about 0..1.8
    out.append(_norm(_sub(p[4], p[8])) / palm)
    out += [_norm(_sub(p[t], p[0])) / palm for t in TIPS]
    return out


class MovementModel:
    """Tiny neural net: 25 -> 32 -> 32 -> N classes (ReLU, softmax)."""

    def __init__(self, path=MODEL_PATH):
        m = json.loads(Path(path).read_text(encoding="utf-8"))
        self.classes = m["classes"]
        self.mean, self.std = m["mean"], m["std"]
        self.layers = m["layers"]  # [{"W": [[...]], "b": [...]}, ...]
        self.meta = m.get("meta", {})

    def predict(self, landmarks):
        x = [(v - mu) / sd for v, mu, sd in zip(features(landmarks), self.mean, self.std)]
        for i, L in enumerate(self.layers):
            x = [sum(xi * w for xi, w in zip(x, col)) + b for col, b in zip(zip(*L["W"]), L["b"])]
            if i < len(self.layers) - 1:
                x = [max(0.0, v) for v in x]
        mx = max(x)
        e = [math.exp(v - mx) for v in x]
        s = sum(e)
        probs = [v / s for v in e]
        best = max(range(len(probs)), key=probs.__getitem__)
        return {"movement": self.classes[best], "confidence": round(probs[best], 3),
                "probs": {c: round(pr, 3) for c, pr in zip(self.classes, probs)}}
