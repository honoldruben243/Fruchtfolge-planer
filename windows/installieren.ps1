# Fruchtfolge-Planer – Installation für Windows (aktueller Benutzer, keine Administratorrechte, kein Python nötig)
$ErrorActionPreference = 'Stop'
$App     = 'Fruchtfolge-Planer'
$Src     = Split-Path -Parent $PSScriptRoot
$Inst    = Join-Path $env:LOCALAPPDATA "Programs\$App"
$Version = (Select-String -Path (Join-Path $Src 'app\js\version.js') -Pattern "VERSION = '(.+?)'").Matches[0].Groups[1].Value

function Write-Step($t) { Write-Host "`n>> $t" -ForegroundColor Green }

function Find-Browser {
    # Microsoft Edge (auf jedem Windows 10/11 vorhanden), sonst Google Chrome
    $cands = @(
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
        "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
        "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe",
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
        "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe")
    foreach ($c in $cands) { if ($c -and (Test-Path $c)) { return $c } }
    return $null
}

Write-Host "$App $Version wird installiert" -ForegroundColor Cyan
Write-Host "Programmordner: $Inst"

Write-Step 'Programmdateien kopieren'
New-Item -ItemType Directory -Force -Path $Inst | Out-Null
# Reste der früheren Python-Version (1.x) und alte Programmdateien entfernen – Daten liegen nicht hier
foreach ($old in @('ffk', 'app', 'windows', 'run.py', 'requirements.txt')) {
    $p = Join-Path $Inst $old
    if (Test-Path $p) { Remove-Item $p -Recurse -Force }
}
foreach ($item in @('app', 'Fruchtfolge-Planer.html', 'README.md', 'AENDERUNGEN.md')) {
    Copy-Item (Join-Path $Src $item) -Destination $Inst -Recurse -Force
}
Copy-Item (Join-Path $PSScriptRoot 'deinstallieren.ps1') -Destination $Inst -Force

Write-Step 'Browser für das Programmfenster suchen'
$index = Join-Path $Inst 'app\index.html'
$url = ([System.Uri]$index).AbsoluteUri
$browser = Find-Browser
if ($browser) {
    Write-Host "Gefunden: $browser"
    $target = $browser; $arguments = "--app=`"$url`" --window-size=1440,920"
} else {
    Write-Host 'Weder Edge noch Chrome gefunden – der Planer öffnet sich im Standardbrowser.' -ForegroundColor Yellow
    $target = $index; $arguments = ''
}

Write-Step 'Verknüpfungen anlegen'
$shell = New-Object -ComObject WScript.Shell
$icon  = Join-Path $Inst 'app\icon.ico'
function New-Link($path, $tgt, $arguments, $desc) {
    $l = $shell.CreateShortcut($path)
    $l.TargetPath = $tgt; $l.Arguments = $arguments; $l.WorkingDirectory = $Inst
    $l.IconLocation = "$icon,0"; $l.Description = $desc; $l.Save()
}
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) $App
New-Item -ItemType Directory -Force -Path $menu | Out-Null
New-Link (Join-Path ([Environment]::GetFolderPath('Desktop')) "$App.lnk") $target $arguments 'Fruchtfolge planen'
New-Link (Join-Path $menu "$App.lnk") $target $arguments 'Fruchtfolge planen'
$psExe = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$unArgs = '-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $Inst 'deinstallieren.ps1') + '"'
New-Link (Join-Path $menu "$App deinstallieren.lnk") $psExe $unArgs "$App entfernen"

Write-Step 'In „Apps & Features“ eintragen'
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\FruchtfolgePlaner'
New-Item -Path $key -Force | Out-Null
$vals = @{ DisplayName = $App; DisplayVersion = $Version; Publisher = 'Fruchtfolge-Planer'; InstallLocation = $Inst;
           DisplayIcon = $icon; UninstallString = "`"$psExe`" $unArgs" }
foreach ($k in $vals.Keys) { New-ItemProperty -Path $key -Name $k -Value $vals[$k] -PropertyType String -Force | Out-Null }
foreach ($k in @('NoModify', 'NoRepair')) { New-ItemProperty -Path $key -Name $k -Value 1 -PropertyType DWord -Force | Out-Null }

$oldData = Join-Path $env:USERPROFILE 'FruchtfolgePlaner\daten.json'
if (Test-Path $oldData) {
    Write-Host "`nDaten der früheren Version gefunden: $oldData" -ForegroundColor Yellow
    Write-Host 'Übernehmen: im Planer unter „Betrieb“ → „Datendatei auf dem PC“ → „Vorhandene Datendatei öffnen …“ genau diese Datei wählen.'
    Write-Host 'Sie wird dann weiter als Datendatei genutzt.'
}

Write-Host "`nFertig! Der $App startet jetzt. Künftig über das Symbol auf dem Desktop oder im Startmenü." -ForegroundColor Cyan
if ($browser) { Start-Process -FilePath $browser -ArgumentList $arguments } else { Start-Process -FilePath $index }
