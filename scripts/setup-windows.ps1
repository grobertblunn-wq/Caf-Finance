<#
.SYNOPSIS
    Bare-minimum Windows bootstrap script for Caf-Finance.
    Installs Git, Node.js LTS, and Docker Desktop (via winget) if missing,
    installs npm dependencies, and runs `npm run setup` (local Postgres + .env + migrations).
#>

$ErrorActionPreference = 'Stop'

function Write-Step($msg) {
    Write-Host "`n==> $msg" -ForegroundColor Cyan
}

function Write-Ok($msg) {
    Write-Host "  [OK] $msg" -ForegroundColor Green
}

function Write-Warn($msg) {
    Write-Host "  [!] $msg" -ForegroundColor Yellow
}

function Refresh-Path {
    $machinePath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = "$machinePath;$userPath"
}

function Ensure-WingetPackage($commandName, $wingetId, $friendlyName) {
    if (Get-Command $commandName -ErrorAction SilentlyContinue) {
        Write-Ok "$friendlyName is already installed."
        return $false
    }

    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
        Write-Host "ERROR: winget is not available on this Windows machine." -ForegroundColor Red
        Write-Host "Please install 'App Installer' from the Microsoft Store, then re-run this script." -ForegroundColor Yellow
        exit 1
    }

    Write-Step "Installing $friendlyName ($wingetId)..."
    winget install --id $wingetId --exact --source winget --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) {
        Write-Host "ERROR: Failed to install $friendlyName (exit code $LASTEXITCODE)." -ForegroundColor Red
        exit $LASTEXITCODE
    }
    Refresh-Path
    Write-Ok "$friendlyName installed."
    return $true
}

Write-Host "============================================================" -ForegroundColor DarkGreen
Write-Host "  Caf-Finance - Windows Bare-Minimum Setup" -ForegroundColor White
Write-Host "============================================================" -ForegroundColor DarkGreen

# 1. Core tools
$installedGit = Ensure-WingetPackage -commandName 'git' -wingetId 'Git.Git' -friendlyName 'Git'
$installedNode = Ensure-WingetPackage -commandName 'node' -wingetId 'OpenJS.NodeJS.LTS' -friendlyName 'Node.js LTS'
$installedDocker = Ensure-WingetPackage -commandName 'docker' -wingetId 'Docker.DockerDesktop' -friendlyName 'Docker Desktop'

if ($installedDocker) {
    Write-Warn "Docker Desktop was just installed."
    Write-Warn "Please RESTART Windows once (so WSL2 / Docker engine activates), open Docker Desktop, then double-click setup-windows.bat again."
    exit 0
}

# 2. Ensure Docker Desktop is running
Write-Step "Checking Docker engine..."
$dockerReady = $false
try {
    docker info *> $null
    if ($LASTEXITCODE -eq 0) { $dockerReady = $true }
} catch {
    $dockerReady = $false
}

if (-not $dockerReady) {
    $dockerExe = "C:\Program Files\Docker\Docker\Docker Desktop.exe"
    if (Test-Path $dockerExe) {
        Write-Warn "Starting Docker Desktop (waiting up to 90 seconds)..."
        Start-Process $dockerExe
        $deadline = (Get-Date).AddSeconds(90)
        while ((Get-Date) -lt $deadline) {
            Start-Sleep -Seconds 3
            try {
                docker info *> $null
                if ($LASTEXITCODE -eq 0) {
                    $dockerReady = $true
                    break
                }
            } catch {}
        }
    }
}

if (-not $dockerReady) {
    Write-Host "ERROR: Docker Desktop is not running. Please open Docker Desktop, wait for it to say 'Engine running', and re-run setup-windows.bat." -ForegroundColor Red
    exit 1
}
Write-Ok "Docker engine is running."

# 3. Install npm packages
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

Write-Step "Installing project dependencies (npm install)..."
npm install
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: npm install failed." -ForegroundColor Red
    exit $LASTEXITCODE
}
Write-Ok "Dependencies installed."

# 4. Run app setup (.env + local Postgres container on port 5433 + migrations + seed)
Write-Step "Setting up local Postgres database, .env, and migrations (npm run setup)..."
npm run setup
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: npm run setup failed." -ForegroundColor Red
    exit $LASTEXITCODE
}

Write-Host "`n============================================================" -ForegroundColor Green
Write-Host "  ALL DONE! Your local environment is ready." -ForegroundColor Green
Write-Host "  To start the app, run:  npm run dev" -ForegroundColor White
Write-Host "  Then open:              http://localhost:5173" -ForegroundColor White
Write-Host "============================================================`n" -ForegroundColor Green
