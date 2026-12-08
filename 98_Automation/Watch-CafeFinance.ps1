<#
.SYNOPSIS
    Live background folder watcher for c:\Cafe Finance.
    Monitors the root folder and 00_Inbox_Drop_New_Statements for newly added files,
    waits briefly for downloads to finish writing, then automatically runs
    Organise-CafeFinance.ps1 -AutoRebuildDashboard.
#>
param(
    [string]$RootDir = "c:\Cafe Finance"
)

$inboxDir    = Join-Path $RootDir "00_Inbox_Drop_New_Statements"
$orgScript   = Join-Path $RootDir "98_Automation\Organise-CafeFinance.ps1"

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  Spill The Beans — Live Cafe Finance Folder Auto-Organiser " -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "Watching:"
Write-Host "  1) $RootDir"
Write-Host "  2) $inboxDir"
Write-Host "Drop any RBS bank statement, invoice, receipt, tax doc, or CSV here."
Write-Host "Press Ctrl+C to stop watching."
Write-Host ""

# Run an initial pass on startup
& $orgScript -RootDir $RootDir -AutoRebuildDashboard

$watchers = @()
foreach ($watchPath in @($RootDir, $inboxDir)) {
    if (-not (Test-Path $watchPath)) { continue }
    $fsw = New-Object System.IO.FileSystemWatcher
    $fsw.Path = $watchPath
    $fsw.IncludeSubdirectories = $false
    $fsw.NotifyFilter = [System.IO.NotifyFilters]'FileName, LastWrite'
    $fsw.EnableRaisingEvents = $true
    $watchers += $fsw
}

$script:PendingRun = $false
$script:LastEventAt = [DateTime]::MinValue

$action = {
    $name = $Event.SourceEventArgs.Name
    if ($name -match "^Spill_The_Beans_Finance_Management\.html(\.tmp)?$|\.crdownload$|\.part$|\.tmp$|^~\$|^desktop\.ini$") {
        return
    }
    $script:PendingRun = $true
    $script:LastEventAt = Get-Date
}

$subs = @()
foreach ($w in $watchers) {
    $subs += Register-ObjectEvent -InputObject $w -EventName Created -Action $action
    $subs += Register-ObjectEvent -InputObject $w -EventName Renamed -Action $action
}

try {
    while ($true) {
        Start-Sleep -Milliseconds 500
        if ($script:PendingRun -and ((Get-Date) - $script:LastEventAt).TotalSeconds -ge 2.0) {
            $script:PendingRun = $false
            Write-Host "`n[$(Get-Date -Format 'HH:mm:ss')] New file detected — running auto-organiser..." -ForegroundColor Yellow
            try {
                & $orgScript -RootDir $RootDir -AutoRebuildDashboard
            } catch {
                Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Error during organisation: $($_.Exception.Message)" -ForegroundColor Red
            }
        }
    }
} finally {
    foreach ($s in $subs) { Unregister-Event -SubscriptionId $s.Id -ErrorAction SilentlyContinue }
    foreach ($w in $watchers) { $w.Dispose() }
    Write-Host "Watcher stopped."
}
