"""Finger joint angle math. Pure functions, no web code, easy to test.

MediaPipe gives 21 hand landmarks. For one finger we use 4 points plus the wrist:
  wrist(0) -> MCP -> PIP -> DIP -> TIP
The angle at a joint is measured between the bone before it and the bone after it.
Flexion = 180 - that angle. A straight finger is about 0 degrees of flexion.
"""
import math
from typing import Sequence

# landmark indices (MCP, PIP, DIP, TIP) for each finger
FINGERS = {
    "index": (5, 6, 7, 8),
    "middle": (9, 10, 11, 12),
    "ring": (13, 14, 15, 16),
    "pinky": (17, 18, 19, 20),
}


def joint_flexion(a: Sequence[float], b: Sequence[float], c: Sequence[float]) -> float:
    """Flexion in degrees at point b, between segments b->a and b->c."""
    v1 = [a[i] - b[i] for i in range(3)]
    v2 = [c[i] - b[i] for i in range(3)]
    n1 = math.sqrt(sum(x * x for x in v1))
    n2 = math.sqrt(sum(x * x for x in v2))
    if n1 == 0 or n2 == 0:
        raise ValueError("Two landmarks are at the same point")
    cos = max(-1.0, min(1.0, sum(p * q for p, q in zip(v1, v2)) / (n1 * n2)))
    return 180.0 - math.degrees(math.acos(cos))


def finger_angles(landmarks: Sequence[Sequence[float]], finger: str = "index") -> dict:
    if finger not in FINGERS:
        raise ValueError(f"finger must be one of {sorted(FINGERS)}")
    if len(landmarks) != 21:
        raise ValueError("Need exactly 21 landmarks")
    mcp, pip, dip, tip = FINGERS[finger]
    p = landmarks
    return {
        "mcp": round(joint_flexion(p[0], p[mcp], p[pip]), 1),
        "pip": round(joint_flexion(p[mcp], p[pip], p[dip]), 1),
        "dip": round(joint_flexion(p[pip], p[dip], p[tip]), 1),
    }


def active_structures(angles: dict, rules: list) -> list:
    """Which tendons/muscles are probably working, from joint angles."""
    return [r for r in rules if angles.get(r["joint"], 0) >= r["min_flexion"]]
