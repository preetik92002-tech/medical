"""Vercel entry point. Vercel serves web/ as static files and sends /api/* and /docs here."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.main import app  # noqa: E402,F401  (Vercel looks for a variable named `app`)
