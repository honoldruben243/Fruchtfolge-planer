# Fruchtfolge-Planer – Deinstallation (die Daten im Browser und in der Datendatei bleiben erhalten)
$App  = 'Fruchtfolge-Planer'
$Inst = Join-Path $env:LOCALAPPDATA "Programs\$App"
Set-Location $env:TEMP
Write-Host "$App wird entfernt." -ForegroundColor Cyan
Remove-Item (Join-Path ([Environment]::GetFolderPath('Desktop')) "$App.lnk") -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path ([Environment]::GetFolderPath('Programs')) $App) -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\FruchtfolgePlaner' -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item $Inst -Recurse -Force -ErrorAction SilentlyContinue
Write-Host 'Programm entfernt.' -ForegroundColor Green
Write-Host 'Deine Daten wurden NICHT gelöscht: Sie liegen weiter im Browser (Edge/Chrome) und – falls eingerichtet – in deiner Datendatei.'
Write-Host 'Bei einer erneuten Installation sind sie wieder da. Endgültig löschen: im Browser die Websitedaten für lokale Dateien entfernen.'
Read-Host 'Fertig. Enter zum Schließen' | Out-Null
