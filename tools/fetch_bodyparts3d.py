"""Download the real BodyParts3D bone models from Wikimedia Commons into .cache/bp3d.

Run: python -m tools.fetch_bodyparts3d
Licence of the models: CC BY-SA 2.1 Japan, (c) The Database Center for Life Science (DBCLS).
"""
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache" / "bp3d"
UA = {"User-Agent": "MedSono/0.1 (open-source anatomy study app; contact preetik92002@gmail.com)"}
FILES = ["Clavicle", "Scapula", "Humerus", "Hand bones", "Calpal bones (left hand)", "Rib cage", "Sternum",
         "Thoracic vertebrae", "Lumbar vertebrae", "FJ6484 Sacrum", "Hip bone", "Pelvis", "Femur", "Patella",
         "Tibia", "Fibula", "Foot bones", "Fifth rib"]


def local_name(title):
    return title.replace("BodyParts3D ", "").replace(" ", "_").replace("(", "_").replace(")", "_")


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    titles = "|".join(f"File:BodyParts3D {f}.stl" for f in FILES)
    url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(
        {"action": "query", "format": "json", "prop": "imageinfo", "iiprop": "url", "titles": titles})
    pages = json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA)))["query"]["pages"].values()
    for p in pages:
        if "imageinfo" not in p:
            raise SystemExit(f"missing on Commons: {p['title']}")
        out = CACHE / local_name(p["title"][5:])
        if out.exists():
            print("have", out.name)
            continue
        out.write_bytes(urllib.request.urlopen(urllib.request.Request(p["imageinfo"][0]["url"], headers=UA)).read())
        print(f"got  {out.name} ({out.stat().st_size // 1024} KB)")
        time.sleep(0.3)


if __name__ == "__main__":
    main()
