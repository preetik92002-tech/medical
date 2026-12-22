<div align="center">

# MedSono

**Wrist ultrasound anatomy and live finger joint angles, in one browser tab.**

Built for MBBS students. Free, open source, and fully self-hosted.

![Python](https://img.shields.io/badge/python-3.11-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.110+-009688?logo=fastapi&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-green)
![No tracking](https://img.shields.io/badge/external%20calls-none-blue)

![MedSono main screen](docs/media/main.png)

</div>

> **For study only.** Not for diagnosis or patient care. Content is a draft until a clinician reviews it.

## What it does

Bend your finger in front of the webcam. MedSono measures the **MCP, PIP and DIP** joint angles live. The tendon doing the work lights up on both the **body map** and the **ultrasound view**.

| | |
|---|---|
| **Synced views** | Click a part on the body map or the ultrasound. Both views highlight it. |
| **Realistic scan** | Live speckle, depth fade, bone shadow, tendon fibres, honeycomb nerves, pulsing arteries, Doppler |
| **Learn cards** | Origin, insertion, nerve supply, action, ultrasound look, scanning tip, clinical note |
| **Live AR anatomy** | Bones, joints and flexor tendons drawn on *your own* hand through the webcam. Come closer and more labels appear. |
| **Point-to-learn** | Point at a bone with your other index finger and hold, or tap it, to open its card. |
| **Our own ML model** | A neural net trained from scratch names your movement and shows its muscles and nerve. It covers the 5 tendon-gliding positions plus point, pinch and spread. |
| **Hand lab** | Joint angles, a 3-line angle graph, tendons that slide and glow on Fig. 1 + Fig. 2 |
| **Demo mode** | A 3D hand runs through all 8 movements. Works with no camera. |
| **Full syllabus** | All 4 regions of first-year anatomy (upper limb, thorax, lower limb, abdomen and pelvis), with key points, clinical notes and viva flashcards |
| **Ask anything** | A smart topic search that understands typos (`scaphiod`), short forms (`AIN`) and everyday words (`knuckle`) |
| **3D Explore** | Turn, zoom and take apart a 3D hand and wrist with mouse, touch or **hand gestures**. Mirror mode copies your hand live. |
| **Textbook plates** | Every card shows the real Gray's Anatomy plate, with the chosen bone in yellow. Wrist parts show the carpal tunnel section. |
| **Real 3D regions** | Upper limb, thorax, lower limb, abdomen and pelvis on real BodyParts3D bones. Nerves, vessels and tendons are fitted to landmarks measured on those bones, and every chapter opens its region. |
| **Camera coach** | Checks light, distance, framing, palm angle and shake, and tells you how to fix each one |
| **Progress** | Parts explored, chapters mastered, daily streak. Saved only in your browser. |
| **Quiz** | "Which structure looks like this on ultrasound?" |
| **Public API** | JSON API with live docs at `/docs` |
| **Private** | The hand model runs in the browser. Video never leaves the device. |

![Hand lab](docs/media/hand-lab.png)

![3D Explore](docs/media/3d.png)

## Quick start

```powershell
python -m venv .venv
.\.venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open <http://127.0.0.1:8000> for the app, or <http://127.0.0.1:8000/docs> for the API.

## API

| Method | Path | Returns |
|---|---|---|
| GET | `/health` | `{"status":"ok"}` |
| GET | `/api/meta` | region, sources, disclaimer |
| GET | `/api/structures?type=nerve` | list (bone, tendon, nerve, artery) |
| GET | `/api/structures/{id}` | full card, e.g. `median_nerve` |
| GET | `/api/search?q=carpal` | matches |
| GET | `/api/quiz?n=5` | quiz questions |
| GET | `/api/rules` | joint -> tendon rules |
| POST | `/api/hand/analyze` | angles, working tendons and **movement** (our model) from 21 landmarks |
| GET | `/api/hand/parts` | bones and joints of the hand |
| GET | `/api/movements` | the 8 movements with muscles, nerve and clinical notes |
| GET | `/api/topics` | the whole syllabus |
| GET | `/api/topics/{id}` | one chapter, e.g. `ul_forearm_hand` |
| GET | `/api/ask?q=OK sign` | smart search across everything |

How to use each tab: [docs/USER_GUIDE.md](docs/USER_GUIDE.md).

```bash
curl https://YOUR-APP.onrender.com/api/structures/median_nerve
```

## Deploy

**Render (free):** push to GitHub, choose New -> Blueprint, and pick the repo. `render.yaml` does the rest.

**Docker, anywhere:**

```bash
docker build -t medsono .
docker run -p 8000:8000 medsono
```

## Our movement model

```
webcam ─▶ MediaPipe (21 hand points) ─▶ 25 features ─▶ MLP 25-32-32-8 ─▶ movement + muscles + nerve
```

- **Data:** 24,000 synthetic hands from our own 3D hand model (`ml/train.py`), with random turn, size, depth error and shake. No outside dataset.
- **Features:** 15 joint flexion angles, 4 spread angles, pinch gap and 5 fingertip distances. They do not change with position, size or turn.
- **Result:** 99.3% on 4,000 held-out synthetic hands. Real-camera accuracy is not yet measured.
- **Same code everywhere:** server (`app/movement.py`), browser (`web/hand.js`) and training share one feature recipe. `tests/hand_parity.mjs` checks they agree.

Retrain:

```bash
pip install -r ml/requirements.txt
python -m ml.train
```

## Rebuild the 3D regions

```bash
pip install -r ml/requirements.txt
python -m tools.fetch_bodyparts3d   # downloads the real bones to .cache/bp3d
python -m tools.build_atlas         # writes web/atlas/regions/*.bin and checks every path
```

The build fails if a nerve or vessel misses its landmark, for example the median nerve and the carpal tunnel, the ulnar nerve and the medial epicondyle, the common peroneal nerve and the fibular neck, or the ureter and the pelvic brim.

## Tests

```bash
pip install pytest httpx
python -m pytest -q
```

## Contributing content

All anatomy lives in `app/data/structures.json`. Adding a part needs no code change. Please cite an open source for every fact.

## License

Code: [MIT](LICENSE) © 2026 Preeti.
Hand-tracking runtime and model in `web/vendor/`: Google MediaPipe, Apache 2.0. 3D engine: three.js, MIT ([notice](web/vendor/NOTICE.md)).
Textbook plates in `web/atlas/`: Gray's Anatomy (1918), public domain. Real 3D bones: BodyParts3D © DBCLS, CC BY-SA 2.1 JP, shipped unchanged ([credits](web/atlas/CREDITS.md)).
Syllabus order follows the standard Indian MBBS first-year anatomy course. All notes are written for this project.
Anatomy text: written for this project, based on Gray's Anatomy (1918, public domain) and OpenStax A&P (CC BY 4.0).
