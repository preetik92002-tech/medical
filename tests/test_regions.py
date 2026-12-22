"""Checks the 3D region files built by tools/build_atlas.py."""
import json
import struct
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parent.parent
REGIONS = ["upper_limb", "thorax", "lower_limb", "abdomen_pelvis"]


def load(rid):
    b = (ROOT / "web" / "atlas" / "regions" / f"{rid}.bin").read_bytes()
    assert b[:4] == b"MSR1"
    hl = struct.unpack("<I", b[4:8])[0]
    head = json.loads(b[8:8 + hl])
    off = 8 + hl + head["nverts"] * 6
    off += -off % 4
    idx = np.frombuffer(b, "<u2" if head["idx16"] else "<u4", head["nidx"], off)
    return head, idx


@pytest.mark.parametrize("rid", REGIONS)
def test_region_file_is_whole(rid):
    head, idx = load(rid)
    assert head["meshes"] and head["curves"]
    for m in head["meshes"]:  # every triangle points inside its own mesh
        part = idx[m["i"][0]:m["i"][0] + m["i"][1]]
        assert part.max() < m["v"][1]
    ids = {m["id"] for m in head["meshes"]} | {c["id"] for c in head["curves"]}
    assert ids <= set(head["info"]), "every part needs a card"
    assert "BodyParts3D" in head["credits"]


def test_each_region_has_nerves_and_vessels():
    for rid in REGIONS:
        kinds = {c["kind"] for c in load(rid)[0]["curves"]}
        assert "nerve" in kinds and "artery" in kinds, rid


def test_key_nerves_present():
    want = {"upper_limb": {"median_nerve", "ulnar_nerve", "radial_nerve", "axillary_nerve"},
            "thorax": {"phrenic_nerve", "vagus_nerve", "recurrent_laryngeal_nerve", "intercostal_nerve"},
            "lower_limb": {"femoral_nerve", "sciatic_nerve", "common_peroneal_nerve", "tibial_nerve"},
            "abdomen_pelvis": {"femoral_nerve", "sciatic_nerve", "ureter", "abdominal_aorta"}}
    for rid, ids in want.items():
        assert ids <= {c["id"] for c in load(rid)[0]["curves"]}, rid
