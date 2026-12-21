# Paste this into ChatGPT

I am a beginner. I am building a project called MedSono for MBBS students. Please explain it to me in simple words, like a teacher, one part at a time. After each part, ask me one small question to check that I understood.

What it does: a web app that joins two ideas.
1. A wrist cross-section body map next to an ultrasound-style picture. Clicking a part shows facts about it (origin, insertion, nerve, action, how it looks on ultrasound).
2. A webcam hand tracker (Google MediaPipe) that measures finger joint angles live. When a joint bends, the tendon that moves it lights up on both pictures.

Folders:
- `app/main.py` - FastAPI server (the API). Routes: /health, /api/structures, /api/structures/{id}, /api/search, /api/quiz, /api/rules, POST /api/hand/analyze. Auto docs at /docs.
- `app/angles.py` - math: angle between two bone vectors with the dot product, flexion = 180 - angle.
- `app/data/structures.json` - all anatomy facts as data, so no code change is needed to add content.
- `web/index.html`, `web/style.css`, `web/app.js` - the page. Drawings are SVG. Hand tracking runs in the browser, so the video never leaves the computer.
- `tests/test_api.py` - 8 pytest tests.
- `Dockerfile`, `render.yaml` - to put it live on the internet (Render free plan).
- `STORY.md` - my build diary.

Please explain, in order:
1. What an API is, and what FastAPI does for me.
2. How a browser page talks to my API (fetch, JSON).
3. How the joint angle math works, with a small number example.
4. What MediaPipe's 21 hand landmarks are.
5. Why there are tests, and how to run them: `python -m pytest`.
6. What Docker is, and how Render puts my app on a public URL.
7. What I must do before real students use it (a doctor reviews the content, a "study only" warning).
