"""Print size and bounding box of each STL, to see if they share one body frame."""
import sys
from pathlib import Path

import numpy as np


def read_stl(path):
    b = Path(path).read_bytes()
    n = int.from_bytes(b[80:84], "little")
    if 84 + n * 50 == len(b):
        rec = np.frombuffer(b, dtype=np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]), count=n, offset=84)
        return rec["v"].reshape(-1, 3).astype(np.float64)
    import re
    nums = re.findall(rb"vertex\s+(\S+)\s+(\S+)\s+(\S+)", b)
    return np.array(nums, dtype=np.float64)


if __name__ == "__main__":
    for p in sorted(Path(sys.argv[1]).glob("*.stl")):
        v = read_stl(p)
        lo, hi = v.min(0), v.max(0)
        print(f"{p.stem:28s} tris={len(v)//3:7d}  min=({lo[0]:7.1f},{lo[1]:7.1f},{lo[2]:7.1f})  max=({hi[0]:7.1f},{hi[1]:7.1f},{hi[2]:7.1f})")
