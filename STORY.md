# Build story

A diary of how MedSono was built, step by step. Newest at the bottom.

## Day 1 - 2026-12-21

**Idea.** Two Instagram apps inspired this:
- SonoAnatomica: an ultrasound picture next to a body map, where you click a part to read about it.
- Nexframe "Zeigefinger live": a webcam tracks your hand and shows finger joint angles live.

The goal is to join them. You bend your finger, and the tendon doing the work lights up on both the body map and the ultrasound view.

**Step 1 - repo.** Ran `git init`. Made a Python virtual env (`.venv`) so packages stay inside this project.

**Step 2 - data first.** Wrote `app/data/structures.json` with 10 wrist structures (bones, tendons, nerves, arteries). Each has origin, insertion, nerve supply, action, how it looks on ultrasound, a scanning tip and a clinical note. Plain JSON means a doctor can review it without reading any code.

**Step 3 - angle math.** `app/angles.py` takes the 21 hand points from MediaPipe. It finds the angle at each finger joint with the dot-product formula, then flexion = 180 - angle. A straight finger reads 0 degrees.

**Step 4 - API.** `app/main.py` uses FastAPI. Routes: list, get, search, quiz, rules, and `POST /api/hand/analyze`. FastAPI writes the docs page at `/docs` on its own.

**Step 5 - tests.** 8 tests in `tests/test_api.py`. All pass.

**Step 6 - web page.** `web/` holds plain HTML, CSS and JS, with no build step. The two drawings share the same shape ids, so a click in one view selects the part in both. The hand lab runs MediaPipe in the browser, so the camera video never leaves the computer.

**Step 7 - deploy files.** A `Dockerfile` and a `render.yaml` so it can go live on Render's free plan.

### Next
- A doctor reviews the content.
- Take screenshots and a demo video for the README.
- Add more regions (elbow, shoulder, neck).
- Use real ultrasound images with an open license.
