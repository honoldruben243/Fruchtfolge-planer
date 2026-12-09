"""Erzeugt tests/reference.json.gz mit Ergebnissen der Python-Referenz (python-referenz/ffk).

Die JavaScript-Version muss für dieselben Daten exakt dieselben Ergebnisse liefern
(tests/run_tests.js). Aufruf: python3 tools/make_reference.py [python-referenz] [Anzahl]
"""
import gzip
import json
import os
import random
import sys
import tempfile

ref = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "python-referenz"))
N = int(sys.argv[2]) if len(sys.argv) > 2 else 400
sys.path.insert(0, ref)

from ffk import geo, regions, advisor  # noqa: E402
from ffk.crops import CROPS  # noqa: E402
from ffk.store import Store, clean_settings, clean_sample  # noqa: E402

assert geo.Transformer is None, "Referenz ohne pyproj erzeugen (Flächen-Näherung wie in JS-Tests)"
rnd = random.Random(20261209)
NAMES = list(CROPS)
STARTS = ["2025-07-20", "2025-08-05", "2025-09-01", "2025-10-15", "2026-01-10", "2026-03-01", "2026-04-20", "2025-06-15", "2025-11-20"]
SOILS = advisor.SOIL_ORDER
LAENDER = list(regions.LAENDER)


def square(lon, lat, size):
    d = size
    return {"type": "Polygon", "coordinates": [[[lon, lat], [lon + d, lat], [lon + d, lat + d * 0.7], [lon, lat + d * 0.7], [lon, lat]]]}


def maybe(p):
    return rnd.random() < p


def rand_site():
    s = {}
    if maybe(0.8):
        s["soil_type"] = rnd.choice(SOILS)
    if maybe(0.7):
        s["ackerzahl"] = rnd.choice([18, 25, 32.5, 40, 52.5, 60, 72, 88])
    if maybe(0.5):
        s["ph"] = rnd.choice(["5,2", 5.8, 6.25, 6.5, 7.1, "7,6"])
    if maybe(0.7):
        s["precip"] = rnd.choice([420, 520, 600, 680, 800, 1050, 1300])
    if maybe(0.6):
        s["temp"] = rnd.choice([5.5, 6.8, 7.5, 8.2, 9.0, 10.4])
    if maybe(0.5):
        s["elevation"] = rnd.choice([30, 180, 350, 520, 700, 950])
    for k in advisor.SITE_FLAGS:
        s[k] = maybe(0.2)
    return s


def rand_sample():
    cls = lambda: rnd.choice(["", "A", "B", "C", "D", "E"])  # noqa: E731
    return {"date": rnd.choice(["2016-03-01", "2022-10-12", "2024-02-20", "2025-03-15"]), "lab": "LUFA",
            "soil_type": rnd.choice(SOILS + [""]), "ph": rnd.choice(["", "5,9", "6.4", 7.2]),
            "humus": rnd.choice(["", "2,1"]), "lime_need": rnd.choice(["", "0", "12,5", 25, "33.33333"]),
            "p_class": cls(), "k_class": cls(), "mg_class": cls(), "note": ""}


def rand_plan():
    o = {"tillage": rnd.choice(["plow", "mulch", "direct", "reduced"]), "work_days": rnd.choice([3, 5, 7, 10]),
         "stones": maybe(0.3), "cover": maybe(0.4), "organic": maybe(0.4), "fertilizer": rnd.choice(["mineral", "npk"]),
         "soil_sample": maybe(0.7)}
    hist = []
    y0 = int(rnd.choice(STARTS)[:4])
    for i in range(rnd.randint(0, 4)):
        hist.append({"crop": rnd.choice(NAMES), "year": y0 - 1 - i})
    return {"previous": rnd.choice([None, None] + NAMES), "target": rnd.choice(NAMES), "start": rnd.choice(STARTS),
            "options": o, "rotation": [rnd.choice(NAMES) for _ in range(rnd.randint(0, 3))], "history": hist}


def rand_grass():
    return {"year": rnd.choice([2025, 2026]), "use": rnd.choice(["wiese", "mahweide", "weide"]), "cuts": rnd.randint(0, 5),
            "first_cut": rnd.choice(["05-15", "04-28", "06-02", "13-40"]), "interval": rnd.choice([21, 35, 42, 60, 90]),
            "product": rnd.choice(["silage", "hay"]), "organic": maybe(0.5), "fertilizer": rnd.choice(["mineral", "npk"]),
            "overseed": maybe(0.6), "soil_sample": maybe(0.6)}


def rand_settings():
    s = {"land": rnd.choice([""] + LAENDER)}
    if maybe(0.3):
        s["shift_start"], s["shift_end"] = rnd.choice([("15.11.", "15.02."), ("01.11", "31.01."), ("1.12.", "31.1.")])
    if maybe(0.3):
        s["red_start"], s["red_end"] = rnd.choice([("01.10.", "31.01."), ("15.9.", "15.1.")])
    for k in ("eco", "biogas", "forage", "c_beet", "c_potato", "c_veg"):
        s[k] = maybe(0.35)
    if maybe(0.3):
        s["animals_enabled"] = True
        s["animals"] = [{"name": "Kühe", "count": rnd.randint(0, 200), "n_per_animal": "112,5"}]
    return s


cases = []
with tempfile.TemporaryDirectory() as tmp:
    for i in range(N):
        st = Store(os.path.join(tmp, f"d{i}.json"))
        st.set_settings(rand_settings())
        if maybe(0.5):
            st.set_farm("Hof", 50.5 + rnd.random(), 9 + rnd.random())
        grass = maybe(0.12)
        ids = []
        for j in range(rnd.randint(1, 2)):
            r = st.add_drawn(f"Schlag {j}", square(9.5 + rnd.random(), 50.2 + rnd.random(), rnd.choice([0.002, 0.004, 0.009])))
            ids.append(r["id"])
        fid = ids[0]
        if grass:
            st.set_kind(fid, "gruenland")
        if maybe(0.3):
            st.set_flags(fid, True)
        for _ in range(rnd.randint(0, 2)):
            try:
                st.add_sample(fid, rand_sample())
            except ValueError:
                pass
        if not grass and maybe(0.7):
            st.set_site(fid, rand_site())
        st.set_plan(fid, rand_grass() if grass else rand_plan())
        if len(ids) > 1 and maybe(0.5):
            st.set_plan(ids[1], rand_plan())
        f = st.field(fid)
        if maybe(0.3):
            tasks = st.detail(fid)["cycles"][0]["tasks"] if st.detail(fid)["cycles"] else []
            for t in tasks[:3]:
                f["plan"].setdefault("progress", {})[t["id"]] = {"done": maybe(0.5), "skipped": maybe(0.3), "done_at": "2025-08-01"}
            if tasks and maybe(0.5):
                f["plan"].setdefault("machines", {})[tasks[-1]["id"]] = {"width": 7.5, "speed": 11, "efficiency": 77}
        data = json.loads(json.dumps(st.data))
        out = {"overview": st.overview(), "settings": st.settings(), "detail": st.detail(fid)}
        if not grass:
            out["suggest_count"] = rnd.randint(1, 3)
            out["suggestion"] = st.suggestion(fid, out["suggest_count"])
            rot = (f["plan"] or {}).get("rotation", [])
            slot = rnd.randint(0, len(rot) + 1)
            out["slot"] = slot
            out["recommend"] = st.recommendation(fid, {"slot": slot})
        year = int(((f["plan"] or {}).get("start") or "2026-01-01")[:4]) if not grass else f["plan"]["year"]
        out["workload_year"] = year
        out["workload"] = st.workload(year)
        cases.append({"data": data, "fid": fid, "grass": grass, "out": json.loads(json.dumps(out))})

# Einzelfunktionen
units = {"parse_md": [], "clean_settings": [], "clean_sample": [], "clean_site": [], "fmt": [], "round": []}
for s in ["15.11.", "1.2.", "01.11", "11-15", "31.02.", "", "x", "5", "-5", "1.12.2025", " 3 . 4 ", "29.02."]:
    units["parse_md"].append([s, regions.parse_md(s)])


def err_or(fn, *a):
    try:
        return {"ok": fn(*a)}
    except (ValueError, TypeError, KeyError) as e:
        return {"error": str(e)}


for b in [{"land": "XX"}, {"shift_start": "40.1."}, {"animals": [{"name": "Kuh", "count": "-1"}]}, {"animals": [{"name": " ", "count": 3}]},
          {"land": "BY", "red_start": "1.10.", "red_end": "31.1.", "eco": 1}, {"animals": [{"name": "Schwein", "count": "12,5", "n_per_animal": "abc"}]}]:
    units["clean_settings"].append([b, err_or(clean_settings, b, {})])
for b in [{"date": "2024-01-01", "ph": "6,8", "p_class": "c"}, {"date": "x"}, {"date": "2024-01-01", "ph": "11"}, {"date": "2024-01-01", "k_class": "F"},
          {"date": "2023-05-05", "lime_need": "abc"}, {"date": "2023-05-05", "humus": "nan"}]:
    units["clean_sample"].append([b, err_or(clean_sample, b)])
for b in [{"soil_type": "Kies"}, {"ackerzahl": "0"}, {"ph": "6,5", "precip": "1e3", "temp": " 8 "}, {"elevation": "abc"}, {"irrigation": 1, "stones": ""}]:
    units["clean_site"].append([b, err_or(advisor.clean_site, b)])
for x, d in [(2.5, 0), (3.5, 0), (6.25, 1), (6.35, 1), (1234.5, 0), (52.5, 0), (-0.5, 0), (1200, 0), (7.45, 1), (0.125, 2), (12345678.25, 1)]:
    units["fmt"].append([x, d, advisor._fmt(x, d)])
for x, d in [(2.5, 0), (3.5, 0), (2.675, 2), (1.005, 2), (12.345, 1), (0.15, 1), (46.25, 1), (-1.5, 0), (99.995, 2)]:
    units["round"].append([x, d, round(x, d)])

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tests", "reference.json.gz")
with gzip.open(out, "wt", encoding="utf-8", compresslevel=9) as fh:
    json.dump({"cases": cases, "units": units}, fh, ensure_ascii=False)
print(f"{len(cases)} Szenarien geschrieben: {os.path.normpath(out)}")
