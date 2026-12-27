# Forsimpler Windows 11 Stifinder til klassisk, rolig visning (kan altid rulles tilbage)
# Kør som den lokale bruger 'Erik' i PowerShell. Kræver IKKE tredjeparts-programmer.

$ErrorActionPreference = 'SilentlyContinue'

Write-Host "Opdaterer Stifinder til klassisk, forudsigelig visning..." -ForegroundColor Cyan

# 1. Åbn Stifinder direkte i "Denne computer" (i stedet for "Hjem")
New-Item -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced' -Force | Out-Null
Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced' -Name 'LaunchTo' -Type DWord -Value 1

# 2. Vis filendelser (f.eks. .docx, .pdf) så filer er tydelige
Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced' -Name 'HideFileExt' -Type DWord -Value 0

# 3. Skjul "Seneste brugte filer", "Ofte brugte mapper" og cloud-anbefalinger
Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer' -Name 'ShowRecent' -Type DWord -Value 0
Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer' -Name 'ShowFrequent' -Type DWord -Value 0
Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer' -Name 'ShowCloudFilesInQuickAccess' -Type DWord -Value 0

# 4. Klassisk højrekliksmenu (Windows 10-stil uden "Vis flere indstillinger")
$ctxKey = 'HKCU:\Software\Classes\CLSID\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\InprocServer32'
New-Item -Path $ctxKey -Force | Out-Null
Set-ItemProperty -Path $ctxKey -Name '(default)' -Value ''

# 5. Skjul "Galleri" i venstre panel (Windows 11 23H2/24H2)
$galKey = 'HKCU:\Software\Classes\CLSID\{e88865ea-0e1c-4e20-9aa6-edcd0212c87c}'
New-Item -Path $galKey -Force | Out-Null
Set-ItemProperty -Path $galKey -Name 'System.IsPinnedToNameSpaceTree' -Type DWord -Value 0

# 6. Skjul "Hjem" i venstre panel (hvis Windows understøtter det)
$homeKey = 'HKCU:\Software\Classes\CLSID\{f874310e-b6b7-47dc-bc84-b9e6b38f5903}'
New-Item -Path $homeKey -Force | Out-Null
Set-ItemProperty -Path $homeKey -Name 'System.IsPinnedToNameSpaceTree' -Type DWord -Value 0

# 7. Kompakt visning (mindre luft mellem rækker, tættere på Windows 10)
Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced' -Name 'UseCompactMode' -Type DWord -Value 1

# 8. Proceslinje til venstre (klassisk Start-knap placering)
Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced' -Name 'TaskbarAl' -Type DWord -Value 0

# 9. Genstart kun Stifinder (lukker ikke programmer, kun mappevinduer)
Stop-Process -Name explorer -Force
Start-Sleep -Seconds 1
Start-Process explorer.exe

Write-Host ""
Write-Host "FÆRDIG! Stifinder er nu forenklet til klassisk visning." -ForegroundColor Green
Write-Host "Tip: Fastgør C:\Mine Ting i venstre panel (højreklik -> Fastgør til Hurtig adgang)." -ForegroundColor Yellow
