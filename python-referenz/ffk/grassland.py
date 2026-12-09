"""Dauergrünland: Jahresplan statt Fruchtfolge.

Mähwiese, Mähweide oder Weide mit 0-5 Schnitten, Silage oder Heu, Düngung, Pflege
und Weideführung. Termine sind Richtwerte (Mitteleuropa, Vegetationsbeginn ca. März) und
hängen von Standort, Höhenlage und Wetter ab. Mengen werden nicht berechnet.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta

from .planner import Cycle, Task, apply_progress, soil_fresh, soil_tasks, Options

USES = {"wiese": "Mähwiese", "mahweide": "Mähweide", "weide": "Weide"}
PRODUCTS = {"silage": "Silage", "hay": "Heu"}
LEGAL = ("Dauergrünland: Umbruch oder Neuansaat ist rechtlich stark eingeschränkt "
         "(Genehmigung/Verbot prüfen). Auflagen aus Förderung oder Naturschutz beachten.")


@dataclass
class GrassPlan:
    year: int = field(default_factory=lambda: date.today().year)
    use: str = "wiese"
    cuts: int = 3
    first_cut: str = "05-15"       # MM-TT
    interval: int = 42             # Tage zwischen den Schnitten
    product: str = "silage"
    organic: bool = False
    fertilizer: str = "mineral"
    overseed: bool = True
    soil_sample: bool = True
    progress: dict = field(default_factory=dict)
    machines: dict = field(default_factory=dict)
    soil: dict | None = field(default=None, repr=False)

    @staticmethod
    def from_json(d: dict | None) -> "GrassPlan":
        d = d or {}
        p = GrassPlan()
        p.year = int(d.get("year", p.year))
        p.use = d.get("use") if d.get("use") in USES else "wiese"
        p.cuts = max(0, min(5, int(d.get("cuts", 3))))
        fc = str(d.get("first_cut", "05-15"))
        try:
            date(2001, int(fc[:2]), int(fc[3:5]))
            p.first_cut = fc[:5]
        except (ValueError, IndexError):
            p.first_cut = "05-15"
        p.interval = max(21, min(90, int(d.get("interval", 42))))
        p.product = d.get("product") if d.get("product") in PRODUCTS else "silage"
        p.organic = bool(d.get("organic", False))
        p.fertilizer = d.get("fertilizer") if d.get("fertilizer") in ("mineral", "npk") else "mineral"
        p.overseed = bool(d.get("overseed", True))
        p.soil_sample = bool(d.get("soil_sample", True))
        p.progress = d.get("progress", {})
        p.machines = d.get("machines", {})
        return p

    def to_json(self) -> dict:
        return {"year": self.year, "use": self.use, "cuts": self.cuts, "first_cut": self.first_cut,
                "interval": self.interval, "product": self.product, "organic": self.organic,
                "fertilizer": self.fertilizer, "overseed": self.overseed, "soil_sample": self.soil_sample,
                "progress": self.progress, "machines": self.machines}


def build_year(p: GrassPlan, year: int, first: bool):
    tasks: list[Task] = []
    warnings = [LEGAL]

    def D(m, d):
        return date(year, m, d)

    def add(tid, kind, label, detail, start, finish=None, after=None, optional=False):
        t = Task(tid, kind, label, detail, start, finish or start + timedelta(days=6), after, optional)
        tasks.append(t)
        return t

    cuts = 0 if p.use == "weide" else max(1, p.cuts)
    k = "N" if p.fertilizer == "npk" else "mineral"
    opt = Options(fertilizer=p.fertilizer)

    if p.soil_sample and first and not soil_fresh(p.soil, D(3, 1)):
        add("soil", "soil", "Bodenprobe ziehen (pH, P, K, Mg)",
            "Vor Kalk und Grunddüngung; Probenahme nach Vorgabe des Labors. Bis zum Ergebnis keine Kalk-/P-/K-Gabe planen.", D(2, 15), D(3, 10), None, True)
    if p.soil and not soil_fresh(p.soil, D(3, 1)):
        warnings.append("Die Bodenprobe ist älter als 6 Jahre – neue Probe einplanen.")

    add("drag", "drag", "Schleppen / Abschleppen", "Maulwurfshaufen und Reste verteilen, Narbe lüften; nur bei abgetrocknetem Boden.", D(3, 5), D(3, 25), None, True)
    add("roll", "roll", "Walzen", "Nur bei tragfähigem Boden; drückt aufgefrorene Narbe an.", D(3, 15), D(4, 5), None, True)
    soil_tasks(add, p.soil, opt, (D(2, 15), D(3, 15)), (D(3, 1), D(3, 31)), warnings)
    if p.organic:
        add("organic", "organic", "Gülle / Gärrest ausbringen (Frühjahr)",
            "Bodennah und nur bei aufnahmefähigem Boden; Sperrfristen und Düngebedarfsermittlung beachten; N anrechnen.", D(3, 5), D(4, 10), None, True)
    add("n1", k, "Stickstoff: erste Gabe (Vegetationsbeginn)" if k == "N" else "Mineraldünger: erste Gabe",
        "Nur nach Bedarf; organische Düngung anrechnen; Sperrfristen beachten. Vegetationsbeginn hängt von Region und Höhenlage ab.", D(3, 1), D(3, 25), None, True)

    last_cut = None
    for i in range(1, cuts + 1):
        c = date(year, int(p.first_cut[:2]), int(p.first_cut[3:5])) + timedelta(days=(i - 1) * p.interval)
        last_cut = c
        mow = add(f"mow{i}", "mow", f"Schnitt {i}: Mähen",
                  "Termin nach Wuchsstadium und Wetter; Schnitthöhe nicht zu tief (Richtwert ca. 7 cm). Bei Auflagen Mähtermine einhalten.", c, c + timedelta(days=2))
        if p.product == "hay":
            ted = add(f"ted{i}", "tedder", f"Schnitt {i}: Heu zetten / wenden", "Mehrfach wenden, bis das Heu lagerfähig trocken ist.", c + timedelta(days=1), c + timedelta(days=4), mow.id)
            wind = add(f"wind{i}", "windrow", f"Schnitt {i}: Schwaden", "Erst bei ausreichend trockenem Futter.", c + timedelta(days=3), c + timedelta(days=5), ted.id)
            add(f"bale{i}", "baling", f"Schnitt {i}: Heu pressen und einfahren", "Nur bei Lagerfeuchte; sonst Schimmel- und Brandgefahr.", c + timedelta(days=4), c + timedelta(days=7), wind.id)
        else:
            wind = add(f"wind{i}", "windrow", f"Schnitt {i}: Schwaden (angewelkt)", "Anwelken auf passenden TM-Gehalt; Verschmutzung vermeiden.", c + timedelta(days=1), c + timedelta(days=3), mow.id)
            add(f"silo{i}", "forage", f"Schnitt {i}: Silage bergen", "Zügig verdichten und luftdicht abdecken.", c + timedelta(days=1), c + timedelta(days=4), wind.id)
        if i < cuts:
            add(f"n{i + 1}", k, f"Stickstoff nach Schnitt {i}" if k == "N" else f"Mineraldünger nach Schnitt {i}",
                "Nur nach Bedarf, zeitnah nach dem Schnitt; Sperrfristen beachten.", c + timedelta(days=5), c + timedelta(days=14), mow.id, True)

    if p.use in ("mahweide", "weide"):
        add("fence", "fence", "Zaun und Tränke kontrollieren", "Vor dem Auftrieb: Zaun, Weidetor, Wasserversorgung, Schutz vor Giftpflanzen prüfen.", D(4, 1), D(4, 19))
        if p.use == "weide":
            add("graze_in", "graze", "Auftrieb / Weidebeginn", "Erst bei ausreichend abgetrocknetem, tragfähigem Boden und Aufwuchs; Umtriebsweide schont die Narbe.", D(4, 20), D(5, 10), "fence")
            add("mulchw", "mulch", "Weidereste mähen / mulchen", "Nach dem Abfressen: Geilstellen und Unkraut zurückschneiden.", D(7, 1), D(7, 20), None, True)
        else:
            start = (last_cut or D(6, 1)) + timedelta(days=7)
            add("graze_after", "graze", "Nachweide nach dem letzten Schnitt", "Kurze Besatzzeiten, Narbenschäden bei Nässe vermeiden.", start, min(start + timedelta(days=60), D(10, 15)), "fence")
        add("graze_out", "graze", "Abtrieb", "Bei nasser Witterung früher; Trittschäden vermeiden.", D(10, 15), D(10, 31))
    add("weed", "weed", "Ampfer und Problemunkräuter regulieren", "Einzelpflanzen bekämpfen; Pflanzenschutzvorgaben und Auflagen beachten.", D(5, 20), D(6, 30), None, True)
    if p.overseed:
        add("overseed", "overseed", "Nachsaat bei Lücken", "Nur bei lückiger Narbe; geeignete Grünlandmischung; Auflagen beachten.", D(8, 20), D(9, 20), None, True)
    add("mulch", "mulch", "Pflegeschnitt / Reste mulchen", "Nur bei Bedarf und soweit Auflagen es erlauben.", D(9, 15), D(10, 15), None, True)
    add("check", "advisory", "Narbe kontrollieren", "Gräser, Kräuter, Leguminosen, Lücken und Verunkrautung beurteilen.", D(9, 1), D(9, 14), None, True)
    tasks.sort(key=lambda t: (t.start, t.finish))
    return tasks, warnings


def project_grass(p: GrassPlan) -> list[Cycle]:
    cycles = []
    for i, year in enumerate((p.year, p.year + 1)):
        tasks, warnings = build_year(p, year, first=(i == 0))
        if i == 0:
            apply_progress(tasks, p.progress)
        cycles.append(Cycle("GRUENLAND", year, None, [], warnings, tasks, i > 0))
    return cycles
