"""Build MedSono's 3D regions from REAL BodyParts3D bones.

Run:   python -m tools.fetch_bodyparts3d     (downloads the bones into .cache/bp3d)
       python -m tools.build_atlas           (writes web/atlas/regions/*.bin)

How the soft tissue fits the real bones
---------------------------------------
Nerves, vessels, tendons and ligaments are not guessed from a picture. Every
path is built from LANDMARKS MEASURED ON THE REAL BONE MESHES: epicondyles,
spiral-groove level, carpal tunnel, each finger's palmar surface, sternal angle,
vertebral bodies, costal groove of the 5th rib, ASIS, pubic symphysis, greater
sciatic notch, fibular neck, malleoli and so on. Then build_report() checks
that each path stays close to its landmark and outside the bone.

BodyParts3D frame: millimetres, x<0 = RIGHT side, -y = anterior, +z = up.
Output frame (browser): x = right->left, y = up, z = toward the viewer.
"""
import json
import struct
from pathlib import Path

import numpy as np

from tools.inspect_meshes import read_stl

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache" / "bp3d"
OUT = ROOT / "web" / "atlas" / "regions"
DATA = ROOT / "app" / "data"
X, Y, Z = np.eye(3)
ANT, POST, UP = -Y, Y, Z
CREDITS = ("Bones: BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 Japan (cropped, "
           "decimated and re-encoded). Radius, ulna, nerves, vessels, tendons and organ outlines: drawn by "
           "MedSono from landmarks measured on those bones. This file is shared under CC BY-SA 2.1 Japan.")
v = lambda *a: np.array(a, float)


# ----------------------------------------------------------------------------- mesh tools
def tris(name):
    return read_stl(CACHE / f"{name}.stl").reshape(-1, 3, 3)


def side(T, sgn):
    """sgn=-1 keeps the right side, +1 the left side."""
    return T[np.sign(T.mean(1)[:, 0]) == sgn]


def weld(T, cell=0.02):
    """Merge vertices on a grid of `cell` mm. Small cell = weld; bigger cell = simplify."""
    V = T.reshape(-1, 3)
    _, inv = np.unique(np.floor(V / cell).astype(np.int64), axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    n = inv.max() + 1
    P = np.zeros((n, 3))
    np.add.at(P, inv, V)
    P /= np.bincount(inv, minlength=n)[:, None]
    F = inv.reshape(-1, 3)
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    _, keep = np.unique(np.sort(F, 1), axis=0, return_index=True)
    F = F[np.sort(keep)]
    used = np.unique(F)
    remap = np.full(n, -1)
    remap[used] = np.arange(len(used))
    return P[used], remap[F]


def components(V, F):
    lab = np.arange(len(V))
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    while True:
        m = np.minimum(lab[e[:, 0]], lab[e[:, 1]])
        new = lab.copy()
        np.minimum.at(new, e[:, 0], m)
        np.minimum.at(new, e[:, 1], m)
        new = new[new]
        if np.array_equal(new, lab):
            return lab
        lab = new


def submesh(V, F, vmask):
    keep = vmask[F].all(1)
    F = F[keep]
    used = np.unique(F)
    remap = np.full(len(V), -1)
    remap[used] = np.arange(len(used))
    return V[used], remap[F]


def rod(a, b, r0, r1, n=22, m=18):
    """Tapered long bone with knobbly ends, for bones the free scans do not include."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    ax = b - a
    w = ax / np.linalg.norm(ax)
    u = np.cross(w, Z if abs(w[2]) < 0.9 else X)
    u /= np.linalg.norm(u)
    q = np.cross(w, u)
    V = []
    for i in range(m + 1):
        t = i / m
        r = (r0 + (r1 - r0) * t) * (1 + 0.45 * np.exp(-(t / 0.07) ** 2) + 0.45 * np.exp(-((1 - t) / 0.07) ** 2))
        for j in range(n):
            th = 2 * np.pi * j / n
            V.append(a + ax * t + r * (np.cos(th) * u + np.sin(th) * q))
    V += [a - w * r0 * 0.6, b + w * r1 * 0.6]
    F = []
    for i in range(m):
        for j in range(n):
            p, pn = i * n + j, i * n + (j + 1) % n
            F += [[p, p + n, pn], [pn, p + n, pn + n]]
    c0, c1 = len(V) - 2, len(V) - 1
    for j in range(n):
        F += [[c0, (j + 1) % n, j], [c1, m * n + j, m * n + (j + 1) % n]]
    return np.array(V), np.array(F)


def blob(c, radii, n=28, m=18):
    """Smooth ellipsoid for simple organ outlines."""
    V = [v(c[0], c[1], c[2] - radii[2])]
    for i in range(1, m):
        ph = np.pi * i / m
        for j in range(n):
            th = 2 * np.pi * j / n
            V.append(c + radii * v(np.sin(ph) * np.cos(th), np.sin(ph) * np.sin(th), -np.cos(ph)))
    V.append(v(c[0], c[1], c[2] + radii[2]))
    F = [[0, 1 + (j + 1) % n, 1 + j] for j in range(n)]
    for i in range(m - 2):
        for j in range(n):
            p, pn = 1 + i * n + j, 1 + i * n + (j + 1) % n
            F += [[p, pn, p + n], [pn, pn + n, p + n]]
    top = len(V) - 1
    F += [[top, 1 + (m - 2) * n + j, 1 + (m - 2) * n + (j + 1) % n] for j in range(n)]
    return np.array(V), np.array(F)


def smooth_path(pts, n=40):
    """Even samples along a Catmull-Rom curve through pts (same curve type the browser draws)."""
    P = [np.asarray(p, float) for p in pts]
    P = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, 12, endpoint=False):
            out.append(0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-2])
    out = np.array(out)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))])
    u = np.linspace(0, s[-1], n)
    return np.stack([np.interp(u, s, out[:, k]) for k in range(3)], 1)


def belly(pts, w, th, face, shape="spindle", n=16, m=40, tendon=0.14):
    """A muscle: a flat oval tube swept along pts.

    w, th: widest width and thickness in mm. face: the direction the flat side looks (e.g. away
    from the bone). shape "spindle" tapers to tendons at both ends; "fan" is widest at the origin
    (temporalis, pectoralis); "strap" stays wide (rectus abdominis, sartorius).
    """
    C = smooth_path(pts, m)
    T = np.gradient(C, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    face = np.asarray(face, float)
    V = []
    for i, (c, t) in enumerate(zip(C, T)):
        u = i / (m - 1)
        prof = {"spindle": np.sin(np.pi * u) ** 0.8, "fan": (1 - u) ** 0.6 * min(1, u * 8), "strap": min(1, u * 6, (1 - u) * 6)}[shape]
        s = tendon + (1 - tendon) * prof
        nr = face - t * (face @ t)
        nr /= np.linalg.norm(nr) + 1e-9
        b = np.cross(t, nr)
        for j in range(n):
            a = 2 * np.pi * j / n
            V.append(c + b * np.cos(a) * w * s / 2 + nr * np.sin(a) * th * s / 2)
    V += [C[0], C[-1]]
    F = []
    for i in range(m - 1):
        for j in range(n):
            p, pn = i * n + j, i * n + (j + 1) % n
            F += [[p, pn, p + n], [pn, pn + n, p + n]]
    c0, c1 = len(V) - 2, len(V) - 1
    F += [[c0, (j + 1) % n, j] for j in range(n)] + [[c1, (m - 1) * n + j, (m - 1) * n + (j + 1) % n] for j in range(n)]
    return np.array(V), np.array(F)


def shell(V, F, centre, d):
    """The same surface pushed d mm outwards from centre (scalp, hair)."""
    D = V - centre
    return V + D / np.linalg.norm(D, axis=1, keepdims=True) * d, F


# ----------------------------------------------------------------------------- landmark tools
def ext(P, d, frac=0.03, k_min=5):
    """Mean of the points furthest along direction d (an extreme landmark)."""
    d = np.asarray(d, float)
    s = P @ (d / np.linalg.norm(d))
    k = min(len(P), max(k_min, int(len(P) * frac)))
    return P[np.argpartition(-s, k - 1)[:k]].mean(0)


def band(P, z0, z1):
    lo, hi = min(z0, z1), max(z0, z1)
    return P[(P[:, 2] >= lo) & (P[:, 2] <= hi)]


def slab(P, z, need=14):
    for tol in (2, 3, 4, 6, 8, 12):
        b = band(P, z - tol, z + tol)
        if len(b) >= need:
            return b
    raise ValueError(f"no bone near z={z:.0f}")


def surface(V, F, step=1.5, seed=0):
    """Vertices plus random points on every triangle (long shaft triangles have few vertices)."""
    A, B, C = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    area = 0.5 * np.linalg.norm(np.cross(B - A, C - A), axis=1)
    n = np.clip((area / step ** 2).astype(int), 0, 400)
    i = np.repeat(np.arange(len(F)), n)
    r1, r2 = np.random.default_rng(seed).random((2, len(i)))
    s = np.sqrt(r1)[:, None]
    return np.concatenate([V, (1 - s) * A[i] + s * (1 - r2[:, None]) * B[i] + s * r2[:, None] * C[i]])


class Shaft:
    """A long bone: centre, radius and surface points at a fraction f from its top."""

    def __init__(self, P):
        self.P, self.top, self.bot = P, P[:, 2].max(), P[:, 2].min()
        self.L = self.top - self.bot

    def z(self, f):
        return self.top - f * self.L

    def c(self, f):
        return slab(self.P, self.z(f)).mean(0)

    def r(self, f):
        b = slab(self.P, self.z(f))
        return float(np.median(np.linalg.norm((b - b.mean(0))[:, :2], axis=1)))

    def at(self, f, d, gap):
        """Point `gap` mm outside the bone surface, in direction d, at level f."""
        b = slab(self.P, self.z(f))
        d = np.asarray(d, float) / np.linalg.norm(d)
        return ext(b, d, 0.1, 3) + d * gap


# ----------------------------------------------------------------------------- region container
class Region:
    def __init__(self, rid):
        self.id, self.meshes, self.curves, self.land, self.checks = rid, [], [], {}, []

    def mesh(self, mid, V, F, kind="bone", drawn=False, opacity=None):
        self.meshes.append(dict(id=mid, V=np.asarray(V, float), F=np.asarray(F, np.int64), kind=kind, drawn=drawn, opacity=opacity))

    def curve(self, cid, pts, r, kind, name=None):
        self.curves.append(dict(id=cid, pts=np.array([np.asarray(p, float) for p in pts]), r=r, kind=kind, name=name))

    def muscle(self, mid, pts, w, th, face, shape="spindle"):
        self.mesh(mid, *belly(pts, w, th, face, shape), kind="muscle", drawn=True, opacity=0.86)

    def mark(self, name, p):
        self.land[name] = np.asarray(p, float)

    def expect(self, cid, landmark, max_mm):
        """Build check: curve `cid` must pass within max_mm of a measured landmark."""
        self.checks.append((cid, landmark, max_mm))


# ----------------------------------------------------------------------------- the hand (real bones)
class Hand:
    """Splits the real hand-bone scan into bones and finger rays (thumb..little)."""

    def __init__(self):
        V, F = weld(side(tris("Hand_bones"), -1))
        lab = components(V, F)
        ids, counts = np.unique(lab, return_counts=True)
        big = [l for l, c in zip(ids, counts) if c >= 40]
        carp_z = tris("Calpal_bones__left_hand_").reshape(-1, 3)[:, 2].min()
        comps = {l: np.where(lab == l)[0] for l in big}
        carp = [l for l in big if V[comps[l], 2].mean() > carp_z - 3]
        rest = [l for l in big if l not in carp]
        self.V, self.F, self.lab, self.comps = V, F, lab, comps
        self.Cv = V[np.concatenate([comps[l] for l in carp])]
        Cc = self.Cv.mean(0)
        self.prox, self.dist = {}, {}
        for l in rest:
            P = V[comps[l]]
            c = P.mean(0)
            u = np.linalg.svd(P - c, full_matrices=False)[2][0]
            t = (P - c) @ u
            a, b = P[t <= np.quantile(t, 0.03)].mean(0), P[t >= np.quantile(t, 0.97)].mean(0)
            self.prox[l], self.dist[l] = (a, b) if np.linalg.norm(a - Cc) < np.linalg.norm(b - Cc) else (b, a)
        dmin = lambda p, Q: np.sqrt(((Q - p) ** 2).sum(1)).min()
        length = lambda l: np.linalg.norm(self.dist[l] - self.prox[l])
        mcs = [l for l in rest if dmin(self.prox[l], self.Cv) < 6 and length(l) > 20]
        used, rays = set(mcs), []
        for mc in mcs:
            chain = [mc]
            while True:
                cand = [l for l in rest if l not in used and length(l) > 8 and np.linalg.norm(self.prox[l] - self.dist[chain[-1]]) < 12]
                if not cand:
                    break
                nxt = min(cand, key=lambda l: np.linalg.norm(self.prox[l] - self.dist[chain[-1]]))
                chain.append(nxt)
                used.add(nxt)
            rays.append(chain)
        rays.sort(key=lambda ch: V[comps[ch[0]], 0].mean())  # lateral (thumb) first on the right hand
        if [len(r) for r in rays] != [3, 4, 4, 4, 4]:
            raise SystemExit(f"hand rays not found: {[len(r) for r in rays]}")
        self.rays, self.carp = rays, carp

    def group(self, labels):
        return submesh(self.V, self.F, np.isin(self.lab, labels))

    def groups(self):
        R = self.rays
        return {"carpals": self.carp, "thumb_metacarpal": [R[0][0]], "metacarpal": [r[0] for r in R[1:]],
                "proximal_phalanx": [r[1] for r in R], "middle_phalanx": [r[2] for r in R[1:]],
                "distal_phalanx": [r[-1] for r in R]}

    def palm(self, l, t, sidek=0.0, gap=2.0):
        """Point just in front of the palmar surface of bone l, at fraction t along it."""
        P = self.V[self.comps[l]]
        a, b = self.prox[l], self.dist[l]
        w = b - a
        tt = ((P - a) @ w) / (w @ w)
        near = P[np.abs(tt - t) < 0.15]
        p = a + w * t
        xw = near[:, 0].max() - near[:, 0].min()
        return v(p[0] + sidek * 0.42 * xw, near[:, 1].min() - gap, p[2])

    def ray_line(self, i, upto=None, sidek=0.0, gap=2.0, ts=(0.25, 0.6, 0.9)):
        chain = self.rays[i][: (upto + 1) if upto is not None else None]
        pts = [self.palm(l, t, sidek, gap) for l in chain for t in ts]
        return pts

    def tip(self, i):
        return self.dist[self.rays[i][-1]]


# ----------------------------------------------------------------------------- regions
def upper_limb():
    R = Region("upper_limb")
    hum_T = side(tris("Humerus"), -1)
    hv, hf = weld(hum_T)
    R.mesh("humerus", hv, hf)
    R.mesh("clavicle", *weld(side(tris("Clavicle"), -1)))
    R.mesh("scapula", *weld(side(tris("Scapula"), -1), 0.9))
    hand = Hand()
    for gid, labels in hand.groups().items():
        R.mesh(gid, *hand.group(labels))
    H = Shaft(surface(hv, hf))
    MED, LAT = X, -X  # right limb: medial is +x
    dist = band(hv, H.bot, H.bot + 0.1 * H.L)
    ME, LE = ext(dist, MED, 0.04), ext(dist, LAT, 0.04)
    elbow = (ME + LE) / 2
    Cv = hand.Cv
    Cc = Cv.mean(0)
    # radius and ulna are missing from the free scans: draw them between the real elbow and real carpus
    ra, rb = LE + v(8, -6, -14), ext(Cv, 0.4 * LAT + 0.9 * UP) + v(0, 0, 12)
    ua, ub = ME + v(-8, 10, -10), ext(Cv, 0.5 * MED + 0.85 * UP) + v(0, 3, 14)
    R.mesh("radius", *rod(ra, rb, 7, 12), drawn=True)
    R.mesh("ulna", *rod(ua, ub, 11, 7), drawn=True)
    rax = lambda t: ra + (rb - ra) * t
    uax = lambda t: ua + (ub - ua) * t
    mid = lambda t, gap=13: (rax(t) + uax(t)) / 2 + ANT * gap
    ret_y = ext(Cv, ANT, 0.03)[1]
    tunnel = v(Cc[0], ret_y + 5, Cc[2] - 2)
    guyon = ext(Cv, 0.55 * MED + 0.85 * ANT) + v(-2, -5, 0)
    snuff = ext(Cv, 0.75 * LAT + 0.5 * POST + 0.3 * UP) + v(-4, 4, 0)
    A = H.at(0.17, MED + 0.4 * ANT, 14)
    for k, p in dict(medial_epicondyle=ME, lateral_epicondyle=LE, carpal_tunnel=tunnel, guyon_canal=guyon,
                     spiral_groove=H.c(0.5), surgical_neck=H.c(0.17), axilla=A, snuffbox=snuff).items():
        R.mark(k, p)
    # median nerve: axilla -> medial arm -> cubital fossa -> forearm -> carpal tunnel -> lateral 3.5 digits
    median = [A + UP * 25, A, H.at(0.35, MED + ANT, 10), H.at(0.6, MED + ANT, 12), H.at(0.85, 0.6 * MED + ANT, 16),
              elbow + v(4, -24, 4), mid(0.12, 16), mid(0.35, 14), mid(0.65, 13), mid(0.9, 10), tunnel, tunnel - UP * 14]
    R.curve("median_nerve", median, 2.6, "nerve")
    for i, sk in [(0, -1), (0, 1), (1, -1), (1, 1), (2, -1), (2, 1), (3, -1)]:
        R.curve("median_nerve", [tunnel - UP * 14] + hand.ray_line(i, sidek=sk, gap=3) + [hand.tip(i) + ANT * 3], 0.9, "nerve")
    R.expect("median_nerve", "carpal_tunnel", 6)
    # ulnar nerve: behind the medial epicondyle, then Guyon's canal, medial 1.5 digits
    ulnar = [A + v(6, 4, 25), A + v(6, 6, 0), H.at(0.35, MED + 0.2 * POST, 14), H.at(0.65, MED + 0.6 * POST, 10),
             ME + v(0, 12, 10), ME + v(-2, 10, -14), uax(0.25) + v(4, -12, 0), uax(0.6) + v(4, -13, 0), uax(0.9) + v(0, -12, 0),
             guyon, guyon - UP * 14]
    R.curve("ulnar_nerve", ulnar, 2.2, "nerve")
    for i, sk in [(3, 1), (4, -1), (4, 1)]:
        R.curve("ulnar_nerve", [guyon - UP * 14] + hand.ray_line(i, sidek=sk, gap=3) + [hand.tip(i) + ANT * 3], 0.9, "nerve")
    R.expect("ulnar_nerve", "medial_epicondyle", 16)
    R.expect("ulnar_nerve", "guyon_canal", 4)
    # radial nerve: spiral groove behind the shaft, in front of the lateral epicondyle, superficial branch to snuffbox
    spiral = [H.at(f, np.cos(th) * POST + np.sin(th) * LAT, 5) for f, th in zip(np.linspace(0.33, 0.66, 7), np.linspace(-0.6, 1.7, 7))]
    radial = [A + v(0, 8, 25), A + v(0, 10, 0), H.at(0.27, MED + POST, 10)] + spiral + [
        H.at(0.8, LAT + 0.4 * ANT, 10), LE + v(-2, -14, 14), rax(0.25) + v(-8, -9, 0), rax(0.6) + v(-10, -4, 0),
        rax(0.92) + v(-10, 4, 0), snuff, hand.palm(hand.rays[0][0], 0.6) + POST * 16]
    R.curve("radial_nerve", radial, 2.4, "nerve")
    R.expect("radial_nerve", "spiral_groove", 22)
    R.expect("radial_nerve", "snuffbox", 3)
    # axillary nerve: round the surgical neck from behind
    c0 = H.c(0.17)
    r0 = H.r(0.17) + 6
    ring = [c0 + r0 * (np.cos(t) * MED + np.sin(t) * POST) for t in np.linspace(0.2, 3.6, 12)]
    R.curve("axillary_nerve", [A, A + POST * 8] + ring, 1.8, "nerve")
    R.expect("axillary_nerve", "surgical_neck", 22)
    R.curve("musculocutaneous_nerve", [A + v(-2, -4, 22), A + v(-8, -14, -10), H.at(0.45, ANT, 20), H.at(0.8, ANT + 0.4 * LAT, 16),
                                       elbow + v(-16, -20, 0), rax(0.4) + v(-6, -12, 0), rax(0.9) + v(-6, -10, 0)], 1.8, "nerve")
    # brachial artery -> radial + ulnar arteries -> palmar arches
    split = elbow + v(-2, -22, -26)
    R.curve("brachial_artery", [A + v(4, -6, 28), A + v(0, -4, 0), H.at(0.35, MED + ANT, 14), H.at(0.65, MED + ANT, 15),
                                H.at(0.85, 0.4 * MED + ANT, 19), elbow + v(-3, -25, 4), split], 3.2, "artery")
    R.curve("radial_artery", [split, rax(0.3) + v(4, -12, 0), rax(0.7) + v(3, -12, 0), rax(0.95) + v(3, -11, 0), snuff + v(2, 0, -4),
                              hand.palm(hand.rays[1][0], 0.15, gap=6) + POST * 6], 2.3, "artery")
    R.curve("ulnar_artery", [split, uax(0.3) + v(-2, -14, 0), uax(0.6) + v(-1, -14, 0), uax(0.9) + v(-3, -13, 0), guyon + v(-5, 0, 0)], 2.3, "artery")
    R.curve("superficial_palmar_arch", [guyon + v(-5, 0, 0)] + [hand.palm(hand.rays[i][0], 0.55, gap=7) for i in (4, 3, 2, 1)] +
            [hand.palm(hand.rays[0][0], 0.8, gap=7)], 1.6, "artery")
    # flexor tendons: forearm -> deep to the retinaculum -> along each finger's palmar surface
    for i in range(1, 5):
        dx = (i - 2.5) * 6
        FDS = [mid(0.4, 11) + X * dx, mid(0.8, 9) + X * dx, tunnel + v(dx, 3, 0)] + hand.ray_line(i, upto=2, gap=1.2)
        FDP = [mid(0.45, 7) + X * dx, mid(0.85, 5) + X * dx, tunnel + v(dx, 7, -2)] + hand.ray_line(i, gap=0.6) + [hand.palm(hand.rays[i][-1], 0.2, gap=0.6)]
        R.curve("fds", FDS[:-2], 1.5, "tendon")
        R.curve("fdp", FDP, 1.3, "tendon")
    R.curve("fpl", [mid(0.5, 6) + X * -8, mid(0.88, 5) + X * -12, tunnel + v(-10, 6, 0)] + hand.ray_line(0, gap=0.8), 1.4, "tendon")
    R.curve("flexor_retinaculum", [ext(Cv, 0.8 * LAT + 0.6 * ANT) + ANT * 2, v(Cc[0], ret_y - 1.5, Cc[2] - 2), ext(Cv, 0.8 * MED + 0.6 * ANT) + ANT * 2], 2.4, "ligament")
    return R


def thorax():
    R = Region("thorax")
    S_T, V_T, RC = tris("Sternum"), tris("Thoracic_vertebrae"), tris("Rib_cage")
    sv, sf = weld(S_T)
    tv, tf = weld(V_T, 1.6)
    occ = {tuple(k) for k in np.floor(np.concatenate([S_T, V_T]).reshape(-1, 3) / 1.6).astype(int)}
    RCk = np.floor(RC / 1.6).astype(int)
    own = np.array([not all(tuple(k) in occ for k in tri) for tri in RCk])  # drop the sternum + vertebrae copies
    R.mesh("ribs", *weld(RC[own], 2.6))
    R.mesh("sternum", sv, sf)
    R.mesh("thoracic_vertebrae", tv, tf)
    top, bot = sv[:, 2].max(), sv[:, 2].min()
    sa = top - 0.3 * (top - bot)  # sternal angle
    body = tv[np.abs(tv[:, 0]) < 14]
    yS = lambda z: ext(slab(sv, z), POST, 0.1)[1]
    yV = lambda z: ext(band(body, z - 9, z + 9), ANT, 0.05)[1]  # +-9 mm spans the disc gaps
    inlet, dia = top + 8, bot - 6
    R.mark("sternal_angle", v(0, yS(sa), sa))
    R.mark("t12", v(0, yV(tv[:, 2].min() + 20), tv[:, 2].min() + 20))
    # trachea + bronchi (bifurcation at the sternal angle), oesophagus behind it
    yt = lambda z: yV(z) - 20
    R.curve("trachea", [v(0, yt(inlet + 30), inlet + 30), v(0, yt(sa + 40), sa + 40), v(0, yt(sa), sa)], 8.5, "airway")
    R.curve("trachea", [v(0, yt(sa), sa), v(-22, yt(sa) + 2, sa - 16), v(-48, yt(sa) + 4, sa - 38)], 6, "airway")
    R.curve("trachea", [v(0, yt(sa), sa), v(28, yt(sa) + 3, sa - 12), v(62, yt(sa) + 6, sa - 32)], 5.5, "airway")
    R.curve("oesophagus", [v(0, yV(inlet) - 6, inlet + 30), v(2, yV(sa) - 6, sa), v(12, yV(dia + 40) - 9, dia + 40), v(26, yV(dia + 10) - 24, dia - 10)], 6, "gut")
    # aorta: ascending behind the sternum, arch at the sternal angle, descending left of the bodies
    zl = tv[:, 2].min() + 15
    asc = [v(-4, yS(sa - 70) + 34, sa - 70), v(-14, yS(sa - 38) + 30, sa - 38), v(-10, yS(sa - 5) + 30, sa - 2)]
    arch = [v(4, (yS(sa) + yV(sa)) / 2, sa + 16), v(20, yV(sa) - 16, sa + 4)]
    R.mark("aortic_arch", arch[1])
    desc = [v(22, yV(z) - 10, z) for z in np.linspace(sa - 30, zl, 6)]
    R.curve("aorta", asc + arch + desc, 12, "artery")
    R.curve("brachiocephalic_trunk", [v(-4, yS(sa) + 30, sa + 14), v(-22, yS(top) + 26, inlet + 6), v(-32, yS(top) + 24, inlet + 26)], 5.5, "artery")
    R.curve("left_common_carotid", [v(6, yS(sa) + 34, sa + 17), v(14, yS(top) + 32, inlet + 10), v(18, yS(top) + 30, inlet + 34)], 4, "artery")
    R.curve("left_subclavian", [v(14, yV(sa) - 22, sa + 13), v(26, yV(inlet) - 16, inlet + 6), v(44, yV(inlet) - 14, inlet + 20), v(70, yV(inlet) - 20, inlet + 10)], 4.5, "artery")
    R.curve("svc", [v(-36, yS(top) + 30, inlet - 4), v(-32, yS(sa) + 32, sa - 10), v(-30, yS(sa - 45) + 34, sa - 46)], 9, "vein")
    R.curve("pulmonary_trunk", [v(6, yS(sa - 72) + 22, sa - 72), v(10, yS(sa - 40) + 30, sa - 40), v(14, yS(sa - 25) + 42, sa - 26)], 10, "artery")
    # nerves
    R.curve("phrenic_nerve", [v(-40, yS(top) + 36, inlet + 30), v(-46, yS(sa) + 40, sa - 10), v(-54, yS(sa - 60) + 46, sa - 60), v(-58, yS(bot) + 50, dia)], 1.6, "nerve")
    R.curve("phrenic_nerve", [v(36, yS(top) + 36, inlet + 30), v(54, yS(sa) + 40, sa - 15), v(78, yS(sa - 70) + 50, sa - 70), v(82, yS(bot) + 54, dia)], 1.6, "nerve")
    R.curve("vagus_nerve", [v(-22, yV(inlet) - 22, inlet + 30), v(-18, yV(sa) - 14, sa), v(-14, yV(sa - 40) - 4, sa - 40), v(-6, yV(dia + 20) - 4, dia)], 1.6, "nerve")
    R.curve("vagus_nerve", [v(18, yV(inlet) - 26, inlet + 30), v(30, (yS(sa) + yV(sa)) / 2, sa + 14), v(16, yV(sa - 40) - 4, sa - 40), v(12, yV(dia + 20) - 8, dia)], 1.6, "nerve")
    R.curve("recurrent_laryngeal_nerve", [v(28, (yS(sa) + yV(sa)) / 2 + 2, sa + 10), v(22, yV(sa) - 14, sa - 12), v(10, yV(sa) - 12, sa - 4), v(6, yV(inlet) - 12, inlet + 30)], 1.2, "nerve")
    R.expect("recurrent_laryngeal_nerve", "aortic_arch", 14)
    R.expect("aorta", "t12", 30)
    # intercostal bundle fitted to the costal groove of the REAL right 5th rib (vein, artery, nerve from top)
    rib = side(tris("Fifth_rib"), -1).reshape(-1, 3)
    cy = rib[:, 1].mean()
    th = np.arctan2(rib[:, 1] - cy, -rib[:, 0])
    groove = []
    for lo in np.linspace(th.min(), th.max(), 34)[:-1]:
        P = rib[(th >= lo) & (th < lo + (th.max() - th.min()) / 33)]
        if len(P) < 8:
            continue
        g = P[np.argsort(P[:, 2])[:5]].mean(0)
        inward = v(-g[0], cy - g[1], 0)
        groove.append((lo, g + inward / (np.linalg.norm(inward) + 1e-9) * 3))
    groove = [g for _, g in sorted(groove, key=lambda t: -t[0])]
    R.mark("costal_groove", groove[len(groove) // 3])
    for cid, dz in (("intercostal_vein", 2.2), ("intercostal_artery", 0.6), ("intercostal_nerve", -1.0)):
        R.curve(cid, [g + UP * dz for g in groove], 0.8, "vein" if "vein" in cid else "artery" if "artery" in cid else "nerve")
    R.expect("intercostal_nerve", "costal_groove", 4)
    R.mesh("heart", *blob(v(22, yS(sa - 80) + 50, sa - 82), v(58, 40, 52)), kind="organ", opacity=0.3)
    return R


def hip_marks(HB, femur, sgn):
    MED = -sgn * X
    lo, hi = HB[:, 2].min(), HB[:, 2].max()
    asis = ext(band(HB, lo + 0.62 * (hi - lo), hi), ANT, 0.01)
    sym = ext(HB, MED, 0.02)
    head = ext(band(femur, femur[:, 2].max() - 50, femur[:, 2].max()), MED, 0.15)
    notch = ext(band(HB, head[2] + 5, head[2] + 45), POST, 0.02) + MED * 10
    return dict(asis=asis, sym=sym, pub_tub=sym + v(sgn * 22, -4, 10), ischial=ext(HB, -Z, 0.02), head=head, notch=notch,
                mid_inguinal=(asis + sym) / 2 + ANT * 8)


def lower_limb():
    R = Region("lower_limb")
    MED, LAT = X, -X
    hb_v, hb_f = weld(side(tris("Hip_bone"), -1))
    fv, ff = weld(side(tris("Femur"), -1))
    tv, tf = weld(side(tris("Tibia"), -1))
    bv, bf = weld(side(tris("Fibula"), -1))
    footv, footf = weld(side(tris("Foot_bones"), -1), 0.9)
    for mid_, V, F in [("hip_bone", hb_v, hb_f), ("femur", fv, ff), ("tibia", tv, tf), ("fibula", bv, bf), ("foot_bones", footv, footf)]:
        R.mesh(mid_, V, F)
    R.mesh("patella", *weld(side(tris("Patella"), -1)))
    R.mesh("sacrum", *weld(tris("FJ6484_Sacrum"), 0.9))
    h = hip_marks(hb_v, fv, -1)
    F_, T_, B_ = Shaft(surface(fv, ff)), Shaft(surface(tv, tf)), Shaft(surface(bv, bf))
    kneeb = band(fv, F_.bot, F_.bot + 0.12 * F_.L)
    med_cond, lat_cond, knee_post = ext(kneeb, MED), ext(kneeb, LAT), ext(kneeb, POST)
    med_mall = ext(band(tv, T_.bot, T_.bot + 0.06 * T_.L), MED, 0.08)
    lat_mall = ext(bv, -Z, 0.04)
    fib_head, fib_neck, fr = ext(bv, Z, 0.04), B_.c(0.08), B_.r(0.08)
    ankle_front = (med_mall + lat_mall) / 2 + ANT * 22 + UP * 12
    # dorsum of the foot between the 1st and 2nd rays, measured on the real foot bones
    xm, xl = footv[:, 0].max(), footv[:, 0].min()
    xr = xm - 0.3 * (xm - xl)
    strip = footv[np.abs(footv[:, 0] - xr) < 7]
    dorsum = []
    for y in np.arange(ankle_front[1] + 10, strip[:, 1].min() + 15, -8):
        P = strip[np.abs(strip[:, 1] - y) < 4]
        if len(P):
            dorsum.append(v(xr, y, P[:, 2].max() + 4))
    for k, p in dict(asis=h["asis"], pubic_symphysis=h["sym"], greater_sciatic_notch=h["notch"], mid_inguinal_point=h["mid_inguinal"],
                     fibular_neck=fib_neck, medial_malleolus=med_mall, popliteal_fossa=knee_post).items():
        R.mark(k, p)
    mi = h["mid_inguinal"]
    R.curve("inguinal_ligament", [h["asis"], (h["asis"] + h["pub_tub"]) / 2 + ANT * 4 - UP * 6, h["pub_tub"]], 2, "ligament")
    R.curve("femoral_nerve", [mi + v(-14, 2, 45), mi + v(-13, -4, 0), F_.at(0.1, ANT, 18) + X * -6, F_.at(0.22, ANT, 22)], 3, "nerve")
    R.curve("saphenous_nerve", [F_.at(0.2, ANT + 0.5 * MED, 16), F_.at(0.5, MED + 0.3 * ANT, 14), F_.at(0.78, MED, 14), med_cond + v(10, 6, 0),
                                T_.at(0.4, MED, 9), T_.at(0.8, MED + 0.3 * ANT, 8), med_mall + v(3, -14, 10)], 1.2, "nerve")
    hiatus = F_.at(0.64, MED + 0.3 * POST, 10)
    R.curve("femoral_artery", [mi + v(0, -6, 45), mi + v(0, -10, 0), F_.at(0.15, ANT + 0.4 * MED, 16), F_.at(0.4, MED + ANT, 12), hiatus], 4, "artery")
    R.curve("femoral_vein", [mi + v(11, -5, 45), mi + v(11, -8, 0), F_.at(0.15, ANT + 0.8 * MED, 16), F_.at(0.4, MED + 0.6 * ANT, 14), hiatus + v(4, 4, 0)], 4.5, "vein")
    R.curve("popliteal_artery", [hiatus, knee_post + v(0, 14, 30), knee_post + v(0, 10, -18), T_.at(0.1, POST, 10)], 3.5, "artery")
    bif = T_.at(0.1, POST, 10)
    between = lambda f: (T_.c(f) + B_.c(f)) / 2
    R.curve("anterior_tibial_artery", [bif, between(0.12) + POST * 2, between(0.18) + ANT * 14, between(0.5) + ANT * 18, between(0.85) + ANT * 16, ankle_front], 2.2, "artery")
    R.curve("dorsalis_pedis_artery", [ankle_front] + dorsum[: max(2, int(len(dorsum) * 0.6))], 1.8, "artery")
    R.curve("posterior_tibial_artery", [bif, T_.at(0.3, POST, 12), T_.at(0.7, POST + 0.4 * MED, 12), med_mall + v(-2, 16, 8), med_mall + v(-8, 14, -16)], 2.2, "artery")
    R.curve("great_saphenous_vein", [med_mall + v(2, -13, 4), T_.at(0.6, MED, 12), T_.at(0.15, MED + 0.3 * POST, 14), med_cond + v(10, 14, 0),
                                     F_.at(0.6, MED, 20), F_.at(0.25, MED + 0.4 * ANT, 20), h["pub_tub"] + v(-30, -8, -36), mi + v(11, -9, -22)], 2.6, "vein")
    split = F_.at(0.78, POST, 22)
    R.curve("sciatic_nerve", [h["notch"] + v(22, -10, 22), h["notch"] + v(4, 4, -6), (F_.c(0.04) + h["ischial"]) / 2 + POST * 20,
                              F_.at(0.25, POST, 18), F_.at(0.55, POST, 20), split], 4, "nerve")
    R.expect("sciatic_nerve", "greater_sciatic_notch", 12)
    R.curve("tibial_nerve", [split, knee_post + v(2, 26, 0), T_.at(0.15, POST, 16), T_.at(0.55, POST + 0.2 * MED, 16), med_mall + v(-4, 18, 10), med_mall + v(-8, 16, -14)], 2.6, "nerve")
    neck_lat = fib_neck + LAT * (fr + 5)
    R.curve("common_peroneal_nerve", [split, lat_cond + v(-10, 22, 0), fib_head + v(-6, 12, -6), neck_lat, fib_neck + v(-4, -(fr + 5), -6)], 2.2, "nerve")
    R.expect("common_peroneal_nerve", "fibular_neck", 12)
    R.curve("deep_peroneal_nerve", [fib_neck + v(-4, -(fr + 5), -6), between(0.25) + ANT * 18, between(0.7) + ANT * 18, ankle_front + LAT * 4] + dorsum + [dorsum[-1] + ANT * 8], 1.4, "nerve")
    R.curve("superficial_peroneal_nerve", [fib_neck + v(-4, -(fr + 5), -6), B_.at(0.4, LAT + 0.4 * ANT, 8), B_.at(0.8, LAT + ANT, 10), lat_mall + v(4, -18, 14),
                                           v(xl + 0.35 * (xm - xl), dorsum[len(dorsum) // 2][1], dorsum[len(dorsum) // 2][2])], 1.2, "nerve")
    return R


def abdomen_pelvis():
    R = Region("abdomen_pelvis")
    lv, lf = weld(tris("Lumbar_vertebrae"), 0.9)
    pv, pf = weld(tris("Pelvis"), 0.9)
    R.mesh("lumbar_vertebrae", lv, lf)
    R.mesh("pelvis", pv, pf)
    HB, FE, SC = tris("Hip_bone"), tris("Femur"), tris("FJ6484_Sacrum").reshape(-1, 3)
    body = lv[np.abs(lv[:, 0]) < 14]
    yb = lambda z: ext(band(body, min(max(z, body[:, 2].min() + 10), body[:, 2].max() - 10) - 10, min(max(z, body[:, 2].min() + 10), body[:, 2].max() - 10) + 10), ANT, 0.05)[1]  # +-10 mm spans the disc gaps
    ys = lambda z: ext(band(SC, z - 8, z + 8), ANT, 0.05)[1]
    zt, zb = lv[:, 2].max(), lv[:, 2].min()
    L = lambda n: zt - (n - 0.5) * (zt - zb) / 5
    zsi = SC[:, 2].max() - 25
    R.mark("l4", v(0, yb(L(4)), L(4)))
    bif = v(4, yb(L(4)) - 13, L(4) - 8)
    R.curve("abdominal_aorta", [v(10, yb(z) - 13, z) for z in np.linspace(zt + 12, L(4), 6)] + [bif], 9, "artery")
    R.expect("abdominal_aorta", "l4", 22)
    R.curve("ivc", [v(-24, yb(z) - 14, z) for z in np.linspace(L(5) + 4, zt + 20, 6)], 10, "vein")
    for sgn, tag in ((-1, "right"), (1, "left")):
        h = hip_marks(side(HB, sgn).reshape(-1, 3), side(FE, sgn).reshape(-1, 3), sgn)
        si = v(sgn * 46, ys(zsi) - 6, zsi)
        R.mark(f"pelvic_brim_{tag}", si)
        R.mark(f"greater_sciatic_notch_{tag}", h["notch"])
        mi = h["mid_inguinal"]
        R.curve("common_iliac_artery", [bif, (bif + si) / 2 + ANT * 2, si], 6, "artery")
        R.curve("external_iliac_artery", [si, (si + mi) / 2 + v(sgn * 8, -6, 10), mi + UP * 14, mi - UP * 25], 4.8, "artery")
        R.curve("internal_iliac_artery", [si, v(sgn * 44, ys(zsi - 30) - 14, zsi - 30), v(sgn * 40, ys(zsi - 50) - 16, zsi - 52)], 4, "artery")
        R.curve("common_iliac_vein", [v(sgn * 48, ys(zsi) - 2, zsi - 4), v(sgn * 26, yb(L(5)) - 4, L(5) - 6), v(-22, yb(L(5)) - 13, L(5) + 4)], 6, "vein")
        kz = L(1) - 6 + (6 if sgn > 0 else -10)
        kc = v(sgn * 58, yb(L(1)) + 30, kz)
        R.mesh("kidney", *blob(kc, v(28, 22, 55)), kind="organ", opacity=0.45)
        R.curve("ureter", [kc + v(-sgn * 20, -6, -14), v(sgn * 42, yb(L(3)) + 6, L(3)), v(sgn * 40, yb(L(5)) - 2, L(5)), si + v(0, -8, -4),
                           v(sgn * 46, ys(zsi - 40) - 12, zsi - 44), v(sgn * 18, h["sym"][1] + 40, h["sym"][2] + 18)], 2, "urinary")
        R.expect("ureter", f"pelvic_brim_{tag}", 12)
        R.curve("sciatic_nerve", [v(sgn * 28, ys(zsi - 40) - 6, zsi - 40), h["notch"] + v(-sgn * 20, -10, 20), h["notch"] + v(-sgn * 4, 4, -6), h["notch"] + v(0, 10, -40)], 3.6, "nerve")
        R.expect("sciatic_nerve", f"greater_sciatic_notch_{tag}", 12)
        R.curve("femoral_nerve", [v(sgn * 38, yb(L(2)) + 8, L(2)), v(sgn * 50, yb(L(4)) + 6, L(4)), v(sgn * 62, ys(zsi) - 4, zsi - 8), mi + v(sgn * 13, 2, 10), mi + v(sgn * 13, -2, -35)], 2.4, "nerve")
        R.curve("inguinal_ligament", [h["asis"], (h["asis"] + h["pub_tub"]) / 2 + ANT * 4 - UP * 6, h["pub_tub"]], 2, "ligament")
        sym = h["sym"]
    R.mesh("bladder", *blob(v(0, sym[1] + 38, sym[2] + 22), v(32, 26, 24)), kind="organ", opacity=0.45)
    return R


TOOTH = ["central_incisor", "lateral_incisor", "canine", "first_premolar", "second_premolar", "first_molar", "second_molar"]


def head_neck():
    """Skull bone by bone, every tooth, cervical spine; neck vessels, cranial nerves and muscles fitted to them."""
    R = Region("head_neck")
    MED, LAT = X, -X  # right side (x < 0): medial is +x
    skull = {}
    for mid_, f, cell in [("frontal_bone", "FJ6310_Frontal_bone", 1.0), ("parietal_bone", "FJ6385_FJ6472_Parietal_bone", 1.3),
                          ("occipital_bone", "FJ6411_Occipital_bone", 1.0), ("temporal_bone", "FJ6478_FJ6391_Temporal_bone", 0.8),
                          ("sphenoid_bone", "FJ6485_Sphenoid_bone", 0.8), ("zygomatic_bone", "FJ6483_FJ6397_Zygomatic_bone", 0.6),
                          ("maxilla", "FJ6380_FJ6468_Maxilla", 0.8), ("nasal_bone", "Nasal_bone", 0.3), ("mandible", "FJ6399_Mandible", 1.0)]:
        skull[mid_] = weld(tris(f), cell)
        R.mesh(mid_, *skull[mid_])
    # every tooth on its own, named by its place in the arch (front to back)
    tv, tf = weld(tris("Tooth"), 0.05)  # fine weld first, so touching teeth stay apart
    lab = components(tv, tf)
    ids, cnt = np.unique(lab, return_counts=True)
    teeth = [l for l, c in zip(ids, cnt) if c >= 30]
    cz = np.array([tv[lab == l, 2].mean() for l in teeth])
    occl = (cz.min() + cz.max()) / 2
    for upper in (True, False):
        for sgn in (-1, 1):
            arch = [l for l, z in zip(teeth, cz) if (z > occl) == upper and np.sign(tv[lab == l, 0].mean() + 1e-6) == sgn]
            arch.sort(key=lambda l: tv[lab == l, 1].mean())  # most anterior (-y) first
            for k, l in enumerate(arch[: len(TOOTH)]):
                a, b = submesh(tv, tf, lab == l)
                R.mesh(TOOTH[k], *weld(a[b], 0.45), kind="tooth")
    # cervical vertebrae: C1 and C2 named, C3-C7 together
    cv, cf = weld(tris("Cervical_vertebrae"), 0.6)
    clab = components(cv, cf)
    ids, cnt = np.unique(clab, return_counts=True)
    verts = sorted([l for l, c in zip(ids, cnt) if c > 100], key=lambda l: -cv[clab == l, 2].mean())
    if len(verts) != 7:
        raise SystemExit(f"cervical vertebrae: found {len(verts)} not 7")
    R.mesh("atlas", *submesh(cv, cf, clab == verts[0]))
    R.mesh("axis", *submesh(cv, cf, clab == verts[1]))
    R.mesh("cervical_vertebrae", *submesh(cv, cf, np.isin(clab, verts[2:])))
    lev = {f"c{i + 1}": cv[clab == l].mean(0) for i, l in enumerate(verts)}
    zc = lambda n: lev[f"c{n}"][2]
    yV = lambda z: ext(band(cv[np.abs(cv[:, 0]) < 8], z - 6, z + 6), ANT, 0.05)[1]  # front of the bodies
    tfor = {}
    for i, l in enumerate(verts):
        P = cv[clab == l]
        ring = P[(P[:, 0] > -36) & (P[:, 0] < -16) & (P[:, 1] > -95) & (P[:, 1] < -58)]
        tfor[i + 1] = ring.mean(0)  # ring of bone round the transverse foramen -> its centre
    # sternum top and clavicles (attachments of the neck muscles)
    sv, sf = weld(tris("Sternum"))
    R.mesh("sternum", *submesh(sv, sf, sv[:, 2] > 1270))
    clv, clf = weld(tris("Clavicle"))
    R.mesh("clavicle", clv, clf)
    notch = ext(band(sv, sv[:, 2].max() - 8, sv[:, 2].max()), UP, 0.05)
    clR = clv[clv[:, 0] < 0]
    cl_med, cl_lat = ext(clR, MED, 0.03), ext(clR, LAT, 0.03)
    # bone landmarks (right side)
    M, T_, O, Mx, Fr, Zy = (skull[k][0] for k in ("mandible", "temporal_bone", "occipital_bone", "maxilla", "frontal_bone", "zygomatic_bone"))
    MR, TR = M[M[:, 0] < 0], T_[T_[:, 0] < 0]
    mastoid = ext(TR, -Z + 0.5 * POST + 0.3 * LAT, 0.01)
    angle = ext(MR, LAT - Z + 0.6 * POST, 0.01)
    condyle = ext(MR, 0.4 * LAT + Z + POST, 0.01)
    coronoid = ext(MR, 0.4 * LAT + Z + ANT, 0.01)
    chin = ext(M, ANT - 0.3 * Z, 0.01)
    arch = ext(Zy[Zy[:, 0] < 0], LAT, 0.02)
    lb = MR[(MR[:, 1] > angle[1] - 30) & (MR[:, 1] < angle[1] - 20)]
    notch_m = ext(lb, -Z, 0.05)  # lower border where the facial artery crosses (front of masseter)
    fm = O[(O[:, 2] < O[:, 2].min() + 14) & (np.abs(O[:, 0]) < 22)].mean(0)  # foramen magnum
    near = lambda P, x, z0, z1: P[(np.abs(P[:, 0] - x) < 4) & (P[:, 2] > z0) & (P[:, 2] < z1)]
    infra = ext(near(Mx, -26, 1486, 1494), ANT, 0.1, 3)
    mental = ext(near(M, -23, chin[2] - 2, chin[2] + 10), ANT, 0.1, 3)
    roof = np.percentile(Fr[(np.abs(Fr[:, 0] + 30) < 5) & (Fr[:, 1] < -140)][:, 2], 3)
    supra = ext(near(Fr, -25, roof + 1, roof + 9), ANT, 0.1, 3)
    styl = mastoid + v(12, -10, 4)      # stylomastoid foramen: just in front of and medial to the mastoid
    jug = mastoid + v(22, -6, 8)        # jugular foramen: medial to the mastoid, beside the foramen magnum
    temple = ext(band(TR, 1530, 1556)[(band(TR, 1530, 1556)[:, 1] > -125) & (band(TR, 1530, 1556)[:, 1] < -95)], LAT, 0.05)
    # the eye: the point inside the orbit with the most room, measured against the bones round it
    orbit_bones = np.concatenate([Fr, Mx, Zy, skull["sphenoid_bone"][0], skull["nasal_bone"][0]])
    best, room = None, 0
    zo = (roof + np.percentile(Mx[(np.abs(Mx[:, 0] + 30) < 5) & (Mx[:, 1] < -140)][:, 2], 95)) / 2
    for x in np.arange(-38, -24, 2):
        for y in np.arange(-162, -130, 2):
            for z in np.arange(zo - 6, zo + 7, 2):
                d = np.linalg.norm(orbit_bones - v(x, y, z), axis=1).min()
                if d > room:
                    best, room = v(x, y, z), d
    eye_r = min(12, room - 1)
    for sgn in (-1, 1):
        R.mesh("eyeball", *blob(best if sgn < 0 else best * v(-1, 1, 1), v(eye_r, eye_r, eye_r)), kind="organ", drawn=True, opacity=0.9)
    for k, p in dict(mastoid_process=mastoid, angle_of_mandible=angle, foramen_magnum=fm, stylomastoid_foramen=styl,
                     jugular_foramen=jug, facial_notch=notch_m, infraorbital_foramen=infra, mental_foramen=mental,
                     supraorbital_notch=supra, c6_transverse_foramen=tfor[6], c4=v(0, yV(zc(4)), zc(4)), jugular_notch=notch).items():
        R.mark(k, p)
    # brain (cerebellum is a real scan; cerebrum is a simple outline inside the vault)
    R.mesh("cerebellum", *weld(tris("FJ3834_FJ3876_Cerebellum"), 1.2), kind="organ", opacity=0.75)
    P_ = skull["parietal_bone"][0]
    R.mesh("cerebrum", *blob(v(0, (Fr[:, 1].min() + O[:, 1].max()) / 2 + 2, P_[:, 2].max() - 62), v(62, 80, 52)), kind="organ", drawn=True, opacity=0.35)
    # larynx, trachea, pharynx, thyroid (C3-C7 levels measured on the spine)
    zl = lambda z: yV(z) - 26
    R.curve("hyoid_bone", [v(-21, zl(zc(3)) + 26, zc(3) + 4), v(-13, zl(zc(3)) - 10, zc(3)), v(0, zl(zc(3)) - 14, zc(3)),
                           v(13, zl(zc(3)) - 10, zc(3)), v(21, zl(zc(3)) + 26, zc(3) + 4)], 2.6, "bone")
    R.curve("larynx", [v(0, zl(zc(3)) + 2, zc(3) - 6), v(0, zl(zc(5)), zc(5)), v(0, zl(zc(6)), zc(6))], 10, "airway")
    R.curve("thyroid_cartilage", [v(-17, zl(zc(4)) + 12, zc(4) + 6), v(-8, zl(zc(4)) - 8, zc(4) + 2), v(0, zl(zc(4)) - 13, zc(4) + 4),
                                  v(8, zl(zc(4)) - 8, zc(4) + 2), v(17, zl(zc(4)) + 12, zc(4) + 6)], 2.8, "cartilage")
    cri = [v(11 * np.sin(a), zl(zc(6)) + 11 * -np.cos(a), zc(6)) for a in np.linspace(0, 2 * np.pi, 13)]
    R.curve("cricoid_cartilage", cri, 2.2, "cartilage")
    R.curve("trachea", [v(0, zl(zc(6)), zc(6)), v(0, zl(zc(7)) + 2, zc(7)), v(0, notch[1] + 14, notch[2] - 4)], 8, "airway")
    R.curve("pharynx", [v(0, yV(zc(1)) - 12, fm[2] + 4), v(0, yV(zc(2)) - 10, zc(2)), v(0, yV(zc(4)) - 9, zc(4)), v(0, yV(zc(6)) - 8, zc(6))], 9, "gut")
    R.curve("oesophagus", [v(0, yV(zc(6)) - 8, zc(6)), v(2, yV(zc(7)) - 7, zc(7)), v(3, notch[1] + 32, notch[2] - 4)], 6, "gut")
    for sgn in (-1, 1):
        R.mesh("thyroid_gland", *blob(v(sgn * 17, zl(zc(6)) + 2, (zc(5) + zc(7)) / 2), v(8, 9, 18)), kind="organ", drawn=True, opacity=0.8)
    R.mesh("thyroid_gland", *blob(v(0, zl(zc(7)) - 9, zc(7)), v(12, 4, 5)), kind="organ", drawn=True, opacity=0.8)
    R.mesh("parotid_gland", *blob(condyle + v(-10, -6, -22), v(10, 15, 22)), kind="organ", drawn=True, opacity=0.4)
    # arteries: common carotid -> bifurcation at C4 (upper border of thyroid cartilage) -> internal and external
    bif = v(-30, zl(zc(4)) + 14, zc(4) + 4)
    R.mark("carotid_bifurcation", bif)
    R.curve("common_carotid_artery", [cl_med + v(-10, 16, 2), v(-24, zl(zc(7)) + 14, zc(7)), v(-28, zl(zc(5)) + 14, zc(5)), bif], 3.6, "artery")
    R.curve("internal_carotid_artery", [bif, bif + v(0, 6, 22), jug + v(10, -14, -10), jug + v(10, -12, 6)], 2.8, "artery")
    eca_top = condyle + v(-6, -8, -6)
    R.curve("external_carotid_artery", [bif, bif + v(-1, -6, 18), angle + v(10, 4, 14), eca_top], 2.6, "artery")
    R.curve("superficial_temporal_artery", [eca_top, condyle + v(-12, -2, 8), temple + v(-6, 6, 8), temple + v(-6, -10, 36)], 1.4, "artery")
    R.curve("facial_artery", [bif + v(-1, -5, 14), angle + v(14, -14, -6), notch_m + v(4, 4, -6), notch_m + v(-2, -2, 1), notch_m + v(-6, -12, 10),
                              chin + v(-22, 6, 14), infra + v(12, -6, -4), supra + v(14, -4, -12)], 1.5, "artery")
    R.expect("facial_artery", "facial_notch", 4)
    vert = [cl_med + v(-14, 28, 4)] + [tfor[i] for i in (6, 5, 4, 3, 2, 1)] + [tfor[1] + v(-6, 14, 6), fm + v(-10, 6, 4), fm + v(-4, -8, 12)]
    R.curve("vertebral_artery", vert, 1.8, "artery")
    R.expect("vertebral_artery", "c6_transverse_foramen", 2)
    # veins
    R.curve("internal_jugular_vein", [jug, jug + v(-8, -4, -24), v(-38, zl(zc(4)) + 20, zc(4)), v(-34, zl(zc(6)) + 18, zc(6)), cl_med + v(-16, 14, 4)], 4.6, "vein")
    R.expect("internal_jugular_vein", "jugular_foramen", 1)
    # nerves: cranial nerves VII, IX-XII, trigeminal exits, phrenic, brachial plexus
    R.curve("facial_nerve", [styl + v(4, 6, 6), styl, styl + v(-6, -10, -2), condyle + v(-12, -10, -18)], 1.4, "nerve")
    pes = condyle + v(-12, -10, -18)
    for end in (temple + v(-6, -20, 10), arch + v(-2, -30, 14), infra + v(-14, -2, -10), notch_m + v(-6, -4, 4), angle + v(-4, -6, -26)):
        R.curve("facial_nerve", [pes, (pes + end) / 2 + LAT * 5, end], 0.9, "nerve")
    R.expect("facial_nerve", "stylomastoid_foramen", 1)
    R.curve("vagus_nerve", [jug + v(4, 2, -2), v(-31, zl(zc(3)) + 22, zc(3)), v(-30, zl(zc(5)) + 20, zc(5)), v(-27, zl(zc(7)) + 18, zc(7)), cl_med + v(-6, 22, -4)], 1.4, "nerve")
    R.curve("accessory_nerve", [jug + v(2, 4, -4), jug + v(-14, -2, -24), v(-52, yV(zc(3)) + 16, zc(3)), v(-62, yV(zc(5)) + 32, zc(5)), v(-74, yV(zc(7)) + 50, zc(7) - 6)], 1.1, "nerve")
    R.curve("hypoglossal_nerve", [fm + v(-14, -8, 2), jug + v(6, -14, -16), angle + v(14, 8, -2), angle + v(22, -16, -6), v(-14, zl(zc(3)) - 18, zc(3) + 8), chin + v(10, 18, 8)], 1.2, "nerve")
    R.curve("phrenic_nerve", [v(-34, yV(zc(4)) + 10, zc(4)), v(-36, yV(zc(5)) + 6, zc(5)), v(-34, yV(zc(7)) - 6, zc(7)), cl_med + v(-22, 22, -6)], 1.1, "nerve")
    roots = [v(-36, yV(zc(n)) + 14, zc(n)) for n in (5, 6, 7)]
    for r0 in roots:
        R.curve("brachial_plexus", [r0, r0 + v(-18, -2, -10), (cl_med + cl_lat) / 2 + v(6, 30, -4)], 1.6, "nerve")
    for cid, p, d in (("supraorbital_nerve", supra, UP), ("infraorbital_nerve", infra, -UP * 0.6 + LAT * 0.5), ("mental_nerve", mental, -UP * 0.3 + LAT * 0.6)):
        R.curve(cid, [p + POST * 4, p + ANT * 2, p + ANT * 3 + d * 10, p + ANT * 2 + d * 20], 0.8, "nerve")
    R.expect("infraorbital_nerve", "infraorbital_foramen", 1)
    R.expect("mental_nerve", "mental_foramen", 1)
    # muscles, origin -> insertion on the measured landmarks
    for sgn in (-1, 1):
        mir = (lambda p: p) if sgn < 0 else (lambda p: v(-p[0], p[1], p[2]))
        R.muscle("sternocleidomastoid", [mir(mastoid + v(-2, -4, 4)), mir(v(-50, yV(zc(3)) - 18, zc(3))), mir(v(-38, zl(zc(6)) - 2, zc(6))), mir(notch + v(-10, -6, -4))],
                 20, 10, mir(LAT + ANT) if sgn < 0 else v(1, -1, 0))
        R.muscle("sternocleidomastoid", [mir(mastoid + v(-4, -6, -4)), mir(v(-54, yV(zc(4)) - 8, zc(4))), mir(cl_med + v(-22, -6, 6))], 16, 8, mir(LAT + ANT) if sgn < 0 else v(1, -1, 0))
        R.muscle("masseter", [mir(arch + v(8, -10, -8)), mir(v(arch[0] + 10, (arch[1] + angle[1]) / 2, (arch[2] + angle[2]) / 2)), mir(angle + v(-3, -12, 8))],
                 30, 9, mir(LAT) if sgn < 0 else v(1, 0, 0))
        R.muscle("temporalis", [mir(temple + v(-4, -4, 34)), mir(temple + v(-5, -14, 0)), mir(arch + v(18, -12, 2)), mir(coronoid + v(-2, 0, 2))],
                 44, 8, mir(LAT) if sgn < 0 else v(1, 0, 0), shape="fan")
        R.muscle("trapezius", [mir(O[np.argmax(O[:, 1])] + v(-18, 0, -10)), mir(v(-40, 12, zc(3))), mir(v(-80, -6, zc(7) - 4)), mir(cl_lat + v(14, 6, 6))],
                 34, 7, mir(POST + LAT) if sgn < 0 else v(1, 1, 0))
    # scalp and hair: the vault pushed outwards (skin 5 mm, hair from the hairline up)
    vault = [skull[k] for k in ("frontal_bone", "parietal_bone", "occipital_bone")]
    VV = np.concatenate([a[0] for a in vault])
    FF = np.concatenate([a[1] + sum(len(b[0]) for b in vault[:i]) for i, a in enumerate(vault)])
    VV, FF = weld(VV[FF], 3.0)
    ctr = v(0, VV[:, 1].mean(), VV[:, 2].min() + 20)
    R.mesh("scalp", *shell(VV, FF, ctr, 5), kind="skin", drawn=True, opacity=0.25)
    hairline = (VV[:, 2] > supra[2] + 26) | (VV[:, 1] > -60)
    hv, hf = submesh(*shell(VV, FF, ctr, 9), hairline)
    R.mesh("hair", hv, hf, kind="hair", drawn=True, opacity=0.55)
    return R


# ----------------------------------------------------------------------------- output
def load_info():
    s3 = json.loads((DATA / "structures3d.json").read_text(encoding="utf-8"))
    wrist = {s["id"]: s for s in json.loads((DATA / "structures.json").read_text(encoding="utf-8"))["structures"]}
    hand = json.loads((DATA / "hand.json").read_text(encoding="utf-8"))["parts"]
    info = {}
    for k, s in {**hand, **wrist, **s3["structures"]}.items():
        us = s.get("ultrasound")
        info[k] = {kk: s.get(kk) for kk in ("name", "type", "summary", "action", "clinical", "chapter", "origin", "insertion", "innervation") if s.get(kk)}
        if us:
            info[k]["ultrasound"] = us if isinstance(us, str) else us.get("look")
    return s3["regions"], info


def dense(pts, step=2.0):
    out = [pts[0]]
    for a, b in zip(pts[:-1], pts[1:]):
        n = max(1, int(np.linalg.norm(b - a) / step))
        out += [a + (b - a) * (i / n) for i in range(1, n + 1)]
    return np.array(out)


def build_report(R):
    bones = np.concatenate([m["V"] for m in R.meshes if m["kind"] == "bone"])
    ok = True
    for cid, lm, mx in R.checks:
        d = min(np.linalg.norm(dense(c["pts"]) - R.land[lm], axis=1).min() for c in R.curves if c["id"] == cid)
        flag = "ok " if d <= mx else "BAD"
        ok &= d <= mx
        print(f"   {flag} {cid:28s} -> {lm:24s} {d:5.1f} mm (limit {mx})")
    for c in R.curves:
        if c["kind"] in ("ligament",):
            continue
        D = dense(c["pts"], 3.0)
        inside = 0
        for chunk in np.array_split(D, max(1, len(D) // 64)):
            dd = np.sqrt(((chunk[:, None, :] - bones[None, ::3, :]) ** 2).sum(-1)).min(1)
            inside += int((dd < max(0.6, c["r"] * 0.35)).sum())
        c["inside"] = inside / len(D)
    worst = sorted(((c["inside"], c["id"]) for c in R.curves if "inside" in c), reverse=True)[:3]
    print("   most bone contact:", ", ".join(f"{i} {f:.0%}" for f, i in worst))
    return ok


def write(R, regions, info):
    bones = np.concatenate([m["V"] for m in R.meshes if m["kind"] == "bone"])
    lo, hi = bones.min(0), bones.max(0)
    c, s = (lo + hi) / 2, 2.2 / (hi - lo).max()
    T = lambda P: np.stack([(P[:, 0] - c[0]) * s, (P[:, 2] - c[2]) * s, -(P[:, 1] - c[1]) * s], 1)
    allV = np.concatenate([T(m["V"]) for m in R.meshes])
    qmin, qmax = allV.min(0), allV.max(0)
    q = np.round((allV - qmin) / (qmax - qmin) * 65535 - 32768).astype("<i2")
    meshes, idx, vo, io = [], [], 0, 0
    for m in R.meshes:
        nv, ni = len(m["V"]), m["F"].size
        meshes.append({"id": m["id"], "kind": m["kind"], "drawn": m["drawn"], "opacity": m["opacity"], "v": [vo, nv], "i": [io, ni]})
        idx.append(m["F"].reshape(-1))
        vo, io = vo + nv, io + ni
    idx16 = all(m["v"][1] < 65536 for m in meshes)  # 16-bit indices halve the file
    curves = [{"id": cv["id"], "kind": cv["kind"], "r": round(cv["r"] * s, 5), "pts": np.round(T(cv["pts"]), 4).tolist()} for cv in R.curves]
    ids = sorted({m["id"] for m in R.meshes} | {cv["id"] for cv in R.curves})
    missing = [i for i in ids if i not in info]
    if missing:
        raise SystemExit(f"{R.id}: no facts for {missing} (add them to app/data/structures3d.json)")
    head = {"format": "MSR1", "region": R.id, **regions[R.id], "mmPerUnit": round(1 / s, 4), "qmin": qmin.tolist(), "qmax": qmax.tolist(),
            "nverts": int(len(allV)), "nidx": int(io), "idx16": idx16, "meshes": meshes, "curves": curves,
            "landmarks": {k: np.round(T(p[None])[0], 4).tolist() for k, p in R.land.items()},
            "info": {i: info[i] for i in ids}, "credits": CREDITS}
    hb = json.dumps(head, separators=(",", ":")).encode()
    hb += b" " * (-(8 + len(hb)) % 4)
    body = q.tobytes()
    body += b"\0" * (-len(body) % 4)
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{R.id}.bin"
    path.write_bytes(b"MSR1" + struct.pack("<I", len(hb)) + hb + body + np.concatenate(idx).astype("<u2" if idx16 else "<u4").tobytes())
    print(f"   wrote {path.relative_to(ROOT)}  {path.stat().st_size // 1024} KB, {len(allV)} verts, {io // 3} tris, {len(curves)} paths")


def main():
    regions, info = load_info()
    ok = True
    import sys
    builds = (head_neck, upper_limb, thorax, lower_limb, abdomen_pelvis)
    only = sys.argv[1:]  # e.g. python -m tools.build_atlas head_neck
    for build in builds:
        if only and build.__name__ not in only:
            continue
        print(f"== {build.__name__}")
        R = build()
        ok &= build_report(R)
        write(R, regions, info)
    if not ok:
        raise SystemExit("some paths do not fit their landmarks (see BAD above)")


if __name__ == "__main__":
    main()
