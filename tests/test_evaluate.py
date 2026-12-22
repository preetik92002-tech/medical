"""The real-data evaluation must work on the recorder's file format."""
import json

from ml.evaluate import ece, evaluate, load_takes

SAMPLES = json.load(open("tests/fixtures/movement_samples.json"))


def fake_recordings(tmp_path):
    recs = [{"person": f"p{i % 3}", "label": s["label"], "frames": [s["landmarks"]] * 6} for i, s in enumerate(SAMPLES)]
    f = tmp_path / "medsono-hands-test.json"
    f.write_text(json.dumps({"format": "medsono-recordings-v1", "recordings": recs}))
    return tmp_path


def test_load_and_evaluate(tmp_path):
    takes = load_takes(fake_recordings(tmp_path))
    rep = evaluate(takes)
    assert rep["takes"] == len(SAMPLES) and rep["people"] == 3
    assert rep["take_accuracy"] >= 0.9
    assert 0 <= rep["ece"] <= 1
    assert set(rep["per_person"]) == {"p0", "p1", "p2"}


def test_ece_perfect_and_bad():
    assert ece([(1.0, True)] * 10) == 0
    assert ece([(1.0, False)] * 10) == 1
