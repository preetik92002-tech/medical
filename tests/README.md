# tests/

Run: `python -m pytest -q -p no:warnings`

| File | Checks |
|---|---|
| `test_api.py` | Every API route answers. |
| `test_topics.py` | Syllabus has all regions, each chapter has key points, clinical and viva. |
| `test_regions.py` | Each 3D region file is whole, every part has a card, key nerves exist, head has 28 teeth and its muscles. |
| `test_movement.py`, `test_evaluate.py` | The movement model and its evaluation. |
| `hand_parity.mjs` | The browser model gives the same answer as Python. |
