"""Bake a real river into level data for Honk River.

Pulls public-domain USGS data and writes site/honk-river/river-data.js:
  * river centreline  - NLDI / NHDPlus flowlines
  * ground elevation  - 3DEP (river surface plus 60 m out on either bank)
  * gauge positions   - NWIS site service
Needs only the Python standard library. Run: python tools/build_river.py
"""
import json, math, pathlib, time, urllib.parse, urllib.request

START, END = "04182000", "04183000"      # St. Marys near Fort Wayne -> Maumee at New Haven
OTHER_FORK = "04180500"                  # St. Joseph, only used to locate the confluence
GAUGES = {"04182000": "St. Marys gauge", "04182769": "Main Street", "04182830": "Columbia Street",
          "04182900": "Maumee gauge", "04182950": "Coliseum Blvd", "04183000": "New Haven"}
STEP = 50.0                              # metres between samples
BANK = 60.0                              # metres out from the centreline for bank height
OUT = pathlib.Path(__file__).resolve().parent.parent / "site/honk-river/river-data.js"


def get(url, data=None, tries=4):
    for n in range(tries):
        try:
            body = urllib.parse.urlencode(data).encode() if data else None
            req = urllib.request.Request(url, body, {"User-Agent": "river-level-builder/1.0"})
            with urllib.request.urlopen(req, timeout=90) as r:
                return r.read().decode("utf-8")
        except Exception as e:
            if n == tries - 1:
                raise
            print("retry:", e)
            time.sleep(3 * (n + 1))


def flowlines(site, km):
    url = f"https://api.water.usgs.gov/nldi/linked-data/nwissite/USGS-{site}/navigation/DM/flowlines?distance={km}"
    return json.loads(get(url))["features"]


def smooth(v, half):
    out = []
    for i in range(len(v)):
        w = v[max(0, i - half): i + half + 1]
        out.append(sum(w) / len(w))
    return out


main = flowlines(START, 34)
fork_ids = {f["properties"]["nhdplus_comid"] for f in flowlines(OTHER_FORK, 60)}
confluence = next(f for f in main if f["properties"]["nhdplus_comid"] in fork_ids)["geometry"]["coordinates"][0]

rdb = get("https://waterservices.usgs.gov/nwis/site/?format=rdb&sites=" + ",".join(GAUGES))
rows = [l.split("\t") for l in rdb.splitlines() if l and not l.startswith("#")]
col = {k: i for i, k in enumerate(rows[0])}
sites = {r[col["site_no"]]: (float(r[col["dec_long_va"]]), float(r[col["dec_lat_va"]])) for r in rows[2:]}

lon0, lat0 = main[0]["geometry"]["coordinates"][0]
kx, ky = 111320 * math.cos(math.radians(lat0)), 110950
xy = lambda p: ((p[0] - lon0) * kx, (p[1] - lat0) * ky)
ll = lambda p: (p[0] / kx + lon0, p[1] / ky + lat0)

line = []
for f in main:
    for p in f["geometry"]["coordinates"]:
        q = xy(p)
        if not line or math.dist(q, line[-1]) > 0.01:
            line.append(q)

# Resample at an even spacing.
pts, carry = [line[0]], 0.0
for a, b in zip(line, line[1:]):
    d = math.dist(a, b)
    t = STEP - carry
    while t <= d:
        pts.append((a[0] + (b[0] - a[0]) * t / d, a[1] + (b[1] - a[1]) * t / d))
        t += STEP
    carry = (carry + d) % STEP

nearest = lambda p: min(range(len(pts)), key=lambda i: math.dist(pts[i], xy(p)))
first, last = nearest(sites[START]), nearest(sites[END])
pts = pts[first:last + 1]
n = len(pts)

# Heading, unwrapped. The long meanders are removed so the river always runs "up" the
# screen, and the local bends (the fun part) are kept.
head = []
for i in range(n):
    a, b = pts[max(0, i - 1)], pts[min(n - 1, i + 1)]
    h = math.atan2(b[1] - a[1], b[0] - a[0])
    if head:
        while h - head[-1] > math.pi: h -= 2 * math.pi
        while h - head[-1] < -math.pi: h += 2 * math.pi
    head.append(h)
trend = smooth(head, 22)
x, acc = [], 0.0
for h, t in zip(head, trend):
    acc -= math.sin(max(-1.2, min(1.2, h - t))) * STEP      # a left turn moves left on screen
    x.append(acc)
base = smooth(x, 25)
x = smooth([a - b for a, b in zip(x, base)], 2)
scale = sorted(abs(v) for v in x)[int(n * 0.95)]
x = [max(-1, min(1, v / scale)) for v in x]

# Elevation: centre, left bank, right bank for each sample.
probe = []
for (px, py), h in zip(pts, head):
    nx, ny = -math.sin(h), math.cos(h)
    probe += [(px, py), (px + nx * BANK, py + ny * BANK), (px - nx * BANK, py - ny * BANK)]
elev = [None] * len(probe)
for s in range(0, len(probe), 150):
    chunk = [list(ll(p)) for p in probe[s:s + 150]]
    res = json.loads(get("https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/getSamples", {
        "geometry": json.dumps({"points": chunk, "spatialReference": {"wkid": 4326}}),
        "geometryType": "esriGeometryMultipoint", "returnFirstValueOnly": "true",
        "interpolation": "RSP_BilinearInterpolation", "f": "json"}))
    for r in res["samples"]:
        elev[s + r["locationId"]] = float(r["value"]) * 3.28084
    print(f"elevation {min(s + 150, len(probe))}/{len(probe)}")
missing = sum(e is None for e in elev)
if missing:
    raise SystemExit(f"{missing} elevation samples missing")

data = {
    "stepMeters": STEP,
    "x": [round(v, 3) for v in x],
    "elev": [round(v, 1) for v in elev[0::3]],
    "left": [round(v, 1) for v in elev[1::3]],
    "right": [round(v, 1) for v in elev[2::3]],
    "lonlat": [[round(c, 5) for c in ll(p)] for p in pts],
    "confluence": nearest(confluence),
    "gauges": [{"id": k, "name": v, "at": nearest(sites[k])} for k, v in GAUGES.items()],
}
OUT.write_text("// Generated by tools/build_river.py from public USGS data. Do not edit by hand.\n"
               "window.RIVER = " + json.dumps(data, separators=(",", ":")) + ";\n", encoding="utf-8")

print("samples", n, "km", n * STEP / 1000, "confluence", data["confluence"], data["gauges"])
print("max sideways step", max(abs(a - b) for a, b in zip(x, x[1:])))
for k in ("elev", "left", "right"):
    print(k, min(data[k]), max(data[k]), data[k][::60])
