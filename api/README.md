# api/ — Vercel entry point

`index.py` exposes the FastAPI `app` from `app/main.py` as one Vercel Python function. `vercel.json` sends `/api/*`, `/health` and `/docs` here; everything else is static from `web/`.
