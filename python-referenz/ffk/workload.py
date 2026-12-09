"""Maschinenstunden je Arbeitsgang (Port von Workload.lua).

Stunden = Restfläche[ha] / (Breite[m] * Geschwindigkeit[km/h] / 10 * Wirkungsgrad/100)
Standardwerte sind Schätzungen; je Feld und Arbeitsgang überschreibbar.
Wege, Nachfüllen und Wetterausfälle sind nicht enthalten.
"""
from __future__ import annotations

from datetime import timedelta

from .planner import Plan, project

# kind -> (Arbeitsbreite m, Geschwindigkeit km/h, Wirkungsgrad %)
DEFAULTS = {
    "shallow": (6, 12, 80), "cultivate": (4, 10, 80), "plow": (2.5, 8, 75), "seedbed": (4, 10, 80),
    "sow": (4, 10, 80), "coverSow": (6, 12, 80), "harvest": (6, 8, 75), "roll": (6, 12, 85),
    "mineral": (24, 15, 85), "N": (24, 15, 85), "P": (24, 15, 85), "K": (24, 15, 85),
    "lime": (12, 12, 80), "organic": (12, 10, 75), "incorporate": (4, 10, 80), "weed": (12, 12, 80),
    "stones": (3, 8, 70), "mulch": (3, 10, 80), "prune": (2, 6, 75),
    "Mg": (24, 15, 85), "mow": (9, 12, 80), "tedder": (10, 10, 80), "windrow": (8, 10, 80),
    "forage": (3, 8, 70), "baling": (3, 8, 70), "drag": (12, 10, 85), "overseed": (3, 8, 75),
}


def valid(v) -> bool:
    try:
        return (0.1 <= float(v["width"]) <= 100 and 0.1 <= float(v["speed"]) <= 100
                and 1 <= float(v["efficiency"]) <= 100)
    except (KeyError, TypeError, ValueError):
        return False


def machine_values(plan: Plan, task) -> dict | None:
    v = plan.machines.get(task.id)
    if v and valid(v):
        return {k: float(v[k]) for k in ("width", "speed", "efficiency")}
    d = DEFAULTS.get(task.kind)
    return {"width": d[0], "speed": d[1], "efficiency": d[2]} if d else None


def hours(area_ha: float, v: dict) -> float:
    return area_ha / (v["width"] * v["speed"] / 10 * v["efficiency"] / 100)


def monthly(plan, area_ha: float, year: int, cycles=None) -> dict:
    """Offene Maschinenstunden je Monat (1-12) im Kalenderjahr `year`."""
    result = {m: 0.0 for m in range(1, 13)}
    if not area_ha or area_ha <= 0:
        return result
    for cycle in (cycles if cycles is not None else project(plan)):
        for t in cycle.tasks:
            if t.done or t.skipped:
                continue
            v = machine_values(plan, t)
            if not v:
                continue
            total = hours(area_ha, v)
            days = (t.finish - t.start).days + 1
            per_day = total / days
            for i in range(days):
                day = t.start + timedelta(days=i)
                if day.year == year:
                    result[day.month] += per_day
    return result
