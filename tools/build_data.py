"""Turn the public source files into the small files the page loads.

Usage: python3 tools/build_data.py SOURCE_DIR
SOURCE_DIR holds hygdata_v41.csv (HYG) and lines.json, cons.json, mw.json, messier.json
(d3-celestial). Needs numpy and pillow.
"""
import csv, json, math, pathlib, sys
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

src = pathlib.Path(sys.argv[1])
out = pathlib.Path(__file__).resolve().parent.parent / "data"
MAG_LIMIT = 8.0
NONE = -32768

# Stars, brightest first. Columns are stored one after another in stars.bin.
rows = [r for r in csv.DictReader(open(src / "hygdata_v41.csv", encoding="utf8"))
        if r["id"] != "0" and float(r["mag"]) <= MAG_LIMIT]
rows.sort(key=lambda r: float(r["mag"]))
n = len(rows)
ra = np.array([float(r["ra"]) for r in rows]) * math.pi / 12
dec = np.radians([float(r["dec"]) for r in rows])
pos = np.stack([np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)], 1)
dist = np.array([float(r["dist"]) for r in rows])
dist[dist >= 100000] = 0  # HYG's marker for "no usable parallax"
with open(out / "stars.bin", "wb") as f:
    f.write(np.array([n], "<u4").tobytes())
    f.write((dist * 3.26156).astype("<f4").tobytes())
    f.write(np.array([int(r["hip"] or 0) for r in rows], "<u4").tobytes())
    f.write(np.round(pos * 32767).astype("<i2").tobytes())
    f.write(np.array([round(float(r["mag"]) * 1000) for r in rows], "<i2").tobytes())
    f.write(np.array([round(float(r["ci"]) * 1000) if r["ci"] else NONE for r in rows], "<i2").tobytes())

info = []
for r in rows:
    info.append([r["proper"], r["bayer"], r["flam"], r["con"], r["spect"].rstrip(".")])
json.dump(info, open(out / "star-names.json", "w"), ensure_ascii=False, separators=(",", ":"))

# Constellations: name, label position, line segments, all in degrees (J2000).
names = json.loads((src / "cons.json").read_text(encoding="utf8").replace("\u2005", " "))["features"]
lines = {}
for f in json.load(open(src / "lines.json"))["features"]:
    lines.setdefault(f["id"], []).extend(f["geometry"]["coordinates"])
cons = []
GENITIVE = {"Crux": "Crucis", "Coronae Austrini": "Coronae Australis"}  # slips in the source
for f in names:
    p = f["properties"]
    cons.append({"id": f["id"], "name": p["la"].replace("Maior", "Major"), "en": p["en"], "gen": GENITIVE.get(p["gen"], p["gen"]),
                 "rank": int(p["rank"]), "at": f["geometry"]["coordinates"], "lines": lines.get(f["id"], [])})
json.dump(cons, open(out / "constellations.json", "w"), ensure_ascii=False, separators=(",", ":"))

# Messier objects: name, common name, type, brightness, size in arcminutes.
TYPES = {"snr": "Supernova remnant", "gc": "Globular star cluster", "oc": "Open star cluster", "en": "Nebula", "rn": "Nebula",
         "bn": "Nebula", "sfr": "Nebula", "pn": "Planetary nebula", "cn": "Cluster with nebula", "dso": "Star group"}
deep = []
for f in json.load(open(src / "messier.json"))["features"]:
    p = f["properties"]
    size = [float(v) for v in str(p["dim"]).replace("'", "").split("x") if v]
    deep.append([p["name"], p["alt"], p["desig"], TYPES.get(p["type"], "Galaxy" if p["type"][0] in "gs ie" else "Star group"),
                 float(p["mag"]), size[0] if size else 0, *f["geometry"]["coordinates"]])
json.dump(deep, open(out / "messier.json", "w"), ensure_ascii=False, separators=(",", ":"))

# Milky Way: five nested brightness outlines, blurred into one soft map.
# x = right ascension 0..360, y = declination +90..-90.
W, H = 2048, 1024
total = np.zeros((H, W))
for k, f in enumerate(json.load(open(src / "mw.json"))["features"]):
    level = Image.new("1", (W, H))
    for poly in f["geometry"]["coordinates"]:
        for ring in poly:
            xs = [ring[0][0]]
            for a, b in zip(ring, ring[1:]):
                xs.append(xs[-1] + (b[0] - a[0] + 180) % 360 - 180)
            pts = [(x, y) for x, (_, y) in zip(xs, ring)]
            if abs(xs[-1] - xs[0]) > 180:  # circles the sky: close it over the pole
                pts += [(xs[-1], 90), (xs[0], 90)]
            for shift in (-720, -360, 0, 360, 720):
                layer = Image.new("1", (W, H))
                ImageDraw.Draw(layer).polygon([((x + shift) / 360 * W, (90 - y) / 180 * H) for x, y in pts], fill=1)
                level = ImageChops.logical_xor(level, layer)
    total += np.asarray(level, float)
wide = np.concatenate([total[:, -200:], total, total[:, :200]], 1)
img = Image.fromarray(np.uint8(wide / 5 * 255)).filter(ImageFilter.MedianFilter(5))
img = Image.blend(img.filter(ImageFilter.GaussianBlur(6)), img.filter(ImageFilter.GaussianBlur(26)), 0.4)
img.crop((200, 0, 200 + W, H)).resize((1024, 512), Image.LANCZOS).save(out / "milkyway.png", optimize=True)
print(n, "stars,", len(info), "named,", len(cons), "constellations")
