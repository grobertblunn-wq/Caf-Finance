param(
    [string]$OutDir = (Join-Path $PSScriptRoot "till_report")
)

$ErrorActionPreference = "SilentlyContinue"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

function Write-Section($FileName, $Content) {
    $path = Join-Path $OutDir $FileName
    $Content | Out-File -FilePath $path -Encoding UTF8
}

Write-Host "[1/5] Collecting system & user info..."
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$sys = @()
$sys += "Timestamp     : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
$sys += "ComputerName  : $env:COMPUTERNAME"
$sys += "UserName      : $env:USERNAME"
$sys += "IsAdmin       : $isAdmin"
$sys += "OS            : $((Get-CimInstance Win32_OperatingSystem).Caption) ($((Get-CimInstance Win32_OperatingSystem).Version))"
$sys += ""
$sys += "=== IP Configuration ==="
$sys += (ipconfig /all | Out-String)
Write-Section "01_system_and_user.txt" $sys

Write-Host "[2/5] Checking listening ports & mapped processes..."
$procMap = @{}
Get-Process | ForEach-Object {
    $pPath = ""
    try { $pPath = $_.Path } catch {}
    $procMap[$_.Id] = [PSCustomObject]@{ Name = $_.ProcessName; Path = $pPath }
}

$portsOut = @()
try {
    $conns = Get-NetTCPConnection -State Listen | Sort-Object LocalPort
    $rows = foreach ($c in $conns) {
        $p = $procMap[$c.OwningProcess]
        [PSCustomObject]@{
            LocalAddress = $c.LocalAddress
            LocalPort    = $c.LocalPort
            PID          = $c.OwningProcess
            Process      = if ($p) { $p.Name } else { "?" }
            ExePath      = if ($p) { $p.Path } else { "" }
        }
    }
    $portsOut += "=== TCP Listening Ports (Get-NetTCPConnection) ==="
    $portsOut += ($rows | Format-Table -AutoSize | Out-String -Width 300)
} catch {
    $portsOut += "Get-NetTCPConnection failed, falling back to netstat:"
}
$portsOut += "=== Raw netstat -ano (LISTENING) ==="
$portsOut += (netstat -ano | Select-String "LISTENING" | Out-String)
Write-Section "02_listening_ports.txt" $portsOut

Write-Host "[3/5] Listing POS/DB processes and services..."
$psOut = @()
$psOut += "=== Running Processes (with paths where readable) ==="
$psOut += (Get-Process | Sort-Object ProcessName | Select-Object ProcessName, Id, Path | Format-Table -AutoSize | Out-String -Width 300)
$psOut += "=== Database / POS / Web Services ==="
$svcKeywords = "sam|pos|touch|icr|sql|firebird|mysql|maria|postgres|sqlite|iis|w3svc|http|print|spool|vnc|teamviewer|anydesk"
$psOut += (Get-Service | Where-Object { $_.Name -match $svcKeywords -or $_.DisplayName -match $svcKeywords } |
    Sort-Object Status, Name | Select-Object Status, Name, DisplayName | Format-Table -AutoSize | Out-String -Width 300)
Write-Section "03_pos_processes_and_services.txt" $psOut

Write-Host "[4/5] Scanning for Samtouch / POS folders and recent data files..."
$folderOut = @()
$folderOut += "=== Top-level folders on C:\ ==="
$folderOut += (Get-ChildItem -Path "C:\" -Directory | Select-Object Name, LastWriteTime | Format-Table -AutoSize | Out-String -Width 200)

$searchRoots = @(
    "C:\",
    "C:\Program Files",
    "C:\Program Files (x86)",
    "C:\ProgramData",
    "C:\Users\Public",
    $env:LOCALAPPDATA,
    $env:APPDATA
) | Where-Object { $_ -and (Test-Path $_) } | Sort-Object -Unique

$posPattern = "sam|touch|epos|pos|till|icr|saph|zread|journal|register"
$foundDirs = @()
foreach ($root in $searchRoots) {
    $matches = Get-ChildItem -Path $root -Directory | Where-Object { $_.Name -match $posPattern }
    foreach ($m in $matches) {
        $foundDirs += $m.FullName
    }
}
$foundDirs = $foundDirs | Sort-Object -Unique

$folderOut += "=== Candidate POS Directories Found ==="
if ($foundDirs.Count -eq 0) {
    $folderOut += "(None matched pattern in standard roots)"
} else {
    $folderOut += $foundDirs
}
$folderOut += ""

$dataExts = @(".db", ".sqlite", ".sqlite3", ".s3db", ".mdf", ".ldf", ".sdf", ".fdb", ".mdb", ".accdb", ".csv", ".xml", ".json", ".txt", ".log", ".ej", ".prn", ".ini", ".config")
$cutoff = (Get-Date).AddDays(-30)

foreach ($dir in $foundDirs) {
    $folderOut += "------------------------------------------------------------"
    $folderOut += "DIRECTORY: $dir"
    $folderOut += "------------------------------------------------------------"
    $subDirs = Get-ChildItem -Path $dir -Directory -Recurse -Depth 2 | Select-Object -ExpandProperty FullName
    if ($subDirs) {
        $folderOut += "Subfolders (depth 2):"
        $folderOut += ($subDirs | ForEach-Object { "  $_" })
    }
    $files = Get-ChildItem -Path $dir -File -Recurse -Depth 3 |
        Where-Object { ($dataExts -contains $_.Extension.ToLower()) -or ($_.LastWriteTime -ge $cutoff) } |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 80 Length, LastWriteTime, FullName
    $folderOut += ""
    $folderOut += "Recent / Data / Config Files (up to 80, newest first):"
    $folderOut += ($files | Format-Table -AutoSize | Out-String -Width 300)
}
Write-Section "04_pos_folders_and_files.txt" $folderOut

Write-Host "[5/5] Checking printers, ports, and SMB shares..."
$prOut = @()
$prOut += "=== Installed Printers ==="
$prOut += (Get-Printer | Select-Object Name, DriverName, PortName, Shared, PrinterStatus | Format-Table -AutoSize | Out-String -Width 300)
$prOut += "=== Printer Ports ==="
$prOut += (Get-PrinterPort | Select-Object Name, PrinterHostAddress, PortNumber, Description | Format-Table -AutoSize | Out-String -Width 300)
$prOut += "=== Existing SMB Shares ==="
$prOut += (net share | Out-String)
Write-Section "05_printers_and_shares.txt" $prOut

Write-Host "All checks complete!"
