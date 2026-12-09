"""Arbeitsplan je Kultur (Port von Planner.lua, mit echten Kalendertagen).

Der Mod rechnet in 28-Tage-Spielmonaten; hier entspricht ein Spieltag einem
echten Tag (Arbeitsfenster 3/5/7/10 Tage, 2 Tage Puffer, 7 Tage Wartezeit für
Ausfallaufwuchs).
"""
from __future__ import annotations

import calendar
from dataclasses import dataclass, field, asdict
from datetime import date, timedelta

from .crops import Crop, CROPS, rotation_score, SUGGESTABLE

WORK_CHOICES = (3, 5, 7, 10)
TILLAGE = {"plow": "Pflug", "mulch": "Mulchsaat", "direct": "Direktsaat", "reduced": "Reduzierte Bodenbearbeitung"}


@dataclass
class Options:
    tillage: str = "mulch"
    work_days: int = 5
    stones: bool = False
    cover: bool = False
    organic: bool = False
    fertilizer: str = "mineral"  # "mineral" | "npk"
    soil_sample: bool = True     # Bodenprobe als erster Schritt (nur erster Anbau)

    @staticmethod
    def from_dict(d: dict | None) -> "Options":
        o = Options()
        for k, v in (d or {}).items():
            if hasattr(o, k):
                setattr(o, k, v)
        if o.tillage not in TILLAGE:
            o.tillage = "mulch"
        o.work_days = o.work_days if o.work_days in WORK_CHOICES else 5
        return o


CLASS_TXT = {"A": "sehr niedrig", "B": "niedrig", "C": "optimal", "D": "hoch", "E": "sehr hoch"}
SOIL_MAX_AGE_YEARS = 6


def soil_fresh(soil, now: date) -> bool:
    """Bodenprobe vorhanden und höchstens 6 Jahre alt?"""
    if not soil or not soil.get("date"):
        return False
    return (now - date.fromisoformat(soil["date"])).days / 365.25 <= SOIL_MAX_AGE_YEARS


def soil_tasks(add, soil, opt, lime_win, pk_win, warnings):
    """Kalk-/P-/K-/Mg-Aufgaben aus der Bodenprobe (qualitativ, keine Mengenempfehlung)."""
    need = (soil or {}).get("lime_need")
    if need is None:
        add("lime", "lime", "Kalk nach Bodenprobe", "Bedarf anhand pH, Bodenart und Kultur bestimmen. Nicht unmittelbar mit ammoniumhaltigen Düngern mischen.", *lime_win, None, True)
    elif need > 0:
        add("lime", "lime", "Kalkung: ca. " + f"{need:g}".replace(".", ",") + " dt CaO/ha (Laborempfehlung)",
            "Empfehlung aus der Bodenprobe; bei hohen Mengen auf mehrere Gaben verteilen. Nicht unmittelbar mit ammoniumhaltigen Düngern mischen.", *lime_win, None, False)
    else:
        warnings.append("Kalk: laut Bodenprobe kein Bedarf.")
    for nut, key, name in (("P", "p", "Phosphor"), ("K", "k", "Kalium"), ("Mg", "mg", "Magnesium")):
        cls = (soil or {}).get(key + "_class")
        tid = key
        if cls in ("D", "E"):
            warnings.append(f"{name}: Gehaltsklasse {cls} ({CLASS_TXT[cls]}) – keine Düngung nötig.")
        elif cls in ("A", "B"):
            add(tid, nut, f"{name}: Aufdüngung (Klasse {cls}, {CLASS_TXT[cls]})",
                "Ziel Gehaltsklasse C. Menge aus Düngebedarfsermittlung und Laborempfehlung; Aufdüngung ggf. auf mehrere Jahre verteilen.", *pk_win, None, False)
        elif cls == "C":
            add(tid, nut, f"{name}: Erhaltungsdüngung nach Entzug",
                "Gehaltsklasse optimal: nur den Entzug der Kultur ersetzen. Menge aus Düngebedarfsermittlung.", *pk_win, None, True)
        elif nut in ("P", "K") and opt.fertilizer == "npk":
            add(tid, nut, f"{name} nach Bedarf", "Ohne Bodenprobe nur Platzhalter: Bodenversorgung und Entzug prüfen.", *pk_win, None, True)


@dataclass
class Task:
    id: str
    kind: str
    label: str
    detail: str
    start: date
    finish: date
    after: str | None = None
    optional: bool = False
    wait: int = 0
    done: bool = False
    skipped: bool = False
    done_at: date | None = None
    note: str | None = None

    def to_json(self) -> dict:
        d = asdict(self)
        for k in ("start", "finish", "done_at"):
            d[k] = d[k].isoformat() if d[k] else None
        return d


def _d(day: date, n: int) -> date:
    return day + timedelta(days=n)


def _add_month(y: int, m: int, n: int):
    idx = y * 12 + (m - 1) + n
    return idx // 12, idx % 12 + 1


def next_window(months, earliest: date, span: int = 0):
    """Nächstes Zeitfenster (Start, Ende) in den erlaubten Monaten.

    Wie P.nextWindow: frühestens am 3. des Monats, spätestens am 26. beginnend;
    zusammenhängende erlaubte Monate bilden ein gemeinsames Fenster.
    """
    if not months:
        return None
    for offset in range(37):
        y, m = _add_month(earliest.year, earliest.month, offset)
        if m not in months:
            continue
        first = date(y, m, 1)
        t = max(earliest, _d(first, 2))
        ly, lm = y, m
        for step in range(1, 12):
            ny, nm = _add_month(y, m, step)
            if nm not in months:
                break
            ly, lm = ny, nm
        finish = date(ly, lm, calendar.monthrange(ly, lm)[1])
        if t <= _d(first, 25) and (finish - t).days >= span:
            return t, finish
    return None


def find(tasks, tid):
    return next((t for t in tasks if t.id == tid), None)


def build(previous: Crop | None, target: Crop, opt: Options, now: date, first: bool = False, soil: dict | None = None):
    """Liefert (Aufgaben, Warnungen) für den Anbau von `target` ab `now`."""
    tasks: list[Task] = []
    warnings: list[str] = []
    work, buffer, flush_wait = opt.work_days, 2, 7
    perennial = target.group == "grass"
    if not target.harvest or (not perennial and not target.sow):
        return tasks, ["Für diese Kultur fehlen Saat-/Erntefenster."]

    def add(tid, kind, label, detail, start, finish=None, after=None, optional=False):
        t = Task(tid, kind, label, detail, start, finish or _d(start, 6), after, optional)
        tasks.append(t)
        return t

    mode = opt.tillage
    stone_work = (work + buffer) if (opt.stones and mode != "direct") else 0
    pre_group = previous.group if previous else None
    residue = pre_group == "maize" or (previous is not None and previous.name == "SUNFLOWER")
    stubble_start = _d(now, work if residue else 0)
    flush_start = _d(stubble_start, work + flush_wait)
    prep_end = now
    if mode != "direct" and pre_group != "root":
        prep_end = _d(flush_start, work)
    if residue:
        prep_end = max(prep_end, _d(now, work))
    if mode == "direct":
        preparation = 0
    elif mode == "reduced":
        preparation = buffer + stone_work
    else:
        preparation = work + buffer + work + stone_work
    earliest = max(_d(now, 21), _d(prep_end, preparation))

    win = next_window(target.sow, earliest, work)
    if perennial and not win:
        win = (now, now)
    if not win:
        return tasks, ["Kein nutzbares Saatfenster gefunden."]
    sow, sow_end = win
    if (sow - earliest).days > 28:
        warnings.append("Für Vorbereitung und Zeitpuffer wird das nächste ausreichend lange Saatfenster genutzt. Termine prüfen.")
    hwin = next_window(target.harvest, _d(sow, 56))
    if not hwin:
        return tasks, ["Kein nutzbares Erntefenster gefunden."]
    harvest, harvest_end = hwin

    def nutrient(tid, kind, label, detail, start, finish, after=None):
        return add(tid, kind, label, detail, start, finish, after, True)

    if perennial:
        warnings.append("Bestandspflege: vorhandener Bestand. Neuanlage/Umbruch separat planen.")
        cut = next_window(target.harvest, _d(now, 14))
        if not cut:
            return tasks, warnings + ["Kein nutzbares Schnittfenster gefunden."]
        care = max(now, _d(cut[0], -56))
        add("roll", "roll", "Grünlandpflege / Walzen", "Nur bei tragfähigem Boden und tatsächlichem Pflegebedarf.", care, _d(care, 20), None, True)
        soil_tasks(add, soil, opt, (care, _d(care, 25)), (care, _d(care, 30)), warnings)
        if target.family != "legume":
            k = "N" if opt.fertilizer == "npk" else "mineral"
            nutrient("n1", k, "Stickstoff nach Bedarf" if k == "N" else "Mineraldünger nach Bedarf", "Bestand und Nährstoffversorgung prüfen.", care, _d(care, 30))
        add("harvest", "harvest", "Nächster Schnitt", "Erledigung nach flächiger Ernte; anschließend neuen Pflegezyklus starten.", cut[0], cut[1])
        return tasks, warnings

    last = None
    if residue:
        add("residue", "mulch", "Erntereste zerkleinern", "Maisstoppeln tief zerkleinern; Hygiene und gleichmäßige Verteilung.", now, _d(now, work))
        last = "residue"
    if mode != "direct" and pre_group != "root":
        add("stubble", "shallow", "Flache Stoppelbearbeitung", "Scheibenegge / Flachgrubber, ca. 3–7 cm. Nach Raps besonders flach; Stroh gleichmäßig verteilen.", stubble_start, _d(stubble_start, work), last)
        last = "stubble"
        t = add("flush", "cultivate", "Ausfallaufwuchs beseitigen", "Erst nach Auflaufen: ganzflächig schneidender Grubber. Wartezeit und Bodenfeuchte beachten.", flush_start, _d(flush_start, work), last)
        t.wait = flush_wait
        last = "flush"
        if mode == "reduced":
            find(tasks, "stubble").optional = True
            t.optional = True
    elif mode == "direct":
        warnings.append("Direktsaat: Aufwuchs und Strohverteilung kontrollieren; geeignete Direktsaatmaschine verwenden.")

    if (sow - now).days > 60 and opt.cover:
        c = add("coverSow", "coverSow", "Zwischenfrucht säen", "Nur geeignete Art: vor Raps keine Kreuzblütler; vor Rüben nur nematodenresistente Senf-/Ölrettichsorten. Saatfenster selbst prüfen.", _d(now, 14), _d(now, 25), last)
        c.optional = True
        add("coverEnd", "mulch", "Zwischenfrucht beenden", "Abfrieren oder mechanisch beenden; nicht auf nassem Boden fahren.", _d(sow, -18), _d(sow, -10), "coverSow", True)
        last = "coverEnd"

    fresh = soil_fresh(soil, now)
    if soil and not fresh:
        warnings.append("Die Bodenprobe ist älter als 6 Jahre – neue Probe einplanen.")
    if opt.soil_sample and first and not fresh:
        add("soil", "soil", "Bodenprobe ziehen (pH, P, K, Mg)", "Vor Kalk und Grunddüngung: Ergebnis bestimmt den Bedarf. Ohne aktuelle Probe keine Kalk-/P-/K-Gabe planen; Probenahme nach Vorgabe des Labors.", now, _d(now, 2), None, True)
    soil_tasks(add, soil, opt, (_d(now, 3), _d(sow, -4)), (_d(sow, -12), _d(sow, 3)), warnings)
    if opt.organic:
        nutrient("organic", "organic", "Organischen Dünger ausbringen", "Nur bei Pflanzenbedarf und passenden Bedingungen; N/P/K anrechnen.", _d(sow, -10), _d(sow, -5), last)
        if mode != "direct":
            add("incorporate", "incorporate", "Organischen Dünger einarbeiten", "Zeitnah mit passendem Grubber/Pflug; Injektion kann die Einarbeitung ersetzen.", _d(sow, -10), _d(sow, -4), "organic", True)
        else:
            warnings.append("Direktsaat: organischen Dünger nur mit geeignetem Ausbringverfahren einplanen.")

    primary_finish = _d(sow, -(buffer + work + stone_work))
    if mode == "plow":
        add("primary", "plow", "Pflügen", "Wendende Grundbodenbearbeitung, standortgerecht ca. 20–30 cm; nur bei guter Befahrbarkeit.", _d(primary_finish, -work), primary_finish, last)
        last = "primary"
    elif mode == "mulch":
        add("primary", "cultivate", "Grundbodenbearbeitung mit Grubber", "Bedarfsgerecht etwa 10–20 cm; tiefer nur bei nachgewiesenem Bedarf. Keine Pflicht zum Pflügen.", _d(primary_finish, -work), primary_finish, last)
        last = "primary"
    if stone_work > 0:
        add("stones", "stones", "Steine sammeln (bei Bedarf)", "Freigelegte Steine aufnehmen; ohne Steine als entfallen markieren.", _d(sow, -(work + buffer + work)), _d(sow, -(work + buffer)), last, True)
        last = "stones"
    elif opt.stones:
        warnings.append("Direktsaat: kein Steinsammler-Arbeitsgang eingeplant, da keine Bodenbearbeitung vorgesehen ist.")
    if mode in ("plow", "mulch"):
        add("seedbed", "seedbed", "Saatbett bereiten", "Feingrubber / Kreiselegge; rückverfestigt, oben locker. Kombimaschinen können Saatbett und Saat verbinden.", _d(sow, -work), sow_end, last)
        last = "seedbed"
    add("sow", "sow", "Kartoffeln legen / Dämme formen" if target.name == "POTATO" else f"Aussaat: {target.title}",
        "Saatfenster, Bodentemperatur und Feuchte beachten.", sow, sow_end, last)
    if mode == "reduced":
        warnings.append("Reduzierte Bodenbearbeitung: flache Arbeit nur bei Bedarf; Saatbettbereitung möglichst mit der Aussaat kombinieren.")
    if target.group not in ("root",):
        add("roll", "roll", "Walzen nach Bedarf", "Nur bei passender Kultur, Struktur und Feuchte.", sow, _d(sow_end, 2), "sow", True)
    n_date = _d(sow, 5)
    winter = target.group == "winterCereal" or target.name == "CANOLA"
    if winter and sow.month >= 8:
        n_date = date(sow.year + 1, 3, 1)  # Wintergetreide/Raps: erste N-Gabe im Frühjahr, nicht im Herbst
    if target.family != "legume" and target.group != "cover":
        k = "N" if opt.fertilizer == "npk" else "mineral"
        nutrient("n1", k, "Stickstoff: erste Bedarfsgabe" if k == "N" else "Mineraldünger: erste Gabe",
                 "Vorfruchtwirkung, organischen Dünger und aktuellen Bedarf berücksichtigen.", n_date, _d(n_date, 20), "sow")
        if _d(n_date, 28) < _d(harvest, -5):
            nutrient("n2", k, "Stickstoff: weitere Bedarfsgabe" if k == "N" else "Mineraldünger: weitere Gabe",
                     "Nur bei weiterem Bedarf, zeitlich getrennt. Keine automatische Sollmenge.",
                     _d(n_date, 28), min(_d(n_date, 48), _d(harvest, -5)), "n1")
    add("weed", "weed", "Unkraut regulieren, falls nötig", "Striegel/Hacke im passenden Stadium oder geeigneter Pflanzenschutz nach Bedarf.",
        _d(sow, 6), min(_d(sow, 35), _d(harvest, -5)), "sow", True)
    add("scout", "advisory", "Bestand kontrollieren", "Krankheiten, Schädlinge und Befahrbarkeit prüfen (Hinweis, kein Maschinengang).",
        _d(sow, 10), harvest, None, True)
    h = add("harvest", "harvest", "Zwischenfrucht beenden" if target.group == "cover" else f"Ernte: {target.title}",
            "Reife und Feuchte entscheiden; das Monatsfenster ersetzt keine Bestandskontrolle.", harvest, harvest_end, "sow")
    if target.group == "cover":
        h.kind = "mulch"
    tasks.sort(key=lambda t: (t.start, t.finish))
    return tasks, warnings


def _clean_history(items) -> list:
    """[{"crop": "WHEAT", "year": 2024}, ...] prüfen, doppelte Jahre zusammenfassen, max. 10 Jahre."""
    out = {}
    for h in items or []:
        if not isinstance(h, dict) or h.get("crop") not in CROPS:
            continue
        try:
            y = int(h.get("year"))
        except (TypeError, ValueError):
            continue
        if 1950 <= y <= 2200:
            out[y] = h["crop"]
    return [{"crop": c, "year": y} for y, c in sorted(out.items())][-10:]


@dataclass
class Plan:
    previous: str | None = None
    target: str = "WHEAT"
    start: date = field(default_factory=date.today)
    options: Options = field(default_factory=Options)
    rotation: list = field(default_factory=list)       # bis zu 3 Folgekulturen
    history: list = field(default_factory=list)        # [{"crop": "WHEAT", "year": 2024}]
    progress: dict = field(default_factory=dict)       # nur erster Zyklus
    machines: dict = field(default_factory=dict)       # {task_id: {width, speed, efficiency}}
    soil: dict | None = field(default=None, repr=False)  # neueste Bodenprobe (vom Store gesetzt, nicht gespeichert)

    @staticmethod
    def from_json(d: dict) -> "Plan":
        return Plan(
            previous=d.get("previous") or None,
            target=d.get("target", "WHEAT"),
            start=date.fromisoformat(d["start"]) if d.get("start") else date.today(),
            options=Options.from_dict(d.get("options")),
            rotation=[c for c in d.get("rotation", []) if c in CROPS][:3],
            history=_clean_history(d.get("history", [])),
            progress=d.get("progress", {}),
            machines=d.get("machines", {}),
        )

    def to_json(self) -> dict:
        return {"previous": self.previous, "target": self.target, "start": self.start.isoformat(),
                "options": asdict(self.options), "rotation": self.rotation, "history": self.history,
                "progress": self.progress, "machines": self.machines}


@dataclass
class Cycle:
    crop: str
    year: int
    score: int | None
    reasons: list
    warnings: list
    tasks: list
    forecast: bool
    start: date | None = None


def apply_progress(tasks, progress):
    for t in tasks:
        p = progress.get(t.id)
        if p:
            t.done = bool(p.get("done"))
            t.skipped = bool(p.get("skipped"))
            t.done_at = date.fromisoformat(p["done_at"]) if p.get("done_at") else None


def _history(plan: Plan) -> list:
    """Historie inkl. der angegebenen Vorfrucht (im Jahr des Planstarts geerntet)."""
    history = list(plan.history)
    if plan.previous and plan.previous in CROPS and not any(h["crop"] == plan.previous and h["year"] == plan.start.year for h in history):
        history.append({"crop": plan.previous, "year": plan.start.year})
    return history


SEASON_DAYS = 180  # liegt die Saat so viel später als bei frühester Ernte möglich, wurde eine Saison übersprungen


def _sow(tasks):
    s = find(tasks, "sow")
    return s.start if s else None


def build_next(previous: Crop | None, target: Crop, opt: Options, start: date, early: date | None = None,
               soil: dict | None = None, first: bool = False):
    """Wie build(), aber für Folgekulturen mit realistischem Anschluss.

    `start` ist das Ende des Erntefensters der Vorfrucht (vorsichtig). Fällt das Saatfenster
    dadurch eine Saison später als bei früher Ernte (z. B. Raps nach Weizen, Weizen nach Rüben/Mais),
    wird der späteste Räumtermin der Vorfrucht gesucht, der die Aussaat in derselben Saison
    noch erlaubt. Rückgabe: (Aufgaben, Warnungen, tatsächlicher Start).
    """
    tasks, warnings = build(previous, target, opt, start, first, soil)
    if early is None or early >= start or target.group == "grass":
        return tasks, warnings, start
    sc = _sow(tasks)
    te, we = build(previous, target, opt, early, first, soil)
    se = _sow(te)
    if sc is None or se is None or (sc - se).days < SEASON_DAYS:
        return tasks, warnings, start
    name = previous.title if previous else "die Vorfrucht"
    day = _d(start, -7)
    while day > early:
        t2, w2 = build(previous, target, opt, day, first, soil)
        s2 = _sow(t2)
        if s2 is not None and (s2 - se).days < SEASON_DAYS:
            w2.insert(0, f"Enge Folge: nur möglich, wenn {name} bis ca. {_d(day, -1):%d.%m.} geräumt ist. "
                         "Bei späterer Ernte verschiebt sich die Aussaat um eine Saison (dann Zwischenfrucht einplanen).")
            return t2, w2, day
        day = _d(day, -7)
    we.insert(0, f"Enge Folge: nur bei sehr früher Ernte von {name} (bis ca. {_d(early, -1):%d.%m.}) möglich.")
    return te, we, early


def missed_season(target: Crop, tasks, start: date) -> bool:
    """Winterung, deren Saatfenster nach der Vorfrucht in diesem Herbst nicht mehr erreichbar ist."""
    s = _sow(tasks)
    return bool(s and min(target.sow or (0,)) >= 8 and (s - start).days > 200)


def next_starts(harvest: Task | None, opt: Options, fallback: date):
    """(vorsichtiger Start, frühester Start) der Folgekultur nach einer Ernte."""
    if not harvest:
        return _d(fallback, 365), None
    return _d(harvest.finish, 1), _d(harvest.start, opt.work_days + 1)


def project(plan: Plan, rotation=None) -> list[Cycle]:
    """Aktueller Anbau plus Folgekulturen (wie M.projection)."""
    rotation = plan.rotation if rotation is None else rotation
    previous = CROPS.get(plan.previous) if plan.previous else None
    history = _history(plan)
    cycles, start, early = [], plan.start, None
    for i, name in enumerate([plan.target] + list(rotation)):
        crop = CROPS.get(name)
        if not crop:
            break
        tasks, warnings, used = build_next(previous, crop, plan.options, start, early, plan.soil, first=(i == 0))
        if i == 0:
            apply_progress(tasks, plan.progress)
        h = find(tasks, "harvest")
        year = (h.start if h else used).year
        score, reasons = rotation_score(previous, crop, history, year)
        cycles.append(Cycle(name, year, score, reasons, warnings, tasks, i > 0, used))
        history.append({"crop": name, "year": year})
        previous = crop
        start, early = next_starts(h, plan.options, used)
    return cycles


def slot_context(plan: Plan, slot: int = 0):
    """Ausgangslage für die Kultur an Position `slot` (0 = Hauptkultur, 1-3 = Folgekultur n).

    Rückgabe: (Vorfrucht, Historie, Start, frühester Start)
    """
    if slot <= 0:
        return (CROPS.get(plan.previous) if plan.previous else None), _history(plan), plan.start, None
    cycles = project(plan, plan.rotation[:slot - 1])
    if not cycles:
        return None, _history(plan), plan.start, None
    last = cycles[-1]
    history = _history(plan) + [{"crop": c.crop, "year": c.year} for c in cycles]
    start, early = next_starts(find(last.tasks, "harvest"), plan.options, last.start or plan.start)
    return CROPS[last.crop], history, start, early


def suggest(plan: Plan, count: int = 3, scorer=None) -> list[str]:
    """Gieriger Vorschlag der besten Folgekulturen (wie M.suggest).

    `scorer(prev, crop, history, year, tasks, warnings)` kann die reine Fruchtfolge-Bewertung
    ersetzen (z. B. durch die standortbezogene Bewertung aus advisor.py).
    """
    names: list[str] = []
    for _ in range(count):
        cycles = project(plan, names)
        if not cycles:
            break
        last = cycles[-1]
        history = _history(plan) + [{"crop": c.crop, "year": c.year} for c in cycles]
        start, early = next_starts(find(last.tasks, "harvest"), plan.options, last.start or plan.start)
        prev = CROPS[last.crop]
        best, best_score = None, -1
        for name in SUGGESTABLE:
            crop = CROPS[name]
            tasks, warnings, _s = build_next(prev, crop, plan.options, start, early, plan.soil)
            h = find(tasks, "harvest")
            if not h:
                continue
            if scorer:
                score = scorer(prev, crop, history, h.start.year, tasks, warnings)
            else:
                score, _r = rotation_score(prev, crop, history, h.start.year)
                if missed_season(crop, tasks, _s):
                    score -= 15  # Winterung erst im übernächsten Herbst: lange Brache
            if score > best_score:
                best, best_score = name, score
        if not best:
            break
        names.append(best)
    return names
