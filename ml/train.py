"""Train MedSono's own hand-movement model, from scratch.

Run:  python -m ml.train          (needs numpy: pip install -r requirements-ml.txt)

1. A 3D hand model (bones + joint angles) makes thousands of synthetic hands
   for each movement, with random turn, size, depth error and shake.
   We own all of this data: no outside dataset is used.
2. Each hand becomes 25 features (app/movement.py, the same code the server runs).
3. A small neural net (25 -> 32 -> 32 -> 8) is trained with Adam, in plain numpy.
4. Weights go to web/models/movement.json. The browser and the server both read it.

Movements = the 5 tendon-gliding positions used in hand therapy, plus 3 common ones.
"""
import json
import sys
import time
from pathlib import Path

import numpy as np

from app.movement import FEATURE_NAMES, MovementModel, features

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "models" / "movement.json"
FIXTURE = ROOT / "tests" / "fixtures" / "movement_samples.json"

CLASSES = ["open", "hook", "tabletop", "straight_fist", "full_fist", "point", "pinch", "spread"]

# --- hand geometry (units: wrist -> middle knuckle is about 1) ---
MCP = {"index": (-0.32, 0.92), "middle": (-0.08, 1.0), "ring": (0.15, 0.95), "pinky": (0.36, 0.83)}
LEN = {"index": (0.42, 0.25, 0.19), "middle": (0.46, 0.29, 0.20), "ring": (0.43, 0.27, 0.19), "pinky": (0.33, 0.20, 0.17)}
SPLAY = {"index": -8, "middle": 0, "ring": 7, "pinky": 14}       # degrees, natural fan of the fingers
SPREAD_K = {"index": -1.0, "middle": 0.0, "ring": 0.6, "pinky": 1.2}
IDS = {"index": (5, 6, 7, 8), "middle": (9, 10, 11, 12), "ring": (13, 14, 15, 16), "pinky": (17, 18, 19, 20)}
Z = np.array([0.0, 0.0, 1.0])  # palm faces the camera; fingers curl toward it

# Joint ranges in degrees for fingers 2-5: (MCP, PIP, DIP)
POSE = {
    "open":          ((0, 10), (0, 10), (0, 8)),
    "spread":        ((0, 10), (0, 10), (0, 8)),
    "hook":          ((0, 15), (80, 100), (55, 80)),
    "tabletop":      ((70, 90), (0, 15), (0, 10)),
    "straight_fist": ((70, 90), (80, 100), (0, 15)),
    "full_fist":     ((75, 95), (90, 110), (55, 80)),
}
# thumb: (in-plane angle phi from +y toward -x, lift psi toward camera, flexion per joint)
THUMB = {
    "open": ((45, 60), (0, 15), (0, 10)), "spread": ((60, 75), (0, 10), (0, 8)),
    "hook": ((35, 55), (5, 20), (0, 20)), "tabletop": ((30, 50), (5, 20), (0, 20)),
    "straight_fist": ((10, 25), (20, 40), (20, 40)), "full_fist": ((0, 20), (25, 45), (30, 50)),
    "point": ((0, 20), (25, 45), (30, 50)),
}


def rot(axis, deg):
    a = np.radians(deg)
    c, s = np.cos(a), np.sin(a)
    if axis == "x":
        return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    if axis == "y":
        return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def finger(P, name, mcp, pip, dip, spread):
    x, y = MCP[name]
    base = np.array([x, y, 0.0])
    a = np.radians(SPLAY[name] + SPREAD_K[name] * spread)
    u = np.array([np.sin(a), np.cos(a), 0.0])  # finger direction in the palm plane
    ids, cur, th = IDS[name], base, 0.0
    P[ids[0]] = base
    for k, (bend, L) in enumerate(zip((mcp, pip, dip), LEN[name])):
        th += np.radians(bend)
        cur = cur + L * (np.cos(th) * u + np.sin(th) * Z)
        P[ids[k + 1]] = cur


def thumb(P, phi, psi, flex):
    c = np.array([-0.22, 0.22, 0.05])
    P[1] = c
    p, s = np.radians(phi), np.radians(psi)
    u = np.array([-np.sin(p) * np.cos(s), np.cos(p) * np.cos(s), np.sin(s)])
    w = np.array([0.7, 0.0, 0.7]) / np.sqrt(0.98)  # thumb curls toward palm centre
    cur, th = c, 0.0
    for k, (bend, L) in enumerate(zip(flex, (0.30, 0.25, 0.20))):
        th += np.radians(bend)
        d = np.cos(th) * u + np.sin(th) * w
        cur = cur + L * d / np.linalg.norm(d)
        P[2 + k] = cur


def make_hand(cls, rng):
    P = np.zeros((21, 3))
    U = lambda r: rng.uniform(*r)
    if cls == "point":
        finger(P, "index", U((0, 10)), U((0, 10)), U((0, 8)), U((0, 4)))
        for n in ("middle", "ring", "pinky"):
            finger(P, n, *(U(r) for r in POSE["full_fist"]), 0)
    elif cls == "pinch":
        finger(P, "index", U((30, 50)), U((35, 60)), U((15, 35)), U((0, 4)))
        for n in ("middle", "ring", "pinky"):
            finger(P, n, U((15, 40)), U((20, 50)), U((10, 30)), 0)
    else:
        sp = U((12, 22)) if cls == "spread" else U((0, 5))
        for n in IDS:
            finger(P, n, *(U(r) for r in POSE[cls]), sp)
    if cls == "pinch":  # thumb tip meets index tip
        P[1] = np.array([-0.22, 0.22, 0.05])
        tip = P[8] + rng.normal(0, 0.03, 3)
        mid = (P[1] + tip) / 2 + np.array([-0.18, -0.05, 0.08])
        P[2] = P[1] + (mid - P[1]) * 0.75
        P[3] = mid + (tip - mid) * 0.5
        P[4] = tip
    else:
        phi, psi, fl = THUMB[cls]
        thumb(P, U(phi), U(psi), [U(fl) for _ in range(3)])
    # random view: turn, size, depth error, shake, left/right hand
    R = rot("z", U((-45, 45))) @ rot("x", U((-30, 30))) @ rot("y", U((-35, 35)))
    P = P @ R.T
    P[:, 2] *= U((0.4, 1.2))           # webcam depth (z) is not exact
    P *= U((0.5, 2.0))
    P += rng.normal(0, 0.012, P.shape) * np.array([1, 1, 2.5])
    if rng.random() < 0.5:
        P[:, 0] *= -1
    return P


def dataset(n_per_class, seed):
    rng = np.random.default_rng(seed)
    X, y, raw = [], [], []
    for ci, c in enumerate(CLASSES):
        for _ in range(n_per_class):
            P = make_hand(c, rng)
            X.append(features(P.tolist()))
            y.append(ci)
            raw.append(P)
    return np.array(X), np.array(y), raw


def train(X, y, Xv, yv, epochs=40, seed=0):
    rng = np.random.default_rng(seed)
    sizes = [X.shape[1], 32, 32, len(CLASSES)]
    Ws = [rng.normal(0, np.sqrt(2 / a), (a, b)) for a, b in zip(sizes, sizes[1:])]
    bs = [np.zeros(b) for b in sizes[1:]]
    params = Ws + bs
    m = [np.zeros_like(p) for p in params]
    v = [np.zeros_like(p) for p in params]
    lr, b1, b2, t = 3e-3, 0.9, 0.999, 0
    Y = np.eye(len(CLASSES))[y]

    def forward(A):
        hs = [A]
        for i, (W, b) in enumerate(zip(Ws, bs)):
            A = A @ W + b
            if i < len(Ws) - 1:
                A = np.maximum(A, 0)
            hs.append(A)
        e = np.exp(hs[-1] - hs[-1].max(1, keepdims=True))
        return hs, e / e.sum(1, keepdims=True)

    for ep in range(epochs):
        idx = rng.permutation(len(X))
        for s in range(0, len(X), 128):
            bi = idx[s:s + 128]
            hs, pr = forward(X[bi])
            g = (pr - Y[bi]) / len(bi)
            gW, gb = [], []
            for i in reversed(range(len(Ws))):
                gW.insert(0, hs[i].T @ g + 1e-4 * Ws[i])  # small weight decay
                gb.insert(0, g.sum(0))
                if i:
                    g = (g @ Ws[i].T) * (hs[i] > 0)
            t += 1
            for k, (p, gr) in enumerate(zip(params, gW + gb)):
                m[k] = b1 * m[k] + (1 - b1) * gr
                v[k] = b2 * v[k] + (1 - b2) * gr * gr
                p -= lr * (m[k] / (1 - b1 ** t)) / (np.sqrt(v[k] / (1 - b2 ** t)) + 1e-8)
        if ep % 10 == 9 or ep == epochs - 1:
            acc = (forward(Xv)[1].argmax(1) == yv).mean()
            print(f"  epoch {ep + 1:3d}  validation accuracy {acc:.3f}")
    return Ws, bs, forward


def main():
    t0 = time.time()
    print("Making synthetic hands...")
    X, y, _ = dataset(3000, seed=1)
    Xv, yv, rawv = dataset(500, seed=2)
    # optional: mix in REAL recorded hands (python -m ml.train --real data/real).
    # People are split, never frames, so the test never sees a person it trained on.
    real_val = None
    if "--real" in sys.argv:
        from ml.evaluate import load_takes
        takes = [t for t in load_takes(sys.argv[sys.argv.index("--real") + 1]) if t["label"] in CLASSES]
        people = sorted({t.get("person", "?") for t in takes})
        test_people = set(people[::5]) if len(people) > 1 else set()
        tr = [t for t in takes if t.get("person") not in test_people]
        real_val = [t for t in takes if t.get("person") in test_people]
        Xr = [features(P) for t in tr for P in t["frames"]]
        yr = [CLASSES.index(t["label"]) for t in tr for _ in t["frames"]]
        if Xr:
            X = np.concatenate([X] + [np.array(Xr)] * 3)  # real frames count 3x
            y = np.concatenate([y] + [np.array(yr)] * 3)
        print(f"  + {len(Xr)} real frames from {len(people) - len(test_people)} people; {len(real_val)} takes held out")
    mean, std = X.mean(0), X.std(0) + 1e-6
    n = lambda A: (A - mean) / std
    print(f"  {len(X)} training hands, {len(Xv)} validation hands, {X.shape[1]} features")
    print("Training neural net 25 -> 32 -> 32 -> 8 ...")
    Ws, bs, forward = train(n(X), y, n(Xv), yv)
    pred = forward(n(Xv))[1].argmax(1)
    conf = np.zeros((len(CLASSES),) * 2, int)
    for a, b in zip(yv, pred):
        conf[a, b] += 1
    acc = float((pred == yv).mean())
    print("Confusion (rows = true):")
    print("  " + " ".join(f"{c[:6]:>6}" for c in CLASSES))
    for c, row in zip(CLASSES, conf):
        print(f"  {' '.join(f'{v:6d}' for v in row)}  {c}")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "classes": CLASSES, "features": FEATURE_NAMES,
        "mean": mean.round(6).tolist(), "std": std.round(6).tolist(),
        "layers": [{"W": W.round(6).tolist(), "b": b.round(6).tolist()} for W, b in zip(Ws, bs)],
        "meta": {"trained_on": "synthetic hands from MedSono's own 3D hand model",
                 "train_samples": int(len(X)), "validation_accuracy": round(acc, 4),
                 "architecture": "MLP 25-32-32-8, ReLU, softmax, Adam", "license": "MIT (c) 2026 Preeti"},
    }, separators=(",", ":")), encoding="utf-8")
    print(f"Saved {OUT.relative_to(ROOT)}  ({OUT.stat().st_size // 1024} KB)")
    if real_val:
        from ml.evaluate import evaluate
        rep = evaluate(real_val, MovementModel(OUT))
        print(f"REAL held-out people: take accuracy {rep['take_accuracy']:.1%}, ECE {rep['ece']:.3f}")

    # fixture: a few hands with the server's answer, so tests can check browser = server
    model = MovementModel(OUT)
    picks = [i for i in range(0, len(rawv), 125)]
    FIXTURE.parent.mkdir(parents=True, exist_ok=True)
    FIXTURE.write_text(json.dumps([
        {"label": CLASSES[yv[i]], "landmarks": rawv[i].round(5).tolist(),
         "features": [round(f, 6) for f in features(rawv[i].round(5).tolist())],
         "predicted": model.predict(rawv[i].round(5).tolist())["movement"]} for i in picks
    ]), encoding="utf-8")
    print(f"Saved {FIXTURE.relative_to(ROOT)} ({len(picks)} samples). Done in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
