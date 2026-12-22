# ml/ — our own movement model

| File | Job |
|---|---|
| `train.py` | Trains a small MLP (25-32-32-8) from scratch on synthetic hands from our 3D hand model. `--real` adds your recorded hand points. Writes `web/models/movement.json`. |
| `evaluate.py` | Scores the model on held-out synthetic data and on real recordings (`data/real/`, git-ignored). |

Honest numbers: 99.3% on synthetic test hands. Real-camera accuracy is not measured yet; record data in the app (⚙ → Record hand data) and run `python -m ml.evaluate`.

Install: `pip install -r requirements-ml.txt`.
