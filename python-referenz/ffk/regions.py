"""Bundesland-Hinweise und Düngesperrfristen.

WICHTIG: Rechtsstand = Recherche November 2026, ohne Gewähr. Das Düngerecht ändert sich
laufend (Rote Gebiete teils gerichtlich beanstandet, Sperrfristverschiebungen je Land/Landkreis).
Das Programm prüft nur Plausibilität und ersetzt weder Beratung noch Düngebedarfsermittlung.
Eigene Anpassungen: ~/FruchtfolgePlaner/regions_override.json (siehe load_overrides).
"""
from __future__ import annotations

import json
import os
from datetime import date

STAND = "November 2026"
DISCLAIMER = ("Hinweise nach Recherche (Stand " + STAND + "), ohne Gewähr. Maßgeblich sind Düngeverordnung, "
              "Landesrecht, Allgemeinverfügungen und deine Beratung/Behörde.")

LAENDER = {
    "BW": "Baden-Württemberg", "BY": "Bayern", "BE": "Berlin", "BB": "Brandenburg", "HB": "Bremen",
    "HH": "Hamburg", "HE": "Hessen", "MV": "Mecklenburg-Vorpommern", "NI": "Niedersachsen",
    "NW": "Nordrhein-Westfalen", "RP": "Rheinland-Pfalz", "SL": "Saarland", "SN": "Sachsen",
    "ST": "Sachsen-Anhalt", "SH": "Schleswig-Holstein", "TH": "Thüringen",
}

# Bundesweite Regeln (Düngeverordnung), nur belegte Punkte
RULES = [
    "Grünland, Dauergrünland und mehrjähriger Feldfutterbau (Aussaat bis 15.5.): keine N-haltigen Düngemittel vom 1.11. bis 31.1.",
    "Ackerland: keine N-Düngung ab Ernte der letzten Hauptfrucht bis 31.1. Ausnahmen u. a. für Winterraps, Zwischenfrüchte und Feldfutter (Aussaat bis 15.9.): max. 60 kg Gesamt-N/ha, davon max. 30 kg NH4-N.",
    "Festmist von Huf-/Klauentieren und Kompost: Sperrzeit 1.12. bis 15.1. Phosphat-haltige Dünger: ebenfalls 1.12. bis 15.1.",
    "Max. 170 kg Gesamt-N/ha und Jahr aus organischen Düngemitteln, betriebsbezogen.",
    "Flüssige organische Dünger auf bestelltem Ackerland und Grünland nur bodennah streifenförmig oder per Injektion.",
    "Vor dem Düngen Düngebedarfsermittlung erstellen und aufzeichnen.",
    "Keine Aufbringung auf überschwemmten, wassergesättigten, gefrorenen oder schneebedeckten Böden.",
    "Als Dauergrünland angemeldete Flächen müssen jedes Jahr landwirtschaftlich genutzt werden.",
    "Rote (nitratbelastete) Gebiete: Sperrfrist Grünland und Raps ab 1.10., Festmist/Kompost 1.11. bis 31.1., weitere Auflagen. Nicht jedes Bundesland hat aktuell Rote Gebiete.",
]

# Nur belegte Landesbesonderheiten (Quellen aus der Recherche)
LAND_INFO = {
    "BW": {"notes": ["Das Land verschiebt die Grünland-Sperrzeit in der Regel jährlich per Bekanntgabe des Ministeriums. Aktuelle Fassung prüfen."],
           "links": [("Pressemitteilung Sperrzeitverschiebung", "https://www.baden-wuerttemberg.de/de/service/presse/pressemitteilung/pid/sperrzeitverschiebung-fuer-das-aufbringen-von-duengemitteln-1")]},
    "BY": {"notes": ["Grünland-Sperrfristen werden regional per Allgemeinverfügung der Landwirtschaftsämter (je Landkreis/Regierungsbezirk) verschoben.",
                     "Die Ausweisung Roter Gebiete (AVDüV) wurde gerichtlich beanstandet, eine Neuausweisung ab 2026 gestoppt (Stand Herbst 2025). Aktuelles Amt fragen."],
           "links": [("LfL: Herbstdüngung Grünland", "https://www.lfl.bayern.de/mam/cms07/iab/dateien/2025_blw_heft_44_grünland_herbstdüngung_avdüv_aufgehoben.pdf")]},
    "SH": {"notes": ["Sperrfristverschiebung auf Grünland ist per Antrag bei der Landwirtschaftskammer möglich."],
           "links": [("Formblatt Sperrfristverschiebung (LKSH)", "https://www.lksh.de/fileadmin/PDFs/Landwirtschaft/Duengung/Formblatt_Sperrfristverschiebung_2025_26.pdf")]},
    "SN": {"notes": ["Nach dem Beschluss des Sächsischen OVG vom 20.05.2026 wurden Bezüge zu Nitratgebieten aus den Fachinformationen gestrichen."],
           "links": [("LfULG: Sperrzeiten nach DüV", "https://www.landwirtschaft.sachsen.de/download/Verbotszeitraeume_Sperrzeiten_nach_Duengeverordnung_AenderungDez20.pdf")]},
    "BB": {"notes": ["Das LELF Brandenburg stellt eine Übersicht der Sperrzeiten bereit."],
           "links": [("Merkblatt DüV Landkreis Spree-Neiße (Stand 03/2026)", "https://www.lkspn.de/media/file/landwirtschaftvortraege/merkblatt_duv.pdf")]},
}
GENERIC_NOTE = "Keine landesspezifischen Besonderheiten hinterlegt. Landesrecht und Beratung (Landwirtschaftskammer/-amt) prüfen."

N_KINDS = ("N", "mineral", "organic")
GRASS_DEFAULT = ((11, 1), (1, 31))
GRASS_RED = ((10, 1), (1, 31))
P_WINDOW = ((12, 1), (1, 15))


def load_overrides(path: str) -> None:
    """Optional: {"BY": {"notes": ["..."], "links": [["Titel", "https://..."]]}}"""
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as fh:
        for code, v in json.load(fh).items():
            if code in LAENDER:
                LAND_INFO[code] = {"notes": [str(n) for n in v.get("notes", [])],
                                   "links": [(str(a), str(b)) for a, b in v.get("links", [])]}


def info() -> dict:
    return {"stand": STAND, "disclaimer": DISCLAIMER, "rules": RULES,
            "laender": [{"code": c, "name": n, "notes": LAND_INFO.get(c, {}).get("notes", [GENERIC_NOTE]),
                         "links": LAND_INFO.get(c, {}).get("links", [])} for c, n in LAENDER.items()]}


def parse_md(s) -> tuple | None:
    """'TT.MM.' oder 'MM-TT' -> (Monat, Tag)."""
    s = str(s or "").strip()
    try:
        if "-" in s:
            m, d = s.split("-")[:2]
        else:
            d, m = s.strip(".").split(".")[:2]
        m, d = int(m), int(d)
        date(2001, m, d)
        return m, d
    except (ValueError, IndexError):
        return None


def _fmt(w):
    return f"{w[0][1]:02d}.{w[0][0]:02d}.–{w[1][1]:02d}.{w[1][0]:02d}."


def _periods(a: date, b: date, w):
    """Jahreswiederkehrende Sperrzeit w=((m1,d1),(m2,d2)) als konkrete Zeiträume im Bereich [a, b]."""
    for y in range(a.year - 1, b.year + 1):
        s = date(y, *w[0])
        e = date(y + 1, *w[1]) if w[1] < w[0] else date(y, *w[1])
        if a <= e and b >= s:
            yield s, e


def annotate(cycles, kind: str, red: bool = False, shift=None, land: str | None = None):
    """Hängt an Düngeaufgaben einen Sperrfrist-Hinweis (`note`) und ergänzt Zyklus-Warnungen."""
    from .crops import CROPS
    grass_w = GRASS_RED if red else GRASS_DEFAULT
    if shift and shift.get("start") and shift.get("end"):
        grass_w = (shift["start"], shift["end"])
    for ci, c in enumerate(cycles):
        crop = CROPS.get(c.crop)
        use_grass = kind == "gruenland" or (crop is not None and crop.group == "grass")
        hit = False
        for t in c.tasks:
            if t.kind not in N_KINDS and t.kind != "P":
                continue
            msgs = []
            if t.kind in N_KINDS:
                if use_grass:
                    if any(_periods(t.start, t.finish, grass_w)):
                        msgs.append(f"liegt in der Düngesperrzeit für Grünland/Feldfutter ({_fmt(grass_w)}).")
                elif c.start and not (2 <= c.start.month <= 5):
                    # Sperrzeit „ab Ernte der Hauptfrucht bis 31.1.“ gilt nur, wenn der Zyklus mit einer Ernte
                    # im Sommer/Herbst beginnt. Bei Planstart im Frühjahr (Übernahme, Sommerung) keine Sperrzeit.
                    end = date(c.start.year + 1, 1, 31) if c.start.month >= 2 else date(c.start.year, 1, 31)
                    if t.start <= end and t.finish >= c.start:
                        extra = ""
                        if crop is not None and (crop.name == "CANOLA" or crop.group == "cover"):
                            extra = " Für Raps/Zwischenfrüchte bei Aussaat bis 15.9. mit Düngebedarf Ausnahme möglich (max. 60 kg Gesamt-N, 30 kg NH4-N)."
                        msgs.append(f"liegt zwischen Ernte der Vorfrucht und 31.1.: N-Düngung grundsätzlich verboten.{extra}")
                if t.kind == "organic" and any(_periods(t.start, t.finish, P_WINDOW)):
                    msgs.append("fällt in die Sperrzeit für Festmist/Kompost (01.12.–15.01.).")
            if t.kind == "P" and any(_periods(t.start, t.finish, P_WINDOW)):
                msgs.append("liegt in der Sperrzeit für Phosphat (01.12.–15.01.).")
            if msgs:
                t.note = "Sperrfrist: " + " ".join(msgs) + " Land/Landkreis können abweichen."
                hit = True
        if hit:
            c.warnings.append("Düngeaufgaben liegen teilweise in einer Sperrfrist (⚠ in der Liste). Termine verschieben oder Ausnahmen prüfen.")
        if ci == 0:
            c.warnings.append("Vor dem Düngen: Düngebedarfsermittlung erstellen und dokumentieren.")
            if land and land in LAENDER:
                for n in LAND_INFO.get(land, {}).get("notes", []):
                    c.warnings.append(f"{LAENDER[land]}: {n}")
