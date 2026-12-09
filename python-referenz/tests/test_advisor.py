import json
import os
import sys
import tempfile
import unittest
from datetime import date

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from ffk import advisor, geo, regions
from ffk.crops import CROPS, rotation_score
from ffk.planner import Plan, find, project, suggest
from ffk.store import Store


def titles(r, n=5):
    return [i["crop"] for i in r["items"][:n]]


class Fehlerbehebungen(unittest.TestCase):
    def test_raps_nach_weizen_in_derselben_saison(self):
        c = project(Plan(previous="PEA", target="WHEAT", start=date(2026, 7, 25), rotation=["CANOLA"]))
        self.assertEqual(find(c[1].tasks, "sow").start.year, 2027)  # früher: erst 2028
        self.assertEqual(c[1].year, 2028)
        self.assertTrue(c[1].warnings[0].startswith("Enge Folge"))

    def test_weizen_nach_rueben_und_mais(self):
        for vor in ("SUGARBEET", "MAIZE"):
            c = project(Plan(previous="WHEAT", target=vor, start=date(2026, 7, 25), rotation=["WHEAT"]))
            self.assertEqual(c[1].year, 2028, vor)  # Saat im Herbst 2027, nicht erst 2028

    def test_keine_sperrfrist_bei_fruehjahrsstart(self):
        c = project(Plan(previous="WHEAT", target="SPRINGBARLEY", start=date(2028, 2, 15)))
        regions.annotate(c, "acker")
        self.assertIsNone(find(c[0].tasks, "n1").note)

    def test_silomais_gilt_als_mais(self):
        self.assertEqual(rotation_score(CROPS["MAIZE"], CROPS["SILAGEMAIZE"], [], 2026)[0], 5)
        self.assertEqual(rotation_score(CROPS["SILAGEMAIZE"], CROPS["WHEAT"], [], 2026)[0], 30)

    def test_mais_nach_getreide_und_raps_vor_weizen(self):
        self.assertEqual(rotation_score(CROPS["WHEAT"], CROPS["MAIZE"], [], 2026)[0], 70)
        self.assertEqual(rotation_score(CROPS["CANOLA"], CROPS["WHEAT"], [], 2026)[0], 90)

    def test_historie_wird_geprueft(self):
        p = Plan.from_json({"history": [{"crop": "WHEAT", "year": "2024"}, {"crop": "XX", "year": 2023},
                                        {"crop": "RYE", "year": "abc"}, "kaputt", {"crop": "CANOLA", "year": 2024}]})
        self.assertEqual(p.history, [{"crop": "CANOLA", "year": 2024}])

    def test_geojson_nicht_wgs84(self):
        if geo.fiona is not None:
            self.skipTest("Fiona installiert")
        gj = {"type": "Feature", "properties": {}, "geometry": {"type": "Polygon", "coordinates": [
            [[600000, 5760000], [600100, 5760000], [600100, 5760100], [600000, 5760000]]]}}
        with tempfile.NamedTemporaryFile("w", suffix=".geojson", delete=False) as fh:
            json.dump(gj, fh)
        try:
            with self.assertRaises(RuntimeError):
                geo.load_fields(fh.name)
        finally:
            os.unlink(fh.name)


PLAN = dict(previous="WHEAT", target="WHEAT", start=date(2026, 7, 25),
            history=[{"crop": "CANOLA", "year": 2024}, {"crop": "WHEAT", "year": 2025}])
SAND = {"soil_type": "Sand", "ackerzahl": 22, "ph": 5.4, "precip": 520, "temp": 9.3, "elevation": 60}
LOESS = {"soil_type": "schluffiger Lehm", "ackerzahl": 85, "ph": 7.0, "precip": 600, "temp": 9.5, "elevation": 120}


class Empfehler(unittest.TestCase):
    def rec(self, site, farm=None, red=False, **kw):
        return advisor.recommend(Plan(**{**PLAN, **kw}), site, farm or {}, red)

    def test_jede_kultur_mit_begruendung_und_nachteilen(self):
        r = self.rec(LOESS, {"c_beet": True})
        self.assertEqual(len(r["items"]), len(advisor.CANDIDATES))
        for it in r["items"]:
            self.assertTrue(it["pros"] and it["cons_general"], it["crop"])
            self.assertIn(it["category"], ("sehr empfehlenswert", "empfehlenswert", "bedingt geeignet", "nicht empfohlen"))
        self.assertEqual(r["items"][0]["crop"], "SUGARBEET")

    def test_sandstandort(self):
        r = self.rec(SAND)
        top = titles(r)
        self.assertIn("LUPIN", top)
        wheat = next(i for i in r["items"] if i["crop"] == "WHEAT")
        self.assertEqual(wheat["category"], "nicht empfohlen")
        self.assertTrue(any("Bodenart Sand" in c for c in wheat["cons_site"]))

    def test_vertragskulturen_ohne_vertrag(self):
        beet = next(i for i in self.rec(LOESS)["items"] if i["crop"] == "SUGARBEET")
        self.assertLessEqual(beet["score"], 35)
        self.assertTrue(any("Lieferrecht" in c for c in beet["cons_site"]))

    def test_kohlhernie_und_anbaupause(self):
        r = self.rec({**LOESS, "clubroot": True}, history=[])
        canola = next(i for i in r["items"] if i["crop"] == "CANOLA")
        self.assertLessEqual(canola["score"], 35)
        r = self.rec(LOESS)  # Raps 2024 -> Pause nicht erreicht
        self.assertLessEqual(next(i for i in r["items"] if i["crop"] == "CANOLA")["score"], 25)

    def test_rotes_gebiet_und_oeko(self):
        base = next(i for i in self.rec(LOESS)["items"] if i["crop"] == "PEA")
        red = next(i for i in self.rec(LOESS, {"eco": True}, red=True)["items"] if i["crop"] == "PEA")
        self.assertGreater(red["site"], base["site"])
        self.assertTrue(any("Rotes Gebiet" in p for p in red["pros"]))

    def test_kuehle_lage(self):
        r = self.rec({**LOESS, "temp": 6.0, "elevation": 700})
        soy = next(i for i in r["items"] if i["crop"] == "SOYBEAN")
        self.assertTrue(any("Zu kühl" in c for c in soy["cons_site"]))

    def test_fehlende_angaben_und_bodenprobe(self):
        s, src = advisor.effective_site({}, {"date": "2025-01-01", "soil_type": "Lehm", "ph": 6.5})
        self.assertEqual((s["soil_type"], s["ph"]), ("Lehm", 6.5))
        self.assertEqual(len(src), 2)
        self.assertTrue(advisor.missing_hints(s))
        with self.assertRaises(ValueError):
            advisor.clean_site({"ackerzahl": 500})
        with self.assertRaises(ValueError):
            advisor.clean_site({"soil_type": "Beton"})

    def test_folgekultur_slot(self):
        r = advisor.recommend(Plan(previous="PEA", target="WHEAT", start=date(2026, 7, 25)), LOESS, {}, False, slot=1)
        self.assertEqual(r["previous"], "Winterweizen")

    def test_vorschlag_standortbezogen(self):
        plan = Plan(**PLAN)
        site, _ = advisor.effective_site(SAND, None)
        names = suggest(plan, 3, advisor.scorer_for(site, {}, False))
        self.assertEqual(len(names), 3)
        self.assertNotIn("SUGARBEET", names)


SQUARE = {"type": "Polygon", "coordinates": [[[10.0, 52.0], [10.0, 52.01], [10.0146, 52.01], [10.0146, 52.0], [10.0, 52.0]]]}


class StoreEmpfehlung(unittest.TestCase):
    def test_ablauf(self):
        st = Store(os.path.join(tempfile.mkdtemp(), "d.json"))
        fid = st.add_drawn("A", SQUARE)["id"]
        st.set_settings({"c_beet": True, "forage": True})
        self.assertTrue(st.settings()["c_beet"])
        r = st.recommendation(fid, {"site": LOESS, "plan": {"previous": "WHEAT", "target": "BARLEY", "start": "2026-07-25"}})
        self.assertEqual(r["previous"], "Winterweizen")
        self.assertEqual(st.field(fid)["site"]["ackerzahl"], 85)           # Standort gespeichert
        self.assertIsNone(st.field(fid)["plan"])                            # Plan nicht verändert
        st.set_plan(fid, {"previous": "WHEAT", "target": "BARLEY", "start": "2026-07-25"})
        self.assertEqual(len(st.suggestion(fid, 3)), 3)
        self.assertIn("site", st.detail(fid))
        st.set_kind(fid, "gruenland")
        with self.assertRaises(ValueError):
            st.recommendation(fid, {})

    def test_defekte_datei(self):
        d = tempfile.mkdtemp()
        p = os.path.join(d, "d.json")
        with open(p, "w") as fh:
            fh.write("{kaputt")
        st = Store(p)
        self.assertEqual(st.data["fields"], [])
        self.assertTrue(os.path.exists(p + ".defekt"))


if __name__ == "__main__":
    unittest.main()
