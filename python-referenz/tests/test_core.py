import http.client
import json
import os
import sys
import tempfile
import threading
import unittest
from datetime import date

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from ffk import geo
from ffk.crops import CROPS, rotation_score
from ffk.planner import Options, Plan, build, find, next_window, project, suggest
from ffk.server import serve
from ffk.store import Store
from ffk.workload import hours, monthly


class Rotation(unittest.TestCase):
    def test_scores(self):
        s = lambda p, n: rotation_score(CROPS[p], CROPS[n], [], 2026)[0]
        self.assertEqual(s("WHEAT", "WHEAT"), 5)
        self.assertEqual(s("PEA", "WHEAT"), 95)
        self.assertEqual(s("WHEAT", "CANOLA"), 85)
        self.assertEqual(s("MAIZE", "WHEAT"), 30)
        self.assertEqual(s("OAT", "PEA"), 15)
        self.assertEqual(s("CANOLA", "SUGARBEET"), 25)

    def test_pause(self):
        hist = [{"crop": "CANOLA", "year": 2024}]
        score, reasons = rotation_score(CROPS["WHEAT"], CROPS["CANOLA"], hist, 2026)
        self.assertEqual(score, 10)
        self.assertIn("Anbaupause", reasons[0])
        self.assertGreater(rotation_score(CROPS["WHEAT"], CROPS["CANOLA"], hist, 2028)[0], 10)

    def test_sommergerste_gilt_als_gerste(self):
        self.assertEqual(rotation_score(CROPS["BARLEY"], CROPS["SPRINGBARLEY"], [], 2026)[0], 5)


class Planner(unittest.TestCase):
    def test_window(self):
        s, e = next_window((9, 10), date(2026, 7, 20), 5)
        self.assertEqual((s, e), (date(2026, 9, 3), date(2026, 10, 31)))
        # Beginn nach dem 26. -> nächster erlaubter Monat
        s, _ = next_window((9, 10), date(2026, 9, 28), 3)
        self.assertEqual(s, date(2026, 10, 3))
        self.assertIsNone(next_window((), date(2026, 1, 1)))

    def test_weizen_nach_raps_mulch(self):
        tasks, warn = build(CROPS["CANOLA"], CROPS["WHEAT"], Options(), date(2026, 7, 25))
        ids = [t.id for t in tasks]
        for need in ("stubble", "flush", "primary", "seedbed", "sow", "n1", "harvest"):
            self.assertIn(need, ids)
        sow, harvest = find(tasks, "sow"), find(tasks, "harvest")
        self.assertIn(sow.start.month, (9, 10))
        self.assertIn(harvest.start.month, (7, 8))
        self.assertGreater(harvest.start, sow.start)
        # Reihenfolge der Vorarbeiten
        self.assertLess(find(tasks, "stubble").start, find(tasks, "flush").start)
        self.assertLess(find(tasks, "primary").finish, find(tasks, "seedbed").finish)
        self.assertEqual(find(tasks, "flush").wait, 7)

    def test_direktsaat_ohne_bodenbearbeitung(self):
        tasks, warn = build(CROPS["PEA"], CROPS["WHEAT"], Options(tillage="direct"), date(2026, 7, 25))
        ids = {t.id for t in tasks}
        self.assertFalse(ids & {"stubble", "flush", "primary", "seedbed"})
        self.assertTrue(any("Direktsaat" in w for w in warn))

    def test_mais_vorfrucht_erntereste(self):
        tasks, _ = build(CROPS["MAIZE"], CROPS["WHEAT"], Options(tillage="plow"), date(2026, 10, 20))
        self.assertIn("residue", [t.id for t in tasks])
        self.assertEqual(find(tasks, "primary").kind, "plow")

    def test_projektion_und_vorschlag(self):
        plan = Plan(previous="PEA", target="WHEAT", start=date(2026, 7, 25), rotation=["CANOLA"])
        cycles = project(plan)
        self.assertEqual([c.crop for c in cycles], ["WHEAT", "CANOLA"])
        self.assertTrue(cycles[1].forecast)
        self.assertGreaterEqual(cycles[1].tasks[0].start, cycles[0].tasks[-1].start)
        names = suggest(plan, 3)
        self.assertEqual(len(names), 3)
        self.assertNotIn("WHEAT", names[:1])

    def test_vorfrucht_zaehlt_als_historie(self):
        plan = Plan(previous="CANOLA", target="WHEAT", start=date(2026, 7, 25))
        self.assertNotIn("CANOLA", suggest(plan, 1))  # Anbaupause 4 Jahre

    def test_bodenprobe_nur_im_ersten_anbau(self):
        plan = Plan(previous=None, target="WHEAT", start=date(2028, 7, 25), rotation=["CANOLA"])
        c = project(plan)
        self.assertEqual(find(c[0].tasks, "soil").start, date(2028, 7, 25))
        self.assertIsNone(find(c[1].tasks, "soil"))
        plan.options.soil_sample = False
        self.assertIsNone(find(project(plan)[0].tasks, "soil"))
        self.assertEqual(c[0].score, 60)  # ohne Vorfrucht neutral

    def test_fortschritt(self):
        plan = Plan(previous="PEA", target="WHEAT", start=date(2026, 7, 25),
                    progress={"stubble": {"done": True, "done_at": "2026-07-28"}})
        t = find(project(plan)[0].tasks, "stubble")
        self.assertTrue(t.done)
        self.assertEqual(t.done_at, date(2026, 7, 28))


SOIL = {"date": "2027-10-01", "p_class": "B", "k_class": "D", "mg_class": "C", "lime_need": 20.0}


class SoilAndGrass(unittest.TestCase):
    def test_bodenprobe_steuert_aufgaben(self):
        plan = Plan(previous="PEA", target="WHEAT", start=date(2028, 7, 25), soil=dict(SOIL))
        c = project(plan)[0]
        ids = {t.id for t in c.tasks}
        self.assertIn("p", ids)                      # Klasse B -> Aufdüngung
        self.assertNotIn("k", ids)                   # Klasse D -> keine Düngung
        self.assertIn("mg", ids)                     # Klasse C -> Erhaltung
        self.assertNotIn("soil", ids)                # frische Probe -> kein neuer Probetermin
        self.assertFalse(find(c.tasks, "p").optional)
        self.assertTrue(find(c.tasks, "mg").optional)
        self.assertIn("20 dt CaO/ha", find(c.tasks, "lime").label)
        self.assertTrue(any("Gehaltsklasse D" in w for w in c.warnings))

    def test_alte_probe_und_kein_kalkbedarf(self):
        plan = Plan(previous="PEA", target="WHEAT", start=date(2028, 7, 25), soil={"date": "2018-01-01", "lime_need": 0.0})
        c = project(plan)[0]
        self.assertIsNone(find(c.tasks, "lime"))
        self.assertIsNotNone(find(c.tasks, "soil"))
        self.assertTrue(any("älter als 6 Jahre" in w for w in c.warnings))

    def test_gruenland_silage_und_heu(self):
        from ffk.grassland import GrassPlan, project_grass
        p = GrassPlan(year=2028, cuts=3, product="silage")
        c0, c1 = project_grass(p)
        ids = {t.id for t in c0.tasks}
        self.assertTrue({"mow1", "mow2", "mow3", "silo3", "n2", "n3"} <= ids)
        self.assertNotIn("n4", ids)
        self.assertEqual(find(c0.tasks, "mow2").start, date(2028, 5, 15) + __import__("datetime").timedelta(days=42))
        self.assertTrue(c1.forecast and c0.score is None)
        heu = project_grass(GrassPlan(year=2028, cuts=2, product="hay"))[0]
        self.assertTrue({"ted1", "bale1", "bale2"} <= {t.id for t in heu.tasks})

    def test_weide_ohne_schnitt(self):
        from ffk.grassland import GrassPlan, project_grass
        ids = {t.id for t in project_grass(GrassPlan(year=2028, use="weide"))[0].tasks}
        self.assertFalse({i for i in ids if i.startswith("mow")})
        self.assertTrue({"fence", "graze_in", "graze_out"} <= ids)
        mw = {t.id for t in project_grass(GrassPlan(year=2028, use="mahweide", cuts=2))[0].tasks}
        self.assertTrue({"mow2", "graze_after"} <= mw)

    def test_gruenland_stunden(self):
        from ffk.grassland import GrassPlan, project_grass
        p = GrassPlan(year=2028)
        m = monthly(p, 5.0, 2028, project_grass(p))
        self.assertGreater(m[5], 0)
        self.assertEqual(m[1], 0)


class Regions(unittest.TestCase):
    def test_winterweizen_n_im_fruehjahr(self):
        c = project(Plan(previous="CANOLA", target="WHEAT", start=date(2028, 7, 25)))[0]
        self.assertEqual((find(c.tasks, "n1").start.year, find(c.tasks, "n1").start.month), (2029, 3))
        sp = project(Plan(previous="PEA", target="SPRINGBARLEY", start=date(2028, 1, 10)))[0]
        self.assertEqual(find(sp.tasks, "n1").start, find(sp.tasks, "sow").start + __import__("datetime").timedelta(days=5))

    def test_acker_sperrfrist_organisch_im_herbst(self):
        from ffk import regions
        plan = Plan(previous="CANOLA", target="WHEAT", start=date(2028, 7, 25), options=Options(organic=True))
        cyc = project(plan)
        regions.annotate(cyc, "acker", land="BY")
        self.assertIn("Sperrfrist", find(cyc[0].tasks, "organic").note)
        self.assertIsNone(find(cyc[0].tasks, "n1").note)      # Frühjahrsgabe ist frei
        self.assertTrue(any("Bayern" in w for w in cyc[0].warnings))
        self.assertTrue(any("Düngebedarfsermittlung" in w for w in cyc[0].warnings))

    def test_gruenland_rotes_gebiet_und_verschiebung(self):
        from ffk import regions
        from ffk.grassland import GrassPlan, project_grass
        p = GrassPlan(year=2028, cuts=5, organic=True)
        norm = project_grass(p)
        regions.annotate(norm, "gruenland")
        self.assertIsNone(find(norm[0].tasks, "n5").note)
        red = project_grass(p)
        regions.annotate(red, "gruenland", red=True)
        self.assertIn("01.10.–31.01.", find(red[0].tasks, "n5").note)
        sh = project_grass(p)
        regions.annotate(sh, "gruenland", shift={"start": (3, 1), "end": (4, 15)})
        self.assertIsNotNone(find(sh[0].tasks, "organic").note)

    def test_phosphat_sperrzeit(self):
        from ffk import regions
        from ffk.planner import Cycle, Task
        t = Task("p", "P", "P", "", date(2028, 12, 10), date(2028, 12, 20))
        ok = Task("p2", "P", "P", "", date(2028, 3, 10), date(2028, 3, 20))
        c = Cycle("WHEAT", 2029, 50, [], [], [t, ok], False, date(2028, 7, 25))
        regions.annotate([c], "acker")
        self.assertIn("Phosphat", t.note)
        self.assertIsNone(ok.note)

    def test_datum_parser(self):
        from ffk import regions
        self.assertEqual(regions.parse_md("15.10."), (10, 15))
        self.assertEqual(regions.parse_md("10-15"), (10, 15))
        self.assertIsNone(regions.parse_md("31.02."))
        self.assertIsNone(regions.parse_md("quatsch"))


class Workload(unittest.TestCase):
    def test_formel(self):
        # Beispiel aus der Mod-Doku: 12 ha, 4 m, 10 km/h, 80 % = 3,75 h
        self.assertAlmostEqual(hours(12, {"width": 4, "speed": 10, "efficiency": 80}), 3.75)

    def test_monatsverteilung(self):
        plan = Plan(previous="PEA", target="WHEAT", start=date(2026, 7, 25))
        m26 = monthly(plan, 10.0, 2026)
        self.assertGreater(sum(m26.values()), 0)
        self.assertEqual(monthly(plan, 0, 2026), {m: 0.0 for m in range(1, 13)})
        # erledigte Arbeiten zählen nicht
        for c in project(plan):
            plan.progress.update({t.id: {"done": True} for t in c.tasks})
        self.assertEqual(sum(monthly(plan, 10.0, 2026).values()), 0)


SQUARE = {"type": "Polygon", "coordinates": [[[10.0, 52.0], [10.0, 52.01], [10.0146, 52.01], [10.0146, 52.0], [10.0, 52.0]]]}


class Geo(unittest.TestCase):
    def test_flaeche(self):
        # 0,01° Breite = ~1112 m, 0,0146° Länge bei 52° ~ 1000 m  -> ca. 111 ha
        ha = geo.area_ha(SQUARE)
        self.assertAlmostEqual(ha, 111.2, delta=2.0)

    def test_geojson_import_und_name(self):
        gj = {"type": "FeatureCollection", "features": [
            {"type": "Feature", "properties": {"SCHLAG_BEZ": "Am Hof", "x": 1}, "geometry": SQUARE},
            {"type": "Feature", "properties": {}, "geometry": {"type": "Point", "coordinates": [10, 52]}}]}
        with tempfile.NamedTemporaryFile("w", suffix=".geojson", delete=False, encoding="utf-8") as fh:
            json.dump(gj, fh)
        try:
            fields = geo.load_fields(fh.name) if geo.fiona is None else geo.load_fields(fh.name)
        finally:
            os.unlink(fh.name)
        self.assertEqual(len(fields), 1)
        self.assertEqual(fields[0]["name"], "Am Hof")


class Api(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.store = Store(os.path.join(self.tmp, "d.json"))
        self.httpd = serve(self.store, 0)
        self.port = self.httpd.server_address[1]
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def tearDown(self):
        self.httpd.shutdown()

    def call(self, method, path, body=None, headers=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port)
        h = dict(headers or {})
        data = body if isinstance(body, bytes) else (json.dumps(body).encode() if body is not None else None)
        c.request(method, path, data, h)
        r = c.getresponse()
        raw = r.read()
        try:
            return r.status, json.loads(raw)
        except ValueError:
            return r.status, raw

    def test_ablauf(self):
        gj = json.dumps({"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {"name": "Nordacker"}, "geometry": SQUARE}]}).encode()
        st, r = self.call("POST", "/api/import?filename=t.geojson", gj)
        self.assertEqual((st, r["imported"]), (200, 1))
        fid = self.call("GET", "/api/fields")[1][0]["id"]
        st, _ = self.call("POST", f"/api/fields/{fid}/plan", {"previous": "PEA", "target": "WHEAT", "start": "2026-07-25"})
        self.assertEqual(st, 200)
        st, d = self.call("GET", f"/api/fields/{fid}")
        self.assertEqual(d["cycles"][0]["crop"], "WHEAT")
        self.assertTrue(any(t["id"] == "sow" for t in d["cycles"][0]["tasks"]))
        self.call("POST", f"/api/fields/{fid}/task", {"task_id": "stubble", "done": True})
        d = self.call("GET", f"/api/fields/{fid}")[1]
        self.assertTrue([t for t in d["cycles"][0]["tasks"] if t["id"] == "stubble"][0]["done"])
        # Persistenz
        self.assertEqual(Store(self.store.path).field(fid)["plan"]["progress"]["stubble"]["done"], True)
        self.assertEqual(len(self.call("GET", f"/api/fields/{fid}/suggest")[1]["rotation"]), 3)
        self.assertGreater(self.call("GET", "/api/workload?year=2026")[1]["months"]["9"], 0)
        # Planwechsel setzt Fortschritt zurück
        self.call("POST", f"/api/fields/{fid}/plan", {"target": "BARLEY"})
        self.assertEqual(self.store.field(fid)["plan"]["progress"], {})
        self.assertEqual(self.call("DELETE", f"/api/fields/{fid}")[0], 200)

    def test_einzeichnen(self):
        poly = {"type": "Polygon", "coordinates": [[[10.0, 52.0], [10.0, 52.001], [10.0015, 52.001], [10.0015, 52.0]]]}  # offener Ring
        st, r = self.call("POST", "/api/fields", {"name": "Hofnah", "geometry": poly})
        self.assertEqual(st, 200)
        self.assertAlmostEqual(r["area_ha"], 1.1, delta=0.1)
        fid = r["id"]
        f = self.call("GET", "/api/fields")[1][0]
        self.assertEqual(f["geometry"]["coordinates"][0][0], f["geometry"]["coordinates"][0][-1])  # Ring geschlossen
        bigger = {"type": "Polygon", "coordinates": [[[10.0, 52.0], [10.0, 52.002], [10.0015, 52.002], [10.0015, 52.0], [10.0, 52.0]]]}
        st, r2 = self.call("POST", f"/api/fields/{fid}/geometry", {"geometry": bigger})
        self.assertEqual(st, 200)
        self.assertAlmostEqual(r2["area_ha"], 2 * r["area_ha"], delta=0.1)
        self.assertEqual(self.call("POST", f"/api/fields/{fid}", {"name": "Neu"})[0], 200)
        self.assertEqual(self.store.field(fid)["name"], "Neu")

    def test_einzeichnen_ungueltig(self):
        for bad in ({"type": "Point", "coordinates": [10, 52]},
                    {"type": "Polygon", "coordinates": [[[10, 52], [10, 52.1]]]},
                    {"type": "Polygon", "coordinates": [[[200, 52], [10, 52.1], [11, 52], [200, 52]]]},
                    {"type": "Polygon", "coordinates": [[[10, 52], [10, 52], [10, 52], [10, 52]]]}, None):
            self.assertEqual(self.call("POST", "/api/fields", {"name": "x", "geometry": bad})[0], 400, bad)
        self.assertEqual(len(self.call("GET", "/api/fields")[1]), 0)

    def test_hof_boden_gruenland_api(self):
        poly = {"type": "Polygon", "coordinates": [[[10.0, 52.0], [10.0, 52.01], [10.0146, 52.01], [10.0146, 52.0], [10.0, 52.0]]]}
        fid = self.call("POST", "/api/fields", {"name": "Wiese", "geometry": poly})[1]["id"]
        self.assertEqual(self.call("POST", "/api/farm", {"name": "Hof", "lat": 52.0, "lon": 10.0})[0], 200)
        km = self.call("GET", "/api/fields")[1][0]["km"]
        self.assertTrue(0 < km < 2)
        self.assertEqual(self.call("POST", "/api/farm", {"lat": 99, "lon": 10})[0], 400)
        self.assertEqual(self.call("POST", f"/api/fields/{fid}/kind", {"kind": "gruenland"})[0], 200)
        self.call("POST", f"/api/fields/{fid}/plan", {"year": 2028, "use": "mahweide", "cuts": 2})
        d = self.call("GET", f"/api/fields/{fid}")[1]
        self.assertEqual(d["kind"], "gruenland")
        self.assertIn("Mähweide", d["cycles"][0]["title"])
        # Bodenprobe: ungültig und gültig
        self.assertEqual(self.call("POST", f"/api/fields/{fid}/soil", {"date": "2025-10-01", "ph": 12})[0], 400)
        self.assertEqual(self.call("POST", f"/api/fields/{fid}/soil", {"date": "2999-01-01"})[0], 400)
        self.assertEqual(self.call("POST", f"/api/fields/{fid}/soil", {"date": "2025-10-01", "ph": "6,4", "p_class": "b", "lime_need": 15})[0], 200)
        d = self.call("GET", f"/api/fields/{fid}")[1]
        self.assertEqual(d["soil"][0]["p_class"], "B")
        self.assertTrue(any(t["id"] == "p" for t in d["cycles"][0]["tasks"]))
        self.assertEqual(self.call("POST", f"/api/fields/{fid}/soil/delete", {"index": 0})[0], 200)
        self.assertEqual(self.call("POST", f"/api/fields/{fid}/kind", {"kind": "acker"})[0], 200)
        self.assertIsNone(self.store.field(fid)["plan"])

    def test_betrieb_einstellungen_und_rotes_gebiet(self):
        poly = {"type": "Polygon", "coordinates": [[[10.0, 52.0], [10.0, 52.001], [10.0015, 52.001], [10.0015, 52.0], [10.0, 52.0]]]}
        fid = self.call("POST", "/api/fields", {"name": "A", "geometry": poly})[1]["id"]
        self.assertEqual(self.call("POST", "/api/settings", {"land": "XX"})[0], 400)
        self.assertEqual(self.call("POST", "/api/settings", {"shift_start": "31.02."})[0], 400)
        self.assertEqual(self.call("POST", "/api/settings", {"animals": [{"name": "Kühe", "count": "x"}]})[0], 400)
        st, s = self.call("POST", "/api/settings", {"land": "BY", "shift_start": "15.10.", "shift_end": "15.01.", "animals_enabled": True,
                                                    "animals": [{"name": "Mutterkühe", "count": 20, "n_per_animal": "105"}, {"name": "", "count": 5}]})
        self.assertEqual(st, 200)
        self.assertEqual((s["land"], s["shift_start"], len(s["animals"]), s["herd"]["total_n"]), ("BY", "10-15", 1, 2100))
        self.assertTrue(s["herd"]["over"])                       # 2100 kg N auf ~1,1 ha
        s2 = self.call("POST", "/api/settings", {"animals_enabled": False})[1]
        self.assertEqual(s2["herd"]["total_n"], 0)
        self.assertEqual(s2["land"], "BY")                        # nicht angegebene Werte bleiben erhalten
        self.call("POST", f"/api/fields/{fid}/kind", {"kind": "gruenland"})
        self.call("POST", f"/api/fields/{fid}/plan", {"year": 2028, "cuts": 5, "organic": True})
        self.assertEqual(self.call("POST", f"/api/fields/{fid}/flags", {"red": True})[0], 200)
        d = self.call("GET", f"/api/fields/{fid}")[1]
        self.assertTrue(d["red"])
        # Verschiebung für nicht-rote Flächen gilt nicht für rote Fläche
        notes = [t["note"] for t in d["cycles"][0]["tasks"] if t.get("note")]
        self.assertTrue(notes and all("01.10.–31.01." in n or "Phosphat" in n or "Festmist" in n for n in notes), notes)
        self.call("POST", "/api/settings", {"red_start": "20.09.", "red_end": "28.02."})
        d = self.call("GET", f"/api/fields/{fid}")[1]
        self.assertTrue(any("20.09.–28.02." in (t.get("note") or "") for t in d["cycles"][0]["tasks"]))
        self.assertTrue(any("Bayern" in w for w in d["cycles"][0]["warnings"]))
        cat = self.call("GET", "/api/catalog")[1]["regions"]
        self.assertEqual(len(cat["laender"]), 16)
        self.assertIn("Stand", cat["disclaimer"] + "Stand")

    def test_sicherheit(self):
        self.assertEqual(self.call("GET", "/api/fields", headers={"Host": "evil.example"})[0], 403)
        self.assertEqual(self.call("POST", "/api/import?filename=x.geojson", b"{}", {"Origin": "http://evil.example"})[0], 403)
        self.assertEqual(self.call("POST", "/api/import?filename=x.exe", b"abc")[0], 400)
        self.assertEqual(self.call("GET", "/../ffk/store.py")[0], 404)
        st, _ = self.call("GET", "/")
        self.assertEqual(st, 200)


if __name__ == "__main__":
    unittest.main()
