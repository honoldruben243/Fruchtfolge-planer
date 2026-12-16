/* Stammdaten: Kulturen, Standortprofile, Rechtstexte. Wird von Hand gepflegt. */
(function(G){'use strict';(G.FFK=G.FFK||{}).DATA={
 "group_names": {
  "winterCereal": "Wintergetreide",
  "springCereal": "Sommergetreide",
  "oilseed": "Ölfrucht",
  "maize": "Mais / Hirse",
  "legume": "Körnerleguminose",
  "root": "Hackfrucht",
  "vegetable": "Gemüse",
  "grass": "Feldfutter (Kleegras, Luzerne)",
  "cover": "Zwischenfrucht"
 },
 "crops": [
  {
   "name": "WHEAT",
   "title": "Winterweizen",
   "group": "winterCereal",
   "sow": [
    9,
    10,
    11
   ],
   "harvest": [
    7,
    8
   ],
   "family": "cereal",
   "pause": 0,
   "base": ""
  },
  {
   "name": "BARLEY",
   "title": "Wintergerste",
   "group": "winterCereal",
   "sow": [
    9,
    10
   ],
   "harvest": [
    6,
    7
   ],
   "family": "cereal",
   "pause": 0,
   "base": ""
  },
  {
   "name": "RYE",
   "title": "Roggen",
   "group": "winterCereal",
   "sow": [
    9,
    10
   ],
   "harvest": [
    7,
    8
   ],
   "family": "cereal",
   "pause": 0,
   "base": ""
  },
  {
   "name": "TRITICALE",
   "title": "Triticale",
   "group": "winterCereal",
   "sow": [
    9,
    10
   ],
   "harvest": [
    7,
    8
   ],
   "family": "cereal",
   "pause": 0,
   "base": ""
  },
  {
   "name": "SPELT",
   "title": "Dinkel",
   "group": "winterCereal",
   "sow": [
    10,
    11
   ],
   "harvest": [
    7,
    8
   ],
   "family": "cereal",
   "pause": 2,
   "base": ""
  },
  {
   "name": "OAT",
   "title": "Hafer",
   "group": "springCereal",
   "sow": [
    3,
    4
   ],
   "harvest": [
    7,
    8
   ],
   "family": "cereal",
   "pause": 3,
   "base": ""
  },
  {
   "name": "SPRINGBARLEY",
   "title": "Sommergerste",
   "group": "springCereal",
   "sow": [
    3,
    4
   ],
   "harvest": [
    7,
    8
   ],
   "family": "cereal",
   "pause": 0,
   "base": "BARLEY"
  },
  {
   "name": "SPRINGWHEAT",
   "title": "Sommerweizen",
   "group": "springCereal",
   "sow": [
    3,
    4
   ],
   "harvest": [
    8
   ],
   "family": "cereal",
   "pause": 0,
   "base": "WHEAT"
  },
  {
   "name": "CANOLA",
   "title": "Raps",
   "group": "oilseed",
   "sow": [
    8,
    9
   ],
   "harvest": [
    7,
    8
   ],
   "family": "brassica",
   "pause": 4,
   "base": ""
  },
  {
   "name": "SUNFLOWER",
   "title": "Sonnenblumen",
   "group": "oilseed",
   "sow": [
    4,
    5
   ],
   "harvest": [
    9,
    10
   ],
   "family": "aster",
   "pause": 5,
   "base": ""
  },
  {
   "name": "SOYBEAN",
   "title": "Sojabohnen",
   "group": "legume",
   "sow": [
    4,
    5
   ],
   "harvest": [
    9,
    10
   ],
   "family": "legume",
   "pause": 4,
   "base": ""
  },
  {
   "name": "PEA",
   "title": "Erbsen",
   "group": "legume",
   "sow": [
    3,
    4
   ],
   "harvest": [
    7,
    8
   ],
   "family": "legume",
   "pause": 6,
   "base": ""
  },
  {
   "name": "FABA_BEAN",
   "title": "Ackerbohnen",
   "group": "legume",
   "sow": [
    3,
    4
   ],
   "harvest": [
    8,
    9
   ],
   "family": "legume",
   "pause": 5,
   "base": ""
  },
  {
   "name": "LENTIL",
   "title": "Linsen",
   "group": "legume",
   "sow": [
    3,
    4
   ],
   "harvest": [
    7,
    8
   ],
   "family": "legume",
   "pause": 5,
   "base": ""
  },
  {
   "name": "LUPIN",
   "title": "Blaue Süßlupine",
   "group": "legume",
   "sow": [
    3,
    4
   ],
   "harvest": [
    8,
    9
   ],
   "family": "legume",
   "pause": 5,
   "base": ""
  },
  {
   "name": "MAIZE",
   "title": "Körnermais",
   "group": "maize",
   "sow": [
    4,
    5
   ],
   "harvest": [
    9,
    10,
    11
   ],
   "family": "cereal",
   "pause": 2,
   "base": ""
  },
  {
   "name": "SILAGEMAIZE",
   "title": "Silomais",
   "group": "maize",
   "sow": [
    4,
    5
   ],
   "harvest": [
    9,
    10
   ],
   "family": "cereal",
   "pause": 2,
   "base": "MAIZE"
  },
  {
   "name": "SORGHUM",
   "title": "Sorghum",
   "group": "maize",
   "sow": [
    5,
    6
   ],
   "harvest": [
    9,
    10
   ],
   "family": "cereal",
   "pause": 2,
   "base": ""
  },
  {
   "name": "POTATO",
   "title": "Kartoffeln",
   "group": "root",
   "sow": [
    3,
    4
   ],
   "harvest": [
    8,
    9,
    10
   ],
   "family": "solanaceae",
   "pause": 4,
   "base": ""
  },
  {
   "name": "SUGARBEET",
   "title": "Zuckerrüben",
   "group": "root",
   "sow": [
    3,
    4
   ],
   "harvest": [
    9,
    10,
    11
   ],
   "family": "amaranth",
   "pause": 4,
   "base": ""
  },
  {
   "name": "CARROT",
   "title": "Karotten",
   "group": "root",
   "sow": [
    4,
    5
   ],
   "harvest": [
    8,
    9,
    10
   ],
   "family": "apiaceae",
   "pause": 4,
   "base": ""
  },
  {
   "name": "BEETROOT",
   "title": "Rote Bete",
   "group": "root",
   "sow": [
    4,
    5
   ],
   "harvest": [
    8,
    9,
    10
   ],
   "family": "amaranth",
   "pause": 4,
   "base": ""
  },
  {
   "name": "GREENBEAN",
   "title": "Grüne Bohnen",
   "group": "vegetable",
   "sow": [
    4,
    5,
    6
   ],
   "harvest": [
    8,
    9,
    10
   ],
   "family": "legume",
   "pause": 4,
   "base": ""
  },
  {
   "name": "SPINACH",
   "title": "Spinat",
   "group": "vegetable",
   "sow": [
    3,
    4,
    5
   ],
   "harvest": [
    6,
    7,
    8
   ],
   "family": "amaranth",
   "pause": 3,
   "base": ""
  },
  {
   "name": "ONION",
   "title": "Zwiebeln",
   "group": "vegetable",
   "sow": [
    3,
    4
   ],
   "harvest": [
    8,
    9
   ],
   "family": "allium",
   "pause": 5,
   "base": ""
  },
  {
   "name": "GRASS",
   "title": "Gras",
   "group": "grass",
   "sow": [
    3,
    4,
    5,
    8,
    9
   ],
   "harvest": [
    4,
    5,
    6,
    7,
    8,
    9,
    10
   ],
   "family": "grass",
   "pause": 0,
   "base": ""
  },
  {
   "name": "ALFALFA",
   "title": "Luzerne",
   "group": "grass",
   "sow": [
    3,
    4,
    8
   ],
   "harvest": [
    5,
    6,
    7,
    8,
    9
   ],
   "family": "legume",
   "pause": 5,
   "base": ""
  },
  {
   "name": "CLOVER",
   "title": "Klee / Kleegras",
   "group": "grass",
   "sow": [
    3,
    4,
    8
   ],
   "harvest": [
    5,
    6,
    7,
    8,
    9
   ],
   "family": "legume",
   "pause": 5,
   "base": ""
  },
  {
   "name": "OILSEEDRADISH",
   "title": "Ölrettich",
   "group": "cover",
   "sow": [
    7,
    8,
    9
   ],
   "harvest": [
    10,
    11
   ],
   "family": "brassica",
   "pause": 4,
   "base": ""
  },
  {
   "name": "MUSTARD",
   "title": "Senf",
   "group": "cover",
   "sow": [
    7,
    8,
    9
   ],
   "harvest": [
    10,
    11
   ],
   "family": "brassica",
   "pause": 4,
   "base": ""
  }
 ],
 "tillage": {
  "plow": "Pflug",
  "mulch": "Mulchsaat",
  "direct": "Direktsaat",
  "reduced": "Reduzierte Bodenbearbeitung"
 },
 "work_choices": [
  3,
  5,
  7,
  10
 ],
 "class_txt": {
  "A": "sehr niedrig",
  "B": "niedrig",
  "C": "optimal",
  "D": "hoch",
  "E": "sehr hoch"
 },
 "grass_uses": {
  "wiese": "Mähwiese",
  "mahweide": "Mähweide",
  "weide": "Weide"
 },
 "grass_products": {
  "silage": "Silage",
  "hay": "Heu"
 },
 "grass_legal": "Dauergrünland: Umbruch oder Neuansaat ist rechtlich stark eingeschränkt (Genehmigung/Verbot prüfen). Auflagen aus Förderung oder Naturschutz beachten.",
 "machine_defaults": {
  "shallow": [
   6,
   12,
   80
  ],
  "cultivate": [
   4,
   10,
   80
  ],
  "plow": [
   2.5,
   8,
   75
  ],
  "seedbed": [
   4,
   10,
   80
  ],
  "sow": [
   4,
   10,
   80
  ],
  "coverSow": [
   6,
   12,
   80
  ],
  "harvest": [
   6,
   8,
   75
  ],
  "roll": [
   6,
   12,
   85
  ],
  "mineral": [
   24,
   15,
   85
  ],
  "N": [
   24,
   15,
   85
  ],
  "P": [
   24,
   15,
   85
  ],
  "K": [
   24,
   15,
   85
  ],
  "lime": [
   12,
   12,
   80
  ],
  "organic": [
   12,
   10,
   75
  ],
  "incorporate": [
   4,
   10,
   80
  ],
  "weed": [
   12,
   12,
   80
  ],
  "stones": [
   3,
   8,
   70
  ],
  "mulch": [
   3,
   10,
   80
  ],
  "prune": [
   2,
   6,
   75
  ],
  "Mg": [
   24,
   15,
   85
  ],
  "mow": [
   9,
   12,
   80
  ],
  "tedder": [
   10,
   10,
   80
  ],
  "windrow": [
   8,
   10,
   80
  ],
  "forage": [
   3,
   8,
   70
  ],
  "baling": [
   3,
   8,
   70
  ],
  "drag": [
   12,
   10,
   85
  ],
  "overseed": [
   3,
   8,
   75
  ]
 },
 "regions": {
  "stand": "November 2026",
  "disclaimer": "Hinweise nach Recherche (Stand November 2026), ohne Gewähr. Maßgeblich sind Düngeverordnung, Landesrecht, Allgemeinverfügungen und deine Beratung/Behörde.",
  "laender": {
   "BW": "Baden-Württemberg",
   "BY": "Bayern",
   "BE": "Berlin",
   "BB": "Brandenburg",
   "HB": "Bremen",
   "HH": "Hamburg",
   "HE": "Hessen",
   "MV": "Mecklenburg-Vorpommern",
   "NI": "Niedersachsen",
   "NW": "Nordrhein-Westfalen",
   "RP": "Rheinland-Pfalz",
   "SL": "Saarland",
   "SN": "Sachsen",
   "ST": "Sachsen-Anhalt",
   "SH": "Schleswig-Holstein",
   "TH": "Thüringen"
  },
  "rules": [
   "Grünland, Dauergrünland und mehrjähriger Feldfutterbau (Aussaat bis 15.5.): keine N-haltigen Düngemittel vom 1.11. bis 31.1.",
   "Ackerland: keine N-Düngung ab Ernte der letzten Hauptfrucht bis 31.1. Ausnahmen u. a. für Winterraps, Zwischenfrüchte und Feldfutter (Aussaat bis 15.9.): max. 60 kg Gesamt-N/ha, davon max. 30 kg NH4-N.",
   "Festmist von Huf-/Klauentieren und Kompost: Sperrzeit 1.12. bis 15.1. Phosphat-haltige Dünger: ebenfalls 1.12. bis 15.1.",
   "Max. 170 kg Gesamt-N/ha und Jahr aus organischen Düngemitteln, betriebsbezogen.",
   "Flüssige organische Dünger auf bestelltem Ackerland und Grünland nur bodennah streifenförmig oder per Injektion.",
   "Vor dem Düngen Düngebedarfsermittlung erstellen und aufzeichnen.",
   "Keine Aufbringung auf überschwemmten, wassergesättigten, gefrorenen oder schneebedeckten Böden.",
   "Als Dauergrünland angemeldete Flächen müssen jedes Jahr landwirtschaftlich genutzt werden.",
   "Rote (nitratbelastete) Gebiete: Sperrfrist Grünland und Raps ab 1.10., Festmist/Kompost 1.11. bis 31.1., weitere Auflagen. Nicht jedes Bundesland hat aktuell Rote Gebiete."
  ],
  "generic_note": "Keine landesspezifischen Besonderheiten hinterlegt. Landesrecht und Beratung (Landwirtschaftskammer/-amt) prüfen.",
  "land_info": {
   "BW": {
    "notes": [
     "Das Land verschiebt die Grünland-Sperrzeit in der Regel jährlich per Bekanntgabe des Ministeriums. Aktuelle Fassung prüfen."
    ],
    "links": [
     [
      "Pressemitteilung Sperrzeitverschiebung",
      "https://www.baden-wuerttemberg.de/de/service/presse/pressemitteilung/pid/sperrzeitverschiebung-fuer-das-aufbringen-von-duengemitteln-1"
     ]
    ]
   },
   "BY": {
    "notes": [
     "Grünland-Sperrfristen werden regional per Allgemeinverfügung der Landwirtschaftsämter (je Landkreis/Regierungsbezirk) verschoben.",
     "Die Ausweisung Roter Gebiete (AVDüV) wurde gerichtlich beanstandet, eine Neuausweisung ab 2026 gestoppt (Stand Herbst 2025). Aktuelles Amt fragen."
    ],
    "links": [
     [
      "LfL: Herbstdüngung Grünland",
      "https://www.lfl.bayern.de/mam/cms07/iab/dateien/2025_blw_heft_44_grünland_herbstdüngung_avdüv_aufgehoben.pdf"
     ]
    ]
   },
   "SH": {
    "notes": [
     "Sperrfristverschiebung auf Grünland ist per Antrag bei der Landwirtschaftskammer möglich."
    ],
    "links": [
     [
      "Formblatt Sperrfristverschiebung (LKSH)",
      "https://www.lksh.de/fileadmin/PDFs/Landwirtschaft/Duengung/Formblatt_Sperrfristverschiebung_2025_26.pdf"
     ]
    ]
   },
   "SN": {
    "notes": [
     "Nach dem Beschluss des Sächsischen OVG vom 20.05.2026 wurden Bezüge zu Nitratgebieten aus den Fachinformationen gestrichen."
    ],
    "links": [
     [
      "LfULG: Sperrzeiten nach DüV",
      "https://www.landwirtschaft.sachsen.de/download/Verbotszeitraeume_Sperrzeiten_nach_Duengeverordnung_AenderungDez20.pdf"
     ]
    ]
   },
   "BB": {
    "notes": [
     "Das LELF Brandenburg stellt eine Übersicht der Sperrzeiten bereit."
    ],
    "links": [
     [
      "Merkblatt DüV Landkreis Spree-Neiße (Stand 03/2026)",
      "https://www.lkspn.de/media/file/landwirtschaftvortraege/merkblatt_duv.pdf"
     ]
    ]
   }
  }
 },
 "advisor": {
  "soil_order": [
   "Sand",
   "schwach lehmiger Sand",
   "lehmiger Sand",
   "stark lehmiger Sand",
   "sandiger Lehm",
   "Lehm",
   "schluffiger Lehm",
   "toniger Lehm",
   "Ton",
   "Schluff",
   "Moor"
  ],
  "soil_water": {
   "Sand": -150,
   "schwach lehmiger Sand": -100,
   "lehmiger Sand": -50,
   "stark lehmiger Sand": 0,
   "sandiger Lehm": 25,
   "Lehm": 50,
   "schluffiger Lehm": 100,
   "toniger Lehm": 25,
   "Ton": 0,
   "Schluff": 100,
   "Moor": 75
  },
  "light": [
   "Sand",
   "lehmiger Sand",
   "schwach lehmiger Sand"
  ],
  "heavy": [
   "Ton",
   "toniger Lehm"
  ],
  "suit_txt": {
   "0": "ungeeignet",
   "1": "nur bedingt geeignet",
   "2": "gut geeignet",
   "3": "sehr gut geeignet"
  },
  "profiles": {
   "WHEAT": {
    "soil": "01123333230",
    "ph": [
     6.0,
     7.5
    ],
    "az": 45,
    "water": 550,
    "temp": 6.5,
    "alt": 900,
    "wet": 1,
    "pros": [
     "Hohe Erträge und Marktleistung, gut vermarktbar (Brot-/Futterweizen).",
     "Nutzt den Vorfruchtwert von Raps, Leguminosen und Hackfrüchten sehr gut."
    ],
    "cons": [
     "Hoher N-Bedarf, Qualitätsweizen braucht späte N-Gaben für den Proteingehalt.",
     "Fußkrankheiten (Halmbruch, Schwarzbeinigkeit) nach Getreide-Vorfrucht.",
     "Fusarium-/DON-Risiko nach Mais.",
     "Frühe Saat fördert Ackerfuchsschwanz, Windhalm und Virusbefall."
    ]
   },
   "BARLEY": {
    "soil": "11233332130",
    "ph": [
     6.2,
     7.5
    ],
    "az": 35,
    "water": 500,
    "temp": 6.0,
    "alt": 1000,
    "wet": 0,
    "pros": [
     "Frühe Ernte: gutes Zeitfenster für Raps-Aussaat oder Zwischenfrucht.",
     "Entzerrt Arbeitsspitzen in Saat und Ernte gegenüber Weizen."
    ],
    "cons": [
     "Meist geringerer Erlös als Weizen (Futtergerste).",
     "Gelbverzwergungsvirus bei Frühsaat, Auswinterungsrisiko.",
     "Säure- und staunässeempfindlich."
    ]
   },
   "RYE": {
    "soil": "33322111012",
    "ph": [
     5.0,
     6.8
    ],
    "az": 15,
    "water": 450,
    "temp": 5.0,
    "alt": 1200,
    "wet": 0,
    "pros": [
     "Anspruchslos und trockenheitstolerant – die Getreideart für leichte Sandböden.",
     "Starke Unkrautunterdrückung, geringer Input (N, Pflanzenschutz)."
    ],
    "cons": [
     "Mutterkorn-Risiko (Hybridsorten mit Pollenschüttung wählen).",
     "Lageranfällig; Preis meist unter Weizen.",
     "Auswuchsgefahr bei nasser Ernte."
    ]
   },
   "TRITICALE": {
    "soil": "23333222121",
    "ph": [
     5.5,
     7.2
    ],
    "az": 25,
    "water": 500,
    "temp": 5.5,
    "alt": 1000,
    "wet": 1,
    "pros": [
     "Robust mit guten Erträgen auf mittleren und leichten Standorten.",
     "Gut als Futter- oder Biogasgetreide im eigenen Betrieb."
    ],
    "cons": [
     "Absatz fast nur als Futter – begrenzter Markt.",
     "Fusarium- und auswuchsanfällig.",
     "Teilt Fruchtfolgekrankheiten mit Weizen."
    ]
   },
   "SPELT": {
    "soil": "11223322220",
    "ph": [
     6.0,
     7.5
    ],
    "az": 30,
    "water": 550,
    "temp": 5.0,
    "alt": 1100,
    "wet": 1,
    "pros": [
     "Robust, auch für raue Lagen; Nischenmarkt mit höherem Preis.",
     "Geringerer N-Bedarf als Weizen."
    ],
    "cons": [
     "Ertrag niedriger, Entspelzen nötig.",
     "Lageranfällig bei guter N-Versorgung.",
     "Vermarktung meist nur über Vertrag/Mühle."
    ]
   },
   "OAT": {
    "soil": "12233332133",
    "ph": [
     5.0,
     7.0
    ],
    "az": 25,
    "water": 650,
    "temp": 5.0,
    "alt": 1100,
    "wet": 2,
    "pros": [
     "Gesundungsfrucht in getreidereichen Folgen (kaum Wirt für Schwarzbeinigkeit).",
     "Sommerung: unterbricht den Zyklus von Ackerfuchsschwanz und Windhalm.",
     "Kommt mit kühlen, feuchten Lagen und schwächeren Böden zurecht."
    ],
    "cons": [
     "Hoher Wasserbedarf, empfindlich gegen Frühsommertrockenheit.",
     "Haferzystenälchen: Anbaupause 3–4 Jahre einhalten.",
     "Schwankende Preise; Schälhafer mit Qualitätsanforderungen."
    ]
   },
   "SPRINGBARLEY": {
    "soil": "01223332130",
    "ph": [
     6.2,
     7.5
    ],
    "az": 40,
    "water": 550,
    "temp": 5.5,
    "alt": 1000,
    "wet": 0,
    "pros": [
     "Sommerung: unterbricht Ackerfuchsschwanz, Zwischenfrucht über Winter möglich.",
     "Braugerste mit Vertrag kann lukrativ sein."
    ],
    "cons": [
     "Kurze Vegetationszeit – empfindlich gegen Frühjahrs-/Frühsommertrockenheit.",
     "Braugerste: Eiweißgrenze, N knapp führen.",
     "Weniger Ertrag als Wintergerste."
    ]
   },
   "SPRINGWHEAT": {
    "soil": "00123332230",
    "ph": [
     6.0,
     7.5
    ],
    "az": 45,
    "water": 600,
    "temp": 6.5,
    "alt": 800,
    "wet": 1,
    "pros": [
     "Sommerung mit guten Backqualitäten (Protein).",
     "Ausweichkultur, wenn die Herbstsaat nicht gelingt."
    ],
    "cons": [
     "Deutlich weniger Ertrag als Winterweizen.",
     "Wasserbedarf im Frühsommer.",
     "Teilt Fruchtfolgekrankheiten mit Winterweizen."
    ]
   },
   "CANOLA": {
    "soil": "01233333230",
    "ph": [
     6.0,
     7.5
    ],
    "az": 35,
    "water": 550,
    "temp": 7.0,
    "alt": 800,
    "wet": 0,
    "pros": [
     "Sehr guter Vorfruchtwert für Weizen (Pfahlwurzel, Bodengare, Strohrückfuhr).",
     "Blattfrucht in Getreidefolgen; frühe Ernte, hohe Marktleistung."
    ],
    "cons": [
     "Hoher N-Bedarf; N-Überhänge nach der Ernte erhöhen das Auswaschungsrisiko.",
     "Viele Schädlinge (Rapserdfloh, Glanzkäfer, Stängelrüssler) – hoher Pflanzenschutzaufwand.",
     "Kohlhernie und Verticillium bei engen Folgen: Anbaupause mindestens 4 Jahre.",
     "Ausfallraps als Durchwuchs in den Folgekulturen."
    ]
   },
   "SUNFLOWER": {
    "soil": "12333321020",
    "ph": [
     6.0,
     7.5
    ],
    "az": 30,
    "water": 450,
    "temp": 8.5,
    "alt": 400,
    "wet": 0,
    "pros": [
     "Trockenheitstolerant durch tiefe Pfahlwurzel.",
     "Geringer N-Bedarf; Sommerung, späte Saat erlaubt Unkrautbekämpfung vorher."
    ],
    "cons": [
     "Wärmebedürftig; späte Ernte (Sept./Okt.), oft Trocknungskosten.",
     "Sclerotinia wie bei Raps, Soja und Leguminosen – Abstand halten.",
     "Vogelfraß; Erosion durch späten Reihenschluss."
    ]
   },
   "SOYBEAN": {
    "soil": "01233332130",
    "ph": [
     6.0,
     7.5
    ],
    "az": 40,
    "water": 650,
    "temp": 8.5,
    "alt": 450,
    "wet": 0,
    "pros": [
     "Bindet Luftstickstoff – keine N-Düngung nötig.",
     "GVO-freie heimische Ware gefragt; gute Vorfrucht für Getreide."
    ],
    "cons": [
     "Wärmebedürftig; Wasserbedarf zur Blüte und Hülsenbildung (Juli/August).",
     "Saatgut muss mit Knöllchenbakterien geimpft werden.",
     "Späte Ernte, tiefer Hülsenansatz – ebene, steinfreie Flächen nötig.",
     "Sclerotinia-Wirt."
    ]
   },
   "PEA": {
    "soil": "12333332130",
    "ph": [
     6.0,
     7.5
    ],
    "az": 35,
    "water": 500,
    "temp": 6.5,
    "alt": 800,
    "wet": 0,
    "pros": [
     "Bindet Luftstickstoff, guter Vorfruchtwert für Weizen.",
     "Frühe Ernte – danach Zwischenfrucht oder Raps möglich.",
     "Heimisches Eiweißfutter."
    ],
    "cons": [
     "Ertragsunsicher; empfindlich gegen Staunässe und Trockenheit.",
     "Fußkrankheiten: Anbaupause 6 Jahre und Abstand zu anderen Leguminosen.",
     "Lager und Ernteprobleme; ebene, steinarme Flächen nötig.",
     "Viel N-Freisetzung nach der Ernte – Zwischenfrucht gegen Auswaschung."
    ]
   },
   "FABA_BEAN": {
    "soil": "00123333331",
    "ph": [
     6.0,
     7.5
    ],
    "az": 40,
    "water": 650,
    "temp": 6.0,
    "alt": 900,
    "wet": 2,
    "pros": [
     "Bindet Luftstickstoff, sehr guter Vorfruchtwert.",
     "Verträgt schwere und feuchte Böden besser als Erbsen.",
     "Heimisches Eiweißfutter."
    ],
    "cons": [
     "Hoher Wasserbedarf, trockenheitsempfindlich.",
     "Späte Ernte (August/September).",
     "Blattläuse; Ackerbohnenkäfer mindert Speisequalität.",
     "Anbaupause 4–5 Jahre."
    ]
   },
   "LENTIL": {
    "soil": "12332211010",
    "ph": [
     6.0,
     8.0
    ],
    "az": 20,
    "water": 400,
    "temp": 8.0,
    "alt": 600,
    "wet": 0,
    "pros": [
     "Nischenkultur mit hohem Preis für trockene, kalkhaltige, eher arme Böden.",
     "Bindet Luftstickstoff."
    ],
    "cons": [
     "Geringer Ertrag, lageranfällig – meist mit Stützfrucht (Gemenge).",
     "Reinigung und Vermarktung nur über Vertrag.",
     "Konkurrenzschwach gegen Unkraut."
    ]
   },
   "LUPIN": {
    "soil": "33332110001",
    "ph": [
     5.0,
     6.5
    ],
    "az": 20,
    "water": 450,
    "temp": 7.0,
    "alt": 600,
    "wet": 0,
    "pros": [
     "Leguminose für leichte, saure Sandböden; bindet Luftstickstoff.",
     "Pfahlwurzel lockert den Unterboden und erschließt Phosphat; guter Vorfruchtwert für Roggen/Triticale."
    ],
    "cons": [
     "Kalkempfindlich: auf Böden über pH 6,8 ungeeignet.",
     "Anthraknose – nur tolerante Sorten und gesundes Saatgut.",
     "Geringe, schwankende Erträge; teils ungleichmäßige Abreife."
    ]
   },
   "MAIZE": {
    "soil": "12233332131",
    "ph": [
     5.5,
     7.5
    ],
    "az": 35,
    "water": 600,
    "temp": 8.5,
    "alt": 500,
    "wet": 1,
    "pros": [
     "Hohe Erträge auf warmen Standorten; verwertet Gülle/Gärreste gut.",
     "Sommerung: bricht den Zyklus von Ackerfuchsschwanz und Windhalm.",
     "Stroh bleibt auf dem Feld (humusneutraler als Silomais)."
    ],
    "cons": [
     "Erosionsgefahr durch späten Reihenschluss.",
     "Späte Ernte mit Trocknungskosten und Verdichtungsrisiko.",
     "Erhöht das Fusariumrisiko für nachfolgenden Weizen.",
     "Maiszünsler; Maiswurzelbohrer bei engen Maisfolgen."
    ]
   },
   "SILAGEMAIZE": {
    "soil": "22333332132",
    "ph": [
     5.5,
     7.5
    ],
    "az": 25,
    "water": 600,
    "temp": 7.5,
    "alt": 700,
    "wet": 1,
    "pros": [
     "Sehr hoher Energieertrag je Hektar für Rinder oder Biogas.",
     "Verwertet Gülle und Gärreste gut."
    ],
    "cons": [
     "Humuszehrend, da die ganze Pflanze abgefahren wird.",
     "Erosion; Bodenverdichtung bei nasser Ernte.",
     "Nur sinnvoll mit Abnehmer (eigene Tiere, Biogas, Nachbar).",
     "Späte Ernte schränkt die Folgekultur ein."
    ]
   },
   "SORGHUM": {
    "soil": "22333222120",
    "ph": [
     5.5,
     7.5
    ],
    "az": 25,
    "water": 400,
    "temp": 9.0,
    "alt": 400,
    "wet": 0,
    "pros": [
     "Sehr trockenheitstolerant – Alternative zu Mais auf leichten Standorten.",
     "Kein Wirt für den Maiswurzelbohrer."
    ],
    "cons": [
     "Kältesensibel: Saat erst ab ca. 12 °C Bodentemperatur.",
     "Langsame Jugendentwicklung – Unkrautdruck.",
     "Begrenzter Markt (Biogas/Futter)."
    ]
   },
   "POTATO": {
    "soil": "23333221021",
    "ph": [
     5.0,
     6.5
    ],
    "az": 30,
    "water": 650,
    "temp": 6.0,
    "alt": 900,
    "wet": 0,
    "pros": [
     "Hohe Marktleistung im Vertragsanbau.",
     "Hinterlässt lockeren, unkrautarmen Boden – gute Vorfrucht."
    ],
    "cons": [
     "Sehr arbeits- und kapitalintensiv (Legen, Roden, Lagerung).",
     "Beregnung meist nötig für Qualität.",
     "Krautfäule, Nematoden, Drahtwurm; Anbaupause 4 Jahre.",
     "Erosion im Damm, Verdichtung bei der Rodung."
    ]
   },
   "SUGARBEET": {
    "soil": "01233332130",
    "ph": [
     6.5,
     7.5
    ],
    "az": 55,
    "water": 600,
    "temp": 8.0,
    "alt": 500,
    "wet": 0,
    "pros": [
     "Hohe Marktleistung; Blattfrucht mit gutem Vorfruchtwert.",
     "Viel Blattmasse bleibt auf dem Feld."
    ],
    "cons": [
     "Nur mit Lieferrecht/Vertrag und erreichbarer Zuckerfabrik.",
     "Späte Ernte: Verdichtung und späte Saat der Folgekultur.",
     "Rübenzystennematoden – Abstand zu Raps und Kreuzblütlern.",
     "Spezialtechnik nötig; Erosion in der Jugendphase."
    ]
   },
   "CARROT": {
    "soil": "23322110013",
    "ph": [
     6.0,
     7.2
    ],
    "az": 30,
    "water": 650,
    "temp": 7.5,
    "alt": 600,
    "wet": 0,
    "pros": [
     "Sehr hohe Wertschöpfung im Vertragsanbau."
    ],
    "cons": [
     "Steinfreier, lockerer Boden und Beregnung zwingend.",
     "Hoher Aufwand zur Unkrautbekämpfung (langsame Jugendentwicklung).",
     "Möhrenfliege; Vermarktungsrisiko ohne Vertrag."
    ]
   },
   "BEETROOT": {
    "soil": "12333331031",
    "ph": [
     6.5,
     7.5
    ],
    "az": 40,
    "water": 600,
    "temp": 7.0,
    "alt": 700,
    "wet": 0,
    "pros": [
     "Gute Wertschöpfung im Vertragsanbau (Verarbeitung)."
    ],
    "cons": [
     "Beregnung und Vertrag nötig.",
     "Rübenzystennematoden wie Zuckerrübe.",
     "Konkurrenzschwach gegen Unkraut."
    ]
   },
   "GREENBEAN": {
    "soil": "12333221020",
    "ph": [
     6.0,
     7.5
    ],
    "az": 35,
    "water": 650,
    "temp": 8.5,
    "alt": 500,
    "wet": 0,
    "pros": [
     "Bindet Luftstickstoff; kurze Kultur, auch als Zweitfrucht."
    ],
    "cons": [
     "Frostempfindlich, Beregnung nötig.",
     "Nur im Vertragsanbau mit Pflücktechnik.",
     "Sclerotinia- und Brennfleckenrisiko."
    ]
   },
   "SPINACH": {
    "soil": "12333331032",
    "ph": [
     6.5,
     7.5
    ],
    "az": 45,
    "water": 650,
    "temp": 6.5,
    "alt": 700,
    "wet": 1,
    "pros": [
     "Kurze Kultur, Zweitfrucht möglich."
    ],
    "cons": [
     "Nur im Vertragsanbau (Tiefkühlware); Nitratgrenzwerte.",
     "Beregnung nötig; Falscher Mehltau.",
     "Wirt für Rübenzystennematoden."
    ]
   },
   "ONION": {
    "soil": "12333331032",
    "ph": [
     6.5,
     7.5
    ],
    "az": 50,
    "water": 600,
    "temp": 8.0,
    "alt": 500,
    "wet": 0,
    "pros": [
     "Hohe Wertschöpfung."
    ],
    "cons": [
     "Sehr konkurrenzschwach – hoher Aufwand zur Unkrautbekämpfung.",
     "Beregnung, Trocknung und Lager nötig.",
     "Weißfäule: Anbaupause 4–5 Jahre."
    ]
   },
   "ALFALFA": {
    "soil": "01233332130",
    "ph": [
     6.5,
     8.0
    ],
    "az": 35,
    "water": 450,
    "temp": 7.5,
    "alt": 700,
    "wet": 0,
    "pros": [
     "Sehr tiefwurzelnd – trockenheitstolerant, lockert den Unterboden.",
     "Bindet Luftstickstoff, hoher Eiweißertrag; unterdrückt Disteln und Ungräser."
    ],
    "cons": [
     "Nur mit Futterverwertung (Wiederkäuer) oder Trocknung wirtschaftlich.",
     "Braucht pH ≥ 6,5 und verträgt keine Staunässe.",
     "Mehrjährig – Fläche 2–3 Jahre gebunden; Anbaupause 5 Jahre."
    ]
   },
   "CLOVER": {
    "soil": "12333333232",
    "ph": [
     6.0,
     7.5
    ],
    "az": 25,
    "water": 650,
    "temp": 5.0,
    "alt": 1200,
    "wet": 1,
    "pros": [
     "Humusaufbau und Stickstoffbindung – die beste Gesundungsfrucht.",
     "Unterdrückt Ackerfuchsschwanz, Windhalm und Disteln.",
     "Kernstück jeder Öko-Fruchtfolge."
    ],
    "cons": [
     "Nur mit Futterverwertung oder Biogas wirtschaftlich; kein direkter Verkaufserlös.",
     "Mehrjährig; Kleemüdigkeit – Anbaupause 5 Jahre.",
     "Umbruch setzt viel N frei – stark zehrende Folgekultur (Weizen, Mais) einplanen."
    ]
   }
  },
  "row_crops": [
   "BEETROOT",
   "CARROT",
   "GREENBEAN",
   "MAIZE",
   "ONION",
   "POTATO",
   "SILAGEMAIZE",
   "SORGHUM",
   "SOYBEAN",
   "SUGARBEET",
   "SUNFLOWER"
  ],
  "covering": [
   "ALFALFA",
   "BARLEY",
   "CANOLA",
   "CLOVER",
   "RYE",
   "SPELT",
   "TRITICALE",
   "WHEAT"
  ],
  "stone_sensitive": [
   "BEETROOT",
   "CARROT",
   "GREENBEAN",
   "LENTIL",
   "LUPIN",
   "ONION",
   "PEA",
   "POTATO",
   "SOYBEAN",
   "SPINACH",
   "SUGARBEET"
  ],
  "irrigated": [
   "BEETROOT",
   "CARROT",
   "GREENBEAN",
   "ONION",
   "POTATO",
   "SPINACH"
  ],
  "contract": {
   "SUGARBEET": "c_beet",
   "POTATO": "c_potato",
   "CARROT": "c_veg",
   "BEETROOT": "c_veg",
   "GREENBEAN": "c_veg",
   "SPINACH": "c_veg",
   "ONION": "c_veg"
  },
  "contract_txt": {
   "c_beet": "Zuckerrüben-Lieferrecht",
   "c_potato": "Kartoffel-Abnahmevertrag",
   "c_veg": "Gemüse-Vertrag"
  },
  "forage": [
   "ALFALFA",
   "CLOVER",
   "SILAGEMAIZE"
  ],
  "biogas": [
   "CLOVER",
   "RYE",
   "SILAGEMAIZE",
   "SORGHUM",
   "TRITICALE"
  ],
  "sclerotinia": [
   "CANOLA",
   "CARROT",
   "FABA_BEAN",
   "GREENBEAN",
   "LENTIL",
   "LUPIN",
   "PEA",
   "SOYBEAN",
   "SUNFLOWER"
  ],
  "winter_cereal_bg": {
   "WHEAT": 12,
   "BARLEY": 12,
   "TRITICALE": 8,
   "RYE": 6,
   "SPELT": 6
  },
  "bcn_hosts": {
   "SUGARBEET": 15,
   "BEETROOT": 15,
   "SPINACH": 12,
   "CANOLA": 10
  },
  "site_flags": [
   "irrigation",
   "waterlogging",
   "erosion",
   "stones",
   "blackgrass",
   "clubroot",
   "nematodes"
  ],
  "neg_reasons": [
   "Anbaupause",
   "Gleiche",
   "Erbsen nach",
   "Getreide nach Mais",
   "Raps/Rüben"
  ]
 }
};})(typeof globalThis!=='undefined'?globalThis:this);
