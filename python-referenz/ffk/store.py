"""Persistenz (eine JSON-Datei) und Service-Funktionen für die Oberfläche."""
from __future__ import annotations

import json
import math
import os
import re
import shutil
import threading
import uuid
from datetime import date, datetime

from .crops import CROPS, GROUP_NAMES
from .grassland import GrassPlan, USES, PRODUCTS, project_grass
from .planner import Plan, TILLAGE, WORK_CHOICES, CLASS_TXT, project, suggest
from . import advisor
from . import regions
from .workload import monthly, machine_values, hours, valid

SOIL_TYPES = ["Sand", "schwach lehmiger Sand", "lehmiger Sand", "stark lehmiger Sand", "sandiger Lehm",
              "Lehm", "schluffiger Lehm", "toniger Lehm", "Ton", "Schluff", "Moor"]


def _num(v, lo, hi, what):
    if v in (None, ""):
        return None
    try:
        x = float(str(v).replace(",", "."))
    except ValueError:
        raise ValueError(f"{what}: keine Zahl")
    if not (lo <= x <= hi) or x != x:
        raise ValueError(f"{what}: Wert außerhalb {lo}–{hi}")
    return x


def clean_sample(b: dict) -> dict:
    """Prüft eine Bodenprobe aus dem Formular."""
    try:
        d = date.fromisoformat(str(b.get("date", "")))
    except ValueError:
        raise ValueError("Datum der Probe fehlt oder ist ungültig")
    if d > date.today():
        raise ValueError("Das Datum der Probe liegt in der Zukunft")
    s = {"date": d.isoformat(), "lab": str(b.get("lab", ""))[:80], "soil_type": str(b.get("soil_type", ""))[:40],
         "ph": _num(b.get("ph"), 3, 9, "pH"), "humus": _num(b.get("humus"), 0, 100, "Humus"),
         "lime_need": _num(b.get("lime_need"), 0, 300, "Kalkbedarf"),
         "p_val": _num(b.get("p_val"), 0, 1000, "P-Gehalt"), "k_val": _num(b.get("k_val"), 0, 1000, "K-Gehalt"),
         "mg_val": _num(b.get("mg_val"), 0, 1000, "Mg-Gehalt"), "note": str(b.get("note", ""))[:200]}
    for k in ("p", "k", "mg"):
        c = str(b.get(k + "_class") or "").upper()
        if c and c not in CLASS_TXT:
            raise ValueError("Gehaltsklasse muss A–E sein")
        s[k + "_class"] = c or None
    return s


def _centroid(geom):
    ring = (geom["coordinates"][0] if geom["type"] == "Polygon" else geom["coordinates"][0][0])[:-1] or [[0, 0]]
    return sum(c[0] for c in ring) / len(ring), sum(c[1] for c in ring) / len(ring)


def _km(lon1, lat1, lon2, lat2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 6371.0088 * 2 * math.asin(math.sqrt(a))


# Betriebsangaben für den Empfehler: Ökolandbau, Biogas, Futterbedarf (Wiederkäuer), Verträge
FARM_FLAGS = ("eco", "biogas", "forage", "c_beet", "c_potato", "c_veg")
N_LIMIT = 170  # kg Gesamt-N/ha und Jahr aus organischen Düngemitteln (betriebsbezogen)


def clean_settings(b: dict, old: dict) -> dict:
    land = str(b.get("land", old.get("land", "")))
    if land and land not in regions.LAENDER:
        raise ValueError("Unbekanntes Bundesland")
    shift = {}
    for k in ("shift_start", "shift_end", "red_start", "red_end"):
        raw = str(b.get(k, old.get(k, "")) or "").strip()
        md = regions.parse_md(raw) if raw else None
        if raw and md is None:
            raise ValueError("Sperrfristverschiebung: Datum als TT.MM. angeben")
        shift[k] = f"{md[0]:02d}-{md[1]:02d}" if md else ""
    animals = []
    for a in (b.get("animals", old.get("animals", [])) or [])[:30]:
        if not isinstance(a, dict):
            continue
        name = str(a.get("name", "")).strip()[:40]
        if not name:
            continue
        animals.append({"name": name, "count": _num(a.get("count"), 0, 1000000, "Anzahl") or 0,
                        "n_per_animal": _num(a.get("n_per_animal"), 0, 5000, "kg N je Tier und Jahr") or 0})
    farm = {k: bool(b.get(k, old.get(k, False))) for k in FARM_FLAGS}
    return {"land": land, **shift, **farm,
            "animals_enabled": bool(b.get("animals_enabled", old.get("animals_enabled", False))), "animals": animals}


class Store:
    def __init__(self, path: str):
        self.path = path
        self.lock = threading.RLock()
        self.data = {"fields": [], "farm": None, "settings": {}}
        if os.path.exists(path):
            try:
                with open(path, encoding="utf-8") as fh:
                    self.data.update(json.load(fh))
            except (ValueError, OSError) as e:
                # Defekte Datei nicht überschreiben: sichern und mit leeren Daten starten
                backup = path + ".defekt"
                os.replace(path, backup)
                print(f"Warnung: {path} war nicht lesbar ({e}); gesichert als {backup}")

    @property
    def backup_dir(self) -> str:
        return os.path.join(os.path.dirname(os.path.abspath(self.path)), "Sicherungen")

    def save(self):
        os.makedirs(os.path.dirname(os.path.abspath(self.path)), exist_ok=True)
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(self.data, fh, ensure_ascii=False)
        os.replace(tmp, self.path)
        self._daily_backup()

    # --- Datensicherung -----------------------------------------------
    KEEP_BACKUPS = 14
    BACKUP_RE = re.compile(r"daten-\d{4}-\d{2}-\d{2}(-vor-wiederherstellung-\d{6})?\.json")

    def _daily_backup(self):
        """Eine automatische Sicherung pro Tag; die letzten 14 bleiben erhalten."""
        try:
            os.makedirs(self.backup_dir, exist_ok=True)
            target = os.path.join(self.backup_dir, f"daten-{date.today().isoformat()}.json")
            if not os.path.exists(target):
                shutil.copy2(self.path, target)
            daily = sorted(n for n in os.listdir(self.backup_dir) if re.fullmatch(r"daten-\d{4}-\d{2}-\d{2}\.json", n))
            for old in daily[:-self.KEEP_BACKUPS]:
                os.remove(os.path.join(self.backup_dir, old))
        except OSError:
            pass  # Sicherung darf das Speichern nie verhindern

    def backups(self) -> list[dict]:
        if not os.path.isdir(self.backup_dir):
            return []
        out = []
        for n in sorted(os.listdir(self.backup_dir), reverse=True):
            if self.BACKUP_RE.fullmatch(n):
                p = os.path.join(self.backup_dir, n)
                out.append({"name": n, "size_kb": round(os.path.getsize(p) / 1024, 1),
                            "changed": datetime.fromtimestamp(os.path.getmtime(p)).strftime("%d.%m.%Y %H:%M")})
        return out

    def export(self) -> bytes:
        with self.lock:
            return json.dumps(self.data, ensure_ascii=False, indent=1).encode("utf-8")

    @staticmethod
    def _check_data(data) -> dict:
        if not isinstance(data, dict) or not isinstance(data.get("fields"), list):
            raise ValueError("Keine gültige Sicherung des Fruchtfolge-Planers")
        for f in data["fields"]:
            if not isinstance(f, dict) or not {"id", "name", "area_ha", "geometry"} <= f.keys():
                raise ValueError("Sicherung enthält ungültige Schläge")
        return {"fields": data["fields"], "farm": data.get("farm"), "settings": data.get("settings") or {}}

    def restore(self, data: dict) -> int:
        """Ersetzt alle Daten. Der bisherige Stand wird vorher gesichert."""
        clean = self._check_data(data)
        with self.lock:
            if os.path.exists(self.path):
                os.makedirs(self.backup_dir, exist_ok=True)
                stamp = datetime.now().strftime("%H%M%S")
                shutil.copy2(self.path, os.path.join(self.backup_dir, f"daten-{date.today().isoformat()}-vor-wiederherstellung-{stamp}.json"))
            self.data = clean
            self.save()
        return len(clean["fields"])

    def restore_backup(self, name: str) -> int:
        if not self.BACKUP_RE.fullmatch(str(name)):
            raise ValueError("Unbekannte Sicherung")
        with open(os.path.join(self.backup_dir, name), encoding="utf-8") as fh:
            return self.restore(json.load(fh))

    # --- Hofstelle ----------------------------------------------------
    def set_farm(self, name, lat, lon):
        lat = _num(lat, -90, 90, "Breite")
        lon = _num(lon, -180, 180, "Länge")
        if lat is None or lon is None:
            raise ValueError("Position fehlt")
        with self.lock:
            self.data["farm"] = {"name": str(name or "Hofstelle")[:80], "lat": lat, "lon": lon}
            self.save()
        return self.data["farm"]

    # --- Betrieb: Bundesland, Sperrfristverschiebung, Tierhaltung -----
    def settings(self) -> dict:
        st = clean_settings({}, self.data.get("settings") or {})
        total_n = sum(a["count"] * a["n_per_animal"] for a in st["animals"]) if st["animals_enabled"] else 0
        lf = sum(f["area_ha"] for f in self.data["fields"])
        per_ha = total_n / lf if lf else None
        st["herd"] = {"total_n": round(total_n), "lf_ha": round(lf, 2), "n_per_ha": round(per_ha, 1) if per_ha is not None else None,
                      "limit": N_LIMIT, "over": bool(per_ha is not None and per_ha > N_LIMIT)}
        return st

    def set_settings(self, body: dict):
        with self.lock:
            self.data["settings"] = clean_settings(body, self.data.get("settings") or {})
            self.save()
        return self.settings()

    def set_flags(self, fid: str, red) -> bool:
        with self.lock:
            f = self.field(fid)
            if not f:
                return False
            f["red"] = bool(red)
            self.save()
            return True

    def _annotated(self, f, plan):
        cycles = self.cycles_of(f, plan)
        st = clean_settings({}, self.data.get("settings") or {})
        shift = None
        red = bool(f.get("red"))
        a, b = regions.parse_md(st["red_start" if red else "shift_start"]), regions.parse_md(st["red_end" if red else "shift_end"])
        if a and b:
            shift = {"start": a, "end": b}
        regions.annotate(cycles, f.get("kind", "acker"), bool(f.get("red")), shift, st["land"])
        return cycles

    # --- Felder -------------------------------------------------------
    def field(self, fid: str):
        return next((f for f in self.data["fields"] if f["id"] == fid), None)

    def _new(self, name, area, geometry):
        return {"id": uuid.uuid4().hex[:10], "name": name, "area_ha": area, "geometry": geometry,
                "kind": "acker", "plan": None, "soil": []}

    def add_fields(self, fields: list[dict]) -> int:
        with self.lock:
            for f in fields:
                self.data["fields"].append(self._new(f["name"], f["area_ha"], f["geometry"]))
            self.save()
        return len(fields)

    def add_drawn(self, name: str, geometry: dict) -> dict:
        from . import geo
        g = geo.clean_geometry(geometry)
        with self.lock:
            f = self._new(str(name).strip()[:80] or f"Feld {len(self.data['fields']) + 1}", geo.area_of(g), g)
            self.data["fields"].append(f)
            self.save()
        return {"id": f["id"], "area_ha": f["area_ha"]}

    def set_geometry(self, fid: str, geometry: dict):
        from . import geo
        g = geo.clean_geometry(geometry)
        with self.lock:
            f = self.field(fid)
            if not f:
                return None
            f["geometry"], f["area_ha"] = g, geo.area_of(g)
            self.save()
            return f["area_ha"]

    def delete_field(self, fid: str) -> bool:
        with self.lock:
            before = len(self.data["fields"])
            self.data["fields"] = [f for f in self.data["fields"] if f["id"] != fid]
            self.save()
            return len(self.data["fields"]) < before

    def rename_field(self, fid: str, name: str, area_ha=None):
        with self.lock:
            f = self.field(fid)
            if not f:
                return False
            f["name"] = str(name)[:80] or f["name"]
            if area_ha not in (None, "") and 0 < float(area_ha) < 100000:
                f["area_ha"] = float(area_ha)
            self.save()
            return True

    def set_kind(self, fid: str, kind: str):
        if kind not in ("acker", "gruenland"):
            raise ValueError("Unbekannte Nutzung")
        with self.lock:
            f = self.field(fid)
            if not f:
                return False
            if f.get("kind", "acker") != kind:
                f["kind"], f["plan"] = kind, None
                self.save()
            return True

    # --- Bodenproben --------------------------------------------------
    def add_sample(self, fid: str, body: dict):
        s = clean_sample(body)
        with self.lock:
            f = self.field(fid)
            if not f:
                return False
            f.setdefault("soil", []).append(s)
            f["soil"].sort(key=lambda x: x["date"])
            self.save()
            return True

    def delete_sample(self, fid: str, index: int):
        with self.lock:
            f = self.field(fid)
            if not f or not (0 <= index < len(f.get("soil", []))):
                return False
            del f["soil"][index]
            self.save()
            return True

    # --- Standort und Empfehlung ------------------------------------------
    def set_site(self, fid: str, body: dict):
        s = advisor.clean_site(body)
        with self.lock:
            f = self.field(fid)
            if not f:
                return None
            f["site"] = s
            self.save()
            return s

    def _farm(self) -> dict:
        st = clean_settings({}, self.data.get("settings") or {})
        return {k: st[k] for k in FARM_FLAGS}

    def _has_site(self, f) -> bool:
        s = f.get("site") or {}
        return any(v not in (None, "", False) for v in s.values())

    def recommendation(self, fid: str, body: dict | None = None):
        """Standortbezogene Empfehlung. body: {site?, plan?, slot?}; plan = ungespeicherte Formularwerte."""
        body = body or {}
        f = self.field(fid)
        if not f:
            return None
        if f.get("kind", "acker") != "acker":
            raise ValueError("Empfehlung nur für Ackerflächen (Dauergrünland hat keine Fruchtfolge)")
        if "site" in body:
            self.set_site(fid, body["site"] or {})
        base = f.get("plan") or {}
        plan = Plan.from_json({**base, **(body.get("plan") or {})})
        plan.soil = self.latest_soil(f)
        slot = max(0, min(3, int(body.get("slot", 0) or 0)))
        slot = min(slot, len(plan.rotation) + 1)
        return advisor.recommend(plan, f.get("site"), self._farm(), bool(f.get("red")), slot, plan.soil)

    def latest_soil(self, f):
        return (f.get("soil") or [None])[-1]

    # --- Pläne --------------------------------------------------------
    def plan_of(self, f):
        if not f.get("plan"):
            return None
        plan = GrassPlan.from_json(f["plan"]) if f.get("kind") == "gruenland" else Plan.from_json(f["plan"])
        plan.soil = self.latest_soil(f)
        return plan

    def cycles_of(self, f, plan):
        return project_grass(plan) if f.get("kind") == "gruenland" else project(plan)

    def set_plan(self, fid: str, body: dict):
        with self.lock:
            f = self.field(fid)
            if not f:
                return None
            old = f.get("plan") or {}
            if f.get("kind") == "gruenland":
                plan = GrassPlan.from_json({**old, **body})
                if old.get("year") != plan.year and "progress" not in body:
                    plan.progress = {}
            else:
                plan = Plan.from_json({**old, **body})
                if (old.get("target"), old.get("previous"), old.get("start")) != (plan.target, plan.previous, plan.start.isoformat()) and "progress" not in body:
                    plan.progress = {}
            f["plan"] = plan.to_json()
            self.save()
            return plan

    def mark(self, fid: str, task_id: str, done=None, skipped=None):
        with self.lock:
            f = self.field(fid)
            if not f or not f.get("plan"):
                return False
            p = f["plan"].setdefault("progress", {})
            entry = p.setdefault(task_id, {})
            if done is not None:
                entry["done"] = bool(done)
                entry["done_at"] = date.today().isoformat() if done else None
                if done:
                    entry["skipped"] = False
            if skipped is not None:
                entry["skipped"] = bool(skipped)
                if skipped:
                    entry["done"] = False
            self.save()
            return True

    def set_machine(self, fid: str, task_id: str, v: dict):
        if not valid(v):
            return False
        with self.lock:
            f = self.field(fid)
            if not f or not f.get("plan"):
                return False
            f["plan"].setdefault("machines", {})[task_id] = {k: float(v[k]) for k in ("width", "speed", "efficiency")}
            self.save()
            return True

    # --- Ausgabe ------------------------------------------------------
    def overview(self) -> list[dict]:
        farm = self.data.get("farm")
        out = []
        for f in self.data["fields"]:
            plan = self.plan_of(f)
            kind = f.get("kind", "acker")
            lon, lat = _centroid(f["geometry"])
            out.append({"id": f["id"], "name": f["name"], "area_ha": f["area_ha"], "geometry": f["geometry"], "kind": kind,
                        "target": (plan.target if kind == "acker" else "GRUENLAND") if plan else None,
                        "has_site": self._has_site(f),
                        "km": round(_km(farm["lon"], farm["lat"], lon, lat), 1) if farm else None})
        return out

    def detail(self, fid: str):
        f = self.field(fid)
        if not f:
            return None
        plan = self.plan_of(f)
        kind = f.get("kind", "acker")
        res = {"id": f["id"], "name": f["name"], "area_ha": f["area_ha"], "kind": kind, "red": bool(f.get("red")),
               "site": f.get("site") or {},
               "plan": f.get("plan"), "soil": f.get("soil", []), "cycles": []}
        if plan:
            grass = kind == "gruenland"
            for c in self._annotated(f, plan):
                tasks = []
                for t in c.tasks:
                    j = t.to_json()
                    v = machine_values(plan, t)
                    j["machine"] = v
                    j["hours"] = round(hours(f["area_ha"], v), 2) if v and f["area_ha"] else None
                    tasks.append(j)
                title = f"Dauergrünland – {USES[plan.use]}" if grass else CROPS[c.crop].title
                res["cycles"].append({"crop": c.crop, "title": title, "year": c.year, "score": c.score,
                                      "reasons": c.reasons, "warnings": c.warnings, "tasks": tasks, "forecast": c.forecast})
        return res

    def suggestion(self, fid: str, count: int = 3):
        f = self.field(fid)
        plan = self.plan_of(f) if f and f.get("kind", "acker") == "acker" else None
        if not plan:
            return None
        if self._has_site(f):
            site, _src = advisor.effective_site(f.get("site"), plan.soil)
            return suggest(plan, count, advisor.scorer_for(site, self._farm(), bool(f.get("red"))))
        return suggest(plan, count)

    def workload(self, year: int) -> dict:
        months = {m: 0.0 for m in range(1, 13)}
        fields = []
        for f in self.data["fields"]:
            plan = self.plan_of(f)
            if not plan:
                continue
            m = monthly(plan, f["area_ha"], year, self.cycles_of(f, plan))
            fields.append({"id": f["id"], "name": f["name"], "months": {k: round(v, 1) for k, v in m.items()}})
            for k, v in m.items():
                months[k] += v
        return {"year": year, "months": {k: round(v, 1) for k, v in months.items()}, "fields": fields}


def catalog() -> dict:
    return {"crops": [{"name": c.name, "title": c.title, "group": GROUP_NAMES.get(c.group, c.group)} for c in CROPS.values()],
            "tillage": TILLAGE, "work_choices": list(WORK_CHOICES), "soil_types": SOIL_TYPES, "classes": CLASS_TXT,
            "grass_use": USES, "grass_product": PRODUCTS, "regions": regions.info()}
