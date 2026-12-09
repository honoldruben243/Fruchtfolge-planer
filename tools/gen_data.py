"""Erzeugt app/js/data.js aus der Python-Referenzimplementierung (python-referenz/ffk).

Aufruf:  python3 tools/gen_data.py [python-referenz]
Nur für Entwickler: Kulturen, Profile und Rechtstexte werden so 1:1 übernommen.
"""
import json
import os
import sys

ref = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "python-referenz"))
sys.path.insert(0, ref)

from ffk import crops, advisor, regions, planner, grassland, workload  # noqa: E402

data = {
    "group_names": crops.GROUP_NAMES,
    "crops": [{"name": c.name, "title": c.title, "group": c.group, "sow": list(c.sow), "harvest": list(c.harvest),
               "family": c.family, "pause": c.pause, "base": c.base} for c in crops.CROPS.values()],
    "tillage": planner.TILLAGE,
    "work_choices": list(planner.WORK_CHOICES),
    "class_txt": planner.CLASS_TXT,
    "grass_uses": grassland.USES,
    "grass_products": grassland.PRODUCTS,
    "grass_legal": grassland.LEGAL,
    "machine_defaults": {k: list(v) for k, v in workload.DEFAULTS.items()},
    "regions": {
        "stand": regions.STAND, "disclaimer": regions.DISCLAIMER, "laender": regions.LAENDER,
        "rules": regions.RULES, "generic_note": regions.GENERIC_NOTE,
        "land_info": {k: {"notes": v["notes"], "links": [list(x) for x in v["links"]]} for k, v in regions.LAND_INFO.items()},
    },
    "advisor": {
        "soil_order": advisor.SOIL_ORDER, "soil_water": advisor.SOIL_WATER,
        "light": sorted(advisor.LIGHT), "heavy": sorted(advisor.HEAVY),
        "suit_txt": {str(k): v for k, v in advisor.SUIT_TXT.items()},
        "profiles": {n: {"soil": p.soil, "ph": list(p.ph), "az": p.az, "water": p.water, "temp": p.temp, "alt": p.alt,
                         "wet": p.wet, "pros": list(p.pros), "cons": list(p.cons)} for n, p in advisor.PROFILES.items()},
        "row_crops": sorted(advisor.ROW_CROPS), "covering": sorted(advisor.COVERING),
        "stone_sensitive": sorted(advisor.STONE_SENSITIVE), "irrigated": sorted(advisor.IRRIGATED),
        "contract": advisor.CONTRACT, "contract_txt": advisor.CONTRACT_TXT,
        "forage": sorted(advisor.FORAGE), "biogas": sorted(advisor.BIOGAS), "sclerotinia": sorted(advisor.SCLEROTINIA),
        "winter_cereal_bg": advisor.WINTER_CEREAL_BG, "bcn_hosts": advisor.BCN_HOSTS,
        "site_flags": list(advisor.SITE_FLAGS), "neg_reasons": list(advisor.NEG_REASONS),
    },
}

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "js", "data.js")
with open(out, "w", encoding="utf-8", newline="\n") as fh:
    fh.write("/* Automatisch erzeugt mit tools/gen_data.py – nicht von Hand ändern. */\n")
    fh.write("(function(G){'use strict';(G.FFK=G.FFK||{}).DATA=")
    fh.write(json.dumps(data, ensure_ascii=False, indent=1))
    fh.write(";})(typeof globalThis!=='undefined'?globalThis:this);\n")
print("geschrieben:", os.path.normpath(out))
