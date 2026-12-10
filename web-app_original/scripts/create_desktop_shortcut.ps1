# Creates a Desktop shortcut for Spill The Beans with the custom Deep Espresso-Pine icon
$ErrorActionPreference = "Stop"

$WebAppDir = Split-Path -Parent $PSScriptRoot
$VbsPath = Join-Path $WebAppDir "Launch_Spill_The_Beans.vbs"
$IconPath = Join-Path $WebAppDir "public\spill-the-beans.ico"
$DesktopDir = [Environment]::GetFolderPath("Desktop")
$ShortcutPath = Join-Path $DesktopDir "Spill The Beans.lnk"

if (-not (Test-Path $VbsPath)) {
    throw "Launcher not found: $VbsPath"
}

$wsh = New-Object -ComObject WScript.Shell
$sc = $wsh.CreateShortcut($ShortcutPath)
$sc.TargetPath = "$env:SystemRoot\System32\wscript.exe"
$sc.Arguments = "`"$VbsPath`""
$sc.WorkingDirectory = $WebAppDir
$sc.Description = "Launch Spill The Beans — Business & Staff Suite"
if (Test-Path $IconPath) {
    $sc.IconLocation = "$IconPath,0"
}
$sc.Save()

Write-Output "Created Desktop shortcut: $ShortcutPath"
