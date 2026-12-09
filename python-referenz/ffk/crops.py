"""Kulturprofile und Fruchtfolge-Bewertung.

Port der Logik aus FS25_FruchtfolgeKalender (scripts/Crops.lua). Saat-/Erntemonate
sind Richtwerte für Mitteleuropa (Kalendermonate 1-12) und können in
crops_override.json angepasst werden (siehe load_overrides).
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, replace

GROUP_NAMES = {
    "winterCereal": "Wintergetreide", "springCereal": "Sommergetreide",
    "oilseed": "Ölfrucht", "maize": "Mais / Hirse", "legume": "Körnerleguminose",
    "root": "Hackfrucht", "vegetable": "Gemüse", "grass": "Feldfutter (Kleegras, Luzerne)",
    "cover": "Zwischenfrucht",
}


@dataclass(frozen=True)
class Crop:
    name: str
    title: str
    group: str
    sow: tuple
    harvest: tuple
    family: str
    pause: int = 0      # Anbaupause in Jahren
    base: str = ""      # gleiche Kultur für die Folgebewertung (z. B. Sommer-/Wintergerste)

    @property
    def key(self) -> str:
        return self.base or self.name


CROPS: dict[str, Crop] = {}


def _c(name, title, group, sow, harvest, family, pause=0, base=""):
    CROPS[name] = Crop(name, title, group, tuple(sow), tuple(harvest), family, pause, base)


_c("WHEAT", "Winterweizen", "winterCereal", (9, 10, 11), (7, 8), "cereal")  # Spätsaat bis Nov. (nach Rüben/Mais)
_c("BARLEY", "Wintergerste", "winterCereal", (9, 10), (6, 7), "cereal")
_c("RYE", "Roggen", "winterCereal", (9, 10), (7, 8), "cereal")
_c("TRITICALE", "Triticale", "winterCereal", (9, 10), (7, 8), "cereal")
_c("SPELT", "Dinkel", "winterCereal", (10, 11), (7, 8), "cereal", 2)
_c("OAT", "Hafer", "springCereal", (3, 4), (7, 8), "cereal", 3)
_c("SPRINGBARLEY", "Sommergerste", "springCereal", (3, 4), (7, 8), "cereal", 0, "BARLEY")
_c("SPRINGWHEAT", "Sommerweizen", "springCereal", (3, 4), (8,), "cereal", 0, "WHEAT")
_c("CANOLA", "Raps", "oilseed", (8, 9), (7, 8), "brassica", 4)
_c("SUNFLOWER", "Sonnenblumen", "oilseed", (4, 5), (9, 10), "aster", 5)
_c("SOYBEAN", "Sojabohnen", "legume", (4, 5), (9, 10), "legume", 4)
_c("PEA", "Erbsen", "legume", (3, 4), (7, 8), "legume", 6)
_c("FABA_BEAN", "Ackerbohnen", "legume", (3, 4), (8, 9), "legume", 5)
_c("LENTIL", "Linsen", "legume", (3, 4), (7, 8), "legume", 5)
_c("LUPIN", "Blaue Süßlupine", "legume", (3, 4), (8, 9), "legume", 5)
_c("MAIZE", "Körnermais", "maize", (4, 5), (9, 10, 11), "cereal", 2)
_c("SILAGEMAIZE", "Silomais", "maize", (4, 5), (9, 10), "cereal", 2, "MAIZE")  # gleiche Art wie Körnermais
_c("SORGHUM", "Sorghum", "maize", (5, 6), (9, 10), "cereal", 2)  # Saat erst ab ca. 12 °C Bodentemperatur
_c("POTATO", "Kartoffeln", "root", (3, 4), (8, 9, 10), "solanaceae", 4)
_c("SUGARBEET", "Zuckerrüben", "root", (3, 4), (9, 10, 11), "amaranth", 4)
_c("CARROT", "Karotten", "root", (4, 5), (8, 9, 10), "apiaceae", 4)
_c("BEETROOT", "Rote Bete", "root", (4, 5), (8, 9, 10), "amaranth", 4)
_c("GREENBEAN", "Grüne Bohnen", "vegetable", (4, 5, 6), (8, 9, 10), "legume", 4)
_c("SPINACH", "Spinat", "vegetable", (3, 4, 5), (6, 7, 8), "amaranth", 3)
_c("ONION", "Zwiebeln", "vegetable", (3, 4), (8, 9), "allium", 5)
_c("GRASS", "Gras", "grass", (3, 4, 5, 8, 9), (4, 5, 6, 7, 8, 9, 10), "grass")
_c("ALFALFA", "Luzerne", "grass", (3, 4, 8), (5, 6, 7, 8, 9), "legume", 5)
_c("CLOVER", "Klee / Kleegras", "grass", (3, 4, 8), (5, 6, 7, 8, 9), "legume", 5)
_c("OILSEEDRADISH", "Ölrettich", "cover", (7, 8, 9), (10, 11), "brassica", 4)
_c("MUSTARD", "Senf", "cover", (7, 8, 9), (10, 11), "brassica", 4)

# Kulturen, die der Vorschlagsalgorithmus als Hauptkultur in Betracht zieht
SUGGESTABLE = [c.name for c in CROPS.values() if c.group not in ("cover", "grass")]


def load_overrides(path: str) -> None:
    """Optional: {"WHEAT": {"sow": [9,10], "harvest": [7,8], "pause": 0}, ...}"""
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    for name, patch in data.items():
        if name in CROPS:
            patch = {k: (tuple(v) if k in ("sow", "harvest") else v) for k, v in patch.items()}
            CROPS[name] = replace(CROPS[name], **patch)


def rotation_score(prev: Crop | None, nxt: Crop, history: list[dict], year: int):
    """Bewertung 0-100 plus Begründungen (wie C.rotation im Mod)."""
    score, reasons = 60, []
    if nxt.group == "cover":
        return 60, ["Zwischenfrucht: Bewertung nur eingeschränkt aussagekräftig."]
    if prev:
        if prev.key == nxt.key:
            score = 5
            reasons.append("Gleiche Kultur: erhöhtes Krankheits- und Unkrautrisiko.")
        elif prev.family == nxt.family == "cereal" and prev.group != "maize" and nxt.group == "maize":
            score = 70
            reasons.append("Mais/Hirse nach Getreide: Sommerung mit wenigen gemeinsamen Fruchtfolgekrankheiten.")
        elif prev.family and prev.family == nxt.family:
            score = 25
            reasons.append("Gleiche Pflanzenfamilie: Anbaupause beachten.")
        elif prev.family == "legume" and nxt.family == "cereal":
            score = 95
            reasons.append("Getreide nutzt die Vorfruchtwirkung der Leguminose.")
        elif prev.group in ("oilseed", "root") and nxt.family == "cereal" and nxt.group != "maize":
            score = 90
            reasons.append("Blattfrucht-Vorfrucht (Raps/Hackfrucht): guter Vorfruchtwert für Getreide.")
        elif prev.family == "cereal" and nxt.family != "cereal":
            score = 85
            reasons.append("Blattfrucht unterbricht die Getreidefolge.")
        else:
            score = 80
            reasons.append("Wechsel der Pflanzenfamilie.")
        p, n = prev.key, nxt.key
        if n == "PEA" and p in ("OAT", "RYE"):
            score = 15
            reasons.insert(0, "Erbsen nach Hafer/Roggen: Nematodenrisiko; andere Vorfrucht wählen.")
        elif p == "MAIZE" and n in ("WHEAT", "SPELT", "TRITICALE"):
            score = 30
            reasons.insert(0, "Getreide nach Mais: erhöhtes Fusarium-/DON-Risiko; Erntereste zerkleinern, einarbeiten, wenig anfällige Sorte wählen.")
        elif {p, n} == {"CANOLA", "SUGARBEET"}:
            score = 25
            reasons.insert(0, "Raps/Rüben: gemeinsame Nematodenrisiken und Anbauabstände prüfen.")
    for h in history or []:
        hc = CROPS.get(h["crop"])
        if hc and hc.key == nxt.key and year - h["year"] < nxt.pause:
            score = min(score, 10)
            reasons.insert(0, f"Anbaupause noch nicht erreicht (Richtwert {nxt.pause} Jahre).")
            break
    reasons.append("Bewertung nur aus bekannter Historie; Standort und Zwischenfrüchte mitprüfen.")
    return score, reasons
