# Read-only behovs-scanning af Eriks gamle Windows-bærbar (ingen filer flyttes eller ændres)
# Gemmer rapport på Skrivebordet som erik-scan-YYYYMMDD-HHMM.txt

$ErrorActionPreference = 'SilentlyContinue'
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$out = Join-Path ([Environment]::GetFolderPath('Desktop')) "erik-scan-$stamp.txt"
$sb = New-Object System.Text.StringBuilder

function Add-Section($title) {
    [void]$sb.AppendLine("")
    [void]$sb.AppendLine("============================================================")
    [void]$sb.AppendLine("  $title")
    [void]$sb.AppendLine("============================================================")
}

Add-Section "1. SYSTEM & HARDWARE"
$cs = Get-CimInstance Win32_ComputerSystem
$os = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$ramGB = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
[void]$sb.AppendLine("Computernavn : $env:COMPUTERNAME")
[void]$sb.AppendLine("Bruger       : $env:USERNAME")
[void]$sb.AppendLine("Model        : $($cs.Manufacturer) $($cs.Model)")
[void]$sb.AppendLine("Windows      : $($os.Caption) ($($os.Version), Build $($os.BuildNumber))")
[void]$sb.AppendLine("CPU / RAM    : $($cpu.Name) / $ramGB GB RAM")
Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object {
    $free = [math]::Round($_.FreeSpace / 1GB, 1)
    $size = [math]::Round($_.Size / 1GB, 1)
    [void]$sb.AppendLine("Disk $($_.DeviceID)     : $free GB fri af $size GB")
}

Add-Section "2. SKRIVEBORD (genveje, programmer og mapper - ingen indhold)"
$desktops = @(
    [Environment]::GetFolderPath('Desktop'),
    'C:\Users\Public\Desktop'
) | Select-Object -Unique
$wsh = New-Object -ComObject WScript.Shell
foreach ($d in $desktops) {
    if (Test-Path $d) {
        [void]$sb.AppendLine("--- $d ---")
        Get-ChildItem -LiteralPath $d -Force | Where-Object { $_.Name -ne 'desktop.ini' } | Sort-Object PSIsContainer, Name | ForEach-Object {
            if ($_.Extension -eq '.lnk') {
                $target = $wsh.CreateShortcut($_.FullName).TargetPath
                [void]$sb.AppendLine("  [GENVEJ] $($_.BaseName) -> $target")
            } elseif ($_.Extension -eq '.url') {
                $url = (Get-Content -LiteralPath $_.FullName | Select-String '^URL=' | Select-Object -First 1)
                [void]$sb.AppendLine("  [WEBLINK] $($_.BaseName) -> $url")
            } elseif ($_.PSIsContainer) {
                $cnt = (Get-ChildItem -LiteralPath $_.FullName -Recurse -File | Measure-Object).Count
                [void]$sb.AppendLine("  [MAPPE]  $($_.Name) ($cnt filer)")
            } else {
                [void]$sb.AppendLine("  [FIL]    $($_.Name)")
            }
        }
    }
}

Add-Section "3. MAPPER & FILTYPER (Dokumenter, Billeder, Musik, Overførsler)"
$userFolders = @('Documents', 'Pictures', 'Music', 'Videos', 'Downloads', 'OneDrive', 'Dropbox', 'Google Drive')
foreach ($name in $userFolders) {
    $path = Join-Path $env:USERPROFILE $name
    if (Test-Path $path) {
        $files = Get-ChildItem -LiteralPath $path -Recurse -File
        $totalMB = [math]::Round((($files | Measure-Object Length -Sum).Sum / 1MB), 1)
        $subDirs = (Get-ChildItem -LiteralPath $path -Directory | Select-Object -ExpandProperty Name) -join ', '
        $topExt = $files | Group-Object { $_.Extension.ToLower() } | Sort-Object Count -Descending | Select-Object -First 10 | ForEach-Object { "$($_.Name):$($_.Count)" }
        [void]$sb.AppendLine("[$name] $($files.Count) filer ($totalMB MB)")
        if ($subDirs) { [void]$sb.AppendLine("  Undermapper : $subDirs") }
        if ($topExt)  { [void]$sb.AppendLine("  Top filtyper: $($topExt -join ', ')") }
    }
}

Add-Section "4. INSTALLEREDE PROGRAMMER (tredjeparts)"
$regPaths = @(
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\Wow6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$apps = Get-ItemProperty $regPaths | Where-Object {
    $_.DisplayName -and
    $_.DisplayName -notmatch '^(Microsoft Visual C\+\+|Windows Driver|Update for|KB\d+|Microsoft \.NET|Microsoft Windows Desktop Runtime)'
} | Select-Object DisplayName, DisplayVersion, Publisher -Unique | Sort-Object DisplayName
foreach ($a in $apps) {
    [void]$sb.AppendLine("  - $($a.DisplayName) ($($a.DisplayVersion)) [$($a.Publisher)]")
}

Add-Section "5. BROWSER-BOGMÆRKER (kun navne & domæner - ingen passwords)"
function Read-ChromiumBookmarks($label, $bmPath) {
    if (Test-Path $bmPath) {
        [void]$sb.AppendLine("--- $label ---")
        try {
            $json = Get-Content -LiteralPath $bmPath -Raw -Encoding UTF8 | ConvertFrom-Json
            function Walk($node, $prefix) {
                if (-not $node) { return }
                if ($node.type -eq 'url') {
                    $uri = try { ([uri]$node.url).Host } catch { '' }
                    [void]$sb.AppendLine("  $prefix- $($node.name) ($uri)")
                }
                if ($node.children) {
                    foreach ($c in $node.children) {
                        $np = if ($node.type -eq 'folder') { "$prefix[$($node.name)] " } else { $prefix }
                        Walk $c $np
                    }
                }
            }
            if ($json.roots.bookmark_bar) { Walk $json.roots.bookmark_bar '' }
            if ($json.roots.other) { Walk $json.roots.other '' }
        } catch {
            [void]$sb.AppendLine("  (kunne ikke læse bogmærker)")
        }
    }
}
Read-ChromiumBookmarks 'Edge' "$env:LOCALAPPDATA\Microsoft\Edge\User Data\Default\Bookmarks"
Read-ChromiumBookmarks 'Chrome' "$env:LOCALAPPDATA\Google\Chrome\User Data\Default\Bookmarks"
$ffProfiles = Get-ChildItem "$env:APPDATA\Mozilla\Firefox\Profiles" -Directory
if ($ffProfiles) { [void]$sb.AppendLine("--- Firefox profil fundet: $($ffProfiles.Name -join ', ') ---") }

Add-Section "6. SKY-TJENESTER & AUTOSTART"
$cloudProcs = Get-Process | Where-Object { $_.ProcessName -match 'OneDrive|Dropbox|GoogleDrive|iCloud|Nextcloud' } | Select-Object -ExpandProperty ProcessName -Unique
[void]$sb.AppendLine("Kørende sky-klienter: $(if ($cloudProcs) { $cloudProcs -join ', ' } else { 'Ingen' })")
[void]$sb.AppendLine("Autostart (HKCU\Run):")
(Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run').PSObject.Properties |
    Where-Object { $_.Name -notmatch '^PS' } |
    ForEach-Object { [void]$sb.AppendLine("  - $($_.Name): $($_.Value)") }

Add-Section "7. PRINTERE & LYD/MUSIK-ENHEDER"
Get-Printer | ForEach-Object {
    [void]$sb.AppendLine("  - Printer: $($_.Name) (Standard: $($_.Default), Port: $($_.PortName))")
}
Get-CimInstance Win32_SoundDevice | ForEach-Object {
    [void]$sb.AppendLine("  - Lyd: $($_.Name)")
}
Get-PnpDevice -Class 'MEDIA','USB' -Status OK | Where-Object { $_.FriendlyName -match 'MIDI|Audio|Piano|Keyboard|Roland|Yamaha|Focusrite|Scarlett|Printer|Scanner|Brother|HP|Canon|Epson' } | ForEach-Object {
    [void]$sb.AppendLine("  - USB/MIDI: $($_.FriendlyName)")
}

$sb.ToString() | Set-Content -LiteralPath $out -Encoding UTF8
Write-Host ""
Write-Host "FÆRDIG! Rapport gemt her:" -ForegroundColor Green
Write-Host "  $out" -ForegroundColor Cyan
Write-Host "Send eller vis teksten fra den fil til Antigravity for behovsanalyse." -ForegroundColor Yellow
