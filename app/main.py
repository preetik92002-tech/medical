"""MedSono API: anatomy facts + hand angle analysis. Run: uvicorn app.main:app"""
import json
import mimetypes
import random
from pathlib import Path

# Windows may not know these types. The browser refuses a module or wasm with the wrong type.
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("application/octet-stream", ".task")
mimetypes.add_type("model/stl", ".stl")

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .angles import FINGERS, active_structures, finger_angles
from .movement import MovementModel
from .search import build_index, search as topic_search

ROOT = Path(__file__).resolve().parent
WEB = ROOT.parent / "web"
DATA = json.loads((ROOT / "data" / "structures.json").read_text(encoding="utf-8"))
BY_ID = {s["id"]: s for s in DATA["structures"]}
HAND = json.loads((ROOT / "data" / "hand.json").read_text(encoding="utf-8"))
MODEL = MovementModel()  # our own trained net, see ml/train.py
CURRICULUM = json.loads((ROOT / "data" / "curriculum.json").read_text(encoding="utf-8"))
INDEX = build_index(DATA["structures"], HAND, CURRICULUM)

DISCLAIMER = "For study only. Not for diagnosis or patient care."

app = FastAPI(
    title="MedSono API",
    version="0.1.0",
    description="Ultrasound anatomy of the wrist and live finger joint angles. " + DISCLAIMER,
)
app.add_middleware(GZipMiddleware, minimum_size=500)
# Read-only public API, so any website may call it.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"], allow_headers=["*"])


@app.middleware("http")
async def security_headers(request, call_next):
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "no-referrer"
    resp.headers["Permissions-Policy"] = "camera=(self), microphone=(), geolocation=()"
    if request.url.path.startswith("/vendor/"):
        resp.headers["Cache-Control"] = "public, max-age=604800"  # big model files: cache 7 days
    else:
        resp.headers["Cache-Control"] = "no-cache"  # always check for a newer page/script
    return resp


@app.get("/health", tags=["system"])
def health():
    return {"status": "ok"}


@app.get("/api/meta", tags=["anatomy"])
def meta():
    return {**DATA["meta"], "disclaimer": DISCLAIMER, "count": len(DATA["structures"])}


@app.get("/api/structures", tags=["anatomy"])
def list_structures(type: str | None = Query(None, description="bone, tendon, nerve or artery"),
                    full: bool = Query(False, description="return every field, not just the summary")):
    items = DATA["structures"]
    if type:
        items = [s for s in items if s["type"] == type.lower()]
    if full:
        return items
    return [{k: s[k] for k in ("id", "name", "type", "side")} for s in items]


@app.get("/api/structures/{sid}", tags=["anatomy"])
def get_structure(sid: str):
    if sid not in BY_ID:
        raise HTTPException(404, "Unknown structure id")
    return BY_ID[sid]


@app.get("/api/rules", tags=["hand"])
def rules():
    """Which joint bend means which tendon is working."""
    return {"rules": DATA["muscle_rules"]}


@app.get("/api/search", tags=["anatomy"])
def search(q: str = Query(..., min_length=2, max_length=60)):
    q = q.lower()
    hits = [s for s in DATA["structures"] if q in json.dumps(s).lower()]
    return [{"id": s["id"], "name": s["name"], "type": s["type"]} for s in hits]


@app.get("/api/topics", tags=["topics"])
def topics():
    """The whole syllabus: regions -> chapters -> key points, clinical note, viva questions."""
    return CURRICULUM


@app.get("/api/topics/{cid}", tags=["topics"])
def topic(cid: str):
    for r in CURRICULUM["regions"]:
        for c in r["chapters"]:
            if c["id"] == cid:
                return {**c, "region": r["name"]}
    raise HTTPException(404, "Unknown chapter id")


@app.get("/api/ask", tags=["topics"])
def ask(q: str = Query(..., min_length=2, max_length=80, description="any topic, e.g. 'scaphoid', 'OK sign', 'foot drop'")):
    """Smart search over the syllabus, wrist structures, hand bones and movements. Typos are fine."""
    return {"query": q, "results": topic_search(INDEX, q)}


@app.get("/api/quiz", tags=["quiz"])
def quiz(n: int = Query(5, ge=1, le=10)):
    """Questions like: 'On ultrasound, which structure looks like this?'"""
    pool = DATA["structures"]
    out = []
    for s in random.sample(pool, min(n, len(pool))):
        wrong = random.sample([x for x in pool if x["id"] != s["id"]], 3)
        options = [s["name"]] + [w["name"] for w in wrong]
        random.shuffle(options)
        out.append({"id": s["id"], "question": "On ultrasound: " + s["ultrasound"]["look"], "options": options, "answer": s["name"]})
    return out


class HandInput(BaseModel):
    finger: str = Field("index", description="index, middle, ring or pinky")
    landmarks: list[list[float]] = Field(..., min_length=21, max_length=21, description="21 points [x,y,z] from MediaPipe")


@app.post("/api/hand/analyze", tags=["hand"])
def analyze(body: HandInput):
    if body.finger not in FINGERS:
        raise HTTPException(422, f"finger must be one of {sorted(FINGERS)}")
    if any(len(p) != 3 for p in body.landmarks):
        raise HTTPException(422, "each landmark needs [x, y, z]")
    try:
        angles = finger_angles(body.landmarks, body.finger)
    except ValueError as e:
        raise HTTPException(422, str(e))
    active = active_structures(angles, DATA["muscle_rules"])
    mv = MODEL.predict(body.landmarks)
    return {"finger": body.finger, "flexion_deg": angles, "active": active,
            "movement": {**mv, **HAND["movements"][mv["movement"]]}, "disclaimer": DISCLAIMER}


@app.get("/api/hand/parts", tags=["hand"])
def hand_parts():
    """Bones and joints of the hand, used by the live AR view."""
    return HAND["parts"]


@app.get("/api/movements", tags=["hand"])
def movements():
    """The movements our model knows, with the muscles and nerves behind each."""
    return {"movements": HAND["movements"], "model": MODEL.meta}


@app.get("/", include_in_schema=False)
def home():
    return FileResponse(WEB / "index.html")


app.mount("/", StaticFiles(directory=WEB), name="web")
