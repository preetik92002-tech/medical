from fastapi.testclient import TestClient

from app.main import app
from app.search import _close

client = TestClient(app)


def test_syllabus_has_all_regions_and_viva():
    data = client.get("/api/topics").json()
    names = [r["name"] for r in data["regions"]]
    assert names == ["Upper Limb", "Thorax", "Lower Limb", "Abdomen and Pelvis", "Head and Neck", "General Anatomy"]
    for r in data["regions"]:
        for c in r["chapters"]:
            assert c["key"] and c["clinical"] and c["viva"]


def test_one_chapter_and_404():
    assert client.get("/api/topics/ul_forearm_hand").json()["region"] == "Upper Limb"
    assert client.get("/api/topics/nope").status_code == 404


def test_typo_check():
    assert _close("scaphiod", "scaphoid")      # swapped letters
    assert _close("scaphod", "scaphoid")       # missing letter
    assert _close("medain", "median")          # swapped
    assert not _close("ulnar", "radial")


def test_ask_finds_topics_with_typos_and_short_forms():
    top = lambda q: client.get("/api/ask", params={"q": q}).json()["results"][0]
    assert top("scaphiod fracture")["id"] in {"ul_bones", "carpals"}
    assert top("OK sign")["id"] == "pinch"
    assert top("foot drop")["id"] == "ll_leg"
    assert top("median nerve")["id"] == "median_nerve"
    assert top("knuckle")["id"] == "mcp_joint"
