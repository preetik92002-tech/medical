# tools/ — build the 3D atlas

| File | Job |
|---|---|
| `fetch_bodyparts3d.py` | Downloads real BodyParts3D scans (CC BY-SA 2.1 JP) from Wikimedia Commons into `.cache/bp3d`. |
| `build_atlas.py` | Builds `web/atlas/regions/*.bin`: real bones and teeth, plus nerves, vessels and muscles placed from landmarks measured on those bones. Fails if a path misses its landmark. |
| `inspect_meshes.py` | STL reader and size checks. |
| `make_gif.py` | Makes the README GIF. |

```
python -m tools.fetch_bodyparts3d
python -m tools.build_atlas            # all regions
python -m tools.build_atlas head_neck  # one region
```
