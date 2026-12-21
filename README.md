# MedSono

**Wrist ultrasound anatomy + live finger joint angles, in one browser tab.** Built for MBBS students.

> For study only. Not for diagnosis or patient care. The content is a draft and still needs review by a clinician.

Bend your finger in front of the webcam. MedSono measures the MCP, PIP and DIP angles live. The tendon doing the work lights up on both the body map and the ultrasound view.

<!-- Add after recording: -->
<!-- ![Main screen](docs/media/main.png) -->
<!-- ![Hand lab](docs/media/hand-lab.gif) -->

## Features

| Feature | What you get |
|---|---|
| Synced views | Click a shape on the body map or the ultrasound. Both views highlight it. |
| Learn cards | Origin, insertion, nerve, action, ultrasound look, scanning tip, clinical note |
| Hand lab | Webcam hand tracking, live joint angles, a PIP graph, tendons that light up |
| Quiz | "Which structure looks like this on ultrasound?" |
| Public API | JSON API with auto docs at `/docs` |
| Privacy | Hand tracking runs in your browser. The video is never uploaded. |

## Run it on your computer

```powershell
cd medsono
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000 for the app, or http://127.0.0.1:8000/docs for the API.

## API

| Method | Path | Returns |
|---|---|---|
| GET | `/health` | `{"status":"ok"}` |
| GET | `/api/meta` | region, sources, disclaimer |
| GET | `/api/structures?type=nerve` | list (filter: bone, tendon, nerve, artery) |
| GET | `/api/structures/{id}` | full card, e.g. `median_nerve` |
| GET | `/api/search?q=carpal` | matches |
| GET | `/api/quiz?n=5` | quiz questions |
| GET | `/api/rules` | joint -> tendon rules |
| POST | `/api/hand/analyze` | angles + working tendons from 21 landmarks |

```bash
curl https://YOUR-APP.onrender.com/api/structures/median_nerve
```

## Folders

```
medsono/
  app/
    main.py              API routes
    angles.py            joint angle math
    data/structures.json anatomy content (edit here, no code needed)
  web/                   the page (HTML, CSS, JS, no build step)
  tests/test_api.py      tests
  docs/                  screenshots, video, ChatGPT explainer prompt
  Dockerfile, render.yaml  live deploy
  STORY.md               build diary
```

## Tests

```powershell
pip install pytest httpx
python -m pytest -q
```

## Put it live (free)

1. Push this repo to your own GitHub account.
2. On [Render](https://render.com), choose New -> Blueprint, then pick the repo. Render reads `render.yaml`.
3. Wait for the build. Your app goes live at `https://medsono-xxxx.onrender.com`.

On the free plan, the app sleeps when idle. The first visit after that takes about 30 seconds.

## Add content

Add an entry to `app/data/structures.json`. `pos` is its place on the 100x90 drawing. Tests check that the data still loads.

## Sources and credits

- Gray's Anatomy, 20th ed. (1918), public domain
- OpenStax Anatomy & Physiology, CC BY 4.0
- Google MediaPipe Hand Landmarker, Apache 2.0
- Inspired by SonoAnatomica and med.nexframe.de. No code or images were copied.
