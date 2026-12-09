#!/bin/sh
# Entfernt das Programm. Die Daten im Browser und in der Datendatei bleiben erhalten.
rm -rf "${XDG_DATA_HOME:-$HOME/.local/share}/fruchtfolge-planer" "$HOME/Applications/Fruchtfolge-Planer" "$HOME/Applications/Fruchtfolge-Planer.app"
rm -f "${XDG_DATA_HOME:-$HOME/.local/share}/applications/fruchtfolge-planer.desktop" "$HOME/Desktop/fruchtfolge-planer.desktop"
echo "Programm entfernt. Deine Daten im Browser und in der Datendatei bleiben erhalten."
