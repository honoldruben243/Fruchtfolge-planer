#!/bin/sh
# Fruchtfolge-Planer – Installation für Linux und macOS (aktueller Benutzer, kein Python nötig)
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)"
if [ "$(uname)" = "Darwin" ]; then
  INST="$HOME/Applications/Fruchtfolge-Planer"
else
  INST="${XDG_DATA_HOME:-$HOME/.local/share}/fruchtfolge-planer"
fi
rm -rf "$INST/app" "$INST/ffk" "$INST/run.py"
mkdir -p "$INST"
cp -R "$SRC/app" "$SRC/Fruchtfolge-Planer.html" "$SRC/README.md" "$SRC/linux-mac" "$INST/"
URL="file://$(printf '%s' "$INST/app/index.html" | sed 's/ /%20/g')"

# Starter: Programmfenster über Chrome/Chromium/Edge (--app), sonst Standardbrowser
LAUNCH="$INST/fruchtfolge-planer-starten.sh"
cat > "$LAUNCH" <<STARTER
#!/bin/sh
URL="$URL"
if [ "\$(uname)" = "Darwin" ]; then
  for B in "Google Chrome" "Microsoft Edge" "Chromium" "Brave Browser"; do
    if [ -d "/Applications/\$B.app" ] || [ -d "\$HOME/Applications/\$B.app" ]; then exec open -na "\$B" --args --app="\$URL"; fi
  done
  exec open "\$URL"
fi
for B in google-chrome google-chrome-stable chromium chromium-browser microsoft-edge microsoft-edge-stable brave-browser; do
  if command -v "\$B" >/dev/null 2>&1; then exec "\$B" --app="\$URL" --window-size=1440,920; fi
done
exec xdg-open "\$URL"
STARTER
chmod +x "$LAUNCH"

if [ "$(uname)" = "Darwin" ]; then
  APP="$HOME/Applications/Fruchtfolge-Planer.app"
  rm -rf "$APP"; mkdir -p "$APP/Contents/MacOS"
  cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Fruchtfolge-Planer</string>
<key>CFBundleIdentifier</key><string>local.fruchtfolge-planer</string>
<key>CFBundleExecutable</key><string>start</string>
<key>CFBundlePackageType</key><string>APPL</string>
</dict></plist>
PLIST
  printf '#!/bin/sh\nexec "%s"\n' "$LAUNCH" > "$APP/Contents/MacOS/start"; chmod +x "$APP/Contents/MacOS/start"
  echo "Installiert: „Fruchtfolge-Planer“ unter Programme im Benutzerordner ($APP)."
else
  APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"; mkdir -p "$APPS"
  cat > "$APPS/fruchtfolge-planer.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=Fruchtfolge-Planer
Comment=Fruchtfolge und Arbeitsplan für Ackerschläge
Exec="$LAUNCH"
Icon=$INST/app/icon.png
Terminal=false
Categories=Office;Science;
DESK
  if [ -d "$HOME/Desktop" ]; then cp "$APPS/fruchtfolge-planer.desktop" "$HOME/Desktop/" && chmod +x "$HOME/Desktop/fruchtfolge-planer.desktop"; fi
  echo "Installiert. Start über das Anwendungsmenü: „Fruchtfolge-Planer“."
fi
echo "Die Daten speichert der Planer im Browser – für eine Datei auf der Festplatte unter „Betrieb“ eine Datendatei anlegen."
