# app/ — the FastAPI backend

| File | Job |
|---|---|
| `main.py` | All routes: `/health`, `/api/topics`, `/api/structures`, `/api/search`, `/api/ask`, `/api/quiz`, `/api/hand/analyze` and more. Also serves `web/`. |
| `angles.py` | Joint angles from 21 hand points. |
| `movement.py` | Runs our own movement model (`web/models/movement.json`) in Python. |
| `search.py` | Typo-tolerant search over the syllabus and structures. |
| `data/` | All study text (written by us, MIT). See `data/README.md`. |

Run: `uvicorn app.main:app --host 127.0.0.1 --port 8501`. Open http://127.0.0.1:8501/docs for the API.
