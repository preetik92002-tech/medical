<div align="center">

<img src="web/logo.svg" width="84" alt="MedSono logo">

# MedSono

### Your own body is the textbook.

Live, labelled anatomy for MBBS students. It runs in any browser, offline and free.

**[▶ Open the live app](https://medical-pi-nine.vercel.app)**

![Python](https://img.shields.io/badge/python-3.11-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.110+-009688?logo=fastapi&logoColor=white)
![three.js](https://img.shields.io/badge/three.js-r169-black?logo=threedotjs)
![License](https://img.shields.io/badge/license-MIT-green)
![Languages](https://img.shields.io/badge/languages-EN%20%C2%B7%20HI%20%C2%B7%20BN%20%C2%B7%20TA%20%C2%B7%20MR%20%C2%B7%20LA-orange)

![MedSono live finger section](docs/media/live.gif)

</div>

> **For study only.** Not for diagnosis or patient care. Content is a draft until a clinician reviews it.

---

## The story

### 1. The problem

It is 1 a.m. and Riya, a first-year MBBS student, has a viva tomorrow.
Her textbook shows the flexor tendons of the finger as a flat drawing.
She reads *"FDS bends the PIP, FDP bends the DIP"* five times and still can't **see** it.
The anatomy lab is closed, and the dissection hall is shared by 150 students.

### 2. The spark

Two short videos went around Instagram.
One showed an ultrasound picture sitting next to a body map.
The other showed a webcam following a finger and measuring its joint angles live.

The idea was to put them together.
**Bend your real finger, and watch the real anatomy move with it.**

### 3. What we built

| | |
|---|---|
| ✋ **Live · Hand** | Hold your hand up. A textbook-style cut-through of your finger bends exactly as you do, labelled on both sides. It starts with 6 key names; tap **Labels** for all 14. |
| 🧍 **Live · Body** | Step back from the camera. Your whole body is tracked (33 points). Bones are named on you, and shoulder, elbow, hip and knee angles show live. **Working now** names the muscle and nerve doing each move. Tap a bone to open it in 3D. |
| 🦴 **3D** | Real scanned bones for the **whole first-year syllabus**: upper limb, thorax, lower limb, abdomen and pelvis. Nerves and vessels are fitted to points measured on those bones. Atlas-style labels. Turn and zoom with mouse or touch. Gestures and X-ray are under **More**. |
| 📚 **Study** | Every chapter of the syllabus, with key points, a clinical note and viva flashcards. Search understands typos (`scaphiod`), short forms (`AIN`) and plain words (`foot drop`). |
| 🔊 **Ultrasound** | A wrist cross-section and its ultrasound view, linked: click a part in one and it lights up in both. Gray's Anatomy plates included. |
| ❓ **Quiz** | "What is this on ultrasound?" |
| 🌐 **Languages** | App in English, हिन्दी, বাংলা, தமிழ், मराठी. Part names in English, **Latin** or **Hindi**. |
| 📱 **Any screen** | Laptop, tablet or phone. On phones, labels become numbered dots you tap. |
| 🔒 **Private** | The camera video never leaves your device. No account and no tracking. |

### Two ways to learn, one way to play

| | Live (camera) | 3D (book knowledge) |
|---|---|---|
| Input | your real hand or body | mouse, touch, gestures |
| Covers | finger layers · shoulder, elbow, hip, knee | the whole syllabus, all 4 regions |
| Labels | pointer lines, Latin / English / Hindi | the same |
| Tap a part | opens its card | opens the same card |

**First time?** A 3-step guide opens on its own. All settings sit behind the ⚙ button.

### 4. How it works

```
 webcam ──► MediaPipe ──► 21 hand points ──► joint angles ──► 3D finger section bends
                                   │
                                   └──► our own trained model ──► "Hook fist: FDS + FDP"
```

- **Hand points:** Google MediaPipe Hand Landmarker runs inside the browser, served from our own server.
- **Angles:** the angle between two bones, worked out with a dot product. Flexion = 180° minus that angle.
- **Our own model:** a small neural network (25 → 32 → 32 → 8), trained from scratch on 24,000 made-up hands from our own 3D hand model. It scores 99.3% on made-up test hands. It hasn't been measured on real camera hands yet.
- **Real bones:** BodyParts3D scans. A build script measures landmarks on them (carpal tunnel, epicondyles, fibular neck, pelvic brim and more), lays every nerve and vessel along those points, and **fails** if a path misses its landmark.

<table><tr>
<td><img src="docs/media/thorax.png" alt="Thorax with Latin labels"></td>
<td><img src="docs/media/upper-limb-hindi.png" alt="Upper limb in Hindi"></td>
</tr><tr>
<td align="center"><i>Thorax, Latin labels</i></td>
<td align="center"><i>Upper limb, all in Hindi</i></td>
</tr></table>

![Body live: bones named on you, muscles working now](docs/media/body.png)

![Wrist cross-section and ultrasound](docs/media/wrist.png)

### 5. Try it in 1 minute

```powershell
git clone <this repo> medsono
cd medsono
python -m venv .venv
.\.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open <http://127.0.0.1:8000>, then press **Start camera** (or **Demo**).

**Tips:** face a light, and hold your palm 30-50 cm from the camera. The app tells you if the picture is too dark, too far or cut off.

---

## For developers

### Folders

```
app/                 FastAPI server
  main.py            API routes
  angles.py          joint angle math
  movement.py        our movement model (pure Python)
  search.py          typo-tolerant topic search
  data/              anatomy facts as JSON (edit here, no code needed)
ml/train.py          trains the movement model from scratch
tools/               fetch real bones, build 3D regions, make GIFs
web/                 the app (HTML, CSS, JS, no build step)
  live.js            Live screen
  finger3d.js        the bending finger section
  explore3d.js       3D regions + gestures
  i18n.js            languages
  vendor/            MediaPipe + three.js, self-hosted
  atlas/             Gray's plates, real bone regions
tests/               25 tests (Python + a node check that browser = server)
docs/USER_GUIDE.md   how to use each screen
```

### API

| Method | Path | Returns |
|---|---|---|
| GET | `/api/topics` | the whole syllabus |
| GET | `/api/topics/{id}` | one chapter |
| GET | `/api/ask?q=OK sign` | smart search across everything |
| GET | `/api/structures` | wrist parts (`?full=true` for every field) |
| GET | `/api/movements` | the 8 movements the model knows |
| POST | `/api/hand/analyze` | angles + movement from 21 hand points |

Live docs at `/docs`.

### Rebuild things

```bash
pip install -r requirements-ml.txt
python -m ml.train                  # retrain the movement model
python -m tools.fetch_bodyparts3d   # download the real bones
python -m tools.build_atlas         # rebuild 3D regions and check every path
python -m pytest -q                 # run the tests
```

### Deploy

**Render (free):** push to GitHub, choose New → Blueprint, and pick the repo.
**Docker:** `docker build -t medsono . && docker run -p 8000:8000 medsono`

---

## Help us

- **Doctors and anatomists:** check the facts in `app/data/`.
- **Native speakers:** fix the translations in `web/i18n.js`. They are drafts.
- **Students:** tell us which topic to bring to life next.

## Credits

| What | From | Licence |
|---|---|---|
| Code, notes, our model | MedSono © 2026 Preeti | MIT |
| Textbook plates | Gray's *Anatomy of the Human Body*, 1918 | Public domain |
| Real bone scans | BodyParts3D © DBCLS | CC BY-SA 2.1 JP |
| Hand and body tracking | Google MediaPipe (Hand + Pose Landmarker) | Apache 2.0 |
| 3D engine | three.js | MIT |

Syllabus order follows the standard Indian MBBS first-year anatomy course. Every note is our own writing.
