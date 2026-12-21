import json
import shutil
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.movement import MovementModel, features

ROOT = Path(__file__).resolve().parent.parent
SAMPLES = json.loads((ROOT / "tests" / "fixtures" / "movement_samples.json").read_text())
client = TestClient(app)
model = MovementModel()


def test_model_file_is_ours_and_sane():
    assert model.meta["license"].startswith("MIT")
    assert len(model.classes) == 8 and len(model.mean) == 25
    assert model.meta["validation_accuracy"] > 0.95


def test_features_match_fixture():
    for s in SAMPLES:
        f = features(s["landmarks"])
        assert max(abs(a - b) for a, b in zip(f, s["features"])) < 1e-6


def test_model_recognises_held_out_hands():
    right = sum(model.predict(s["landmarks"])["movement"] == s["label"] for s in SAMPLES)
    assert right / len(SAMPLES) >= 0.9


def test_features_ignore_size_and_position():
    p = SAMPLES[0]["landmarks"]
    moved = [[2 * x + 5, 2 * y - 3, 2 * z] for x, y, z in p]
    assert max(abs(a - b) for a, b in zip(features(p), features(moved))) < 1e-9


def test_analyze_returns_movement_with_anatomy():
    r = client.post("/api/hand/analyze", json={"finger": "index", "landmarks": SAMPLES[0]["landmarks"]}).json()
    mv = r["movement"]
    assert mv["movement"] in model.classes and 0 <= mv["confidence"] <= 1
    assert mv["muscles"] and mv["nerve"]


def test_parts_and_movements_endpoints():
    parts = client.get("/api/hand/parts").json()
    assert {"metacarpal", "pip_joint", "carpals"} <= set(parts)
    mv = client.get("/api/movements").json()
    assert set(mv["movements"]) == set(model.classes)


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
def test_browser_code_matches_server():
    r = subprocess.run(["node", str(ROOT / "tests" / "hand_parity.mjs")], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
