"""Standortspezifischer Fruchtfolge-Empfehler.

Bewertet jede Hauptkultur für einen Schlag aus zwei Teilen:
  * Fruchtfolge (aus crops.rotation_score plus Zusatzregeln: Getreideanteil, Sclerotinia, Leguminosen-Abstand,
    erreichbares Saatfenster),
  * Standort (Bodenart, Ackerzahl, pH, Wasserversorgung, Wärme/Höhenlage, Staunässe, Erosion, Steine,
    Problemunkräuter/-krankheiten, Betrieb: Verträge, Futterbedarf, Biogas, Ökolandbau, Rotes Gebiet).

Für jede Kultur werden Gründe (Pro), standortbezogene Nachteile und allgemeine Nachteile der Kultur
ausgegeben. Die Ansprüche sind Richtwerte für Mitteleuropa (Fachliteratur/Beratungsunterlagen, gerundet)
und ersetzen keine Beratung, Sortenwahl oder Wirtschaftlichkeitsrechnung.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from .crops import CROPS, GROUP_NAMES, Crop, rotation_score

# Reihenfolge wie store.SOIL_TYPES
SOIL_ORDER = ["Sand", "schwach lehmiger Sand", "lehmiger Sand", "stark lehmiger Sand", "sandiger Lehm",
              "Lehm", "schluffiger Lehm", "toniger Lehm", "Ton", "Schluff", "Moor"]
# Zu- oder Abschlag (mm) zur Niederschlagsmenge als grobe Näherung der Wasserspeicherfähigkeit (nFK)
SOIL_WATER = {"Sand": -150, "schwach lehmiger Sand": -100, "lehmiger Sand": -50, "stark lehmiger Sand": 0,
              "sandiger Lehm": 25, "Lehm": 50, "schluffiger Lehm": 100, "toniger Lehm": 25, "Ton": 0,
              "Schluff": 100, "Moor": 75}
LIGHT = {"Sand", "schwach lehmiger Sand", "lehmiger Sand"}
HEAVY = {"toniger Lehm", "Ton"}
SUIT_TXT = {0: "ungeeignet", 1: "nur bedingt geeignet", 2: "gut geeignet", 3: "sehr gut geeignet"}


@dataclass(frozen=True)
class Profile:
    soil: str               # Eignung je Bodenart (0-3), Reihenfolge SOIL_ORDER
    ph: tuple               # Optimum (für mittlere Böden; leichte Böden/Moor werden abgesenkt)
    az: int                 # Ackerzahl, ab der die Kultur sicher wirtschaftlich ist
    water: int              # Wasserbedarf als Jahresniederschlag inkl. Bodenspeicher (mm)
    temp: float             # Jahresmitteltemperatur mindestens (°C)
    alt: int                # Höhenlage höchstens (m ü. NN)
    wet: int                # Staunässe-Toleranz 0 empfindlich, 1 mittel, 2 tolerant
    pros: tuple
    cons: tuple


P = Profile
PROFILES: dict[str, Profile] = {
    "WHEAT": P("01123333230", (6.0, 7.5), 45, 550, 6.5, 900, 1,
               ("Hohe Erträge und Marktleistung, gut vermarktbar (Brot-/Futterweizen).",
                "Nutzt den Vorfruchtwert von Raps, Leguminosen und Hackfrüchten sehr gut."),
               ("Hoher N-Bedarf, Qualitätsweizen braucht späte N-Gaben für den Proteingehalt.",
                "Fußkrankheiten (Halmbruch, Schwarzbeinigkeit) nach Getreide-Vorfrucht.",
                "Fusarium-/DON-Risiko nach Mais.",
                "Frühe Saat fördert Ackerfuchsschwanz, Windhalm und Virusbefall.")),
    "BARLEY": P("11233332130", (6.2, 7.5), 35, 500, 6.0, 1000, 0,
                ("Frühe Ernte: gutes Zeitfenster für Raps-Aussaat oder Zwischenfrucht.",
                 "Entzerrt Arbeitsspitzen in Saat und Ernte gegenüber Weizen."),
                ("Meist geringerer Erlös als Weizen (Futtergerste).",
                 "Gelbverzwergungsvirus bei Frühsaat, Auswinterungsrisiko.",
                 "Säure- und staunässeempfindlich.")),
    "RYE": P("33322111012", (5.0, 6.8), 15, 450, 5.0, 1200, 0,
             ("Anspruchslos und trockenheitstolerant – die Getreideart für leichte Sandböden.",
              "Starke Unkrautunterdrückung, geringer Input (N, Pflanzenschutz)."),
             ("Mutterkorn-Risiko (Hybridsorten mit Pollenschüttung wählen).",
              "Lageranfällig; Preis meist unter Weizen.",
              "Auswuchsgefahr bei nasser Ernte.")),
    "TRITICALE": P("23333222121", (5.5, 7.2), 25, 500, 5.5, 1000, 1,
                   ("Robust mit guten Erträgen auf mittleren und leichten Standorten.",
                    "Gut als Futter- oder Biogasgetreide im eigenen Betrieb."),
                   ("Absatz fast nur als Futter – begrenzter Markt.",
                    "Fusarium- und auswuchsanfällig.",
                    "Teilt Fruchtfolgekrankheiten mit Weizen.")),
    "SPELT": P("11223322220", (6.0, 7.5), 30, 550, 5.0, 1100, 1,
               ("Robust, auch für raue Lagen; Nischenmarkt mit höherem Preis.",
                "Geringerer N-Bedarf als Weizen."),
               ("Ertrag niedriger, Entspelzen nötig.",
                "Lageranfällig bei guter N-Versorgung.",
                "Vermarktung meist nur über Vertrag/Mühle.")),
    "OAT": P("12233332133", (5.0, 7.0), 25, 650, 5.0, 1100, 2,
             ("Gesundungsfrucht in getreidereichen Folgen (kaum Wirt für Schwarzbeinigkeit).",
              "Sommerung: unterbricht den Zyklus von Ackerfuchsschwanz und Windhalm.",
              "Kommt mit kühlen, feuchten Lagen und schwächeren Böden zurecht."),
             ("Hoher Wasserbedarf, empfindlich gegen Frühsommertrockenheit.",
              "Haferzystenälchen: Anbaupause 3–4 Jahre einhalten.",
              "Schwankende Preise; Schälhafer mit Qualitätsanforderungen.")),
    "SPRINGBARLEY": P("01223332130", (6.2, 7.5), 40, 550, 5.5, 1000, 0,
                      ("Sommerung: unterbricht Ackerfuchsschwanz, Zwischenfrucht über Winter möglich.",
                       "Braugerste mit Vertrag kann lukrativ sein."),
                      ("Kurze Vegetationszeit – empfindlich gegen Frühjahrs-/Frühsommertrockenheit.",
                       "Braugerste: Eiweißgrenze, N knapp führen.",
                       "Weniger Ertrag als Wintergerste.")),
    "SPRINGWHEAT": P("00123332230", (6.0, 7.5), 45, 600, 6.5, 800, 1,
                     ("Sommerung mit guten Backqualitäten (Protein).",
                      "Ausweichkultur, wenn die Herbstsaat nicht gelingt."),
                     ("Deutlich weniger Ertrag als Winterweizen.",
                      "Wasserbedarf im Frühsommer.",
                      "Teilt Fruchtfolgekrankheiten mit Winterweizen.")),
    "CANOLA": P("01233333230", (6.0, 7.5), 35, 550, 7.0, 800, 0,
                ("Sehr guter Vorfruchtwert für Weizen (Pfahlwurzel, Bodengare, Strohrückfuhr).",
                 "Blattfrucht in Getreidefolgen; frühe Ernte, hohe Marktleistung."),
                ("Hoher N-Bedarf; N-Überhänge nach der Ernte erhöhen das Auswaschungsrisiko.",
                 "Viele Schädlinge (Rapserdfloh, Glanzkäfer, Stängelrüssler) – hoher Pflanzenschutzaufwand.",
                 "Kohlhernie und Verticillium bei engen Folgen: Anbaupause mindestens 4 Jahre.",
                 "Ausfallraps als Durchwuchs in den Folgekulturen.")),
    "SUNFLOWER": P("12333321020", (6.0, 7.5), 30, 450, 8.5, 400, 0,
                   ("Trockenheitstolerant durch tiefe Pfahlwurzel.",
                    "Geringer N-Bedarf; Sommerung, späte Saat erlaubt Unkrautbekämpfung vorher."),
                   ("Wärmebedürftig; späte Ernte (Sept./Okt.), oft Trocknungskosten.",
                    "Sclerotinia wie bei Raps, Soja und Leguminosen – Abstand halten.",
                    "Vogelfraß; Erosion durch späten Reihenschluss.")),
    "SOYBEAN": P("01233332130", (6.0, 7.5), 40, 650, 8.5, 450, 0,
                 ("Bindet Luftstickstoff – keine N-Düngung nötig.",
                  "GVO-freie heimische Ware gefragt; gute Vorfrucht für Getreide."),
                 ("Wärmebedürftig; Wasserbedarf zur Blüte und Hülsenbildung (Juli/August).",
                  "Saatgut muss mit Knöllchenbakterien geimpft werden.",
                  "Späte Ernte, tiefer Hülsenansatz – ebene, steinfreie Flächen nötig.",
                  "Sclerotinia-Wirt.")),
    "PEA": P("12333332130", (6.0, 7.5), 35, 500, 6.5, 800, 0,
             ("Bindet Luftstickstoff, guter Vorfruchtwert für Weizen.",
              "Frühe Ernte – danach Zwischenfrucht oder Raps möglich.",
              "Heimisches Eiweißfutter."),
             ("Ertragsunsicher; empfindlich gegen Staunässe und Trockenheit.",
              "Fußkrankheiten: Anbaupause 6 Jahre und Abstand zu anderen Leguminosen.",
              "Lager und Ernteprobleme; ebene, steinarme Flächen nötig.",
              "Viel N-Freisetzung nach der Ernte – Zwischenfrucht gegen Auswaschung.")),
    "FABA_BEAN": P("00123333331", (6.0, 7.5), 40, 650, 6.0, 900, 2,
                   ("Bindet Luftstickstoff, sehr guter Vorfruchtwert.",
                    "Verträgt schwere und feuchte Böden besser als Erbsen.",
                    "Heimisches Eiweißfutter."),
                   ("Hoher Wasserbedarf, trockenheitsempfindlich.",
                    "Späte Ernte (August/September).",
                    "Blattläuse; Ackerbohnenkäfer mindert Speisequalität.",
                    "Anbaupause 4–5 Jahre.")),
    "LENTIL": P("12332211010", (6.0, 8.0), 20, 400, 8.0, 600, 0,
                ("Nischenkultur mit hohem Preis für trockene, kalkhaltige, eher arme Böden.",
                 "Bindet Luftstickstoff."),
                ("Geringer Ertrag, lageranfällig – meist mit Stützfrucht (Gemenge).",
                 "Reinigung und Vermarktung nur über Vertrag.",
                 "Konkurrenzschwach gegen Unkraut.")),
    "LUPIN": P("33332110001", (5.0, 6.5), 20, 450, 7.0, 600, 0,
               ("Leguminose für leichte, saure Sandböden; bindet Luftstickstoff.",
                "Pfahlwurzel lockert den Unterboden und erschließt Phosphat; guter Vorfruchtwert für Roggen/Triticale."),
               ("Kalkempfindlich: auf Böden über pH 6,8 ungeeignet.",
                "Anthraknose – nur tolerante Sorten und gesundes Saatgut.",
                "Geringe, schwankende Erträge; teils ungleichmäßige Abreife.")),
    "MAIZE": P("12233332131", (5.5, 7.5), 35, 600, 8.5, 500, 1,
               ("Hohe Erträge auf warmen Standorten; verwertet Gülle/Gärreste gut.",
                "Sommerung: bricht den Zyklus von Ackerfuchsschwanz und Windhalm.",
                "Stroh bleibt auf dem Feld (humusneutraler als Silomais)."),
               ("Erosionsgefahr durch späten Reihenschluss.",
                "Späte Ernte mit Trocknungskosten und Verdichtungsrisiko.",
                "Erhöht das Fusariumrisiko für nachfolgenden Weizen.",
                "Maiszünsler; Maiswurzelbohrer bei engen Maisfolgen.")),
    "SILAGEMAIZE": P("22333332132", (5.5, 7.5), 25, 600, 7.5, 700, 1,
                     ("Sehr hoher Energieertrag je Hektar für Rinder oder Biogas.",
                      "Verwertet Gülle und Gärreste gut."),
                     ("Humuszehrend, da die ganze Pflanze abgefahren wird.",
                      "Erosion; Bodenverdichtung bei nasser Ernte.",
                      "Nur sinnvoll mit Abnehmer (eigene Tiere, Biogas, Nachbar).",
                      "Späte Ernte schränkt die Folgekultur ein.")),
    "SORGHUM": P("22333222120", (5.5, 7.5), 25, 400, 9.0, 400, 0,
                 ("Sehr trockenheitstolerant – Alternative zu Mais auf leichten Standorten.",
                  "Kein Wirt für den Maiswurzelbohrer."),
                 ("Kältesensibel: Saat erst ab ca. 12 °C Bodentemperatur.",
                  "Langsame Jugendentwicklung – Unkrautdruck.",
                  "Begrenzter Markt (Biogas/Futter).")),
    "POTATO": P("23333221021", (5.0, 6.5), 30, 650, 6.0, 900, 0,
                ("Hohe Marktleistung im Vertragsanbau.",
                 "Hinterlässt lockeren, unkrautarmen Boden – gute Vorfrucht."),
                ("Sehr arbeits- und kapitalintensiv (Legen, Roden, Lagerung).",
                 "Beregnung meist nötig für Qualität.",
                 "Krautfäule, Nematoden, Drahtwurm; Anbaupause 4 Jahre.",
                 "Erosion im Damm, Verdichtung bei der Rodung.")),
    "SUGARBEET": P("01233332130", (6.5, 7.5), 55, 600, 8.0, 500, 0,
                   ("Hohe Marktleistung; Blattfrucht mit gutem Vorfruchtwert.",
                    "Viel Blattmasse bleibt auf dem Feld."),
                   ("Nur mit Lieferrecht/Vertrag und erreichbarer Zuckerfabrik.",
                    "Späte Ernte: Verdichtung und späte Saat der Folgekultur.",
                    "Rübenzystennematoden – Abstand zu Raps und Kreuzblütlern.",
                    "Spezialtechnik nötig; Erosion in der Jugendphase.")),
    "CARROT": P("23322110013", (6.0, 7.2), 30, 650, 7.5, 600, 0,
                ("Sehr hohe Wertschöpfung im Vertragsanbau.",),
                ("Steinfreier, lockerer Boden und Beregnung zwingend.",
                 "Hoher Aufwand zur Unkrautbekämpfung (langsame Jugendentwicklung).",
                 "Möhrenfliege; Vermarktungsrisiko ohne Vertrag.")),
    "BEETROOT": P("12333331031", (6.5, 7.5), 40, 600, 7.0, 700, 0,
                  ("Gute Wertschöpfung im Vertragsanbau (Verarbeitung).",),
                  ("Beregnung und Vertrag nötig.",
                   "Rübenzystennematoden wie Zuckerrübe.",
                   "Konkurrenzschwach gegen Unkraut.")),
    "GREENBEAN": P("12333221020", (6.0, 7.5), 35, 650, 8.5, 500, 0,
                   ("Bindet Luftstickstoff; kurze Kultur, auch als Zweitfrucht.",),
                   ("Frostempfindlich, Beregnung nötig.",
                    "Nur im Vertragsanbau mit Pflücktechnik.",
                    "Sclerotinia- und Brennfleckenrisiko.")),
    "SPINACH": P("12333331032", (6.5, 7.5), 45, 650, 6.5, 700, 1,
                 ("Kurze Kultur, Zweitfrucht möglich.",),
                 ("Nur im Vertragsanbau (Tiefkühlware); Nitratgrenzwerte.",
                  "Beregnung nötig; Falscher Mehltau.",
                  "Wirt für Rübenzystennematoden.")),
    "ONION": P("12333331032", (6.5, 7.5), 50, 600, 8.0, 500, 0,
               ("Hohe Wertschöpfung.",),
               ("Sehr konkurrenzschwach – hoher Aufwand zur Unkrautbekämpfung.",
                "Beregnung, Trocknung und Lager nötig.",
                "Weißfäule: Anbaupause 4–5 Jahre.")),
    "ALFALFA": P("01233332130", (6.5, 8.0), 35, 450, 7.5, 700, 0,
                 ("Sehr tiefwurzelnd – trockenheitstolerant, lockert den Unterboden.",
                  "Bindet Luftstickstoff, hoher Eiweißertrag; unterdrückt Disteln und Ungräser."),
                 ("Nur mit Futterverwertung (Wiederkäuer) oder Trocknung wirtschaftlich.",
                  "Braucht pH ≥ 6,5 und verträgt keine Staunässe.",
                  "Mehrjährig – Fläche 2–3 Jahre gebunden; Anbaupause 5 Jahre.")),
    "CLOVER": P("12333333232", (6.0, 7.5), 25, 650, 5.0, 1200, 1,
                ("Humusaufbau und Stickstoffbindung – die beste Gesundungsfrucht.",
                 "Unterdrückt Ackerfuchsschwanz, Windhalm und Disteln.",
                 "Kernstück jeder Öko-Fruchtfolge."),
                ("Nur mit Futterverwertung oder Biogas wirtschaftlich; kein direkter Verkaufserlös.",
                 "Mehrjährig; Kleemüdigkeit – Anbaupause 5 Jahre.",
                 "Umbruch setzt viel N frei – stark zehrende Folgekultur (Weizen, Mais) einplanen.")),
}

CANDIDATES = [n for n in PROFILES if n in CROPS]
ROW_CROPS = {"MAIZE", "SILAGEMAIZE", "SORGHUM", "SUGARBEET", "POTATO", "SUNFLOWER", "SOYBEAN", "BEETROOT",
             "CARROT", "ONION", "GREENBEAN"}
COVERING = {"WHEAT", "BARLEY", "RYE", "TRITICALE", "SPELT", "CANOLA", "CLOVER", "ALFALFA"}
STONE_SENSITIVE = {"POTATO", "SUGARBEET", "CARROT", "BEETROOT", "ONION", "SPINACH", "PEA", "LENTIL", "LUPIN", "SOYBEAN",
                   "GREENBEAN"}
IRRIGATED = {"POTATO", "CARROT", "BEETROOT", "GREENBEAN", "SPINACH", "ONION"}
CONTRACT = {"SUGARBEET": "c_beet", "POTATO": "c_potato", "CARROT": "c_veg", "BEETROOT": "c_veg",
            "GREENBEAN": "c_veg", "SPINACH": "c_veg", "ONION": "c_veg"}
CONTRACT_TXT = {"c_beet": "Zuckerrüben-Lieferrecht", "c_potato": "Kartoffel-Abnahmevertrag", "c_veg": "Gemüse-Vertrag"}
FORAGE = {"SILAGEMAIZE", "CLOVER", "ALFALFA"}
BIOGAS = {"SILAGEMAIZE", "SORGHUM", "CLOVER", "TRITICALE", "RYE"}
SCLEROTINIA = {"CANOLA", "SUNFLOWER", "SOYBEAN", "PEA", "FABA_BEAN", "LENTIL", "LUPIN", "GREENBEAN", "CARROT"}
WINTER_CEREAL_BG = {"WHEAT": 12, "BARLEY": 12, "TRITICALE": 8, "RYE": 6, "SPELT": 6}
BCN_HOSTS = {"SUGARBEET": 15, "BEETROOT": 15, "SPINACH": 12, "CANOLA": 10}


# --- Eingaben --------------------------------------------------------------
def _num(v, lo, hi, what):
    if v in (None, ""):
        return None
    try:
        x = float(str(v).replace(",", "."))
    except ValueError:
        raise ValueError(f"{what}: keine Zahl")
    if not (lo <= x <= hi):
        raise ValueError(f"{what}: Wert außerhalb {lo}–{hi}")
    return x


SITE_FLAGS = ("irrigation", "waterlogging", "erosion", "stones", "blackgrass", "clubroot", "nematodes")


def clean_site(b: dict | None) -> dict:
    """Prüft die Standortangaben eines Schlags."""
    b = b or {}
    st = str(b.get("soil_type") or "")
    if st and st not in SOIL_ORDER:
        raise ValueError("Unbekannte Bodenart")
    s = {"soil_type": st,
         "ackerzahl": _num(b.get("ackerzahl"), 1, 120, "Ackerzahl"),
         "ph": _num(b.get("ph"), 3, 9, "pH"),
         "precip": _num(b.get("precip"), 150, 3000, "Jahresniederschlag"),
         "temp": _num(b.get("temp"), -5, 25, "Jahresmitteltemperatur"),
         "elevation": _num(b.get("elevation"), -10, 3000, "Höhenlage")}
    for k in SITE_FLAGS:
        s[k] = bool(b.get(k))
    return s


def effective_site(site: dict | None, soil: dict | None) -> tuple[dict, list]:
    """Standort mit Werten aus der neuesten Bodenprobe ergänzen. Rückgabe: (Standort, Quellenhinweise)."""
    s = clean_site(site)
    notes = []
    if not s["soil_type"] and soil and soil.get("soil_type") in SOIL_ORDER:
        s["soil_type"] = soil["soil_type"]
        notes.append(f"Bodenart aus Bodenprobe vom {soil.get('date')}.")
    if s["ph"] is None and soil and soil.get("ph") is not None:
        s["ph"] = soil["ph"]
        notes.append(f"pH aus Bodenprobe vom {soil.get('date')}.")
    return s, notes


def missing_hints(s: dict) -> list[str]:
    miss = [t for k, t in (("soil_type", "Bodenart"), ("ackerzahl", "Ackerzahl"), ("precip", "Jahresniederschlag"),
                           ("temp", "Jahresmitteltemperatur oder Höhenlage")) if s.get(k) in (None, "")
            and not (k == "temp" and s.get("elevation") is not None)]
    if miss:
        return ["Fehlende Angaben (" + ", ".join(miss) + ") werden neutral bewertet – die Empfehlung wird mit "
                "vollständigen Standortdaten genauer."]
    return []


# --- Bewertung -------------------------------------------------------------
class _Acc:
    def __init__(self):
        self.score = 50.0
        self.pros: list[tuple[float, str]] = []
        self.cons: list[tuple[float, str]] = []
        self.ko: list[str] = []

    def pro(self, w, txt):
        self.score += w
        self.pros.append((w, txt))

    def con(self, w, txt, ko=False):
        self.score -= w
        self.cons.append((w, txt))
        if ko:
            self.ko.append(txt)


def _fmt(x, d=0):
    return f"{x:,.{d}f}".replace(",", "X").replace(".", ",").replace("X", ".")


def site_eval(name: str, s: dict, farm: dict, red: bool) -> _Acc:
    p, crop, a = PROFILES[name], CROPS[name], _Acc()
    st = s.get("soil_type")
    # Bodenart
    if st:
        suit = int(p.soil[SOIL_ORDER.index(st)])
        txt = f"Bodenart {st}: {SUIT_TXT[suit]}."
        if suit == 3:
            a.pro(25, txt)
        elif suit == 2:
            a.pro(12, txt)
        elif suit == 1:
            a.con(8, txt)
        else:
            a.con(35, txt, ko=True)
    # Ackerzahl
    az = s.get("ackerzahl")
    if az is not None:
        if az < p.az - 15:
            a.con(18, f"Ackerzahl {_fmt(az)} deutlich unter dem Richtwert ({p.az}) – Ertrag und Wirtschaftlichkeit unsicher.")
        elif az < p.az:
            a.con(8, f"Ackerzahl {_fmt(az)} etwas unter dem Richtwert ({p.az}).")
        elif p.az >= 45 and az >= p.az + 15:
            a.pro(8, f"Hohe Ackerzahl ({_fmt(az)}) – anspruchsvolle Kultur kann ihr Ertragspotenzial ausschöpfen.")
        elif p.az <= 25 and az < 35:
            a.pro(10, f"Kommt mit schwachen Böden (Ackerzahl {_fmt(az)}) gut zurecht.")
        if p.az <= 20 and az >= 65:
            a.con(6, f"Auf diesem guten Boden (Ackerzahl {_fmt(az)}) bringen anspruchsvollere Kulturen meist mehr.")
    # pH (leichte Böden und Moor haben niedrigere Zielwerte)
    ph = s.get("ph")
    if ph is not None:
        lo, hi = p.ph
        if st in LIGHT:
            lo -= 0.5
        elif st == "Moor":
            lo -= 1.0
        if ph < lo - 0.5:
            a.con(15, f"pH {_fmt(ph, 1)} deutlich unter dem Optimum ({_fmt(lo, 1)}–{_fmt(hi, 1)}) – vorher kalken.")
        elif ph < lo:
            a.con(6, f"pH {_fmt(ph, 1)} etwas niedrig (Optimum ab {_fmt(lo, 1)}) – Kalkung prüfen.")
        elif ph > hi + 0.5:
            extra = " Erhöhtes Schorfrisiko." if name == "POTATO" else ""
            a.con(8, f"pH {_fmt(ph, 1)} über dem Optimum (bis {_fmt(hi, 1)}).{extra}")
        else:
            a.pro(4, f"pH {_fmt(ph, 1)} im günstigen Bereich.")
    # Wasser
    pr = s.get("precip")
    if pr is not None:
        eff = pr + SOIL_WATER.get(st, 0)
        deficit = p.water - eff
        if s.get("irrigation"):
            if deficit > 0 or name in IRRIGATED:
                a.pro(6, "Beregnung vorhanden – sichert Ertrag und Qualität.")
                if deficit > 100:
                    a.con(4, "Ohne Beregnung wäre die Wasserversorgung zu knapp: Wasserkosten und Wasserrecht einplanen.")
        elif deficit > 150:
            a.con(22, f"Wasserversorgung zu knapp: ca. {_fmt(pr)} mm Niederschlag"
                      f"{' auf ' + st if st else ''} reichen für den Bedarf (≈ {p.water} mm) nicht sicher.")
        elif deficit > 50:
            a.con(10, f"Wasser knapp: Trockenstress in trockenen Jahren wahrscheinlich (Bedarf ≈ {p.water} mm).")
        elif deficit < -100 and p.water <= 450:
            a.pro(4, "Ausreichend Wasser; die Kultur bliebe auch in Trockenjahren stabil.")
        else:
            a.pro(8, "Wasserversorgung passt zum Bedarf der Kultur.")
        if name in IRRIGATED and not s.get("irrigation"):
            a.con(12, "Ohne Beregnung kaum marktfähige Qualität erreichbar.")
        if name == "LENTIL" and pr > 750:
            a.con(10, "Viel Niederschlag: Linsen neigen dann zu Lager und Krankheiten.")
    elif name in IRRIGATED and not s.get("irrigation"):
        a.con(12, "Ohne Beregnung kaum marktfähige Qualität erreichbar.")
    # Wärme / Höhenlage
    t, el = s.get("temp"), s.get("elevation")
    cold = (t is not None and t < p.temp) or (el is not None and el > p.alt)
    if cold:
        sev = max((p.temp - t) if t is not None else 0, ((el - p.alt) / 150) if el is not None else 0)
        why = []
        if t is not None and t < p.temp:
            why.append(f"{_fmt(t, 1)} °C Jahresmittel (Bedarf ≥ {_fmt(p.temp, 1)} °C)")
        if el is not None and el > p.alt:
            why.append(f"{_fmt(el)} m Höhe (bis ca. {p.alt} m)")
        a.con(25 if sev >= 1 else 10, "Zu kühl für eine sichere Abreife: " + ", ".join(why) + ".", ko=sev >= 1.5)
    elif t is not None or el is not None:
        if p.temp >= 8:
            a.pro(8, "Standort warm genug für diese wärmeliebende Kultur.")
        elif p.temp <= 5.5 and ((t is not None and t < 7.5) or (el is not None and el > 500)):
            a.pro(8, "Gut für kühlere Lagen geeignet.")
    # Staunässe
    if s.get("waterlogging"):
        if p.wet == 0:
            a.con(15, "Staunässe/Vernässung: Kultur reagiert empfindlich (Wurzelschäden, Auswinterung, Ausfälle).")
        elif p.wet == 2:
            a.pro(6, "Verträgt zeitweise nasse Bedingungen vergleichsweise gut.")
        else:
            a.con(5, "Staunässe mindert den Ertrag; Befahrbarkeit beachten.")
    # Erosion
    if s.get("erosion"):
        if name in ROW_CROPS:
            a.con(14, "Erosionsgefährdete Lage: spät deckende Reihenkultur – nur mit Mulchsaat/Untersaat, quer zum Hang.")
        elif name in COVERING:
            a.pro(6, "Deckt den Boden über Winter/früh im Jahr – günstig auf erosionsgefährdeter Fläche.")
    # Steine
    if s.get("stones") and name in STONE_SENSITIVE:
        a.con(12, "Steiniger Boden: erschwert Ernte bzw. Rodung und schädigt Technik/Erntegut.")
    # Problemunkräuter / Krankheiten
    if s.get("blackgrass"):
        if name in WINTER_CEREAL_BG:
            a.con(WINTER_CEREAL_BG[name], "Ackerfuchsschwanz/Windhalm-Druck: Herbstsaat fördert die Ungräser (späte Saat, Pflug, Sommerung erwägen).")
        elif crop.sow and min(crop.sow) <= 6 and name not in ("CLOVER", "ALFALFA"):
            a.pro(10, "Sommerung bei Ackerfuchsschwanz/Windhalm: Ungräser lassen sich vor der Saat beseitigen.")
        elif name in ("CLOVER", "ALFALFA"):
            a.pro(12, "Mehrjähriges Feldfutter mit häufigem Schnitt unterdrückt Ackerfuchsschwanz und Windhalm wirksam.")
    if s.get("clubroot") and crop.family == "brassica":
        a.con(35, "Kohlhernie auf der Fläche: Dauersporen überdauern viele Jahre – Raps nur mit resistenter Sorte, besser meiden.", ko=True)
    if s.get("nematodes") and name in BCN_HOSTS:
        a.con(BCN_HOSTS[name], "Rübenzystennematoden: Wirtspflanze vermehrt den Befall – nur tolerante/resistente Sorten, Abstand vergrößern.")
    # Betrieb
    farm = farm or {}
    key = CONTRACT.get(name)
    if key:
        if farm.get(key):
            a.pro(10, f"{CONTRACT_TXT[key]} vorhanden – Absatz gesichert.")
        else:
            a.con(25, f"Ohne {CONTRACT_TXT[key]} kein gesicherter Absatz (Vertragsanbau).", ko=True)
    forage, biogas = bool(farm.get("forage")), bool(farm.get("biogas"))
    if name in FORAGE:
        if forage:
            a.pro(15, "Liefert Grund-/Eiweißfutter für die eigene Tierhaltung.")
        elif biogas and name != "ALFALFA":
            a.pro(10, "Verwertung in der Biogasanlage möglich.")
        else:
            a.con(20, "Kein Futterbedarf und keine Biogasanlage angegeben – Verwertung/Absatz unklar.", ko=name != "CLOVER")
    elif name in BIOGAS and biogas:
        a.pro(5, "Auch als Biogas-Substrat verwertbar.")
    if name == "SORGHUM" and not (forage or biogas):
        a.con(15, "Ohne Biogasanlage oder Futterbedarf kaum Absatz (Körnersorghum ist ein Nischenmarkt).")
    if farm.get("eco"):
        if crop.family == "legume":
            a.pro(12, "Ökolandbau: Leguminose bringt Stickstoff in die Fruchtfolge.")
        if name == "CLOVER":
            a.pro(8, "Ökolandbau: Kleegras ist die wichtigste Stickstoff- und Unkrautregulierungs-Kultur.")
        if name in ("CANOLA", "SUGARBEET", "ONION", "CARROT"):
            a.con(12, "Ökolandbau: ohne chemischen Pflanzenschutz hoher Aufwand bzw. hohes Ausfallrisiko.")
        if name in ("WHEAT", "SPRINGWHEAT"):
            a.con(4, "Ökolandbau: Backqualität meist nur nach Kleegras oder Leguminose erreichbar.")
    if red:
        if crop.family == "legume":
            a.pro(10, "Rotes Gebiet: kommt ohne N-Düngung aus, die Düngebeschränkung (−20 %) trifft sie nicht.")
        elif name in ("WHEAT", "SPRINGWHEAT"):
            a.con(8, "Rotes Gebiet: N-Abschlag erschwert Proteingehalt und Qualitätsweizen.")
        elif name == "CANOLA":
            a.con(8, "Rotes Gebiet: Herbst-N für Raps stark eingeschränkt.")
        elif name in ("RYE", "SPELT", "OAT", "SUNFLOWER", "SORGHUM"):
            a.pro(5, "Rotes Gebiet: geringer N-Bedarf passt zur Düngebeschränkung.")
    a.score = max(0.0, min(100.0, a.score))
    return a


def rotation_eval(prev: Crop | None, crop: Crop, history: list, year: int, tasks, warnings, start: date):
    """Fruchtfolgebewertung mit Zusatzregeln. Rückgabe: (Punkte, Pro, Contra, K.O.)"""
    from .planner import missed_season
    score, reasons = rotation_score(prev, crop, history, year)
    pros, cons, ko = [], [], []
    if score <= 10:
        ko.append("Gleiche Kultur bzw. Anbaupause nicht eingehalten.")
    for r in reasons:
        if r.startswith("Bewertung nur aus"):
            continue
        if r.startswith(NEG_REASONS):
            cons.append(((100 - score) / 10, r))
        else:
            pros.append((score / 10, r))
    recent = sorted((h for h in history if year - h["year"] <= 4 and h["year"] < year), key=lambda h: -h["year"])
    rc = [CROPS[h["crop"]] for h in recent if h["crop"] in CROPS]
    last2 = [CROPS[h["crop"]] for h in recent if year - h["year"] <= 2 and h["crop"] in CROPS][:2]
    if len(last2) == 2 and all(c.family == "cereal" and c.group != "maize" for c in last2):
        if crop.family == "cereal" and crop.group != "maize":
            score -= 15
            cons.append((15, "Dritte Getreidekultur in Folge: Fußkrankheiten und Ungräser nehmen deutlich zu."))
        else:
            score += 5
            pros.append((5, "Unterbricht eine getreidereiche Folge (Gesundungsfrucht)."))
    if crop.name in SCLEROTINIA:
        hits = [CROPS[h["crop"]].title for h in recent if year - h["year"] <= 3 and h["crop"] in SCLEROTINIA
                and CROPS[h["crop"]].key != crop.key]
        if hits:
            score -= 10
            cons.append((10, f"Sclerotinia: Wirtspflanze ({', '.join(hits)}) stand in den letzten 3 Jahren auf der Fläche."))
    if crop.family == "legume":
        leg = [c.title for c in rc if c.family == "legume" and c.key != crop.key]
        if leg:
            score -= 12
            cons.append((12, f"Leguminosen-Abstand zu kurz ({', '.join(leg)} in den letzten 4 Jahren): Fußkrankheiten/Leguminosenmüdigkeit."))
    if missed_season(crop, tasks, start):
        score -= 20
        cons.append((20, "Saatfenster nach der Vorfrucht in dieser Saison nicht erreichbar – Aussaat erst ein Jahr später."))
        ko.append("Saatfenster nicht erreichbar.")
    for w in warnings:
        if w.startswith("Enge Folge"):
            score -= 5
            cons.append((5, w.split(" Bei späterer")[0]))
    if crop.name == "CANOLA" and prev and prev.name == "WHEAT":
        cons.append((0, "Raps nach Weizen: späte Weizenernte verkürzt die Rapsaussaat – frühe Sorte oder Gerste als Vorfrucht günstiger."))
    if crop.name in ("CLOVER", "ALFALFA"):
        cons.append((0, "Mehrjährig: Die Planung zeigt nur die Bestandspflege; Folgekultur nach dem Umbruch separat planen."))
    return max(0, min(100, score)), pros, cons, ko


NEG_REASONS = ("Anbaupause", "Gleiche", "Erbsen nach", "Getreide nach Mais", "Raps/Rüben")


def category(score: int) -> str:
    if score >= 72:
        return "sehr empfehlenswert"
    if score >= 58:
        return "empfehlenswert"
    if score >= 42:
        return "bedingt geeignet"
    return "nicht empfohlen"


def evaluate(prev, crop, history, year, tasks, warnings, start, site, farm, red):
    rot, rpros, rcons, rko = rotation_eval(prev, crop, history, year, tasks, warnings, start)
    acc = site_eval(crop.name, site, farm, red)
    total = 0.5 * rot + 0.5 * acc.score
    total = min(total, min(rot, acc.score) + 30)  # ein Totalausfall eines Teils lässt sich nicht ausgleichen
    if any(k.startswith("Gleiche Kultur") for k in rko):
        total = min(total, 25)
    if acc.ko or rko:
        total = min(total, 35)
    return round(total), rot, round(acc.score), rpros, rcons, acc


def scorer_for(site: dict, farm: dict, red: bool):
    """Bewertungsfunktion für planner.suggest()."""
    def score(prev, crop, history, year, tasks, warnings):
        if crop.name not in PROFILES:
            return -1
        start = min((t.start for t in tasks), default=date.today())
        return evaluate(prev, crop, history, year, tasks, warnings, start, site, farm, red)[0]
    return score


def recommend(plan, site: dict | None, farm: dict | None, red: bool = False, slot: int = 0, soil: dict | None = None) -> dict:
    """Bewertete Liste aller Kandidaten für die Position `slot` im Plan."""
    from .planner import build_next, find, slot_context
    s, src = effective_site(site, soil)
    prev, history, start, early = slot_context(plan, slot)
    items = []
    for name in CANDIDATES:
        crop = CROPS[name]
        tasks, warnings, used = build_next(prev, crop, plan.options, start, early, plan.soil)
        h = find(tasks, "harvest")
        year = (h.start if h else used).year
        total, rot, site_score, rpros, rcons, acc = evaluate(prev, crop, history, year, tasks, warnings, used, s, farm, red)
        sow = find(tasks, "sow")
        pros = sorted(rpros + acc.pros, key=lambda x: -x[0])
        cons_site = sorted(rcons + acc.cons, key=lambda x: -x[0])
        items.append({
            "crop": name, "title": crop.title, "group": GROUP_NAMES.get(crop.group, crop.group),
            "score": total, "rotation": rot, "site": site_score, "category": category(total),
            "sow": sow.start.isoformat() if sow else None, "harvest_year": year,
            "pros": [t for _w, t in pros] + [f"Allgemein: {t}" for t in PROFILES[name].pros],
            "cons_site": [t for _w, t in cons_site],
            "cons_general": list(PROFILES[name].cons),
            "summary": _summary(crop, total, pros, cons_site),
        })
    items.sort(key=lambda x: (-x["score"], -x["site"]))
    hints = src + missing_hints(s)
    if prev is None and slot == 0:
        hints.append("Ohne Vorfrucht ist die Fruchtfolgebewertung neutral (60 Punkte).")
    return {"slot": slot, "previous": prev.title if prev else None, "start": start.isoformat(),
            "site": s, "hints": hints, "items": items,
            "disclaimer": "Richtwerte für Mitteleuropa, keine Beratung. Sortenwahl, Preise, Verträge und "
                          "Wirtschaftlichkeit selbst prüfen."}


def _summary(crop, total, pros, cons):
    good = next((t for w, t in pros if w > 0), None)
    bad = next((t for w, t in cons if w > 0), None)
    head = f"{crop.title}: {category(total)} ({total} Punkte)."
    parts = [head]
    if good:
        parts.append("Stärkster Grund: " + good)
    if bad:
        parts.append("Größter Nachteil: " + bad)
    return " ".join(parts)
