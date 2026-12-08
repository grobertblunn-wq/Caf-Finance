<#
.SYNOPSIS
    Automatically organises c:\Cafe Finance — routes RBS bank statements by account & year,
    renames them to ISO-sortable chronological names, safely quarantines duplicates (never deletes),
    files invoices/receipts/tax/exports, and optionally rebuilds the finance dashboard.
#>
param(
    [string]$RootDir = "c:\Cafe Finance",
    [switch]$WhatIf,
    [switch]$AutoRebuildDashboard,
    [switch]$ForceRebuild
)

$ErrorActionPreference = "Stop"

$inboxDir      = Join-Path $RootDir "00_Inbox_Drop_New_Statements"
$stmtDir       = Join-Path $RootDir "01_Bank_Statements"
$invFoodDir    = Join-Path $RootDir "02_Invoices_and_Receipts\Food_and_Drink_Suppliers"
$invUtilDir    = Join-Path $RootDir "02_Invoices_and_Receipts\Utilities_and_Rent"
$invEquipDir   = Join-Path $RootDir "02_Invoices_and_Receipts\Equipment_and_Maintenance"
$invGenDir     = Join-Path $RootDir "02_Invoices_and_Receipts\General"
$taxDir        = Join-Path $RootDir "03_Tax_HMRC_and_Payroll"
$exportDir     = Join-Path $RootDir "04_Exports_and_Data"
$autoDir       = Join-Path $RootDir "98_Automation"
$quarantineDir = Join-Path $RootDir "99_Duplicates_Quarantine"
$logFile       = Join-Path $autoDir "organisation_log.txt"

# Ensure all standard directories exist
$requiredDirs = @(
    $inboxDir,
    (Join-Path $stmtDir "Business_19241641"),
    (Join-Path $stmtDir "Personal_10997085"),
    $invFoodDir, $invUtilDir, $invEquipDir, $invGenDir,
    $taxDir, $exportDir, $autoDir, $quarantineDir
)
foreach ($d in $requiredDirs) {
    if (-not (Test-Path $d)) {
        if (-not $WhatIf) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
    }
}

function Write-OrgLog {
    param([string]$Level, [string]$Message)
    $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
    $line = "[$ts] [$Level] $Message"
    Write-Output $line
    if (-not $WhatIf) {
        Add-Content -Path $logFile -Value $line -Encoding UTF8
    }
}

function Get-SafeQuarantinePath {
    param([string]$FileName)
    $candidate = Join-Path $quarantineDir $FileName
    if (-not (Test-Path $candidate)) { return $candidate }
    $base = [System.IO.Path]::GetFileNameWithoutExtension($FileName)
    $ext  = [System.IO.Path]::GetExtension($FileName)
    $stamp = (Get-Date).ToString("yyyyMMdd_HHmmss")
    $i = 1
    do {
        $candidate = Join-Path $quarantineDir ("{0}__dup_{1}_{2}{3}" -f $base, $stamp, $i, $ext)
        $i++
    } while (Test-Path $candidate)
    return $candidate
}

function Get-CollisionSafePath {
    param([string]$DestDir, [string]$FileName)
    $candidate = Join-Path $DestDir $FileName
    if (-not (Test-Path $candidate)) { return $candidate }
    $base = [System.IO.Path]::GetFileNameWithoutExtension($FileName)
    $ext  = [System.IO.Path]::GetExtension($FileName)
    $stamp = (Get-Date).ToString("yyyyMMdd_HHmmss")
    $i = 1
    do {
        $candidate = Join-Path $DestDir ("{0}_{1}_{2}{3}" -f $base, $stamp, $i, $ext)
        $i++
    } while (Test-Path $candidate)
    return $candidate
}

function Test-HashExistsInDir {
    param([string]$SourceFile, [string]$TargetDir)
    if (-not (Test-Path $TargetDir)) { return $null }
    $srcHash = (Get-FileHash -Path $SourceFile -Algorithm SHA256).Hash
    $existing = Get-ChildItem -Path $TargetDir -File -ErrorAction SilentlyContinue
    foreach ($ef in $existing) {
        if ($ef.FullName -eq $SourceFile) { continue }
        $eh = (Get-FileHash -Path $ef.FullName -Algorithm SHA256).Hash
        if ($eh -eq $srcHash) { return $ef.Name }
    }
    return $null
}

function Move-FileSafely {
    param([string]$Source, [string]$Destination, [string]$ActionTag, [string]$Detail)
    $destParent = Split-Path -Parent $Destination
    if (-not (Test-Path $destParent) -and -not $WhatIf) {
        New-Item -ItemType Directory -Path $destParent -Force | Out-Null
    }
    if ($WhatIf) {
        Write-OrgLog "WHATIF-$ActionTag" "$Detail | '$Source' -> '$Destination'"
    } else {
        Move-Item -LiteralPath $Source -Destination $Destination
        Write-OrgLog $ActionTag "$Detail | '$([System.IO.Path]::GetFileName($Source))' -> '$($Destination.Replace($RootDir + '\', ''))'"
    }
}

# Protected files that must always remain in RootDir
$protectedRootPatterns = @(
    "^Spill_The_Beans_Finance_Management\.html$",
    "^README.*\.md$",
    "\.bat$",
    "^desktop\.ini$",
    "^\.DS_Store$"
)
$tempFilePatterns = @(
    "^~\$",
    "\.crdownload$",
    "\.part$",
    "\.tmp$",
    "^desktop\.ini$"
)

# Collect candidate files from RootDir and 00_Inbox_Drop_New_Statements
$candidates = New-Object System.Collections.ArrayList
foreach ($scanDir in @($RootDir, $inboxDir)) {
    if (-not (Test-Path $scanDir)) { continue }
    $isRoot = ($scanDir -eq $RootDir)
    $items = Get-ChildItem -LiteralPath $scanDir -File -ErrorAction SilentlyContinue
    foreach ($f in $items) {
        $skip = $false
        foreach ($tp in $tempFilePatterns) {
            if ($f.Name -match $tp) { $skip = $true; break }
        }
        if ($skip) { continue }
        if ($isRoot) {
            foreach ($pp in $protectedRootPatterns) {
                if ($f.Name -match $pp) { $skip = $true; break }
            }
            if ($skip) { continue }
        }
        [void]$candidates.Add([PSCustomObject]@{
            File = $f
            FromInbox = (-not $isRoot)
            HasDupSuffix = ($f.BaseName -match "\s*\(\d+\)$")
            NameLen = $f.Name.Length
        })
    }
}

# Sort so clean original filenames (no "(1)" suffix) are processed BEFORE duplicate copies
$ordered = @($candidates | Sort-Object HasDupSuffix, NameLen, { $_.File.LastWriteTime }, { $_.File.Name })

$stats = [PSCustomObject]@{
    Scanned = $ordered.Count
    FiledStatements = 0
    FiledOther = 0
    QuarantinedDuplicates = 0
    LeftUnmatched = 0
    NewBusinessStatements = 0
}
$plannedTargets = @{}

foreach ($entry in $ordered) {
    $f = $entry.File
    if (-not (Test-Path -LiteralPath $f.FullName)) { continue }
    $name = $f.Name
    $ext  = $f.Extension.ToLowerInvariant()

    # 1. RBS Bank Statement PDF (raw download format OR already-ISO-named)
    $isRbs = $false
    $acctNo = $null
    $startIso = $null
    $endIso = $null
    $endYear = $null

    if ($name -match "^Statement--(\d{6})-(\d{8})--(\d{2}-\d{2}-\d{4})-(\d{2}-\d{2}-\d{4})(?:\s*\(\d+\))?\.pdf$") {
        $isRbs = $true
        $acctNo = $Matches[2]
        $sDt = [DateTime]::ParseExact($Matches[3], "dd-MM-yyyy", [System.Globalization.CultureInfo]::InvariantCulture)
        $eDt = [DateTime]::ParseExact($Matches[4], "dd-MM-yyyy", [System.Globalization.CultureInfo]::InvariantCulture)
        $startIso = $sDt.ToString("yyyy-MM-dd")
        $endIso   = $eDt.ToString("yyyy-MM-dd")
        $endYear  = $eDt.Year.ToString()
    } elseif ($name -match "^(\d{4}-\d{2}-\d{2})_to_(\d{4}-\d{2}-\d{2})__RBS_(\d{8})(?:\s*\(\d+\))?\.pdf$") {
        $isRbs = $true
        $startIso = $Matches[1]
        $endIso   = $Matches[2]
        $acctNo   = $Matches[3]
        $endYear  = $endIso.Substring(0, 4)
    }

    if ($isRbs) {
        $acctFolder = switch ($acctNo) {
            "19241641" { "Business_19241641" }
            "10997085" { "Personal_10997085" }
            default    { "Other_$acctNo" }
        }
        $targetDir  = Join-Path (Join-Path $stmtDir $acctFolder) $endYear
        $canonName  = "{0}_to_{1}__RBS_{2}.pdf" -f $startIso, $endIso, $acctNo
        $targetPath = Join-Path $targetDir $canonName

        if ((Test-Path -LiteralPath $targetPath) -or $plannedTargets.ContainsKey($targetPath.ToLowerInvariant())) {
            $qPath = Get-SafeQuarantinePath -FileName $name
            Move-FileSafely -Source $f.FullName -Destination $qPath -ActionTag "QUARANTINE" -Detail "Duplicate RBS period ($acctNo $startIso..$endIso already archived as $canonName)"
            $stats.QuarantinedDuplicates++
        } else {
            $plannedTargets[$targetPath.ToLowerInvariant()] = $true
            Move-FileSafely -Source $f.FullName -Destination $targetPath -ActionTag "STATEMENT" -Detail "Archived $acctFolder ($endYear)"
            $stats.FiledStatements++
            if ($acctNo -eq "19241641") { $stats.NewBusinessStatements++ }
        }
        continue
    }

    # 2. Smart routing for non-statement files
    $destDir = $null
    $routeReason = $null

    if ($ext -in @(".csv", ".xlsx", ".xls", ".tsv", ".json", ".qif", ".ofx")) {
        $destDir = $exportDir
        $routeReason = "Data / Export file ($ext)"
    } elseif ($name -match "hmrc|vat|paye|payroll|payslip|nest|pension|p45|p60|p11d|corp.?tax|self.?assess|rates") {
        $destDir = $taxDir
        $routeReason = "Tax / HMRC / Payroll document"
    } elseif ($name -match "lomond|frozen|jb.?food|aroma|coffee|fife.?cream|adamson|graham|booker|sysco|brake|costco|abpac|alliance|empire|j.?gas|co-?op|sainsbury|tesco|aldi|asda|lidl|waitrose") {
        $destDir = $invFoodDir
        $routeReason = "Food & Drink Supplier invoice/receipt"
    } elseif ($name -match "ruby|energy|elec|british.?gas|bt.?group|bt.?business|broadband|waste|recycl|rent|lease|versicolor|clean|window") {
        $destDir = $invUtilDir
        $routeReason = "Utilities & Rent invoice/receipt"
    } elseif ($name -match "nisbet|sims|glazier|plumber|joiner|fridge|drainage|repair|sign|kwik|screwfix|strathclyde") {
        $destDir = $invEquipDir
        $routeReason = "Equipment & Maintenance invoice/receipt"
    } elseif ($name -match "invoice|receipt|bill|credit.?note|quote|order") {
        $destDir = $invGenDir
        $routeReason = "General invoice/receipt"
    }

    if ($destDir) {
        $dupMatch = Test-HashExistsInDir -SourceFile $f.FullName -TargetDir $destDir
        if ($dupMatch) {
            $qPath = Get-SafeQuarantinePath -FileName $name
            Move-FileSafely -Source $f.FullName -Destination $qPath -ActionTag "QUARANTINE" -Detail "Exact SHA-256 duplicate of '$dupMatch'"
            $stats.QuarantinedDuplicates++
        } else {
            $finalPath = Get-CollisionSafePath -DestDir $destDir -FileName $name
            Move-FileSafely -Source $f.FullName -Destination $finalPath -ActionTag "FILED" -Detail $routeReason
            $stats.FiledOther++
        }
    } else {
        Write-OrgLog "UNMATCHED" "Left in place (no routing rule matched): '$name'"
        $stats.LeftUnmatched++
    }
}

Write-OrgLog "SUMMARY" ("Scanned={0} | FiledStatements={1} (NewBusiness={2}) | FiledOther={3} | QuarantinedDuplicates={4} | Unmatched={5}" -f `
    $stats.Scanned, $stats.FiledStatements, $stats.NewBusinessStatements, $stats.FiledOther, $stats.QuarantinedDuplicates, $stats.LeftUnmatched)

if (($AutoRebuildDashboard -and $stats.NewBusinessStatements -gt 0) -or $ForceRebuild) {
    $rebuildScript = Join-Path $autoDir "Rebuild-Dashboard.ps1"
    if (Test-Path $rebuildScript) {
        if ($WhatIf) {
            Write-OrgLog "WHATIF-REBUILD" "Would invoke $rebuildScript"
        } else {
            Write-OrgLog "REBUILD" "New business statement(s) detected — rebuilding dashboard and CSV exports..."
            & $rebuildScript -RootDir $RootDir
        }
    }
}
