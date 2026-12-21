import math

from fastapi.testclient import TestClient

from app.angles import finger_angles, joint_flexion
from app.main import app

client = TestClient(app)


def straight_hand():
    """21 points, finger 'index' perfectly straight along +y."""
    pts = [[0.0, 0.0, 0.0] for _ in range(21)]
    for i, idx in enumerate((5, 6, 7, 8)):
        pts[idx] = [0.0, float(i + 1), 0.0]
    return pts


def test_straight_finger_is_zero():
    a = finger_angles(straight_hand(), "index")
    assert a == {"mcp": 0.0, "pip": 0.0, "dip": 0.0}


def test_right_angle_is_90():
    assert math.isclose(joint_flexion([0, 1, 0], [0, 0, 0], [1, 0, 0]), 90.0, abs_tol=1e-6)


def test_health_and_list():
    assert client.get("/health").json() == {"status": "ok"}
    r = client.get("/api/structures")
    assert r.status_code == 200 and len(r.json()) >= 9


def test_unknown_structure_404():
    assert client.get("/api/structures/nope").status_code == 404


def test_filter_and_search():
    assert all(s["type"] == "nerve" for s in client.get("/api/structures?type=nerve").json())
    assert any(s["id"] == "median_nerve" for s in client.get("/api/search?q=carpal").json())


def test_quiz_has_answer_in_options():
    for q in client.get("/api/quiz?n=5").json():
        assert q["answer"] in q["options"] and len(q["options"]) == 4


def test_analyze_bent_pip_activates_fds():
    pts = straight_hand()
    pts[7] = [1.0, 2.0, 0.0]  # DIP moves sideways -> PIP bends 45 deg
    pts[8] = [2.0, 2.0, 0.0]
    r = client.post("/api/hand/analyze", json={"finger": "index", "landmarks": pts}).json()
    assert r["flexion_deg"]["pip"] > 25
    assert any(a["id"] == "fds" for a in r["active"])


def test_analyze_rejects_bad_input():
    assert client.post("/api/hand/analyze", json={"finger": "index", "landmarks": [[0, 0, 0]]}).status_code == 422
