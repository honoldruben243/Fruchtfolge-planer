# Änderungen

## Version 2.3.1 – Korrekturen bei Anbauhistorie, Anbaupausen und GLÖZ 7

- **Anbauhistorie:** Die Vorfrucht wird mit ihrem Erntejahr eingetragen. Beginnt ein Plan im Frühjahr (z. B.
  Mais nach Weizen), steht der Weizen jetzt im Vorjahr. Vorher stand er im Jahr des Planstarts, und beim
  „Anbaujahr abschließen“ wurde er von der neuen Kultur überschrieben und ging verloren.
- Zwei Kulturen im selben Jahr (z. B. Grünroggen und Silomais als Zweitfrucht) bleiben beide in der Historie.
- **Anbaupausen zwischen verwandten Kulturen:** Leguminosen untereinander (Erbse, Ackerbohne, Soja, Lupine,
  Linse, Bohne, Klee, Luzerne), Kreuzblütler (Raps, Senf, Ölrettich) sowie Rüben und Spinat werden gegeneinander
  geprüft, nicht mehr nur dieselbe Kultur. Plan, Vorschlag und Empfehlung bewerten das jetzt gleich.
- **GLÖZ 7:** Nach § 18 Abs. 3 GAPKondV sind nur feinkörnige Leguminosen (Klee, Luzerne) ausgenommen. Erbsen,
  Ackerbohnen, Soja, Lupinen und Linsen in Folge lösen jetzt den Hinweis aus. Steht als Vorfrucht eine
  Zwischenfrucht, zählt die Hauptkultur aus der Historie.

## Version 2.3 – Sicherer mit den Daten, fit für das Anbaujahr 2027

**Daten und Eingaben**
- Ein Dezimalpunkt wird als Komma gelesen: Aus „4.5“ m Arbeitsbreite wurden vorher 45 m. Bitte eigene
  Maschinenwerte und Bodenproben, die mit Punkt eingegeben wurden, einmal prüfen.
- Sicherungen und die Datendatei werden vor dem Übernehmen geprüft. Ist der Speicher beschädigt, erscheint eine
  Notfall-Ansicht zum Herunterladen, Reparieren und Wiederherstellen.
- Vor dem Löschen eines Schlags und vor dem Abschließen eines Anbaujahrs wird eine Sicherung angelegt.
- Wurde die Datendatei an anderer Stelle geändert (zweiter PC, OneDrive), wird sie nicht mehr einfach
  überschrieben: Hat sich nur die Datei geändert, lädt der Planer sie; haben sich beide Stände geändert, fragt er,
  welcher gelten soll.

**Durchs Jahr**
- **Anbaujahr abschließen:** Die Kultur wird zur Vorfrucht und kommt in die Anbauhistorie, der Arbeitsplan
  beginnt neu. Beim Grünland wechselt der Jahresplan.
- **Anstehende Arbeiten** (Reiter *Arbeit*): alle Schläge zusammen für 7, 14 oder 30 Tage, Überfälliges zuerst,
  direkt abhakbar.
- **Maschinen des Betriebs** (Reiter *Betrieb*): Arbeitsbreite, Geschwindigkeit und Wirkungsgrad einmal für alle
  Schläge eintragen. Ein Wert am einzelnen Schlag hat Vorrang.

**Kleegras, Luzerne und Gras**
- Ist die Vorfrucht eine andere Kultur, plant der Arbeitsplan jetzt die **Aussaat** mit erstem Schnitt.
  Steht der Bestand schon, als Vorfrucht **dieselbe Kultur** wählen, dann bleibt es beim Pflegeplan.
- Nach einem mehrjährigen Bestand beginnt die Folgekultur frühestens Mitte September.

**GLÖZ 7**
- Steht nachweislich dieselbe Hauptkultur wieder auf dem Schlag, erscheint ein Hinweis mit der Fundstelle in
  § 18 GAPKondV. Er prüft **nicht**, ob die Vorgabe im Betrieb erfüllt ist: Flächenanteile, Zwischenfrüchte und
  Ausnahmen kennt die App nicht vollständig. Kein Hinweis heißt deshalb nicht „alles in Ordnung“.
- An den Regeln zu den Roten Gebieten wurde nichts geändert.

**Für Entwickler**
- Die Python-Referenz und `tools/` sind entfernt. `data.js` wird von Hand gepflegt, die Tests vergleichen mit
  festen Werten und laufen auf GitHub automatisch.

## Standort- und Klimahinweise je Schlag

- **Klimahinweise aus Open-Meteo:** „Klimawerte für diesen Schlag schätzen“ lädt jetzt zusätzlich die
  Tagestiefsttemperatur und wertet die letzten zehn Jahre aus: Sommerniederschlag (Juni–August und
  April–September), Spätfrost (letzter Frost je Jahr unter 0 °C bzw. −2 °C), nasses oder kühles Frühjahr
  (März–April), nasser Herbst, Starkregentage (≥ 20 mm, Mai–August), Frühjahrstrockenheit und strenge Winter.
  Die Kennwerte werden am Schlag gespeichert.
- **Hinweise in der Empfehlung:** Über der Kulturliste steht ein Block „Standort- und Klimahinweise für diesen
  Schlag“, bei jeder Kultur eine eigene Liste, zum Beispiel:
  - Spätfrost bei frostempfindlichen Sommerungen (Mais, Soja, Bohnen, Kartoffeln, Rüben, Sonnenblumen, Sorghum),
    abgeleitet vom frühesten Saattermin, mit dem Datum, ab dem es in 8 von 10 Jahren frostfrei blieb,
  - Trockenheitsrisiko bei wasserbedürftigen Sommerungen und geringem Sommerniederschlag (ohne Beregnung),
  - nasses/kühles Frühjahr: Befahrbarkeit und verspätete Aussaat, besonders auf schweren Böden.
- **Schlagdaten:** Bodenart, Hanglage und Schlaggröße fließen ein, zum Beispiel ein Erosionshinweis bei Hanglage
  und Reihenkultur (mit Starkregentagen und, ab 5 ha, Erosionsschutzstreifen oder Schlagteilung),
  Befahrbarkeit auf Ton und tonigem Lehm bei Frühjahrssaat und später Ernte sowie Hinweise für sehr kleine
  oder große Schläge.
- **Ohne Internet kein Fehler:** Ist Open-Meteo nicht erreichbar, erscheint nur ein dezenter Hinweis. Die Empfehlung
  zeigt dann die Hinweise aus den Standortangaben; defekte gespeicherte Klimadaten werden ignoriert.
- Die Punktebewertung bleibt unverändert und stimmt weiterhin mit der Python-Referenz überein; die neuen
  Hinweise ergänzen sie nur.

## Version 2.2 – Nutzungsrichtungen, Zwischenfrucht und Bodenversorgung

**Acker: Kultur und Nutzung / Saatzeit getrennt wählen**
- Bei der Hauptkultur wird zuerst die Kultur gewählt (z. B. Mais, Gerste, Luzerne), darunter die
  Nutzungsrichtung bzw. Saatzeit, etwa Körnermais oder Silomais, Winter-, Sommer- oder Braugerste.
  Bei Kulturen ohne Varianten bleibt das zweite Feld ausgeblendet.
- Neue Varianten mit eigenem Arbeitsplan:
  - **Sommergerste (Braugerste):** nur eine Stickstoffgabe, Hinweis zum Proteingehalt.
  - **Grünroggen (Futter/Biogas):** Ernte als Ganzpflanze im April/Mai, danach z. B. Silomais.
  - **Triticale (Ganzpflanzensilage, GPS):** Häckseln in der Milch-/Teigreife im Juni/Juli.
  - **Wintererbsen:** Herbstsaat, Ernte im Juli.
  - **Luzerne und Kleegras als Gründüngung:** Schröpf- und Mulchschnitte statt Futterabfuhr, zum Schluss
    „Gründüngung umbrechen / einarbeiten“. Bei Frühjahrssaat liegt der Umbruch im Herbst, bei Saat im
    August im folgenden Frühjahr.
- Die Varianten zählen für Anbaupausen und Fruchtfolgebewertung zu ihrer Grundkultur (Kleegras zur
  Gründüngung nach Kleegras gilt als Wiederholung). „Folgekulturen vorschlagen“ und die Empfehlung
  schlagen weiterhin nur die Standardkulturen vor; die Varianten lassen sich überall von Hand wählen.

**Dauergrünland: Nutzungsintensität**
- Neue Auswahl „Nutzungsintensität“. Sie setzt Schnittzahl, ersten Schnitt, Schnittabstand und Konservierung
  auf Richtwerte, die sich danach noch anpassen lassen:
  - Extensiv / 1–2 Schnitte (Heu): 2 Schnitte ab 15.06., Abstand 70 Tage, keine Stickstoffgaben zwischen
    den Schnitten.
  - Mittel / 3 Schnitte: ab 20.05., Abstand 49 Tage, Silage.
  - Intensiv / 4+ Schnitte (Silage): 5 Schnitte ab 05.05., Abstand 35 Tage.
- Die Schnitttermine im Arbeitsplan richten sich danach; jede Stufe bringt eigene Hinweise zum Mähen mit.

**Zwischenfrucht je Schlag**
- Unter „Anbau“ lässt sich eine Zwischenfrucht zwischen Vorfrucht und Kultur
  wählen: abfrierend (z. B. Senf / Phacelia), winterhart / Begrünung, Leguminosen-Mischung (N-Bindung) oder
  Untersaat. Der Arbeitsplan ergänzt dann die Aussaat nach der Stoppelbearbeitung und das Beenden
  (Mulchen / Einarbeiten) vor der Grundbodenbearbeitung; bei Untersaat entfällt die Stoppelbearbeitung.
  Reicht die Zeit bis zur Saat nicht (unter 6 Wochen Wachstum), wird sie mit Hinweis nicht eingeplant.
- Die Empfehlung zeigt zur gewählten Zwischenfrucht Hinweise zu Erosionsschutz (besonders bei Hanglage)
  und Stickstoffbindung bzw. -konservierung.
- Bestehende Pläne ohne Angabe gelten als „Keine“ und bleiben unverändert.
- Die bisherige Ankreuzoption „Zwischenfrucht einplanen“ (unter Bewirtschaftung) entfällt. Wo sie
  angekreuzt war, wird beim Start bzw. beim Einspielen einer Sicherung einmalig „Abfrierend“ als
  Zwischenfrucht vor der Hauptkultur übernommen. In den Folgejahren (Vorschau) wird keine allgemeine
  Zwischenfrucht mehr eingeplant.

**Bodenprobe, Kultur und Vorfrucht verknüpft**
- Jede Kultur hat eine einfache Einstufung ihres Anspruchs an pH, Phosphor, Kalium und Magnesium und
  der Nährstoffe, die mit dem Erntegut in großer Menge abgefahren werden (z. B. viel Kalium bei Luzerne,
  Kleegras, Silomais; hoher pH-Anspruch bei Luzerne, Gerste, Raps). Dauergrünland wird nach Schnittzahl,
  Heu/Silage und Weide eingestuft.
- Liegt die letzte Bodenprobe niedrig (Gehaltsklasse A oder B) oder ist der pH für die Kultur zu niedrig,
  erscheint ein Praxis-Hinweis direkt bei der Kulturwahl und je Kultur in der Empfehlung (⚠ Boden), z. B.
  „Achtung: Hohe Kalium-Abfuhr durch Luzerne bei niedrigem K-Bodenvorrat“. Stark abfahrende Vorfrüchte
  werden berücksichtigt.
- Die Hinweise sind eine Orientierung für die Fruchtfolge und ersetzen keine Düngebedarfsermittlung; Punkte
  und Reihenfolge der Empfehlung ändern sich dadurch nicht.

**Verträglichkeit**
- Bestehende Pläne und Sicherungen bleiben unverändert: alle bisherigen Kulturen behalten Kennung, Namen und
  Arbeitsplan, Grünlandpläne ohne Intensität gelten als „Individuell“, Pläne ohne Zwischenfrucht als „Keine“.
  Der Abgleich mit der Python-Referenz liefert weiterhin 2.351 von 2.351 identischen Prüfungen. Die
  Neuerungen dieser Version gibt es nur in der Browser-Version, nicht in der Python-Referenz.

## Version 2.1 – online nutzbar und zum Ausprobieren

- **Online-Version:** Der Planer lässt sich über GitHub Pages (oder jeden anderen Webspace) als Internetseite
  öffnen, am PC wie am Handy. Die Daten bleiben dabei im Browser des jeweiligen Geräts.
- **Beispielbetrieb:** In der leeren Schlagliste lädt „Beispielbetrieb laden“ einen erfundenen Betrieb mit
  sechs Schlägen (rund 97 ha, Magdeburger Börde; die Umrisse folgen echten Feldgrenzen): Pläne für die laufende Saison, Bodenproben, Standortangaben
  und ein Dauergrünland. Erledigte Arbeiten sind passend zum heutigen Datum abgehakt. „Beispiel beenden“
  entfernt ihn wieder (vorher wird automatisch gesichert).
- **Updates kommen sofort an:** Die Online-Version lädt geänderte Dateien zuerst aus dem Netz und greift nur
  ohne Verbindung auf den Zwischenspeicher zurück.
- Das Repository enthält die Python-Referenz und prüft bei jedem Hochladen automatisch, dass die Ergebnisse
  mit ihr übereinstimmen.

## Version 2.0 – ohne Python, komplett im Browser

**Keine Python-Installation mehr nötig**
- Der gesamte Rechenkern (Fruchtfolge-Bewertung, Arbeitspläne, Dauergrünland, Sperrfristen, Maschinenstunden,
  standortbezogener Empfehler, Eingabeprüfung) wurde nach JavaScript übertragen und läuft im Browser.
- Nachweis der Gleichheit: Ein automatischer Vergleich mit der Python-Version 1.1 über 400 zufällige Szenarien
  (2.351 Prüfungen, darunter knapp 1.000 Anbauzyklen, rund 12.700 Arbeitsschritte und rund 9.500 bewertete
  Kulturen) liefert exakt dieselben Ergebnisse. Das gilt bis hin zu Rundung und Texten.
- Start per Doppelklick: `Installieren.bat` legt Desktop- und Startmenü-Symbole an. Die Symbole öffnen den
  Planer in einem eigenen Edge- bzw. Chrome-Fenster.
  - Kein Server, keine Ports, kein Konsolenfenster, keine Administratorrechte.
  - Ohne Installation: `Fruchtfolge-Planer.html` doppelklicken.

**Daten**
- Speicherung im Browser (IndexedDB) mit täglicher automatischer Sicherung (14 Tage), Herunterladen,
  Einspielen und Wiederherstellen.
- Neu: **Datendatei auf dem PC**. Jede Änderung wird zusätzlich in eine normale Datei geschrieben, z. B. in
  „Dokumente“ oder OneDrive. Beim Start übernimmt der Planer einen neueren Stand aus der Datei.
- Mehrere Fenster gleichzeitig: Änderungen in einem Fenster erscheinen automatisch im anderen.
- Übernahme der Daten aus Version 1.x (`daten.json`): Das Format ist unverändert, die Datei kann sogar direkt
  als Datendatei weiterverwendet werden.

**Flächenimport ohne Zusatzinstallation**
- Shapefile (ZIP mit .prj), GeoJSON und KML. Häufige Koordinatensysteme (ETRS89/UTM 32/33, Gauß-Krüger,
  LAEA, Österreich/Schweiz) werden automatisch nach WGS84 umgerechnet.
- Flächenberechnung flächentreu in ETRS89-LAEA (EPSG:3035). Ungültige Einzelflächen werden übersprungen
  statt den ganzen Import abzubrechen.
- GeoPackage wird nicht mehr direkt gelesen (bitte als Shapefile oder GeoJSON exportieren).

**Karte und Internetdienste**
- Standardkarte ist jetzt BKG TopPlusOpen (frei nutzbar, auch beim Öffnen als lokale Datei). OpenStreetMap
  und Satellitenbild sind wählbar. Ist ein Dienst nicht erreichbar, wechselt der Planer einmalig automatisch,
  ohne Internet erscheint nur ein Hinweis.
- Ortssuche mit Ersatzdienst (Photon), falls Nominatim nicht antwortet.

**Kleinere Verbesserungen**
- Meldungen verdecken keine Knöpfe mehr.
- „Heute“ richtet sich nach der Ortszeit statt nach UTC (vorher konnte kurz nach Mitternacht das Vortagesdatum
  erscheinen).
- Hinweis, in welchem Browser die Daten liegen.
- „Daten übernehmen …“ direkt in der leeren Schlagliste.
- Über eine Internetadresse aufgerufen, ist der Planer als App installierbar und offline nutzbar
  (Grundlage für die spätere Handy-Nutzung).

## Version 1.1 – Bedienung und Installation

**Installation als Programm**
- `Installieren.bat`: sucht Python (bietet sonst die automatische Installation per winget an), kopiert das Programm nach
  `%LOCALAPPDATA%\Programs\Fruchtfolge-Planer`, legt Desktop- und Startmenü-Verknüpfungen mit eigenem Symbol an und trägt
  das Programm in „Apps & Features“ ein (sauber deinstallierbar, Daten bleiben auf Wunsch erhalten). Keine Adminrechte nötig.
- Optional: Shapefile-/GeoPackage-Import mitinstallieren; `windows\exe-bauen.bat` für eine EXE ohne Python.
- Linux/macOS: `linux-mac/installieren.sh` (Menüeintrag bzw. Startdatei).

**Programmverhalten**
- Eigenes Programmfenster (Edge/Chrome im App-Modus) statt Browser-Tab; kein Konsolenfenster.
- Nur eine Instanz: zweiter Start öffnet nur ein weiteres Fenster. Belegter Port → automatisch ein freier.
- Beendet sich selbst, wenn das letzte Fenster geschlossen wird; Fehler landen in `protokoll.txt`.
- Karte funktioniert ohne CDN (Leaflet liegt bei); nur Kartenbilder, Ortssuche und Klima brauchen Internet.
- Tägliche automatische Sicherung (14 Tage), Sicherung herunterladen/einspielen/wiederherstellen, Datenordner öffnen.

**Bedienung**
- Neuer Aufbau mit Reitern: Schläge · Betrieb · Arbeitszeit · Hilfe; im Schlag: Plan & Arbeiten · Empfehlung · Boden.
- „Erste Schritte“-Liste für den Einstieg, Hinweise direkt auf der Karte, Legende der Kulturen, Kulturfarben.
- Großer Knopf „+ Schlag einzeichnen“ mit Anleitung auf der Karte, „Letzten Punkt löschen“, Esc bricht ab; „Grenzen ändern“.
- Alles speichert sofort („✓ gespeichert“) – kein „Plan speichern“ mehr. Rückfrage, bevor abgehakte Arbeiten verloren gehen.
- Eigene Dialoge und Meldungen statt Browser-Popups; verständliche Fehlermeldungen.
- Empfehlung aktualisiert sich bei jeder Standortänderung; „Übernehmen“ trägt die Kultur direkt in den Plan ein.
- Arbeitsplan: nächste offene Arbeit markiert, überfällige Arbeiten gekennzeichnet, Datumsangaben mit Jahr, Druckansicht.
- Arbeitszeit-Reiter mit Stunden je Monat und je Schlag; Schlagsuche ab 6 Schlägen; Hilfe-Reiter; Dunkelmodus; Handy-Ansicht.

**Behobene Fehler in 1.1**
- Startseite wurde mit 404 beantwortet, wenn das Programm über einen relativen Pfad geladen wurde.
- Nach einem Neustart wich das Programm unnötig auf einen zufälligen Port aus (TIME_WAIT).
- Folgejahr-Auswahl in der Empfehlung erschien erst nach erneutem Öffnen des Schlags.

## Version 1.0 – Prüfbericht und Empfehler

Ausgangslage: Alle 31 vorhandenen Tests liefen durch. Die Prüfung von Code und Fachlogik hat trotzdem folgende Fehler gezeigt.

## Behobene Fehler

| # | Wo | Fehler | Folge | Behebung |
|---|----|--------|-------|----------|
| 1 | `planner.project/suggest` | Folgekultur startet erst am Ende des Erntefensters der Vorfrucht | Klassische Folgen wurden um **ein ganzes Jahr** verschoben: Raps nach Weizen/Erbsen (Saat erst im übernächsten August), Weizen nach Zuckerrüben, Mais oder Ackerbohnen. Erntejahre und Anbaupausen in der Prognose stimmten nicht. | `build_next()` sucht den spätesten Räumtermin, der die Saat noch in derselben Saison erlaubt, und warnt mit „Enge Folge: nur möglich, wenn … bis ca. TT.MM. geräumt ist“. |
| 2 | `regions.annotate` | Die Acker-Sperrzeit „ab Ernte bis 31.1.“ wurde auch bei Planstart im Frühjahr angewendet | Die normale Frühjahrs-N-Gabe einer Sommerung (z. B. Sommergerste) wurde fälschlich als verboten markiert. | Keine Sperrzeit, wenn der Zyklus im Februar–Mai beginnt. |
| 3 | `crops.py` | Silomais und Körnermais galten als verschiedene Kulturen | Silomais nach Körnermais ergab keine Anbaupause und kein Fusariumrisiko für nachfolgenden Weizen. | Silomais hat jetzt `base="MAIZE"`. |
| 4 | `crops.rotation_score` | Mais nach Getreide wurde wie „gleiche Familie“ bewertet (25 Punkte); Raps → Weizen nur 80 Punkte | Fachlich verzerrt: Mais nach Getreide ist üblich, Raps ist die beste Weizen-Vorfrucht. | Mais/Hirse nach Getreide 70 Punkte, Raps/Hackfrucht → Getreide 90 Punkte; Fusarium-Regel gilt auch für Triticale. |
| 5 | Zwischenfrucht-Hinweis | „Keine Kreuzblütler vor Raps/Rüben“ | Vor Zuckerrüben werden gerade **nematodenresistente** Senf-/Ölrettichsorten empfohlen. | Text korrigiert. |
| 6 | `crops.py` | Sorghum: Saat April, Ernte August | Sorghum braucht ca. 12 °C Bodentemperatur (Saat Mai/Juni, Ernte Sept./Okt.). | Fenster angepasst. Winterweizen: Spätsaat bis November ergänzt (nach Rüben/Mais). |
| 7 | Oberfläche | Die Anbauhistorie ließ sich nirgends eintragen (nur per API), obwohl README und Anbaupausen darauf beruhen | Anbaupausen (z. B. Raps 4 Jahre) wirkten praktisch nie. | Tabelle „Anbauhistorie“ im Planformular; Eingaben werden serverseitig geprüft. |
| 8 | `geo.load_fields` ohne Fiona | GeoJSON in UTM/Gauß-Krüger wurde ohne Prüfung als Länge/Breite gelesen | Unsinnige Flächen und Geometrien. | Klare Fehlermeldung bei Koordinaten außerhalb WGS84. |
| 9 | `store.Store` | Defekte `daten.json` brachte den Start zum Absturz | Programm startete nicht mehr. | Datei wird als `.defekt` gesichert, Start mit leeren Daten und Warnung. |
| 10 | `server.py` | JSON-Listen statt Objekten, falsche Tierdaten u. Ä. lösten unbehandelte Ausnahmen aus; `count`/`year` ohne Grenzen | Verbindungsabbruch statt Fehlermeldung; sehr große Berechnungen möglich. | Eingaben geprüft, 400-Fehler mit Text, Werte begrenzt. |
| 11 | `index.html` | Lokale Variable `L` überdeckte Leaflet in `renderLand`; Rotes-Gebiet-Haken ohne Fehlerbehandlung | Fehleranfällig bei Erweiterungen. | Umbenannt, Fehler werden angezeigt. |

## Neu: standortspezifischer Fruchtfolge-Empfehler

- Modul `ffk/advisor.py` mit Standortprofilen für 27 Kulturen (neu: Blaue Süßlupine für Sandböden).
- Bewertung = 50 % Fruchtfolge + 50 % Standort, mit K.-o.-Grenzen.
- Zu jeder Kultur: Begründung, standortbezogene Nachteile, allgemeine Nachteile, Saattermin, Erntejahr.
- API: `POST /api/fields/<id>/site`, `POST /api/fields/<id>/recommend` (`{site, plan, slot}`).
- Betriebsangaben (Öko, Futterbedarf, Biogas, Verträge) im Kasten „Betrieb & Region“.
- „Vorschlag“ nutzt die Standortbewertung, sobald Standortdaten gespeichert sind.
- Tests: `tests/test_advisor.py` (18 neue Tests, insgesamt 49, alle grün).

## Nicht geändert / offen

- Die Regel „Erbsen nach Hafer/Roggen: Nematodenrisiko“ stammt aus dem Mod. Ich konnte sie fachlich nicht bestätigen und habe sie unverändert gelassen.
- Der Klimaabruf über Open-Meteo konnte in meiner Testumgebung nicht gegen den echten Dienst getestet werden (kein Internetzugang dorthin). Bei Fehlern erscheint ein Hinweis; dann Werte vom DWD eintragen.
- Die Kulturprofile sind gerundete Richtwerte. Regionale Sorten, Preise und Verträge bitte selbst gegenprüfen.
