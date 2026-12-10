# Spill The Beans — Silent App Launcher
# Syncs workspace data, ensures the local Vite server is running (hidden),
# and opens the app in a clean standalone window.

$ErrorActionPreference = "Stop"

$WebAppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Port = 5173
$AppUrl = "http://localhost:$Port"
$LogOut = Join-Path $env:TEMP "spill-the-beans-server.log"
$LogErr = Join-Path $env:TEMP "spill-the-beans-server.err.log"

function Show-ErrorDialog {
    param([string]$Message, [string]$Title = "Spill The Beans Launcher")
    try {
        Add-Type -AssemblyName System.Windows.Forms
        [System.Windows.Forms.MessageBox]::Show(
            $Message,
            $Title,
            [System.Windows.Forms.MessageBoxButtons]::OK,
            [System.Windows.Forms.MessageBoxIcon]::Error
        ) | Out-Null
    } catch {
        Write-Error $Message
    }
}

function Test-LocalPort {
    param([int]$TargetPort)
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect("127.0.0.1", $TargetPort, $null, $null)
        if ($iar.AsyncWaitHandle.WaitOne(250, $false)) {
            $client.EndConnect($iar)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Find-NodeExe {
    $candidates = @(
        "C:\Program Files\nodejs\node.exe",
        "C:\Program Files (x86)\nodejs\node.exe",
        (Join-Path $env:LOCALAPPDATA "Programs\nodejs\node.exe")
    )
    foreach ($c in $candidates) {
        if ($c -and (Test-Path $c)) { return $c }
    }
    $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

function Open-AppWindow {
    param([string]$Url)
    $edgePaths = @(
        "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        "C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        (Join-Path $env:LOCALAPPDATA "Microsoft\Edge\Application\msedge.exe")
    )
    foreach ($edge in $edgePaths) {
        if (Test-Path $edge) {
            Start-Process -FilePath $edge -ArgumentList "--app=$Url"
            return
        }
    }

    $chromePaths = @(
        "C:\Program Files\Google\Chrome\Application\chrome.exe",
        "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        (Join-Path $env:LOCALAPPDATA "Google\Chrome\Application\chrome.exe")
    )
    foreach ($chrome in $chromePaths) {
        if (Test-Path $chrome) {
            Start-Process -FilePath $chrome -ArgumentList "--app=$Url"
            return
        }
    }

    Start-Process $Url
}

# 1. Refresh workspace data silently (non-fatal if Python is unavailable)
$syncScript = Join-Path $WebAppDir "scripts\sync_workspace_data.py"
if (Test-Path $syncScript) {
    $pyCmd = Get-Command python.exe -ErrorAction SilentlyContinue
    if ($pyCmd) {
        try {
            $pyProc = Start-Process -FilePath $pyCmd.Source `
                -ArgumentList "`"$syncScript`"" `
                -WorkingDirectory $WebAppDir `
                -WindowStyle Hidden `
                -PassThru
            $null = $pyProc.WaitForExit(8000)
        } catch {
            # Ignore sync failure and still launch the app
        }
    }
}

# 2. If the app server is already running, open the window immediately
if (Test-LocalPort -TargetPort $Port) {
    Open-AppWindow -Url $AppUrl
    exit 0
}

# 3. Locate Node.js and Vite
$nodeExe = Find-NodeExe
if (-not $nodeExe) {
    Show-ErrorDialog "Node.js could not be found on this PC.`n`nPlease install Node.js LTS from https://nodejs.org (or run: winget install OpenJS.NodeJS.LTS) and try launching Spill The Beans again."
    exit 1
}

$nodeDir = Split-Path -Parent $nodeExe
if ($env:PATH -notlike "*$nodeDir*") {
    $env:PATH = "$nodeDir;$env:PATH"
}

$viteEntry = Join-Path $WebAppDir "node_modules\vite\bin\vite.js"
if (-not (Test-Path $viteEntry)) {
    Show-ErrorDialog "App dependencies are not installed yet in:`n$WebAppDir`n`nPlease run 'npm install' inside web-app and try again."
    exit 1
}

# 4. Start Vite server silently in the background (accessible on PC + phone/tablet over Wi-Fi)
try {
    $serverProc = Start-Process -FilePath $nodeExe `
        -ArgumentList "`"$viteEntry`" --host --port $Port --strictPort" `
        -WorkingDirectory $WebAppDir `
        -WindowStyle Hidden `
        -RedirectStandardOutput $LogOut `
        -RedirectStandardError $LogErr `
        -PassThru
} catch {
    Show-ErrorDialog "Failed to start the Spill The Beans local server:`n$($_.Exception.Message)"
    exit 1
}

# 5. Wait up to 15 seconds for server to accept connections
$ready = $false
for ($i = 0; $i -lt 75; $i++) {
    if (Test-LocalPort -TargetPort $Port) {
        $ready = $true
        break
    }
    if ($serverProc.HasExited) {
        break
    }
    Start-Sleep -Milliseconds 200
}

if (-not $ready) {
    $errSnippet = ""
    if (Test-Path $LogErr) {
        $errSnippet = (Get-Content $LogErr -Raw -ErrorAction SilentlyContinue)
        if ($errSnippet.Length -gt 600) { $errSnippet = $errSnippet.Substring(0, 600) }
    }
    Show-ErrorDialog "Spill The Beans server did not start in time.`n`nLog: $LogErr`n$errSnippet"
    exit 1
}

# 6. Launch clean standalone window
Open-AppWindow -Url $AppUrl
