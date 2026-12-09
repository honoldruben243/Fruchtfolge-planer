# Fruchtfolge-Planer

Fruchtfolge, Arbeitsplan und standortbezogene Kulturempfehlung für Ackerschläge und Dauergrünland.

Der Planer läuft komplett im Browser: **kein Python, kein Server, keine Anmeldung**. Er braucht nur
einen aktuellen Browser, am PC wie am Handy. Am besten getestet sind Edge und Chrome; Firefox und Safari
(iPhone) sollten ebenfalls funktionieren.

## Online ausprobieren

**Den Link zur Online-Version findest du rechts oben unter „About“** (Adresse in der Form
`https://NAME.github.io/fruchtfolge-planer/`).

- Ohne eigene Schläge: in der leeren Schlagliste auf **„Beispielbetrieb laden“** klicken. Das lädt einen
  erfundenen Betrieb mit sechs Schlägen, Plänen, Bodenproben und Empfehlungen.
- **Deine Daten bleiben in deinem Browser auf deinem Gerät.** Es wird nichts hochgeladen; der Betreiber
  dieser Seite sieht deine Einträge nicht. Jedes Gerät und jeder Browser hat seinen eigenen Stand.
- Am Handy lässt sich der Planer über das Browsermenü **„Zum Startbildschirm hinzufügen“** wie eine App
  ablegen. Er funktioniert danach auch ohne Netz (bis auf Kartenbilder, Ortssuche und Klimawerte).
- Um Daten auf ein anderes Gerät zu bringen: *Betrieb → Sicherung herunterladen* und dort einspielen.

## Auf dem eigenen PC installieren

Oben auf dieser Seite **„Code“ → „Download ZIP“** wählen. Danach weiter wie unten beschrieben.

## Installation unter Windows

1. ZIP-Datei entpacken (Rechtsklick → „Alle extrahieren …“).
2. **`Installieren.bat`** doppelklicken.
   - Meldet Windows „Der Computer wurde durch Windows geschützt“: auf „Weitere Informationen“ und dann
     „Trotzdem ausführen“ klicken.
3. Der Planer öffnet sich in einem eigenen Fenster. Künftig startest du ihn über das Symbol auf dem Desktop
   oder im Startmenü.

**Was die Installation macht**
- Sie kopiert das Programm nach `%LOCALAPPDATA%\Programs\Fruchtfolge-Planer`.
- Sie legt Verknüpfungen auf dem Desktop und im Startmenü an.
- Sie trägt den Planer unter *Einstellungen → Apps* ein. Dort lässt er sich wieder entfernen.
- **Update:** neue Version entpacken und erneut `Installieren.bat` starten. Die Daten bleiben erhalten.

**Ohne Installation:** `Fruchtfolge-Planer.html` doppelklicken. Der Planer öffnet sich dann im Standardbrowser.

## Installation unter Linux und macOS

```
sh linux-mac/installieren.sh
```

- **Linux:** Der Planer erscheint im Anwendungsmenü.
- **macOS:** Der Planer liegt unter „Programme“ im Benutzerordner.

Benötigt wird Chrome, Chromium, Edge oder Brave. Ohne einen dieser Browser öffnet sich der Standardbrowser.
Zum Entfernen: `sh linux-mac/deinstallieren.sh`.

## Erste Schritte

Die Liste „Erste Schritte“ im Planer führt durch die Einrichtung:

1. Unter **Betrieb** das Bundesland und die Betriebsangaben (Verträge, Futter, Öko) eintragen.
2. Die **Hofstelle setzen** und den Ort über die Suche finden.
3. **Schlag einzeichnen:** Eckpunkte auf der Karte anklicken, dann den ersten Punkt erneut anklicken.
   - Alternativ **Flächen importieren:** Shapefile als ZIP, GeoJSON oder KML, z. B. der Export aus dem
     Antragsprogramm. ETRS89/UTM und Gauß-Krüger werden automatisch umgerechnet.
4. Im Schlag unter **Plan & Arbeiten** die Vorfrucht und die Kultur wählen. Alles wird sofort gespeichert.
5. Unter **Empfehlung** den Standort beschreiben. Der Planer bewertet dann alle Kulturen. Zu jeder Kultur
   nennt er die Gründe dafür, die Nachteile an diesem Standort und die allgemeinen Nachteile.
6. Unter **Boden** die Bodenprobe eintragen. Sie steuert die Kalk-, P-, K- und Mg-Arbeiten.

## Deine Daten – bitte lesen

- **Speicherort:** Die Daten liegen im Speicher des Browsers auf diesem PC. Sie verlassen den Rechner nicht.
- **Gleicher Browser:** Öffne den Planer immer auf demselben Weg (Programmsymbol oder dieselbe HTML-Datei im
  selben Browser). Edge und Chrome haben jeweils einen eigenen Speicher.
- **Datendatei anlegen (empfohlen):** unter *Betrieb → Datendatei auf dem PC → „Datendatei anlegen …“*.
  - Jede Änderung wird dann zusätzlich in eine normale Datei geschrieben, z. B. in „Dokumente“ oder einen
    OneDrive-Ordner.
  - Nach einem Neustart fragt der Browser einmal nach der Erlaubnis („Verbinden“).
- **Sicherungen:** Der Planer legt täglich eine automatische Sicherung an und behält die letzten 14 Tage. Mit
  „Sicherung herunterladen“ lässt sich ein Stand jederzeit als Datei speichern und auf einem anderen PC
  einspielen.
- **Achtung:** „Browserdaten löschen“ mit *Cookies und Websitedaten* löscht auch die Planer-Daten im Browser.
  Datendatei und heruntergeladene Sicherungen sind davon nicht betroffen.

**Umstieg von Version 1.x (mit Python):** Die alten Daten liegen in
`Benutzerordner\FruchtfolgePlaner\daten.json`. Im neuen Planer gibt es zwei Wege, sie zu übernehmen:
- *Betrieb → Datendatei auf dem PC → „Vorhandene Datendatei öffnen …“* und diese Datei wählen. Sie wird dann
  direkt als Datendatei weiterverwendet.
- In der leeren Schlagliste auf „Daten übernehmen …“ klicken.

Python wird danach nicht mehr gebraucht.

## Internet

Ohne Internet funktionieren Planung, Empfehlung, Speichern und Drucken. Internet braucht es nur für:
- **Kartenbilder:** BKG TopPlusOpen, OpenStreetMap oder Satellitenbild von Esri. Ist ein Dienst nicht
  erreichbar, wechselt der Planer automatisch zum nächsten.
- **Ortssuche:** Nominatim, ersatzweise Photon.
- **Klimawerte:** Open-Meteo.

## Eigene Kopie online stellen

Der Planer besteht nur aus festen Dateien und läuft auf jedem Webspace, z. B. kostenlos über GitHub Pages:
Repository anlegen, alle Dateien hochladen, unter *Settings → Pages* die Quelle „Deploy from a branch“, Zweig
`main`, Ordner `/ (root)` wählen. Nach ein bis zwei Minuten ist er unter
`https://NAME.github.io/REPOSITORY/` erreichbar. Eine Synchronisation zwischen Geräten ist noch nicht eingebaut.

## Hinweise

Termine, Anbaupausen, Sperrfristen und Bewertungen sind Richtwerte für Mitteleuropa. Sie ersetzen weder Beratung
noch Düngebedarfsermittlung. Der Rechtsstand der Düngehinweise steht unter *Betrieb*.

---

## Für Entwickler

**Aufbau**
- `app/index.html`: Seite und Oberfläche; die Logik der Oberfläche steht in `app/js/app.js`.
- Rechenkern in `app/js/` (klassische Skripte, Namensraum `FFK`):
  - `crops.js`, `planner.js`, `grassland.js`: Kulturen, Bewertung und Arbeitspläne.
  - `regions.js`: Sperrfristen.
  - `workload.js`: Maschinenstunden.
  - `advisor.js`: Empfehler.
  - `geo.js`: Flächen und Import.
  - `store.js`: Datenmodell.
  - `api.js`: lokale Schnittstelle mit denselben Pfaden wie der frühere Python-Server.
- `persist.js`: IndexedDB, tägliche Sicherungen und Datendatei (File System Access API).
- `data.js` wird aus der Python-Referenz erzeugt: `python3 tools/gen_data.py python-referenz`.
- Fremdbibliotheken liegen in `app/vendor/`: Leaflet (BSD-2), Leaflet.draw (MIT), shpjs (MIT) und proj4js (MIT).

**Tests:** `node tests/run_tests.js`.
- Der Test vergleicht den JavaScript-Kern mit der Python-Version 1.1 anhand von 400 zufälligen Szenarien:
  Arbeitspläne, Sperrfristen, Vorschläge, Empfehlungen, Arbeitszeit und Eingabeprüfung. Alle Ergebnisse
  müssen exakt übereinstimmen.
- Die Referenz neu erzeugen: `python3 tools/make_reference.py python-referenz 400` (schreibt
  `tests/reference.json.gz`).
- `python-referenz/` enthält den Rechenkern der früheren Python-Version 1.1 samt ihren Tests
  (`cd python-referenz && python3 -m unittest discover -s tests`). Er wird nur zum Erzeugen von `data.js` und
  der Testreferenz gebraucht, nicht zum Betrieb des Planers.
- Bei jedem Hochladen auf GitHub laufen die Tests automatisch (`.github/workflows/tests.yml`).
- Neue Version veröffentlichen: Versionsnummer in `app/js/version.js` erhöhen. Der Offline-Zwischenspeicher
  (`app/sw.js`) richtet sich danach; Besucher laden geänderte Dateien ohnehin zuerst aus dem Netz.
- `app/js/demo.js` baut den Beispielbetrieb passend zum aktuellen Datum.
