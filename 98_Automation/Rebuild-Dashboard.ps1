<#
.SYNOPSIS
    Recursively parses all archived RBS Business Current Account (19241641) PDF statements in
    01_Bank_Statements\Business_19241641, reconciles every transaction to the penny, exports clean
    CSV files to 04_Exports_and_Data, and rebuilds Spill_The_Beans_Finance_Management.html.
#>
param(
    [string]$RootDir = "c:\Cafe Finance"
)

$ErrorActionPreference = "Stop"

$bizStmtDir    = Join-Path $RootDir "01_Bank_Statements\Business_19241641"
$persStmtDir   = Join-Path $RootDir "01_Bank_Statements\Personal_10997085"
$quarantineDir = Join-Path $RootDir "99_Duplicates_Quarantine"
$exportDir     = Join-Path $RootDir "04_Exports_and_Data"
$autoDir       = Join-Path $RootDir "98_Automation"
$templatePath  = Join-Path $autoDir "dashboard_template.html"
$htmlOutPath   = Join-Path $RootDir "Spill_The_Beans_Finance_Management.html"
$logFile       = Join-Path $autoDir "organisation_log.txt"

function Write-BuildLog {
    param([string]$Message)
    $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
    $line = "[$ts] [DASHBOARD] $Message"
    Write-Output $line
    Add-Content -Path $logFile -Value $line -Encoding UTF8
}

function Parse-RbsPdf {
    param([string]$PdfPath)
    $bytes = [System.IO.File]::ReadAllBytes($PdfPath)
    $text  = [System.Text.Encoding]::GetEncoding("ISO-8859-1").GetString($bytes)
    $streamMatches = [regex]::Matches($text, "stream\r?\n(.*?)\r?\nendstream", [System.Text.RegularExpressions.RegexOptions]::Singleline)

    $cmaps = @{}
    $pageStreams = New-Object System.Collections.ArrayList

    for ($i = 0; $i -lt $streamMatches.Count; $i++) {
        $b = [System.Text.Encoding]::GetEncoding("ISO-8859-1").GetBytes($streamMatches[$i].Groups[1].Value)
        if ($b.Length -lt 4) { continue }
        try {
            $ms = New-Object System.IO.MemoryStream(,$b)
            $ms.Position = 2
            $ds = New-Object System.IO.Compression.DeflateStream($ms, [System.IO.Compression.CompressionMode]::Decompress)
            $sr = New-Object System.IO.StreamReader($ds)
            $out = $sr.ReadToEnd()
        } catch { continue }

        if ($out -match "beginbfchar|beginbfrange") {
            if ($out -match "/CMapName\s+/([^\s+]+)") {
                $fontKey = "/" + $Matches[1].TrimStart('/')
                $map = @{}
                foreach ($bm in [regex]::Matches($out, "<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>")) {
                    $k = $bm.Groups[1].Value.ToUpper()
                    $v = $bm.Groups[2].Value
                    $sb = ""
                    for ($j = 0; $j -lt $v.Length; $j += 4) {
                        $code = [Convert]::ToInt32($v.Substring($j, [Math]::Min(4, $v.Length - $j)), 16)
                        $sb += [char]$code
                    }
                    $map[$k] = $sb
                }
                $cmaps[$fontKey] = $map
            }
        } elseif ($out -match "BT\s" -and $out -match "TJ|Tj") {
            [void]$pageStreams.Add($out)
        }
    }

    $pages = @()
    foreach ($ps in $pageStreams) {
        $items = New-Object System.Collections.ArrayList
        $curFont = "/F0"
        $cx = 0.0; $cy = 0.0; $rot = $false
        $tx = 0.0; $ty = 0.0
        $lines = $ps -split "`r?`n"
        foreach ($line in $lines) {
            if ($line -match "0 1 -1 0 ([-\d.]+) ([-\d.]+) cm") {
                $cx = [double]$Matches[1]; $cy = [double]$Matches[2]; $rot = $true
            } elseif ($line -match "1 0 0 1 ([-\d.]+) ([-\d.]+) cm") {
                $cx = [double]$Matches[1]; $cy = [double]$Matches[2]; $rot = $false
            }
            if ($line -match "\bBT\b") { $tx = 0.0; $ty = 0.0 }

            $tokenRegex = "(/[A-Za-z0-9_]+)\s+[\d.]+\s+Tf|([-\d.]+)\s+([-\d.]+)\s+Td|\[<([0-9A-Fa-f]+)>\]TJ"
            foreach ($tm in [regex]::Matches($line, $tokenRegex)) {
                if ($tm.Groups[1].Success) {
                    $curFont = $tm.Groups[1].Value
                } elseif ($tm.Groups[2].Success) {
                    $tx += [double]$tm.Groups[2].Value
                    $ty += [double]$tm.Groups[3].Value
                } elseif ($tm.Groups[4].Success) {
                    $hex = $tm.Groups[4].Value.ToUpper()
                    $map = $cmaps[$curFont]
                    $decoded = ""
                    if ($map) {
                        for ($p = 0; $p -lt $hex.Length; $p += 4) {
                            if ($p + 4 -le $hex.Length) {
                                $g = $hex.Substring($p, 4)
                                if ($map.ContainsKey($g)) { $decoded += $map[$g] } else { $decoded += "?" }
                            }
                        }
                    }
                    if ($decoded.Trim().Length -gt 0) {
                        $absX = if ($rot) { $cy + $tx } else { $cx + $tx }
                        $absY = if ($rot) { $cx - $ty } else { $cy + $ty }
                        [void]$items.Add([PSCustomObject]@{
                            X = [Math]::Round($absX, 1)
                            Y = [Math]::Round($absY, 1)
                            Text = $decoded.Trim()
                        })
                    }
                }
            }
        }
        $pageNo = 0
        $headerLine = ($items | Where-Object { $_.Y -ge 55 -and $_.Y -le 70 -and $_.X -ge 500 } | Sort-Object X | ForEach-Object { $_.Text }) -join " "
        if ($headerLine -match "^(\d+)\s+of\s+(\d+)") {
            $pageNo = [int]$Matches[1]
        }
        $pages += [PSCustomObject]@{ PageNo = $pageNo; Items = $items }
    }

    $pages = $pages | Sort-Object PageNo
    $p1 = $pages | Where-Object { $_.PageNo -eq 1 } | Select-Object -First 1
    $p1Rows = @{}
    foreach ($it in $p1.Items) {
        $yk = [Math]::Round($it.Y / 3.0) * 3
        if (-not $p1Rows.ContainsKey($yk)) { $p1Rows[$yk] = New-Object System.Collections.ArrayList }
        [void]$p1Rows[$yk].Add($it)
    }
    $summary = @{}
    foreach ($yk in ($p1Rows.Keys | Sort-Object)) {
        $rowText = (($p1Rows[$yk] | Sort-Object X | ForEach-Object { $_.Text }) -join " ")
        if ($rowText -match "Statement Date\s+(.+)$") { $summary.StatementDate = $Matches[1].Trim() }
        elseif ($rowText -match "Period Covered\s+(.+?)\s+to\s+(.+)$") { $summary.PeriodStart = $Matches[1].Trim(); $summary.PeriodEnd = $Matches[2].Trim() }
        elseif ($rowText -match "Previous Balance\s+.*?([\d,]+\.\d{2})(\s*OD)?") {
            $v = [double]($Matches[1] -replace ",","")
            if ($Matches[2]) { $v = -$v }
            $summary.PrevBalance = $v
        }
        elseif ($rowText -match "Paid In\s+.*?([\d,]+\.\d{2})") { $summary.PaidIn = [double]($Matches[1] -replace ",","") }
        elseif ($rowText -match "Withdrawn\s+.*?([\d,]+\.\d{2})") { $summary.Withdrawn = [double]($Matches[1] -replace ",","") }
        elseif ($rowText -match "New Balance\s+.*?([\d,]+\.\d{2})(\s*OD)?") {
            $v = [double]($Matches[1] -replace ",","")
            if ($Matches[2]) { $v = -$v }
            $summary.NewBalance = $v
        }
    }

    $startDt = [DateTime]::ParseExact($summary.PeriodStart, "dd MMM yyyy", [System.Globalization.CultureInfo]::InvariantCulture)
    $endDt   = [DateTime]::ParseExact($summary.PeriodEnd, "dd MMM yyyy", [System.Globalization.CultureInfo]::InvariantCulture)

    $txns = New-Object System.Collections.ArrayList
    $currentDateStr = $startDt.ToString("yyyy-MM-dd")

    foreach ($pg in $pages) {
        if ($pg.PageNo -lt 3) { continue }
        $hasHeader = @($pg.Items | Where-Object { $_.Y -ge 140 -and $_.Y -le 162 -and $_.Text -eq "Description" }).Count -gt 0
        if (-not $hasHeader) { continue }

        $footerItem = $pg.Items | Where-Object { $_.Text -match "^The Royal Bank of Scotland" } | Sort-Object Y | Select-Object -First 1
        $maxY = if ($footerItem -and $footerItem.Y -gt 480) { $footerItem.Y - 5 } else { 580 }

        $bodyItems = $pg.Items | Where-Object { $_.Y -gt 162 -and $_.Y -lt $maxY -and $_.Text -notmatch "^RETSTMT" } | Sort-Object Y, X
        $yGroups = New-Object System.Collections.ArrayList
        foreach ($it in $bodyItems) {
            if ($yGroups.Count -eq 0 -or [Math]::Abs($it.Y - $yGroups[$yGroups.Count-1].Y) -gt 4.0) {
                $arr = New-Object System.Collections.ArrayList
                [void]$arr.Add($it)
                [void]$yGroups.Add([PSCustomObject]@{ Y = $it.Y; Items = $arr })
            } else {
                [void]$yGroups[$yGroups.Count-1].Items.Add($it)
            }
        }

        $descParts = New-Object System.Collections.ArrayList
        foreach ($yg in $yGroups) {
            $rowItems = $yg.Items | Sort-Object X
            $dateToks = ($rowItems | Where-Object { $_.X -lt 120 } | ForEach-Object { $_.Text }) -join " "
            $descToks = ($rowItems | Where-Object { $_.X -ge 120 -and $_.X -lt 490 } | ForEach-Object { $_.Text }) -join " "
            $paidToks = ($rowItems | Where-Object { $_.X -ge 490 -and $_.X -lt 572 } | ForEach-Object { $_.Text }) -join " "
            $withToks = ($rowItems | Where-Object { $_.X -ge 572 -and $_.X -lt 680 } | ForEach-Object { $_.Text }) -join " "
            $balToks  = ($rowItems | Where-Object { $_.X -ge 680 } | ForEach-Object { $_.Text }) -join " "

            if ($dateToks -match "^(\d{2}\s+[A-Z]{3})(\s+(\d{4}))?$") {
                $dm = $Matches[1]
                if ($Matches[3]) {
                    $dt = [DateTime]::ParseExact("$dm $($Matches[3])", "dd MMM yyyy", [System.Globalization.CultureInfo]::InvariantCulture)
                    $currentDateStr = $dt.ToString("yyyy-MM-dd")
                } else {
                    $cand1 = [DateTime]::ParseExact("$dm $($startDt.Year)", "dd MMM yyyy", [System.Globalization.CultureInfo]::InvariantCulture)
                    $cand2 = [DateTime]::ParseExact("$dm $($endDt.Year)", "dd MMM yyyy", [System.Globalization.CultureInfo]::InvariantCulture)
                    $dt = if ($cand1 -ge $startDt.AddDays(-5) -and $cand1 -le $endDt.AddDays(5)) { $cand1 } else { $cand2 }
                    $currentDateStr = $dt.ToString("yyyy-MM-dd")
                }
            }

            if ($descToks -match "BROUGHT\s+FORWARD") {
                $descParts.Clear()
                continue
            }

            if ($descToks) { [void]$descParts.Add($descToks) }

            $hasPaid = $paidToks -match "([\d,]+\.\d{2})"
            $paidVal = if ($hasPaid) { [double]($Matches[1] -replace ",","") } else { 0.0 }
            $hasWith = $withToks -match "([\d,]+\.\d{2})"
            $withVal = if ($hasWith) { [double]($Matches[1] -replace ",","") } else { 0.0 }
            $hasBal  = $balToks -match "([\d,]+\.\d{2})(\s*OD)?"
            $balVal  = 0.0
            if ($hasBal) {
                $balVal = [double]($Matches[1] -replace ",","")
                if ($Matches[2]) { $balVal = -$balVal }
            }

            if ($hasPaid -or $hasWith) {
                $fullDesc = ($descParts -join " ") -replace "\s+", " "
                [void]$txns.Add([PSCustomObject]@{
                    date = $currentDateStr
                    description = $fullDesc.Trim()
                    paidIn = [Math]::Round($paidVal, 2)
                    withdrawn = [Math]::Round($withVal, 2)
                    balance = [Math]::Round($balVal, 2)
                    page = $pg.PageNo
                })
                $descParts.Clear()
            }
        }
    }

    return [PSCustomObject]@{
        File = [System.IO.Path]::GetFileName($PdfPath)
        StatementDate = $summary.StatementDate
        PeriodStart = $startDt.ToString("yyyy-MM-dd")
        PeriodEnd = $endDt.ToString("yyyy-MM-dd")
        PrevBalance = [Math]::Round($summary.PrevBalance, 2)
        SummaryPaidIn = [Math]::Round($summary.PaidIn, 2)
        SummaryWithdrawn = [Math]::Round($summary.Withdrawn, 2)
        NewBalance = [Math]::Round($summary.NewBalance, 2)
        Transactions = $txns
    }
}

function Classify-Txn {
    param($t)
    $d = $t.description
    $in = [double]$t.paidIn
    $out = [double]$t.withdrawn

    $flowType = if ($in -gt 0) { "Operating Income" } else { "Operating Expense" }
    $category = "Other Operating"
    $subcat = "General"
    $supplier = "Other"
    $costBehavior = "Variable"

    if ($in -gt 0) {
        $costBehavior = "Revenue"
        if ($d -match "PAYMENTSENSE|DOJO") {
            $category = "Card Takings (Dojo)"; $supplier = "Dojo / Paymentsense"; $subcat = "POS Card Sales"
        } elseif ($d -match "NATWEST TYL") {
            $category = "Card Takings (NatWest Tyl)"; $supplier = "NatWest Tyl"; $subcat = "POS Card Sales"
        } elseif ($d -match "^Credit \d{6}") {
            $category = "Cash Deposits"; $supplier = "Branch Cash Deposit"; $subcat = "Cash Sales"
        } elseif ($d -match "From A/C 10997085|BLUNN GR") {
            $flowType = "Non-Operating Inflow"; $category = "Director Transfer In"; $supplier = "G Blunn (Personal A/C)"; $subcat = "Owner Cashflow Bridge"; $costBehavior = "Non-Operating"
        } elseif ($d -match "WAGE FIX|PAY CORRECTION|PAY BACK|CALLUM MACKEY|SOPHIA POWER") {
            $flowType = "Non-Operating Inflow"; $category = "Wage Refund / Correction"; $supplier = "Staff Wage Refund"; $subcat = "Payroll Adjustment"; $costBehavior = "Non-Operating"
        } elseif ($d -match "COMPENSATION") {
            $flowType = "Non-Operating Inflow"; $category = "Bank Compensation"; $supplier = "Royal Bank of Scotland"; $subcat = "Other Credit"; $costBehavior = "Non-Operating"
        } else {
            $category = "Other Income"; $supplier = $d; $subcat = "Misc Credit"
        }
    } else {
        if ($d -match "To A/C 10997085|BLUNN GR") {
            $flowType = "Non-Operating Outflow"; $category = "Director Drawings"; $supplier = "G Blunn (Personal A/C)"; $subcat = "Owner Drawings / Repayment"; $costBehavior = "Non-Operating"
        } elseif ($d -match "To A/C 19241668") {
            $flowType = "Non-Operating Outflow"; $category = "Internal Reserve Transfer"; $supplier = "STB Reserve A/C (19241668)"; $subcat = "Internal Transfer"; $costBehavior = "Non-Operating"
        } elseif ($d -match "VERSICOLOR LAWYER") {
            $category = "Rent & Property"; $supplier = "Versicolor Lawyer (110 Battlefield)"; $subcat = "Quarterly Lease Rent"; $costBehavior = "Fixed"
        } elseif ($d -match "CALLUM Amazon" -and $out -lt 100) {
            $category = "Admin & Supplies"; $supplier = "Amazon UK (via Staff)"; $subcat = "Staff Reimbursement"; $costBehavior = "Variable"
        } elseif ($d -match "WAGES|Wages|RUFUS DINNER|CALLUM Amazon") {
            $category = "Payroll & Wages"; $subcat = "Staff Wages"; $costBehavior = "Semi-Fixed"
            $staffRaw = ($d -replace "^OnLine Transaction\s+", "" -replace "\s+(VIA|WAGES|Wages|DINNER|Amazon|BATTLEFIELD|Battlefield).*", "").Trim()
            if ($staffRaw -ceq "ANA" -or $staffRaw -ceq "ana") { $supplier = "Staff: Ana" }
            elseif ($staffRaw -ceq "ANNA" -or $staffRaw -ceq "anna") { $supplier = "Staff: Anna" }
            else {
                $ti = (Get-Culture).TextInfo
                $supplier = "Staff: " + $ti.ToTitleCase($staffRaw.ToLower())
            }
        } elseif ($d -match "NEST IT") {
            $category = "Payroll & Wages"; $supplier = "NEST Pensions"; $subcat = "Workplace Pensions"; $costBehavior = "Semi-Fixed"
        } elseif ($d -match "HIGH SPEED TRAINING") {
            $category = "Payroll & Wages"; $supplier = "High Speed Training"; $subcat = "Staff Training / Hygiene"; $costBehavior = "Variable"
        } elseif ($d -match "LOMOND FINE FOODS") {
            $category = "Food & Drink COGS"; $supplier = "Lomond Fine Foods"; $subcat = "Food & Bakery Wholesale"; $costBehavior = "Variable"
        } elseif ($d -match "J B FROZEN FOODS|JB FOODS|JB NOV020") {
            $category = "Food & Drink COGS"; $supplier = "JB Frozen Foods"; $subcat = "Frozen & Chilled Food"; $costBehavior = "Variable"
        } elseif ($d -match "ITALIANAROMACOFFEE|ITALIAN AROMA") {
            $category = "Food & Drink COGS"; $supplier = "Italian Aroma Coffee"; $subcat = "Coffee & Tea"; $costBehavior = "Variable"
        } elseif ($d -match "FIFE CREAMERY") {
            $category = "Food & Drink COGS"; $supplier = "Fife Creamery Ltd"; $subcat = "Chilled & Deli Wholesale"; $costBehavior = "Variable"
        } elseif ($d -match "ADAMSONS DRINKS") {
            $category = "Food & Drink COGS"; $supplier = "Adamsons Drinks Ltd"; $subcat = "Soft Drinks & Beverages"; $costBehavior = "Variable"
        } elseif ($d -match "GRAHAMS THE FAMILY") {
            $category = "Food & Drink COGS"; $supplier = "Graham's The Family Dairy"; $subcat = "Milk & Dairy"; $costBehavior = "Variable"
        } elseif ($d -match "BOOKER LTD") {
            $category = "Food & Drink COGS"; $supplier = "Booker Wholesale"; $subcat = "Cash & Carry Wholesale"; $costBehavior = "Variable"
        } elseif ($d -match "SYSCO GB") {
            $category = "Food & Drink COGS"; $supplier = "Sysco GB (Brakes)"; $subcat = "Foodservice Wholesale"; $costBehavior = "Variable"
        } elseif ($d -match "COSTCO") {
            $category = "Food & Drink COGS"; $supplier = "Costco Wholesale"; $subcat = "Bulk Wholesale"; $costBehavior = "Variable"
        } elseif ($d -match "J GAS LTD") {
            $category = "Food & Drink COGS"; $supplier = "J Gas Ltd"; $subcat = "Beverage Gas / Cylinders"; $costBehavior = "Variable"
        } elseif ($d -match "CO-OP GROUP|CO-OPERATIVE FOOD") {
            $category = "Food & Drink COGS"; $supplier = "Co-op Battlefield"; $subcat = "Supermarket Top-Ups"; $costBehavior = "Variable"
        } elseif ($d -match "SAINSBURYS") {
            $category = "Food & Drink COGS"; $supplier = "Sainsbury's"; $subcat = "Supermarket Top-Ups"; $costBehavior = "Variable"
        } elseif ($d -match "ALDI|ASDA|TESCO|LIDL|WAITROSE|SPAR|B&M|LONDIS|HOME BARGAINS|HARDY|SALMA") {
            $category = "Food & Drink COGS"; $subcat = "Supermarket Top-Ups"; $costBehavior = "Variable"
            if ($d -match "B&M") { $supplier = "B&M Stores" }
            elseif ($d -match "TESCO") { $supplier = "Tesco" }
            elseif ($d -match "WAITROSE") { $supplier = "Waitrose" }
            elseif ($d -match "ALDI") { $supplier = "Aldi" }
            elseif ($d -match "ASDA") { $supplier = "Asda" }
            elseif ($d -match "HARDY") { $supplier = "Hardy's Stores" }
            elseif ($d -match "LIDL") { $supplier = "Lidl" }
            elseif ($d -match "HOME BARGAINS") { $supplier = "Home Bargains" }
            elseif ($d -match "SPAR") { $supplier = "Spar" }
            elseif ($d -match "LONDIS") { $supplier = "Londis" }
            else { $supplier = "Salma & Sons" }
        } elseif ($d -match "ABPACLTD|Abpac") {
            $category = "Packaging & Disposables"; $supplier = "ABPAC Ltd"; $subcat = "Cups, Bags & Packaging"; $costBehavior = "Variable"
        } elseif ($d -match "ALLIANCE IGL|ALLIANCE DISPOSABLES|Alliance IGL") {
            $category = "Packaging & Disposables"; $supplier = "Alliance Disposables"; $subcat = "Catering Disposables"; $costBehavior = "Variable"
        } elseif ($d -match "EMPIRE SUPPLIES") {
            $category = "Packaging & Disposables"; $supplier = "Empire Supplies Ltd"; $subcat = "Consumables"; $costBehavior = "Variable"
        } elseif ($d -match "RUBY ELEC|RUBY ENERGY") {
            $category = "Utilities & Waste"; $supplier = "Ruby Energy"; $subcat = "Electricity"; $costBehavior = "Semi-Fixed"
        } elseif ($d -match "BRITISHGAS") {
            $category = "Utilities & Waste"; $supplier = "British Gas"; $subcat = "Gas / Energy"; $costBehavior = "Semi-Fixed"
        } elseif ($d -match "CHANGE WASTE REC") {
            $category = "Utilities & Waste"; $supplier = "Change Waste Recycling"; $subcat = "Commercial Waste"; $costBehavior = "Fixed"
        } elseif ($d -match "BT GROUP|BT BUSINESS") {
            $category = "Utilities & Waste"; $supplier = "BT Business"; $subcat = "Broadband & Phone"; $costBehavior = "Fixed"
        } elseif ($d -match "SWCLEANING|WINDOWS SPILL") {
            $category = "Utilities & Waste"; $supplier = "SW Cleaning"; $subcat = "Window Cleaning"; $costBehavior = "Fixed"
        } elseif ($d -match "HMRC") {
            $category = "Taxes & HMRC"; $supplier = "HMRC"; $subcat = "PAYE / VAT / Tax"; $costBehavior = "Semi-Fixed"
        } elseif ($d -match "DEBT & REVENUE SERVICE") {
            $category = "Taxes & HMRC"; $supplier = "Debt & Revenue Service"; $subcat = "Tax / Rates Arrears"; $costBehavior = "Fixed"
        } elseif ($d -match "FLINT BISHOP") {
            $category = "Professional & Legal"; $supplier = "Flint Bishop Solicitors"; $subcat = "Legal / Debt Recovery"; $costBehavior = "Fixed"
        } elseif ($d -match "DOJOUK") {
            $category = "Card & Bank Fees"; $supplier = "Dojo UK"; $subcat = "Card Processing & Terminal Fees"; $costBehavior = "Variable"
        } elseif ($d -match "NATWEST ACQUIRING") {
            $category = "Card & Bank Fees"; $supplier = "NatWest Acquiring"; $subcat = "Legacy Card Processing Fees"; $costBehavior = "Variable"
        } elseif ($d -match "UNPAID ITEM FEE") {
            $category = "Card & Bank Fees"; $supplier = "Royal Bank of Scotland"; $subcat = "Bank Penalty Fees"; $costBehavior = "Fixed"
        } elseif ($d -match "SIMS AUTOMATICS") {
            $category = "Equipment & Maintenance"; $supplier = "Sims Automatics Ltd"; $subcat = "Coffee Machine / Equipment Lease"; $costBehavior = "Fixed"
        } elseif ($d -match "NISBETS") {
            $category = "Equipment & Maintenance"; $supplier = "Nisbets UK"; $subcat = "Catering Equipment"; $costBehavior = "Variable"
        } elseif ($d -match "STR ATHCLYDE") {
            $category = "Equipment & Maintenance"; $supplier = "Strathclyde Group"; $subcat = "Fit-Out / Equipment"; $costBehavior = "Variable"
        } elseif ($d -match "Optic Glaziers") {
            $category = "Equipment & Maintenance"; $supplier = "Optic Glaziers"; $subcat = "Glazing & Shopfront Repair"; $costBehavior = "Variable"
        } elseif ($d -match "NETWORK SIGNS|glasgow signs") {
            $category = "Equipment & Maintenance"; $supplier = if ($d -match "NETWORK") { "Network Signs" } else { "Glasgow Signs" }; $subcat = "Signage"; $costBehavior = "Variable"
        } elseif ($d -match "KWIK CALL|PLUMBER|Plumbe|FRIDGES|JOINER|Drainage|SCREWFIX|Irepair") {
            $category = "Equipment & Maintenance"; $subcat = "Repairs & Trades"; $costBehavior = "Variable"
            if ($d -match "KWIK CALL") { $supplier = "Kwik Call Glasgow" }
            elseif ($d -match "PLUMBER|Plumbe") { $supplier = "Glasgow Plumber" }
            elseif ($d -match "FRIDGES") { $supplier = "Fridge Repairs" }
            elseif ($d -match "JOINER") { $supplier = "Joiner" }
            elseif ($d -match "Drainage") { $supplier = "Drainage Services" }
            elseif ($d -match "SCREWFIX") { $supplier = "Screwfix" }
            else { $supplier = "iRepair Southside" }
        } elseif ($d -match "WALLACEWHITE") {
            $category = "Professional & Legal"; $supplier = "Wallace White"; $subcat = "Accountancy / Advisory"; $costBehavior = "Fixed"
        } elseif ($d -match "LAWDEPOT") {
            $category = "Professional & Legal"; $supplier = "LawDepot.com"; $subcat = "Legal Templates Subscription"; $costBehavior = "Fixed"
        } elseif ($d -match "CAPITAL ON TAP") {
            $category = "Business Credit Card"; $supplier = "Capital on Tap"; $subcat = "Card Repayments"; $costBehavior = "Variable"
        } elseif ($d -match "AMAZON|AMZNMKTPLAC") {
            $category = "Admin & Supplies"; $supplier = "Amazon UK"; $subcat = "General Supplies & Misc"; $costBehavior = "Variable"
        } elseif ($d -match "PRINTER SPILL|Printer SPILL|BROTHER INT") {
            $category = "Admin & Supplies"; $supplier = if ($d -match "BROTHER") { "Brother Europe" } else { "Printer (Spill The Beans)" }; $subcat = "Printing & Menus"; $costBehavior = "Variable"
        } elseif ($d -match "Excel Spill The Beans") {
            $category = "Admin & Supplies"; $supplier = "Excel (Spill The Beans)"; $subcat = "Business Services"; $costBehavior = "Variable"
        } elseif ($d -match "GIOVANNA GRAEME|giovanna Graeme|AVRIL MCGINLAY|TAM GRAEME|SAMMSON|ELEANOR STEWART|mum speans") {
            $category = "Contractors & Misc Transfers"; $subcat = "Regular / Ad-hoc Person Transfers"; $costBehavior = "Semi-Fixed"
            if ($d -match "GIOVANNA|giovanna") { $supplier = "Giovanna (STB)" }
            elseif ($d -match "AVRIL") { $supplier = "Avril McGinlay" }
            elseif ($d -match "TAM") { $supplier = "Tam (STB)" }
            elseif ($d -match "SAMMSON") { $supplier = "Sammson (STB)" }
            elseif ($d -match "ELEANOR") { $supplier = "Eleanor Stewart" }
            else { $supplier = "Mum Speans" }
        } elseif ($d -match "YOTEL|BUTCHERS SHOP|MCDONALDS|HOWLIN WOLF|NUMBER 10 HOTEL|BLACKFRIARS|TERRATREMO|FUDGE SHOP") {
            $category = "Hospitality & Misc Card"; $subcat = "Dining / Staff / Travel"; $costBehavior = "Variable"
            if ($d -match "YOTEL") { $supplier = "Yotel Glasgow" }
            elseif ($d -match "BUTCHERS SHOP") { $supplier = "The Butchers Shop Bar" }
            elseif ($d -match "MCDONALDS") { $supplier = "McDonald's" }
            elseif ($d -match "HOWLIN WOLF") { $supplier = "Howlin Wolf" }
            elseif ($d -match "NUMBER 10") { $supplier = "Number 10 Hotel" }
            elseif ($d -match "BLACKFRIARS") { $supplier = "Blackfriars" }
            elseif ($d -match "TERRATREMO") { $supplier = "Terratremo (ES)" }
            else { $supplier = "The Old Fudge Shop" }
        } else {
            $category = "Admin & Supplies"; $subcat = "Retail / Petty Cash"; $costBehavior = "Variable"
            if ($d -match "Cash Withdrawal") { $supplier = "ATM Cash Withdrawal" }
            elseif ($d -match "ARGOS") { $supplier = "Argos" }
            elseif ($d -match "ROUKEN GLEN") { $supplier = "Rouken Glen Garden Centre" }
            elseif ($d -match "OXFAM") { $supplier = "Oxfam" }
            elseif ($d -match "EBAY") { $supplier = "eBay UK" }
            elseif ($d -match "PRIME VIDEO") { $supplier = "Amazon Prime Video" }
            else { $supplier = $d }
        }
    }

    return [PSCustomObject]@{
        id = $t.id
        date = $t.date
        month = $t.date.Substring(0, 7)
        stmt = $t.stmt
        description = $t.description
        paidIn = [Math]::Round($in, 2)
        withdrawn = [Math]::Round($out, 2)
        balance = [Math]::Round([double]$t.balance, 2)
        flowType = $flowType
        category = $category
        subcat = $subcat
        supplier = $supplier
        costBehavior = $costBehavior
    }
}

$pdfFiles = @(Get-ChildItem -Path $bizStmtDir -Filter "*.pdf" -Recurse | Sort-Object Name)
if ($pdfFiles.Count -eq 0) {
    throw "No business statement PDFs found in $bizStmtDir"
}

$byPeriod = @{}
foreach ($pf in $pdfFiles) {
    $res = Parse-RbsPdf -PdfPath $pf.FullName
    $key = "$($res.PeriodStart)_$($res.PeriodEnd)"
    if (-not $byPeriod.ContainsKey($key)) {
        $byPeriod[$key] = $res
    }
}

$statements = @($byPeriod.Values | Sort-Object PeriodStart)
$allTxns = New-Object System.Collections.ArrayList
$totalErrors = 0
$prevEndBal = $null

foreach ($st in $statements) {
    $sumIn = [Math]::Round(($st.Transactions | Measure-Object -Property paidIn -Sum).Sum, 2)
    $sumOut = [Math]::Round(($st.Transactions | Measure-Object -Property withdrawn -Sum).Sum, 2)
    $calcNew = [Math]::Round($st.PrevBalance + $sumIn - $sumOut, 2)
    $runBal = $st.PrevBalance
    $rowErrs = 0
    foreach ($t in $st.Transactions) {
        $runBal = [Math]::Round($runBal + $t.paidIn - $t.withdrawn, 2)
        if ([Math]::Abs($runBal - $t.balance) -gt 0.005) { $rowErrs++; $runBal = $t.balance }
        [void]$allTxns.Add([PSCustomObject]@{
            id = $allTxns.Count + 1
            stmt = "$($st.PeriodStart) to $($st.PeriodEnd)"
            date = $t.date
            description = $t.description
            paidIn = $t.paidIn
            withdrawn = $t.withdrawn
            balance = $t.balance
        })
    }
    if ([Math]::Abs($sumIn - $st.SummaryPaidIn) -gt 0.005 -or [Math]::Abs($sumOut - $st.SummaryWithdrawn) -gt 0.005 -or [Math]::Abs($calcNew - $st.NewBalance) -gt 0.005 -or $rowErrs -gt 0) {
        $totalErrors++
    }
    $prevEndBal = $st.NewBalance
}

$classified = @($allTxns | ForEach-Object { Classify-Txn $_ })

# Build dynamic excluded files list from Personal folder + Quarantine folder
$excludedList = New-Object System.Collections.ArrayList
if (Test-Path $persStmtDir) {
    foreach ($pf in @(Get-ChildItem -Path $persStmtDir -Filter "*.pdf" -Recurse | Sort-Object Name)) {
        [void]$excludedList.Add([PSCustomObject]@{
            file = $pf.Name
            account = "Personal Account (Excluded)"
            reason = "Personal account archived separately outside business statements"
        })
    }
}
if (Test-Path $quarantineDir) {
    foreach ($qf in @(Get-ChildItem -Path $quarantineDir -File | Sort-Object Name)) {
        $acctLabel = if ($qf.Name -match "10997085") { "Personal Account (Excluded)" } elseif ($qf.Name -match "19241641") { "Business Current Account" } else { "Other / Duplicate" }
        [void]$excludedList.Add([PSCustomObject]@{
            file = $qf.Name
            account = $acctLabel
            reason = "Duplicate safely quarantined in 99_Duplicates_Quarantine"
        })
    }
}

$stmtSummaryObjs = @($statements | ForEach-Object {
    [PSCustomObject]@{
        file = $_.File
        statementDate = $_.StatementDate
        periodStart = $_.PeriodStart
        periodEnd = $_.PeriodEnd
        prevBalance = $_.PrevBalance
        paidIn = $_.SummaryPaidIn
        withdrawn = $_.SummaryWithdrawn
        newBalance = $_.NewBalance
        txnCount = $_.Transactions.Count
    }
})

# ===================== PAYROLL EXCEL WORKBOOKS PARSER (2025-2026, 2026-2027, ...) =====================
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Normalize-StaffName {
    param([string]$Raw)
    if (-not $Raw) { return "" }
    $s = ($Raw -replace "\s+", " ").Trim()
    if ($s -eq "0") { return "" }
    if ($s -ieq "Joseph Deasy") { return "Jo Deasy" }
    return $s
}

function ConvertFrom-ExcelSerial {
    param($Serial)
    if (-not $Serial) { return $null }
    try {
        $d = [double]$Serial
        if ($d -lt 30000 -or $d -gt 60000) { return $null }
        return ([DateTime]"1899-12-30").AddDays($d).ToString("yyyy-MM-dd")
    } catch { return $null }
}

function Get-XlsxCellMap {
    param([string]$Path, [string[]]$SheetNames)
    $zip = [System.IO.Compression.ZipFile]::OpenRead($Path)
    try {
        $ss = New-Object System.Collections.Generic.List[string]
        $ssEntry = $zip.GetEntry("xl/sharedStrings.xml")
        if ($ssEntry) {
            $sr = New-Object System.IO.StreamReader($ssEntry.Open())
            [xml]$ssXml = $sr.ReadToEnd()
            $sr.Close()
            foreach ($si in $ssXml.sst.si) {
                if ($null -ne $si.t) {
                    if ($si.t -is [string]) { $ss.Add($si.t) } else { $ss.Add([string]$si.t.'#text') }
                } elseif ($null -ne $si.r) {
                    $sb = ""
                    foreach ($rPart in $si.r) {
                        if ($rPart.t -is [string]) { $sb += $rPart.t } else { $sb += [string]$rPart.t.'#text' }
                    }
                    $ss.Add($sb)
                } else {
                    $ss.Add("")
                }
            }
        }
        $wbEntry = $zip.GetEntry("xl/workbook.xml")
        $sr = New-Object System.IO.StreamReader($wbEntry.Open()); [xml]$wbXml = $sr.ReadToEnd(); $sr.Close()
        $relsEntry = $zip.GetEntry("xl/_rels/workbook.xml.rels")
        $sr = New-Object System.IO.StreamReader($relsEntry.Open()); [xml]$relsXml = $sr.ReadToEnd(); $sr.Close()
        $relMap = @{}
        foreach ($rel in $relsXml.Relationships.Relationship) { $relMap[$rel.Id] = $rel.Target }

        $result = @{}
        foreach ($sh in $wbXml.workbook.sheets.sheet) {
            $sName = $sh.name.Trim()
            if ($SheetNames -and ($SheetNames -notcontains $sName)) { continue }
            $rid = $sh.GetAttribute("id", "http://schemas.openxmlformats.org/officeDocument/2006/relationships")
            $target = "xl/" + ($relMap[$rid] -replace "^/?xl/", "" -replace "^/", "")
            $shEntry = $zip.GetEntry($target)
            if (-not $shEntry) { continue }
            $sr = New-Object System.IO.StreamReader($shEntry.Open()); [xml]$shXml = $sr.ReadToEnd(); $sr.Close()
            $cells = @{}
            foreach ($row in $shXml.worksheet.sheetData.row) {
                foreach ($c in $row.c) {
                    $val = $c.v
                    if ($c.t -eq "s" -and $null -ne $val) { $val = $ss[[int]$val] }
                    elseif ($c.t -eq "inlineStr") { $val = $c.is.t }
                    if ($null -ne $val -and "$val" -ne "") { $cells[$c.r] = $val }
                }
            }
            $result[$sName] = $cells
        }
        return $result
    } finally {
        $zip.Dispose()
    }
}

function Parse-PayrollWorkbook {
    param([System.IO.FileInfo]$FileObj, [string]$TaxYear)
    $sheets = Get-XlsxCellMap -Path $FileObj.FullName -SheetNames @("Wages Input", "Wages Table")
    $wi = $sheets["Wages Input"]
    if (-not $wi) { return $null }

    $wkStart = 0; $wkEnd = 0
    if ($FileObj.Name -match "weeks?\s*(\d+)\s*-\s*(\d+)") {
        $wkStart = [int]$Matches[1]
        $wkEnd   = [int]$Matches[2]
    }
    $tyShort = if ($TaxYear -match "(\d{2})\d{2}-(\d{2})(\d{2})") { "$($TaxYear.Substring(2,2))-$($TaxYear.Substring(7,2))" } else { $TaxYear }
    $rawPayDate = ConvertFrom-ExcelSerial $wi["M1"]
    $wk1End     = ConvertFrom-ExcelSerial $wi["C5"]
    $wk2End     = ConvertFrom-ExcelSerial $wi["C33"]

    # Helper to safely get double
    $num = { param($map, $key) if ($map.ContainsKey($key)) { try { [double]$map[$key] } catch { 0.0 } } else { 0.0 } }

    # Fixed slot layout in "2 Week Totals" section (verified across all workbooks)
    $slots = @(
        @{ slot=1;  r=63; srvR=$null; holR=64;  totR=63;  w1R=8;  w1S=$null; w2R=36; w2S=$null },
        @{ slot=2;  r=65; srvR=66;    holR=67;  totR=68;  w1R=9;  w1S=10;    w2R=37; w2S=38 },
        @{ slot=3;  r=69; srvR=70;    holR=71;  totR=72;  w1R=11; w1S=12;    w2R=39; w2S=40 },
        @{ slot=4;  r=73; srvR=74;    holR=75;  totR=76;  w1R=13; w1S=14;    w2R=41; w2S=42 },
        @{ slot=5;  r=77; srvR=78;    holR=79;  totR=80;  w1R=15; w1S=16;    w2R=43; w2S=44 },
        @{ slot=6;  r=81; srvR=82;    holR=83;  totR=84;  w1R=17; w1S=18;    w2R=45; w2S=46 },
        @{ slot=7;  r=85; srvR=$null; holR=86;  totR=87;  w1R=19; w1S=$null; w2R=47; w2S=$null },
        @{ slot=8;  r=88; srvR=$null; holR=89;  totR=90;  w1R=20; w1S=$null; w2R=48; w2S=$null },
        @{ slot=9;  r=91; srvR=$null; holR=92;  totR=93;  w1R=21; w1S=$null; w2R=49; w2S=$null },
        @{ slot=10; r=94; srvR=$null; holR=95;  totR=96;  w1R=22; w1S=$null; w2R=50; w2S=$null },
        @{ slot=11; r=97; srvR=$null; holR=98;  totR=99;  w1R=23; w1S=$null; w2R=51; w2S=$null },
        @{ slot=12; r=100;srvR=$null; holR=101; totR=102; w1R=24; w1S=$null; w2R=52; w2S=$null },
        @{ slot=13; r=103;srvR=$null; holR=104; totR=105; w1R=25; w1S=$null; w2R=53; w2S=$null },
        @{ slot=14; r=106;srvR=$null; holR=107; totR=108; w1R=26; w1S=$null; w2R=54; w2S=$null },
        @{ slot=15; r=109;srvR=$null; holR=110; totR=111; w1R=27; w1S=$null; w2R=55; w2S=$null },
        @{ slot=16; r=112;srvR=$null; holR=113; totR=114; w1R=28; w1S=$null; w2R=56; w2S=$null },
        @{ slot=17; r=115;srvR=$null; holR=116; totR=117; w1R=29; w1S=$null; w2R=57; w2S=$null }
    )
    $dayCols = @('D','E','F','G','H','I','J')
    $dowTotals = @(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)

    $emps = New-Object System.Collections.ArrayList
    $runSupHrs = 0.0; $runSrvHrs = 0.0; $runClnHrs = 0.0; $runHolHrs = 0.0; $runHolPay = 0.0
    $fpParts = New-Object System.Collections.ArrayList

    foreach ($sl in $slots) {
        $rawName = if ($wi.ContainsKey("B$($sl.r)")) { [string]$wi["B$($sl.r)"] } else { "" }
        $name = Normalize-StaffName $rawName
        if (-not $name) { continue }

        $pos1 = if ($wi.ContainsKey("C$($sl.r)")) { ([string]$wi["C$($sl.r)"]).Trim() } else { "Server" }
        $hrs1 = & $num $wi "K$($sl.r)"
        $rate1 = & $num $wi "L$($sl.r)"
        $hrs2 = if ($sl.srvR) { & $num $wi "K$($sl.srvR)" } else { 0.0 }
        $rate2 = if ($sl.srvR) { & $num $wi "L$($sl.srvR)" } else { 0.0 }
        $holHrs = & $num $wi "K$($sl.holR)"
        $holPay = & $num $wi "M$($sl.holR)"

        $supHrs = 0.0; $srvHrs = 0.0; $clnHrs = 0.0
        $isCleaner = ($pos1 -match "Clean") -or ($name -match "^Emily(\b|$)")
        if ($isCleaner) {
            $clnHrs = $hrs1 + $hrs2
        } elseif ($pos1 -match "Supervisor|Manager|Team Leader") {
            $supHrs = $hrs1; $srvHrs = $hrs2
        } else {
            $srvHrs = $hrs1 + $hrs2
        }
        $regHrs = $supHrs + $srvHrs + $clnHrs
        $effRate = if ($supHrs -gt 0 -and $rate1 -gt 0) { $rate1 } elseif ($hrs2 -gt 0 -and $rate2 -gt 0) { $rate2 } elseif ($rate1 -gt 0) { $rate1 } else { & $num $wi "L$($sl.holR)" }

        $gross  = & $num $wi "M$($sl.totR)"
        $empNi  = & $num $wi "N$($sl.totR)"
        $tax    = & $num $wi "O$($sl.totR)"
        $net    = & $num $wi "P$($sl.totR)"
        $empPen = & $num $wi "Q$($sl.totR)"
        $erPen  = & $num $wi "R$($sl.totR)"
        $erNi   = & $num $wi "S$($sl.totR)"

        if ([Math]::Abs($regHrs) -lt 0.001 -and [Math]::Abs($holHrs) -lt 0.001 -and [Math]::Abs($gross) -lt 0.01) { continue }

        # Positive daily shift hours (Mon..Sun) across Week 1 & Week 2 for shift-pattern visual
        $empDow = @(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
        $srcRows = @($sl.w1R, $sl.w2R)
        if ($sl.w1S) { $srcRows += $sl.w1S }
        if ($sl.w2S) { $srcRows += $sl.w2S }
        for ($di = 0; $di -lt 7; $di++) {
            $col = $dayCols[$di]
            foreach ($srRow in $srcRows) {
                $dv = & $num $wi "$col$srRow"
                if ($dv -gt 0) {
                    $empDow[$di] += $dv
                    $dowTotals[$di] += $dv
                }
            }
        }

        $roleLabel = if ($isCleaner) { "Cleaner" } elseif ($supHrs -gt 0 -and $srvHrs -gt 0) { "Supervisor / Server" } elseif ($supHrs -gt 0) { "Supervisor" } else { "Server" }
        $totalCost = [Math]::Round($gross + $erNi + $erPen, 2)

        $runSupHrs += $supHrs; $runSrvHrs += $srvHrs; $runClnHrs += $clnHrs; $runHolHrs += $holHrs; $runHolPay += $holPay
        [void]$fpParts.Add(("{0}:{1:F2}:{2:F2}" -f $name, $regHrs, $holHrs))

        [void]$emps.Add([PSCustomObject]@{
            name      = $name
            role      = $roleLabel
            supHrs    = [Math]::Round($supHrs, 2)
            srvHrs    = [Math]::Round($srvHrs, 2)
            clnHrs    = [Math]::Round($clnHrs, 2)
            regHrs    = [Math]::Round($regHrs, 2)
            holHrs    = [Math]::Round($holHrs, 2)
            holPay    = [Math]::Round($holPay, 2)
            rate      = [Math]::Round($effRate, 2)
            gross     = [Math]::Round($gross, 2)
            empNi     = [Math]::Round($empNi, 2)
            tax       = [Math]::Round($tax, 2)
            net       = [Math]::Round($net, 2)
            empPen    = [Math]::Round($empPen, 2)
            erPen     = [Math]::Round($erPen, 2)
            erNi      = [Math]::Round($erNi, 2)
            totalCost = $totalCost
        })
    }

    $rGross  = [Math]::Round((& $num $wi "M119"), 2)
    $rEmpNi  = [Math]::Round((& $num $wi "N119"), 2)
    $rTax    = [Math]::Round((& $num $wi "O119"), 2)
    $rNet    = [Math]::Round((& $num $wi "P119"), 2)
    $rEmpPen = [Math]::Round((& $num $wi "Q119"), 2)
    $rErPen  = [Math]::Round((& $num $wi "R119"), 2)
    $rErNi   = [Math]::Round((& $num $wi "S119"), 2)
    $hmrcDue = [Math]::Round($rTax + $rEmpNi + $rErNi, 2)
    $totCost = [Math]::Round($rGross + $rErNi + $rErPen, 2)
    $fp      = (($fpParts | Sort-Object) -join "|")

    return [PSCustomObject]@{
        id           = "{0}_W{1:D2}-{2:D2}" -f $TaxYear, $wkStart, $wkEnd
        taxYear      = $TaxYear
        weekStart    = $wkStart
        weekEnd      = $wkEnd
        label        = "{0} W{1:D2}-{2:D2}" -f $tyShort, $wkStart, $wkEnd
        file         = $FileObj.Name
        lastWrite    = $FileObj.LastWriteTime.ToString("yyyy-MM-dd")
        payDate      = $rawPayDate
        rawPayDate   = $rawPayDate
        dateStale    = $false
        wk1End       = $wk1End
        wk2End       = $wk2End
        month        = if ($rawPayDate) { $rawPayDate.Substring(0, 7) } else { "" }
        status       = "VERIFIED"
        statusNote   = ""
        fingerprint  = $fp
        staffCount   = $emps.Count
        regHrs       = [Math]::Round($runSupHrs + $runSrvHrs + $runClnHrs, 2)
        supHrs       = [Math]::Round($runSupHrs, 2)
        srvHrs       = [Math]::Round($runSrvHrs, 2)
        clnHrs       = [Math]::Round($runClnHrs, 2)
        holHrs       = [Math]::Round($runHolHrs, 2)
        holPay       = [Math]::Round($runHolPay, 2)
        gross        = $rGross
        empNi        = $rEmpNi
        tax          = $rTax
        net          = $rNet
        empPen       = $rEmpPen
        erPen        = $rErPen
        erNi         = $rErNi
        hmrcDue      = $hmrcDue
        totalCost    = $totCost
        dow          = @($dowTotals | ForEach-Object { [Math]::Round($_, 2) })
        bankMatchDate = $null
        bankMatchAmt  = $null
        bankMatchDiff = $null
        employees    = @($emps)
        wagesTable   = $sheets["Wages Table"]
    }
}

# Scan all YYYY-YYYY payroll folders (e.g., 2025-2026, 2026-2027, ...)
$payrollRunsRaw = New-Object System.Collections.ArrayList
$tyDirs = @(Get-ChildItem -Path $RootDir -Directory | Where-Object { $_.Name -match "^\d{4}-\d{4}$" } | Sort-Object Name)
foreach ($td in $tyDirs) {
    $xlsxFiles = @(Get-ChildItem -Path $td.FullName -Filter "*.xlsx" | Where-Object { $_.Name -notmatch "^~\$" } | Sort-Object {
        if ($_.Name -match "weeks?\s*(\d+)") { [int]$Matches[1] } else { 999 }
    })
    foreach ($xf in $xlsxFiles) {
        $parsed = Parse-PayrollWorkbook -FileObj $xf -TaxYear $td.Name
        if ($parsed) { [void]$payrollRunsRaw.Add($parsed) }
    }
}

# 1. Detect duplicate copies & superseded rate-revision drafts within each tax year
$auditNotes = New-Object System.Collections.ArrayList
$byTy = $payrollRunsRaw | Group-Object taxYear
foreach ($grp in $byTy) {
    $seenFp = @{}
    foreach ($run in $grp.Group) {
        if (-not $run.fingerprint) { continue }
        if ($seenFp.ContainsKey($run.fingerprint)) {
            $prev = $seenFp[$run.fingerprint]
            if ([Math]::Abs($run.net - $prev.net) -lt 0.05) {
                $run.status = "DUPLICATE"
                $run.statusNote = "Exact duplicate of $($prev.label) (identical staff hours & net pay)"
                [void]$auditNotes.Add("$($run.file) flagged as DUPLICATE of $($prev.label) (identical hours & £$($run.net) net pay).")
            } else {
                # Rate adjustment revision: keep the newer/revised run, mark earlier draft as superseded
                $prev.status = "SUPERSEDED_DRAFT"
                $prev.statusNote = "Superseded by revised rate sheet $($run.label) (£$($prev.net) -> £$($run.net))"
                $seenFp[$run.fingerprint] = $run
                [void]$auditNotes.Add("$($prev.file) flagged as SUPERSEDED DRAFT of $($run.label) (same hours, revised hourly rate).")
            }
        } else {
            $seenFp[$run.fingerprint] = $run
        }
    }
}

# 2. Build RBS Bank Statement fortnightly Staff Wages clusters for reconciliation
$bankWageTxns = @($classified | Where-Object { $_.category -eq "Payroll & Wages" -and $_.subcat -eq "Staff Wages" } | Sort-Object date)
$majorPayDays = @($bankWageTxns | Group-Object date | Where-Object {
    ($_.Group | Measure-Object -Property withdrawn -Sum).Sum -ge 1500
} | Sort-Object Name)

$bankClusters = New-Object System.Collections.ArrayList
$usedBankIds = @{}
foreach ($mp in $majorPayDays) {
    $dt = [DateTime]::Parse($mp.Name)
    $winTxns = @($bankWageTxns | Where-Object {
        if ($usedBankIds.ContainsKey($_.id)) { return $false }
        $td = [DateTime]::Parse($_.date)
        return ($td -ge $dt.AddDays(-3) -and $td -le $dt.AddDays(5))
    })
    foreach ($wt in $winTxns) { $usedBankIds[$wt.id] = $true }
    $sumAmt = [Math]::Round(($winTxns | Measure-Object -Property withdrawn -Sum).Sum, 2)
    $callumAmt = [Math]::Round((($winTxns | Where-Object { $_.supplier -match "Callum" } | Measure-Object -Property withdrawn -Sum).Sum), 2)
    [void]$bankClusters.Add([PSCustomObject]@{
        payDate   = $mp.Name
        amount    = $sumAmt
        count     = $winTxns.Count
        callumAmt = $callumAmt
        matched   = $false
    })
}

# 3. Detect stale M1 pay dates and reconcile each VERIFIED payroll run to its RBS bank payday
$lastRawPayDate = $null
$lastEffectivePayDate = $null
$latestStmtEnd = if ($statements.Count -gt 0) { $statements[$statements.Count - 1].PeriodEnd } else { "2099-12-31" }

foreach ($run in $payrollRunsRaw) {
    if ($run.status -ne "VERIFIED") { continue }

    if ($lastRawPayDate -and $run.rawPayDate -eq $lastRawPayDate) {
        $run.dateStale = $true
    }
    $lastRawPayDate = $run.rawPayDate

    $callumEmp = $run.employees | Where-Object { $_.name -match "Callum" } | Select-Object -First 1
    $callumNet = if ($callumEmp) { $callumEmp.net } else { -1 }

    # Find best unmatched bank cluster
    $best = $null; $bestScore = 999999.0
    foreach ($bc in $bankClusters) {
        if ($bc.matched) { continue }
        $totDiff = [Math]::Abs($bc.amount - $run.net)
        $calDiff = if ($callumNet -gt 0 -and $bc.callumAmt -gt 0) { [Math]::Abs($bc.callumAmt - $callumNet) } else { 999.0 }
        $dayDiff = if ($run.rawPayDate) { [Math]::Abs(([DateTime]::Parse($bc.payDate) - [DateTime]::Parse($run.rawPayDate)).TotalDays) } else { 30 }

        # Accept match if close in date (<=10 days) OR exact Callum+Total match (handles shifted/stale M1 dates!)
        $isCandidate = $false
        if (-not $run.dateStale -and $dayDiff -le 8) { $isCandidate = $true }
        elseif ($calDiff -le 1.0 -and $totDiff -le 200) { $isCandidate = $true }
        elseif ($totDiff -le 15.0 -and $dayDiff -le 35) { $isCandidate = $true }

        if ($isCandidate) {
            $score = $totDiff + ($calDiff * 15) + ($dayDiff * 2)
            if ($score -lt $bestScore) { $bestScore = $score; $best = $bc }
        }
    }

    if ($best) {
        $best.matched = $true
        $run.bankMatchDate = $best.payDate
        $run.bankMatchAmt  = $best.amount
        $run.bankMatchDiff = [Math]::Round($best.amount - $run.net, 2)
        if ($run.dateStale -or ([Math]::Abs(([DateTime]::Parse($best.payDate) - [DateTime]::Parse($run.rawPayDate)).TotalDays) -ge 6)) {
            $run.dateStale = $true
            $run.payDate = $best.payDate
            $run.month = $best.payDate.Substring(0, 7)
            $run.statusNote = "Excel Pay Date ($($run.rawPayDate)) aligned to exact RBS Bank Payday ($($best.payDate))"
        }
    } elseif ($run.dateStale -and $lastEffectivePayDate) {
        # Post-statement run with stale template date: step forward 14 days past previous run / latest statement
        $inferredDt = [DateTime]::Parse($lastEffectivePayDate).AddDays(14)
        while ($inferredDt.ToString("yyyy-MM-dd") -le $latestStmtEnd) {
            $inferredDt = $inferredDt.AddDays(14)
        }
        $run.payDate = $inferredDt.ToString("yyyy-MM-dd")
        $run.month = $run.payDate.Substring(0, 7)
        $run.statusNote = "Excel Pay Date ($($run.rawPayDate)) was not updated; estimated as $($run.payDate) (after latest bank statement $latestStmtEnd)"
    }
    if ($run.payDate) { $lastEffectivePayDate = $run.payDate }
}

# 4. Extract Current Holiday Balances & Estimated Liability from latest workbook's Wages Table
$latestRates = @{}
foreach ($run in $payrollRunsRaw) {
    if ($run.status -ne "VERIFIED") { continue }
    foreach ($e in $run.employees) {
        if ($e.rate -gt 0) { $latestRates[$e.name] = $e.rate }
    }
}

$holidayBalances = New-Object System.Collections.ArrayList
$latestRun = $payrollRunsRaw | Where-Object { $_.wagesTable } | Select-Object -Last 1
if ($latestRun -and $latestRun.wagesTable) {
    $wt = $latestRun.wagesTable
    $slotCols = @(
        @('B','C','D','E','F'), @('J','K','L','M','N'), @('R','S','T','U','V'), @('Z','AA','AB','AC','AD'),
        @('AH','AI','AJ','AK','AL'), @('AP','AQ','AR','AS','AT'), @('AX','AY','AZ','BA','BB'), @('BF','BG','BH','BI','BJ'),
        @('BN','BO','BP','BQ','BR'), @('BV','BW','BX','BY','BZ'), @('CD','CE','CF','CG','CH'), @('CL','CM','CN','CO','CP'),
        @('CT','CU','CV','CW','CX'), @('DB','DC','DD','DE','DF'), @('DJ','DK','DL','DM','DN'), @('DR','DS','DT','DU','DV'),
        @('DZ','EA','EB','EC','ED')
    )
    $wtNum = { param($k) if ($wt.ContainsKey($k)) { try { [double]$wt[$k] } catch { 0.0 } } else { 0.0 } }
    for ($si = 0; $si -lt $slotCols.Count; $si++) {
        $sc = $slotCols[$si]
        $nm = Normalize-StaffName ([string]$wt["$($sc[0])3"])
        if (-not $nm) { continue }
        $co   = [Math]::Round((& $wtNum "$($sc[3])5"), 2)
        $hrs  = [Math]::Round((& $wtNum "$($sc[0])32"), 2)
        $acc  = [Math]::Round((& $wtNum "$($sc[1])32"), 2)
        $tak  = [Math]::Round((& $wtNum "$($sc[2])32"), 2)
        $bal  = [Math]::Round((& $wtNum "$($sc[3])32"), 2)
        $rate = if ($latestRates.ContainsKey($nm)) { $latestRates[$nm] } else { 12.71 }
        $liab = [Math]::Round([Math]::Max(0, $bal) * $rate, 2)
        [void]$holidayBalances.Add([PSCustomObject]@{
            name         = $nm
            taxYear      = $latestRun.taxYear
            carryOver    = $co
            ytdHrs       = $hrs
            holAccrued   = $acc
            holTaken     = $tak
            holBalance   = $bal
            latestRate   = $rate
            estLiability = $liab
        })
    }
}

# Export clean CSV datasets to 04_Exports_and_Data
if (-not (Test-Path $exportDir)) { New-Item -ItemType Directory -Path $exportDir -Force | Out-Null }
$txnCsvPath  = Join-Path $exportDir "Spill_The_Beans_Transactions_Reconciled.csv"
$stmtCsvPath = Join-Path $exportDir "Spill_The_Beans_Statements_Audit.csv"
$payRunsCsv  = Join-Path $exportDir "Spill_The_Beans_Payroll_Runs.csv"
$payStaffCsv = Join-Path $exportDir "Spill_The_Beans_Payroll_Staff.csv"
$classified | Export-Csv -Path $txnCsvPath -NoTypeInformation -Encoding UTF8
$stmtSummaryObjs | Export-Csv -Path $stmtCsvPath -NoTypeInformation -Encoding UTF8

$payrollRunsExport = @($payrollRunsRaw | ForEach-Object {
    [PSCustomObject]@{
        TaxYear = $_.taxYear; Period = $_.label; File = $_.file; Status = $_.status; StatusNote = $_.statusNote
        PayDate = $_.payDate; RawExcelPayDate = $_.rawPayDate; StaffCount = $_.staffCount
        WorkedHours = $_.regHrs; SupervisorHours = $_.supHrs; ServerHours = $_.srvHrs; CleanerHours = $_.clnHrs
        HolidayHours = $_.holHrs; HolidayPay = $_.holPay; GrossPay = $_.gross
        EmployeeNI = $_.empNi; IncomeTax = $_.tax; EmployeePension = $_.empPen; NetPay = $_.net
        EmployerNI = $_.erNi; EmployerPension = $_.erPen; HMRCLiability = $_.hmrcDue
        TotalEmployerCost = $_.totalCost; MatchedBankPayDate = $_.bankMatchDate; MatchedBankAmount = $_.bankMatchAmt
    }
})
$payrollRunsExport | Export-Csv -Path $payRunsCsv -NoTypeInformation -Encoding UTF8

$payrollStaffExport = New-Object System.Collections.ArrayList
foreach ($run in $payrollRunsRaw) {
    foreach ($e in $run.employees) {
        [void]$payrollStaffExport.Add([PSCustomObject]@{
            TaxYear = $run.taxYear; Period = $run.label; PayDate = $run.payDate; RunStatus = $run.status
            Employee = $e.name; Role = $e.role; WorkedHours = $e.regHrs; SupervisorHours = $e.supHrs
            ServerHours = $e.srvHrs; CleanerHours = $e.clnHrs; HolidayHours = $e.holHrs; HolidayPay = $e.holPay; Rate = $e.rate
            GrossPay = $e.gross; EmployeeNI = $e.empNi; IncomeTax = $e.tax; EmployeePension = $e.empPen
            NetPay = $e.net; EmployerNI = $e.erNi; EmployerPension = $e.erPen; TotalEmployerCost = $e.totalCost
        })
    }
}
$payrollStaffExport | Export-Csv -Path $payStaffCsv -NoTypeInformation -Encoding UTF8

# Strip heavy raw wagesTable map before JSON serialization
$compactPayrollRuns = @($payrollRunsRaw | ForEach-Object {
    [PSCustomObject]@{
        id = $_.id; ty = $_.taxYear; ws = $_.weekStart; we = $_.weekEnd; lbl = $_.label
        file = $_.file; pd = $_.payDate; rpd = $_.rawPayDate; stale = $_.dateStale
        w1 = $_.wk1End; w2 = $_.wk2End; m = $_.month; st = $_.status; note = $_.statusNote
        sc = $_.staffCount; hrs = $_.regHrs; supH = $_.supHrs; srvH = $_.srvHrs; clnH = $_.clnHrs
        holH = $_.holHrs; holP = $_.holPay; grs = $_.gross; eNi = $_.empNi; tax = $_.tax
        net = $_.net; ePen = $_.empPen; erPen = $_.erPen; erNi = $_.erNi
        hmrc = $_.hmrcDue; cost = $_.totalCost; dow = $_.dow
        bmDt = $_.bankMatchDate; bmAmt = $_.bankMatchAmt; bmDiff = $_.bankMatchDiff
        emps = @($_.employees | ForEach-Object {
            [PSCustomObject]@{
                n = $_.name; r = $_.role; supH = $_.supHrs; srvH = $_.srvHrs; clnH = $_.clnHrs; hrs = $_.regHrs
                holH = $_.holHrs; holP = $_.holPay; rt = $_.rate; grs = $_.gross
                eNi = $_.empNi; tax = $_.tax; net = $_.net; ePen = $_.empPen
                erPen = $_.erPen; erNi = $_.erNi; cost = $_.totalCost
            }
        })
    }
})

$uniqueRunsCount = @($compactPayrollRuns | Where-Object { $_.st -eq "VERIFIED" }).Count
$dupRunsCount    = $compactPayrollRuns.Count - $uniqueRunsCount

# ===================== WDB (WEEKLY DAY BOOK) .XLS PARSER =====================
if (-not ("Biff8Reader" -as [type])) {
    $biff8Cs = @"
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

public class Biff8Reader
{
    public class SheetData
    {
        public string Name;
        public Dictionary<string, object> Cells = new Dictionary<string, object>();
        public int MaxRow;
        public int MaxCol;
    }

    public static List<SheetData> ReadXls(string path)
    {
        byte[] data = File.ReadAllBytes(path);
        byte[] wbStream = ExtractOleStream(data, "Workbook");
        if (wbStream == null) wbStream = ExtractOleStream(data, "Book");
        if (wbStream == null) throw new Exception("No Workbook/Book stream in " + path);
        return ParseBiff8Workbook(wbStream);
    }

    private static byte[] ExtractOleStream(byte[] file, string targetName)
    {
        if (file.Length < 512) return null;
        if (file[0] != 0xD0 || file[1] != 0xCF || file[2] != 0x11 || file[3] != 0xE0) return null;

        int sectorShift = BitConverter.ToUInt16(file, 30);
        int miniSectorShift = BitConverter.ToUInt16(file, 32);
        int sectorSize = 1 << sectorShift;
        int miniSectorSize = 1 << miniSectorShift;
        int firstDirSector = BitConverter.ToInt32(file, 48);
        int miniStreamCutoff = BitConverter.ToInt32(file, 56);
        int firstMiniFatSector = BitConverter.ToInt32(file, 60);
        int firstDifatSector = BitConverter.ToInt32(file, 68);
        int numDifatSectors = BitConverter.ToInt32(file, 72);

        List<int> fatSectors = new List<int>();
        for (int i = 0; i < 109; i++) { int s = BitConverter.ToInt32(file, 76 + i * 4); if (s >= 0) fatSectors.Add(s); }
        int curDifat = firstDifatSector, difatGuard = 0;
        while (curDifat >= 0 && difatGuard++ < numDifatSectors + 2)
        {
            int off = 512 + curDifat * sectorSize;
            if (off + sectorSize > file.Length) break;
            int entries = (sectorSize / 4) - 1;
            for (int i = 0; i < entries; i++) { int s = BitConverter.ToInt32(file, off + i * 4); if (s >= 0) fatSectors.Add(s); }
            curDifat = BitConverter.ToInt32(file, off + entries * 4);
        }

        List<int> fat = new List<int>(fatSectors.Count * (sectorSize / 4));
        foreach (int fs in fatSectors)
        {
            int off = 512 + fs * sectorSize;
            if (off + sectorSize > file.Length) continue;
            for (int i = 0; i < sectorSize / 4; i++) fat.Add(BitConverter.ToInt32(file, off + i * 4));
        }

        Func<int, byte[]> readChain = (startSec) => {
            MemoryStream ms = new MemoryStream();
            int cur = startSec, guard = 0;
            while (cur >= 0 && cur < fat.Count && guard++ < 200000)
            {
                int off = 512 + cur * sectorSize;
                if (off + sectorSize > file.Length) break;
                ms.Write(file, off, sectorSize);
                cur = fat[cur];
            }
            return ms.ToArray();
        };

        byte[] dirBytes = readChain(firstDirSector);
        int numDirs = dirBytes.Length / 128;
        int rootStart = -1, targetStart = -1;
        long targetSize = 0;

        for (int i = 0; i < numDirs; i++)
        {
            int off = i * 128;
            int nameLen = BitConverter.ToUInt16(dirBytes, off + 64);
            byte type = dirBytes[off + 66];
            if (nameLen < 2 || nameLen > 64) continue;
            string name = Encoding.Unicode.GetString(dirBytes, off, nameLen - 2);
            int startSec = BitConverter.ToInt32(dirBytes, off + 116);
            uint size = BitConverter.ToUInt32(dirBytes, off + 120);
            if (type == 5) { rootStart = startSec; }
            if (type == 2 && string.Equals(name, targetName, StringComparison.OrdinalIgnoreCase)) { targetStart = startSec; targetSize = size; }
        }

        if (targetStart < 0) return null;
        byte[] raw;
        if (targetSize < miniStreamCutoff && rootStart >= 0 && firstMiniFatSector >= 0)
        {
            byte[] rootMiniStream = readChain(rootStart);
            byte[] mfBytes = readChain(firstMiniFatSector);
            List<int> miniFat = new List<int>(mfBytes.Length / 4);
            for (int i = 0; i < mfBytes.Length / 4; i++) miniFat.Add(BitConverter.ToInt32(mfBytes, i * 4));
            MemoryStream ms = new MemoryStream();
            int cur = targetStart, guard = 0;
            while (cur >= 0 && cur < miniFat.Count && guard++ < 200000)
            {
                int off = cur * miniSectorSize;
                if (off + miniSectorSize > rootMiniStream.Length) break;
                ms.Write(rootMiniStream, off, miniSectorSize);
                cur = miniFat[cur];
            }
            raw = ms.ToArray();
        }
        else { raw = readChain(targetStart); }

        if (raw.Length > targetSize) { byte[] trimmed = new byte[targetSize]; Array.Copy(raw, trimmed, targetSize); return trimmed; }
        return raw;
    }

    private struct Record { public ushort Id; public byte[] Data; public int Offset; }

    private static string ColName(int col)
    {
        string s = ""; int c = col + 1;
        while (c > 0) { int rem = (c - 1) % 26; s = (char)('A' + rem) + s; c = (c - 1) / 26; }
        return s;
    }

    private static double DecodeRk(int rk)
    {
        double val = ((rk & 0x02) != 0) ? (double)(rk >> 2) : BitConverter.Int64BitsToDouble(((long)(rk & unchecked((int)0xFFFFFFFC))) << 32);
        if ((rk & 0x01) != 0) val /= 100.0;
        return val;
    }

    private static List<string> ParseSst(List<byte[]> chunks)
    {
        List<string> res = new List<string>();
        if (chunks.Count == 0 || chunks[0].Length < 8) return res;
        int totalUnique = BitConverter.ToInt32(chunks[0], 4);
        int ci = 0, pos = 8;

        Func<int, byte[]> readBytes = (n) => {
            byte[] buf = new byte[n]; int got = 0;
            while (got < n && ci < chunks.Count)
            {
                int avail = chunks[ci].Length - pos;
                if (avail <= 0) { ci++; pos = 0; continue; }
                int take = Math.Min(n - got, avail);
                Array.Copy(chunks[ci], pos, buf, got, take);
                pos += take; got += take;
            }
            return buf;
        };
        Action<int> skipBytes = (n) => {
            int rem = n;
            while (rem > 0 && ci < chunks.Count)
            {
                int avail = chunks[ci].Length - pos;
                if (avail <= 0) { ci++; pos = 0; continue; }
                int take = Math.Min(rem, avail);
                pos += take; rem -= take;
            }
        };

        for (int sIdx = 0; sIdx < totalUnique && ci < chunks.Count; sIdx++)
        {
            if (pos >= chunks[ci].Length) { ci++; pos = 0; if (ci >= chunks.Count) break; }
            byte[] hdr = readBytes(3);
            int charLen = BitConverter.ToUInt16(hdr, 0);
            byte flags = hdr[2];
            bool isUtf16 = (flags & 0x01) != 0;
            bool hasExt = (flags & 0x04) != 0;
            bool hasRich = (flags & 0x08) != 0;
            int rtRuns = hasRich ? BitConverter.ToUInt16(readBytes(2), 0) : 0;
            int extLen = hasExt ? BitConverter.ToInt32(readBytes(4), 0) : 0;

            StringBuilder sb = new StringBuilder(charLen);
            int charsLeft = charLen;
            while (charsLeft > 0 && ci < chunks.Count)
            {
                if (pos >= chunks[ci].Length)
                {
                    ci++; pos = 0;
                    if (ci >= chunks.Count) break;
                    byte cFlag = chunks[ci][pos++];
                    isUtf16 = (cFlag & 0x01) != 0;
                }
                int bpc = isUtf16 ? 2 : 1;
                int availChars = (chunks[ci].Length - pos) / bpc;
                int takeChars = Math.Min(charsLeft, availChars);
                if (takeChars <= 0) { ci++; pos = 0; continue; }
                sb.Append(isUtf16 ? Encoding.Unicode.GetString(chunks[ci], pos, takeChars * 2) : Encoding.GetEncoding(1252).GetString(chunks[ci], pos, takeChars));
                pos += takeChars * bpc; charsLeft -= takeChars;
            }
            if (rtRuns > 0) skipBytes(rtRuns * 4);
            if (extLen > 0) skipBytes(extLen);
            res.Add(sb.ToString());
        }
        return res;
    }

    private static List<SheetData> ParseBiff8Workbook(byte[] wb)
    {
        List<Record> recs = new List<Record>();
        int pos = 0;
        while (pos + 4 <= wb.Length)
        {
            ushort id = BitConverter.ToUInt16(wb, pos);
            ushort len = BitConverter.ToUInt16(wb, pos + 2);
            if (pos + 4 + len > wb.Length) break;
            byte[] d = new byte[len];
            Array.Copy(wb, pos + 4, d, 0, len);
            recs.Add(new Record { Id = id, Data = d, Offset = pos });
            pos += 4 + len;
        }

        List<string> sst = new List<string>();
        List<Tuple<string, int>> sheetsMeta = new List<Tuple<string, int>>();

        for (int i = 0; i < recs.Count; i++)
        {
            var r = recs[i];
            if (r.Id == 0x000A) break;
            if (r.Id == 0x0085 && r.Data.Length >= 8)
            {
                int bofOff = BitConverter.ToInt32(r.Data, 0);
                int nameLen = r.Data[6]; byte flags = r.Data[7];
                string sName = ((flags & 0x01) != 0)
                    ? Encoding.Unicode.GetString(r.Data, 8, Math.Min(nameLen * 2, r.Data.Length - 8))
                    : Encoding.GetEncoding(1252).GetString(r.Data, 8, Math.Min(nameLen, r.Data.Length - 8));
                sheetsMeta.Add(Tuple.Create(sName, bofOff));
            }
            else if (r.Id == 0x00FC)
            {
                List<byte[]> chunks = new List<byte[]> { r.Data };
                while (i + 1 < recs.Count && recs[i + 1].Id == 0x003C) { i++; chunks.Add(recs[i].Data); }
                sst = ParseSst(chunks);
            }
        }

        Dictionary<int, int> offToIdx = new Dictionary<int, int>();
        for (int i = 0; i < recs.Count; i++) offToIdx[recs[i].Offset] = i;

        List<SheetData> output = new List<SheetData>();
        foreach (var meta in sheetsMeta)
        {
            SheetData sd = new SheetData { Name = meta.Item1 };
            int idx;
            if (!offToIdx.TryGetValue(meta.Item2, out idx)) { output.Add(sd); continue; }
            int pfRow = -1, pfCol = -1;
            for (int i = idx + 1; i < recs.Count; i++)
            {
                var r = recs[i];
                if (r.Id == 0x000A || r.Id == 0x0809) break;
                if (r.Id == 0x0207 && pfRow >= 0 && r.Data.Length >= 3)
                {
                    int slen = BitConverter.ToUInt16(r.Data, 0); byte fl = r.Data[2];
                    string sv = ((fl & 0x01) != 0)
                        ? Encoding.Unicode.GetString(r.Data, 3, Math.Min(slen * 2, r.Data.Length - 3))
                        : Encoding.GetEncoding(1252).GetString(r.Data, 3, Math.Min(slen, r.Data.Length - 3));
                    SetCell(sd, pfRow, pfCol, sv); pfRow = -1; continue;
                }
                pfRow = -1;
                if (r.Id == 0x00FD && r.Data.Length >= 10)
                {
                    int sIdx = BitConverter.ToInt32(r.Data, 6);
                    if (sIdx >= 0 && sIdx < sst.Count) SetCell(sd, BitConverter.ToUInt16(r.Data, 0), BitConverter.ToUInt16(r.Data, 2), sst[sIdx]);
                }
                else if (r.Id == 0x0204 && r.Data.Length >= 9)
                {
                    int slen = BitConverter.ToUInt16(r.Data, 6); byte fl = r.Data[8];
                    string sv = ((fl & 0x01) != 0)
                        ? Encoding.Unicode.GetString(r.Data, 9, Math.Min(slen * 2, r.Data.Length - 9))
                        : Encoding.GetEncoding(1252).GetString(r.Data, 9, Math.Min(slen, r.Data.Length - 9));
                    SetCell(sd, BitConverter.ToUInt16(r.Data, 0), BitConverter.ToUInt16(r.Data, 2), sv);
                }
                else if (r.Id == 0x0203 && r.Data.Length >= 14)
                {
                    SetCell(sd, BitConverter.ToUInt16(r.Data, 0), BitConverter.ToUInt16(r.Data, 2), BitConverter.ToDouble(r.Data, 6));
                }
                else if (r.Id == 0x027E && r.Data.Length >= 10)
                {
                    SetCell(sd, BitConverter.ToUInt16(r.Data, 0), BitConverter.ToUInt16(r.Data, 2), DecodeRk(BitConverter.ToInt32(r.Data, 6)));
                }
                else if (r.Id == 0x00BD && r.Data.Length >= 6)
                {
                    int row = BitConverter.ToUInt16(r.Data, 0);
                    int colFirst = BitConverter.ToUInt16(r.Data, 2);
                    int colLast = BitConverter.ToUInt16(r.Data, r.Data.Length - 2);
                    int p = 4;
                    for (int c = colFirst; c <= colLast && p + 6 <= r.Data.Length - 2; c++)
                    {
                        SetCell(sd, row, c, DecodeRk(BitConverter.ToInt32(r.Data, p + 2)));
                        p += 6;
                    }
                }
                else if (r.Id == 0x0006 && r.Data.Length >= 14)
                {
                    int row = BitConverter.ToUInt16(r.Data, 0), col = BitConverter.ToUInt16(r.Data, 2);
                    if (r.Data[12] == 0xFF && r.Data[13] == 0xFF)
                    {
                        byte ft = r.Data[6];
                        if (ft == 0) { pfRow = row; pfCol = col; }
                        else if (ft == 1) SetCell(sd, row, col, r.Data[8] != 0);
                    }
                    else
                    {
                        double val = BitConverter.ToDouble(r.Data, 6);
                        if (!double.IsNaN(val) && !double.IsInfinity(val)) SetCell(sd, row, col, val);
                    }
                }
            }
            output.Add(sd);
        }
        return output;
    }

    private static void SetCell(SheetData sd, int row, int col, object val)
    {
        if (val == null) return;
        string s = val as string;
        if (s != null && s.Trim().Length == 0) return;
        sd.Cells[ColName(col) + (row + 1)] = val;
        if (row + 1 > sd.MaxRow) sd.MaxRow = row + 1;
        if (col + 1 > sd.MaxCol) sd.MaxCol = col + 1;
    }
}
"@
    Add-Type -TypeDefinition $biff8Cs -Language CSharp
}

function Read-WdbXlsxSheets {
    param([string]$Path)
    $zip = [System.IO.Compression.ZipFile]::OpenRead($Path)
    try {
        $ss = New-Object System.Collections.Generic.List[string]
        $ssEntry = $zip.GetEntry("xl/sharedStrings.xml")
        if ($ssEntry) {
            $sr = New-Object System.IO.StreamReader($ssEntry.Open())
            [xml]$ssXml = $sr.ReadToEnd()
            $sr.Close()
            foreach ($si in $ssXml.sst.si) {
                if ($null -ne $si.t) {
                    if ($si.t -is [string]) { $ss.Add($si.t) } else { $ss.Add([string]$si.t.'#text') }
                } elseif ($null -ne $si.r) {
                    $sb = ""
                    foreach ($rPart in $si.r) {
                        if ($rPart.t -is [string]) { $sb += $rPart.t } else { $sb += [string]$rPart.t.'#text' }
                    }
                    $ss.Add($sb)
                } else {
                    $ss.Add("")
                }
            }
        }
        $wbEntry = $zip.GetEntry("xl/workbook.xml")
        $sr = New-Object System.IO.StreamReader($wbEntry.Open()); [xml]$wbXml = $sr.ReadToEnd(); $sr.Close()
        $relsEntry = $zip.GetEntry("xl/_rels/workbook.xml.rels")
        $sr = New-Object System.IO.StreamReader($relsEntry.Open()); [xml]$relsXml = $sr.ReadToEnd(); $sr.Close()
        $relMap = @{}
        foreach ($rel in $relsXml.Relationships.Relationship) { $relMap[$rel.Id] = $rel.Target }

        $result = @{}
        foreach ($sh in $wbXml.workbook.sheets.sheet) {
            $sName = $sh.name.Trim().ToUpper()
            $rid = $sh.GetAttribute("id", "http://schemas.openxmlformats.org/officeDocument/2006/relationships")
            $target = "xl/" + ($relMap[$rid] -replace "^/?xl/", "" -replace "^/", "")
            $shEntry = $zip.GetEntry($target)
            if (-not $shEntry) { continue }
            $sr = New-Object System.IO.StreamReader($shEntry.Open()); [xml]$shXml = $sr.ReadToEnd(); $sr.Close()
            $cells = @{}
            $maxRow = 0
            foreach ($row in $shXml.worksheet.sheetData.row) {
                $rNum = 0
                try { $rNum = [int]$row.r } catch {}
                if ($rNum -gt $maxRow) { $maxRow = $rNum }
                foreach ($c in $row.c) {
                    $val = $c.v
                    if ($c.t -eq "s" -and $null -ne $val) { $val = $ss[[int]$val] }
                    elseif ($c.t -eq "inlineStr") { $val = $c.is.t }
                    if ($null -ne $val -and "$val" -ne "") { $cells[$c.r] = $val }
                }
            }
            $result[$sName] = [PSCustomObject]@{
                Name   = $sName
                Cells  = $cells
                MaxRow = $maxRow
            }
        }
        return $result
    } finally {
        $zip.Dispose()
    }
}

function Resolve-WdbWeekEnding {
    param([string]$FileName, [string]$FolderName, $RawSerial)
    $months = @{
        january=1; february=2; march=3; april=4; may=5; june=6;
        july=7; august=8; september=9; october=10; november=11; december=12
    }
    $mPat = "(January|February|March|April|May|June|July|August|September|October|November|December)"
    $folderYear = if ($FolderName -match "(20\d{2})") { [int]$Matches[1] } elseif ($RawSerial) { try { ([DateTime]"1899-12-30").AddDays([double]$RawSerial).Year } catch { 2026 } } else { 2026 }

    # 1. Day [of] Month Year (e.g. "12th of April 2026", "22nd March 2026")
    if ($FileName -match "(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?$mPat\s+(20\d{2})") {
        $d = [int]$Matches[1]; $m = $months[$Matches[2].ToLower()]; $y = [int]$Matches[3]
        return (Get-Date -Year $y -Month $m -Day $d).ToString("yyyy-MM-dd")
    }
    # 2. Month Day Year (e.g. "November 29th 2026")
    if ($FileName -match "$mPat\s+(\d{1,2})(?:st|nd|rd|th)?\s+(20\d{2})") {
        $m = $months[$Matches[1].ToLower()]; $d = [int]$Matches[2]; $y = [int]$Matches[3]
        return (Get-Date -Year $y -Month $m -Day $d).ToString("yyyy-MM-dd")
    }
    # 3. Day [of] Month without year (e.g. "31st of May Final.xlsx", "4TH OCTOBER final.xlsx", "22 NOVEMBER final.xlsx")
    if ($FileName -match "(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?$mPat\b") {
        $d = [int]$Matches[1]; $m = $months[$Matches[2].ToLower()]
        return (Get-Date -Year $folderYear -Month $m -Day $d).ToString("yyyy-MM-dd")
    }
    # 4. Month Day without year (e.g. "NOVEMBER 1ST final.xlsx", "october 25th final.xlsx", "November 29th final.xlsx")
    if ($FileName -match "$mPat\s+(\d{1,2})(?:st|nd|rd|th)?\b") {
        $m = $months[$Matches[1].ToLower()]; $d = [int]$Matches[2]
        return (Get-Date -Year $folderYear -Month $m -Day $d).ToString("yyyy-MM-dd")
    }
    # 5. DDMM numeric shorthand (e.g. "WBD Week Ending  2903.xls", "WBD Week Ending  0504 - Copy.xls")
    if ($FileName -match "Ending\s+(\d{2})(\d{2})(?:\b|\s|-|\.xls)") {
        $d = [int]$Matches[1]; $m = [int]$Matches[2]
        if ($m -ge 1 -and $m -le 12 -and $d -ge 1 -and $d -le 31) {
            return (Get-Date -Year $folderYear -Month $m -Day $d).ToString("yyyy-MM-dd")
        }
    }
    $fromSer = ConvertFrom-ExcelSerial $RawSerial
    if ($fromSer) { return $fromSer }
    return ""
}

function Classify-PettyCash {
    param([string]$Desc)
    $d = if ($Desc) { $Desc.ToLower() } else { "" }
    if ($d -match "co-?op") { return "Co-op Top-Ups" }
    if ($d -match "sains") { return "Sainsbury's" }
    if ($d -match "aldi|lidl|tesco|asda|morrisons|spar|londis|m&s|waitrose|erbil|iceland|b&m") { return "Other Supermarkets" }
    if ($d -match "gas|repair|bulb|fuse|plumb|lock|key|paint|tool|screw|battery|batteries|window|clean|sponge|fairy|bleach|cloth|bin|bag|cup|lid|napkin|paper|roll|tissue|foil") { return "Supplies, Cleaning & Maint" }
    if ($d -match "bread|loaf|milk|egg|apple|banana|fruit|veg|berry|berries|cheese|butter|cream|bacon|ham|cake|scone|coffee|tea|sugar|ice|juice|water|gluten|oat|soya|almond|salad|tomato|avocado|onion|potato|lemon|lime|herb") { return "Fresh Food & Groceries" }
    return "General Petty Cash"
}

function Parse-WdbWorkbook {
    param([System.IO.FileInfo]$FileObj)
    $isXlsx = ($FileObj.Extension -ieq ".xlsx")
    $sMap = @{}
    if ($isXlsx) {
        $sMap = Read-WdbXlsxSheets -Path $FileObj.FullName
    } else {
        $sheets = [Biff8Reader]::ReadXls($FileObj.FullName)
        foreach ($s in $sheets) { $sMap[$s.Name.Trim().ToUpper()] = $s }
    }

    $wbd = $sMap["WBD"]
    if (-not $wbd) { return $null }
    $hr  = $sMap["HOURLY FIGURES"]
    $exp = $sMap["EXPENSES"]
    $gr  = $sMap["GOODS RECEIVED"]
    $rot = $sMap["ROTA"]

    $getN = {
        param($sh, $k)
        if ($sh -and $sh.Cells.ContainsKey($k)) {
            $raw = [string]$sh.Cells[$k]
            if ($raw -match "^\s*-?\d+,\d{1,2}\s*$") { $raw = $raw.Trim().Replace(",", ".") }
            try { [double]$raw } catch { 0.0 }
        } else { 0.0 }
    }
    $getS = { param($sh, $k) if ($sh -and $sh.Cells.ContainsKey($k)) { ([string]$sh.Cells[$k]).Trim() } else { "" } }

    $we = Resolve-WdbWeekEnding -FileName $FileObj.Name -FolderName $FileObj.Directory.Name -RawSerial $wbd.Cells["A5"]
    if (-not $we) { return $null }
    $weDt = [DateTime]::Parse($we)
    $wsDt = $weDt.AddDays(-6)

    # 1. WBD Daily Takings (Mon..Sun = C..I)
    $dCols = @('C','D','E','F','G','H','I')
    $dSales = @(); $dNet = @(); $dCard = @(); $dExp = @(); $dCash = @()
    for ($i = 0; $i -lt 7; $i++) {
        $c = $dCols[$i]
        $dSales += [Math]::Round((& $getN $wbd "${c}9"), 2)
        $dNet   += [Math]::Round((& $getN $wbd "${c}11"), 2)
        $dCard  += [Math]::Round((& $getN $wbd "${c}46"), 2)
        $dExp   += [Math]::Round((& $getN $wbd "${c}48"), 2)
        $dCash  += [Math]::Round((& $getN $wbd "${c}51"), 2)
    }
    $grossSales = [Math]::Round((& $getN $wbd "J9"), 2)
    $netSales   = [Math]::Round((& $getN $wbd "J11"), 2)
    $vatSales   = [Math]::Round((& $getN $wbd "J12"), 2)
    $cardSales  = [Math]::Round((& $getN $wbd "J46"), 2)
    $wbdExpTot  = [Math]::Round((& $getN $wbd "J48"), 2)
    $cashToBank = [Math]::Round((& $getN $wbd "J51"), 2)
    $underBank  = [Math]::Round((& $getN $wbd "J52"), 2)
    $overBank   = [Math]::Round((& $getN $wbd "J53"), 2)
    $actCashBnk = [Math]::Round((& $getN $wbd "J54"), 2)
    $hasSales   = ($grossSales -gt 10)

    # 2. HOURLY FIGURES (Rows 6..18 = BEFORE 0800 .. 1900-2000; Cols B..H = Mon..Sun)
    $hrTotal = [Math]::Round((& $getN $hr "I23"), 2)
    $hrStatus = "EMPTY"
    $hrGrid = $null
    if ($hr -and $hrTotal -gt 0) {
        if ([Math]::Abs($hrTotal - 8117.2) -lt 0.15 -and [Math]::Abs($grossSales - 8117.2) -gt 1.0) {
            $hrStatus = "STALE_TEMPLATE"
        } else {
            $hrStatus = "VALID"
            $hrCols = @('B','C','D','E','F','G','H')
            $hrGrid = @()
            for ($r = 6; $r -le 18; $r++) {
                $rowArr = @()
                foreach ($hc in $hrCols) {
                    $v = & $getN $hr "$hc$r"
                    $rowArr += [Math]::Round([Math]::Max(0, $v), 2)
                }
                $hrGrid += ,$rowArr
            }
        }
    }

    # 3. EXPENSES (Itemized Petty Cash)
    $pcItems = New-Object System.Collections.ArrayList
    $pcTotal = 0.0
    if ($exp) {
        $dayIdxMap = @{ monday=0; tuesday=1; wednesday=2; thursday=3; friday=4; saturday=5; sunday=6 }
        $curDay = "Monday"; $curDayIdx = 0
        for ($r = 7; $r -le [Math]::Min($exp.MaxRow, 65); $r++) {
            $aVal = & $getS $exp "A$r"
            $dVal = & $getS $exp "D$r"
            if ($aVal -match "DAILY PETTY CASH|WEEKLY TOTAL" -or $dVal -match "WEEKLY TOTAL") { continue }
            if ($aVal -and $dayIdxMap.ContainsKey($aVal.ToLower())) {
                $curDay = $aVal.Substring(0,1).ToUpper() + $aVal.Substring(1).ToLower()
                $curDayIdx = $dayIdxMap[$aVal.ToLower()]
            }
            $cost = & $getN $exp "E$r"
            if ($cost -gt 0 -and ($dVal -or $aVal -notmatch "TOTAL")) {
                $descClean = if ($dVal) { $dVal } else { "Petty Cash Item" }
                $itemDt = $wsDt.AddDays($curDayIdx).ToString("yyyy-MM-dd")
                $cat = Classify-PettyCash $descClean
                $pcTotal += $cost
                [void]$pcItems.Add([PSCustomObject]@{
                    we    = $we
                    store = "Battlefield"
                    dt    = $itemDt
                    day   = $curDay.Substring(0,3)
                    desc  = $descClean
                    cat   = $cat
                    cost  = [Math]::Round($cost, 2)
                })
            }
        }
    }
    $pcTotal = [Math]::Round($pcTotal, 2)
    if ($pcTotal -eq 0 -and $wbdExpTot -gt 0) { $pcTotal = $wbdExpTot }

    # 4. GOODS RECEIVED (Supplier Deliveries + True Food GP%)
    $grSuppliers = New-Object System.Collections.ArrayList
    $foodPurch = 0.0; $nonFoodPurch = 0.0; $inNonFood = $false
    if ($gr) {
        for ($r = 8; $r -le [Math]::Min($gr.MaxRow, 42); $r++) {
            $lbl = & $getS $gr "A$r"
            if (-not $lbl) { continue }
            if ($lbl -match "FOOD/DRINK TOTAL") { $inNonFood = $true; continue }
            if ($lbl -match "NON FOOD TOTAL|Sales Info") { break }
            if ($lbl -match "stock transfer") { continue }
            $wkVal = & $getN $gr "K$r"
            if ($wkVal -gt 0) {
                $isFood = (-not $inNonFood)
                if ($isFood) { $foodPurch += $wkVal } else { $nonFoodPurch += $wkVal }
                [void]$grSuppliers.Add([PSCustomObject]@{
                    sup  = $lbl
                    amt  = [Math]::Round($wkVal, 2)
                    food = $isFood
                })
            }
        }
    }
    $foodPurch    = [Math]::Round($foodPurch, 2)
    $nonFoodPurch = [Math]::Round($nonFoodPurch, 2)
    $goodsTotal   = [Math]::Round($foodPurch + $nonFoodPurch, 2)
    $foodGpPct    = if ($hasSales -and $netSales -gt 100 -and $foodPurch -gt 0) { [Math]::Round((($netSales - $foodPurch) / $netSales) * 100, 1) } else { $null }

    # 5. ROTA (Staff Shifts + Daily Forecast vs Actual Hours)
    $rotaStaff = New-Object System.Collections.ArrayList
    $rotFcDay  = @(0,0,0,0,0,0,0); $rotActDay = @(0,0,0,0,0,0,0); $rotOpDay = @(0,0,0,0,0,0,0)
    $rotFcTot  = 0.0; $rotActTot = 0.0; $rotOpTot = 0.0
    if ($rot) {
        # Find total rows dynamically (usually R72/R73/R74, or R75/R76/R77 when extra staff rows were added)
        $rotTotRow = 72
        for ($r = 60; $r -le [Math]::Min($rot.MaxRow, 92); $r++) {
            $bLbl = & $getS $rot "B$r"
            if ($bLbl -match "Total Forecasted") {
                $rotTotRow = $r
                for ($i=0; $i -lt 7; $i++) { $rotFcDay[$i] = [Math]::Round((& $getN $rot "$($dCols[$i])$r"), 2) }
                $rotFcTot = [Math]::Round((& $getN $rot "J$r"), 2)
            } elseif ($bLbl -match "Total Actual") {
                for ($i=0; $i -lt 7; $i++) { $rotActDay[$i] = [Math]::Round((& $getN $rot "$($dCols[$i])$r"), 2) }
                $rotActTot = [Math]::Round((& $getN $rot "J$r"), 2)
            } elseif ($bLbl -match "OPERATIONAL HOURS") {
                for ($i=0; $i -lt 7; $i++) { $rotOpDay[$i] = [Math]::Round((& $getN $rot "$($dCols[$i])$r"), 2) }
                $rotOpTot = [Math]::Round((& $getN $rot "J$r"), 2)
            }
        }

        # Parse individual employee blocks (rows 6 up to total row)
        $r = 6
        while ($r -lt $rotTotRow) {
            $bVal = & $getS $rot "B$r"
            $nextB = & $getS $rot "B$($r+1)"
            if ($bVal -and $bVal -notmatch "^(forecast|actual|server|Name|Total|OPERATIONAL|STAFFING|Number \d+|0)$" -and $nextB -match "^forecast$") {
                $shifts = @()
                $hasAnyShift = $false
                foreach ($dc in $dCols) {
                    $sv = & $getS $rot "$dc$r"
                    $svClean = ($sv -replace "^`+", "").Trim()
                    if ($svClean -and $svClean -notmatch "^[xX]+$") { $hasAnyShift = $true }
                    $shifts += $svClean
                }
                $fcH  = & $getN $rot "J$($r+1)"
                $actH = & $getN $rot "J$($r+2)"
                # Check if slot has secondary server forecast/actual right below (r+3 is 'server' or blank, r+4 is 'forecast', r+5 is 'actual')
                $b3 = & $getS $rot "B$($r+3)"
                $b4 = & $getS $rot "B$($r+4)"
                if (($b3 -eq "" -or $b3 -match "^server$") -and $b4 -match "^forecast$") {
                    $fcH  += & $getN $rot "J$($r+4)"
                    $actH += & $getN $rot "J$($r+5)"
                    $step = 6
                } else {
                    $step = 3
                }
                if ($hasAnyShift -or $fcH -gt 0 -or $actH -gt 0) {
                    [void]$rotaStaff.Add([PSCustomObject]@{
                        n  = $bVal
                        sh = $shifts
                        fc = [Math]::Round($fcH, 2)
                        ac = [Math]::Round($actH, 2)
                    })
                }
                $r += $step
            } else {
                $r++
            }
        }
        # If Row 72/73 totals were 0 (early templates), sum from staff rows if available
        if ($rotFcTot -eq 0 -and $rotaStaff.Count -gt 0) { $rotFcTot = [Math]::Round(($rotaStaff | Measure-Object -Property fc -Sum).Sum, 2) }
        if ($rotActTot -eq 0 -and $rotaStaff.Count -gt 0) { $rotActTot = [Math]::Round(($rotaStaff | Measure-Object -Property ac -Sum).Sum, 2) }
    }

    $daysWithSales = @($dSales | Where-Object { $_ -gt 1 }).Count
    return [PSCustomObject]@{
        id           = "Battlefield|$we"
        store        = "Battlefield"
        src          = if ($isXlsx) { "xlsx" } else { "xls" }
        sheetUrl     = ""
        completedBy  = ""
        we           = $we
        ws           = $wsDt.ToString("yyyy-MM-dd")
        m            = $we.Substring(0, 7)
        file         = $FileObj.Name
        folder       = $FileObj.Directory.Name
        fullPath     = $FileObj.FullName
        lastWrite    = $FileObj.LastWriteTime
        daysWithSales= $daysWithSales
        hasSales     = $hasSales
        gross        = $grossSales
        net          = $netSales
        vat          = $vatSales
        card         = $cardSales
        pc           = $pcTotal
        cash         = $cashToBank
        actCash      = $actCashBnk
        cashVar      = [Math]::Round($overBank - $underBank, 2)
        underBank    = $underBank
        overBank     = $overBank
        fcSales      = 0.0
        dFc          = @(0,0,0,0,0,0,0)
        dSales       = $dSales
        dNet         = $dNet
        dCard        = $dCard
        dExp         = $dExp
        dCash        = $dCash
        hrStatus     = $hrStatus
        hrTotal      = $hrTotal
        hrGrid       = $hrGrid
        foodPurch    = $foodPurch
        foodUsage    = $foodPurch
        nonFoodPurch = $nonFoodPurch
        goodsTotal   = $goodsTotal
        gpPct        = $foodGpPct
        grSups       = @($grSuppliers)
        pcItems      = @($pcItems)
        rotFc        = $rotFcTot
        rotAct       = $rotActTot
        rotOp        = $rotOpTot
        rotFcDay     = $rotFcDay
        rotActDay    = $rotActDay
        rotStaff     = @($rotaStaff)
        wasteQty     = 0.0
        wasteSales   = 0.0
        wasteCost    = 0.0
        wasteItems   = @()
        refundCnt    = 0
        refundVal    = 0.0
        refundItems  = @()
    }
}

$wdbDir = if (Test-Path (Join-Path $RootDir "WDB")) { Join-Path $RootDir "WDB" } elseif (Test-Path (Join-Path $RootDir "WBD")) { Join-Path $RootDir "WBD" } else { $null }
$wdbByKey = @{}
$wdbExcluded = New-Object System.Collections.ArrayList
$allPcItems = New-Object System.Collections.ArrayList
$allGrExport = New-Object System.Collections.ArrayList
$allWasteItems = New-Object System.Collections.ArrayList
$allRefundItems = New-Object System.Collections.ArrayList

function Get-WdbCandidateScore {
    param($W)
    $score = 0
    if ($W.hasSales) { $score += 1000 }
    $score += ([int]$W.daysWithSales * 100)
    if ($W.foodPurch -gt 0) { $score += 40 }
    if ($W.rotAct -gt 0) { $score += 20 }
    if ($W.file -match "\bfinal\b") { $score += 15 }
    if ($W.hrStatus -eq "VALID") { $score += 10 }
    if ($W.src -eq "xlsx") { $score += 8 }
    if ($W.fullPath -notmatch "\\2025\\") { $score += 5 }
    return $score
}

if ($wdbDir) {
    $wdbFiles = @(Get-ChildItem -Path $wdbDir -Recurse -File | Where-Object { $_.Extension -in @(".xls", ".xlsx") -and $_.Name -notmatch "^~\$" } | Sort-Object FullName)
    foreach ($wf in $wdbFiles) {
        if ($wf.Name -match "AutoRecovered") {
            [void]$wdbExcluded.Add([PSCustomObject]@{
                file = $wf.Name
                folder = $wf.Directory.Name
                reason = "AutoRecovered backup copy excluded (primary week workbook used)"
            })
            continue
        }
        if ($wf.FullName -match "\\Master\\" -or $wf.Name -match "\bmaster\b") {
            [void]$wdbExcluded.Add([PSCustomObject]@{
                file = $wf.Name
                folder = $wf.Directory.Name
                reason = "Master template / archive draft folder excluded"
            })
            continue
        }
        $parsedWdb = $null
        try {
            $parsedWdb = Parse-WdbWorkbook -FileObj $wf
        } catch {
            [void]$wdbExcluded.Add([PSCustomObject]@{
                file = $wf.Name
                folder = $wf.Directory.Name
                reason = "Parse error: $($_.Exception.Message)"
            })
            continue
        }
        if ($parsedWdb) {
            if ($wdbByKey.ContainsKey($parsedWdb.id)) {
                $existing = $wdbByKey[$parsedWdb.id]
                $newScore = Get-WdbCandidateScore $parsedWdb
                $oldScore = Get-WdbCandidateScore $existing
                $newWins = ($newScore -gt $oldScore) -or ($newScore -eq $oldScore -and $parsedWdb.lastWrite -gt $existing.lastWrite)
                if ($newWins) {
                    [void]$wdbExcluded.Add([PSCustomObject]@{
                        file = $existing.file
                        folder = $existing.folder
                        reason = "Duplicate / superseded copy for W/E $($existing.we) excluded (used $($parsedWdb.file))"
                    })
                    $wdbByKey[$parsedWdb.id] = $parsedWdb
                } else {
                    [void]$wdbExcluded.Add([PSCustomObject]@{
                        file = $parsedWdb.file
                        folder = $parsedWdb.folder
                        reason = "Duplicate / superseded copy for W/E $($parsedWdb.we) excluded (used $($existing.file))"
                    })
                }
            } else {
                $wdbByKey[$parsedWdb.id] = $parsedWdb
            }
        }
    }
}

# ===================== GOOGLE SHEETS WDB SYNC MERGE =====================
$googleWdbSyncPath = Join-Path (Join-Path $RootDir "WDB") "google_wdb_sync.json"
$googleWdbCfgPath  = Join-Path $autoDir "google_wdb_config.json"
$googleSyncMeta = [PSCustomObject]@{
    configured   = $false
    lastSyncAt   = ""
    folderName   = ""
    weeksCount   = 0
    skippedCount = 0
    skipped      = @()
}

if (Test-Path $googleWdbCfgPath) {
    try {
        $gCfg = Get-Content -Path $googleWdbCfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($gCfg -and $gCfg.feed_url) { $googleSyncMeta.configured = $true }
        if ($gCfg -and $gCfg.last_sync_at) { $googleSyncMeta.lastSyncAt = [string]$gCfg.last_sync_at }
        if ($gCfg -and $gCfg.folder_name) { $googleSyncMeta.folderName = [string]$gCfg.folder_name }
    } catch {}
}

function To-NumArray7 {
    param($Arr)
    $out = @(0.0,0.0,0.0,0.0,0.0,0.0,0.0)
    if ($null -eq $Arr) { return $out }
    $list = @($Arr)
    for ($i = 0; $i -lt [Math]::Min(7, $list.Count); $i++) {
        try { $out[$i] = [Math]::Round([double]$list[$i], 2) } catch { $out[$i] = 0.0 }
    }
    return $out
}

function To-SafeDbl {
    param($Val, [double]$Default = 0.0)
    if ($null -eq $Val -or "$Val" -eq "") { return $Default }
    try { return [Math]::Round([double]$Val, 2) } catch { return $Default }
}

if (Test-Path $googleWdbSyncPath) {
    try {
        $gRaw = Get-Content -Path $googleWdbSyncPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($gRaw -and $gRaw.ok) {
            if ($gRaw.localSyncedAt) { $googleSyncMeta.lastSyncAt = [string]$gRaw.localSyncedAt }
            elseif ($gRaw.syncedAt) { $googleSyncMeta.lastSyncAt = [string]$gRaw.syncedAt }
            if ($gRaw.folderName) { $googleSyncMeta.folderName = [string]$gRaw.folderName }
            if ($gRaw.skipped) {
                $googleSyncMeta.skipped = @($gRaw.skipped)
                $googleSyncMeta.skippedCount = $googleSyncMeta.skipped.Count
            }
            $gWeeks = @($gRaw.weeks)
            $gMerged = 0
            foreach ($gw in $gWeeks) {
                if (-not $gw -or -not $gw.we) { continue }
                $gStore = if ($gw.store) { ([string]$gw.store).Trim() } else { "Battlefield" }
                $gWe    = ([string]$gw.we).Trim()
                $gWs    = if ($gw.ws) { ([string]$gw.ws).Trim() } else { ([DateTime]::Parse($gWe)).AddDays(-6).ToString("yyyy-MM-dd") }
                $gKey   = "$gStore|$gWe"

                $gHrGrid = $null
                if ($gw.hrStatus -eq "VALID" -and $gw.hrGrid) {
                    $tmpGrid = @()
                    foreach ($hRow in @($gw.hrGrid)) {
                        $tmpGrid += ,(To-NumArray7 $hRow)
                    }
                    if ($tmpGrid.Count -ge 13) { $gHrGrid = $tmpGrid[0..12] }
                }

                $gSups = @()
                foreach ($gs in @($gw.grSups)) {
                    if (-not $gs -or -not $gs.sup) { continue }
                    $gSups += [PSCustomObject]@{
                        sup  = [string]$gs.sup
                        amt  = To-SafeDbl $gs.amt
                        food = [bool]$gs.food
                    }
                }

                $gPc = @()
                foreach ($gpItem in @($gw.pcItems)) {
                    if (-not $gpItem) { continue }
                    $gPc += [PSCustomObject]@{
                        we    = $gWe
                        store = $gStore
                        dt    = if ($gpItem.dt) { [string]$gpItem.dt } else { $gWe }
                        day   = if ($gpItem.day) { [string]$gpItem.day } else { "" }
                        desc  = if ($gpItem.desc) { [string]$gpItem.desc } else { "Petty Cash Item" }
                        cat   = if ($gpItem.cat) { [string]$gpItem.cat } else { Classify-PettyCash ([string]$gpItem.desc) }
                        cost  = To-SafeDbl $gpItem.cost
                    }
                }

                $gRotStaff = @()
                foreach ($rs in @($gw.rotStaff)) {
                    if (-not $rs -or -not $rs.n) { continue }
                    $shArr = @("","","","","","","")
                    $rawSh = @($rs.sh)
                    for ($si = 0; $si -lt [Math]::Min(7, $rawSh.Count); $si++) { $shArr[$si] = [string]$rawSh[$si] }
                    $gRotStaff += [PSCustomObject]@{
                        n  = [string]$rs.n
                        r  = if ($rs.r) { [string]$rs.r } else { "" }
                        sh = $shArr
                        fc = To-SafeDbl $rs.fc
                        ac = To-SafeDbl $rs.ac
                    }
                }

                $gWaste = @()
                foreach ($wi in @($gw.wasteItems)) {
                    if (-not $wi) { continue }
                    $gWaste += [PSCustomObject]@{
                        we     = $gWe
                        store  = $gStore
                        dt     = if ($wi.dt) { [string]$wi.dt } else { $gWe }
                        day    = if ($wi.day) { [string]$wi.day } else { "" }
                        prod   = if ($wi.prod) { [string]$wi.prod } else { "Wastage Item" }
                        cat    = if ($wi.cat) { [string]$wi.cat } else { "Other" }
                        reason = if ($wi.reason) { [string]$wi.reason } else { "" }
                        qty    = To-SafeDbl $wi.qty
                        sVal   = To-SafeDbl $wi.sVal
                        oCst   = To-SafeDbl $wi.oCst
                    }
                }

                $gRefs = @()
                foreach ($ri in @($gw.refundItems)) {
                    if (-not $ri) { continue }
                    $gRefs += [PSCustomObject]@{
                        we     = $gWe
                        store  = $gStore
                        dt     = if ($ri.dt) { [string]$ri.dt } else { $gWe }
                        day    = if ($ri.day) { [string]$ri.day } else { "" }
                        ref    = if ($ri.ref) { [string]$ri.ref } else { "" }
                        prod   = if ($ri.prod) { [string]$ri.prod } else { "Refund" }
                        reason = if ($ri.reason) { [string]$ri.reason } else { "" }
                        auth   = if ($ri.auth) { [string]$ri.auth } else { "" }
                        val    = To-SafeDbl $ri.val
                    }
                }

                $gFoodPur = To-SafeDbl $gw.foodPurch
                $gFoodUse = if ($null -ne $gw.foodUsage -and (To-SafeDbl $gw.foodUsage) -gt 0) { To-SafeDbl $gw.foodUsage } else { $gFoodPur }
                $gGpPct   = if ($null -ne $gw.gpPct -and "$($gw.gpPct)" -ne "") { [Math]::Round([double]$gw.gpPct, 1) } else { $null }

                $wdbByKey[$gKey] = [PSCustomObject]@{
                    id           = $gKey
                    store        = $gStore
                    src          = "gsheet"
                    sheetUrl     = if ($gw.sheetUrl) { [string]$gw.sheetUrl } else { "" }
                    completedBy  = if ($gw.completedBy) { [string]$gw.completedBy } else { "" }
                    we           = $gWe
                    ws           = $gWs
                    m            = $gWe.Substring(0, 7)
                    file         = if ($gw.file) { [string]$gw.file } else { "Google Sheet WDB" }
                    folder       = if ($gw.folder) { [string]$gw.folder } else { $googleSyncMeta.folderName }
                    hasSales     = [bool]$gw.hasSales
                    gross        = To-SafeDbl $gw.gross
                    net          = To-SafeDbl $gw.net
                    vat          = To-SafeDbl $gw.vat
                    card         = To-SafeDbl $gw.card
                    pc           = To-SafeDbl $gw.pc
                    cash         = To-SafeDbl $gw.cash
                    actCash      = To-SafeDbl $gw.actCash
                    cashVar      = To-SafeDbl $gw.cashVar
                    underBank    = To-SafeDbl $gw.underBank
                    overBank     = To-SafeDbl $gw.overBank
                    fcSales      = To-SafeDbl $gw.fcSales
                    dFc          = To-NumArray7 $gw.dFc
                    dSales       = To-NumArray7 $gw.dSales
                    dNet         = To-NumArray7 $gw.dNet
                    dCard        = To-NumArray7 $gw.dCard
                    dExp         = To-NumArray7 $gw.dExp
                    dCash        = To-NumArray7 $gw.dCash
                    hrStatus     = if ($gw.hrStatus) { [string]$gw.hrStatus } else { "EMPTY" }
                    hrTotal      = To-SafeDbl $gw.hrTotal
                    hrGrid       = $gHrGrid
                    foodPurch    = $gFoodPur
                    foodUsage    = $gFoodUse
                    nonFoodPurch = To-SafeDbl $gw.nonFoodPurch
                    goodsTotal   = To-SafeDbl $gw.goodsTotal
                    gpPct        = $gGpPct
                    grSups       = $gSups
                    pcItems      = $gPc
                    rotFc        = To-SafeDbl $gw.rotFc
                    rotAct       = To-SafeDbl $gw.rotAct
                    rotOp        = To-SafeDbl $gw.rotOp
                    rotFcDay     = To-NumArray7 $gw.rotFcDay
                    rotActDay    = To-NumArray7 $gw.rotActDay
                    rotStaff     = $gRotStaff
                    wasteQty     = To-SafeDbl $gw.wasteQty
                    wasteSales   = To-SafeDbl $gw.wasteSales
                    wasteCost    = To-SafeDbl $gw.wasteCost
                    wasteItems   = $gWaste
                    refundCnt    = if ($gw.refundCnt) { [int]$gw.refundCnt } else { 0 }
                    refundVal    = To-SafeDbl $gw.refundVal
                    refundItems  = $gRefs
                }
                $gMerged++
            }
            $googleSyncMeta.weeksCount = $gMerged
        }
    } catch {
        Write-BuildLog ("Warning: Could not parse WDB\google_wdb_sync.json: " + $_.Exception.Message)
    }
}

$wdbWeeksSorted = @($wdbByKey.Values | Sort-Object we, store)

# Dynamic cross-week stale Hourly Figures detection (catches repeated template totals carried forward across weeks)
$seenHrTotals = @{}
foreach ($pw in $wdbWeeksSorted) {
    if ($pw.hrStatus -eq "VALID" -and $pw.hrTotal -gt 0) {
        $hrKey = [string]([Math]::Round([double]$pw.hrTotal, 1))
        if ($seenHrTotals.ContainsKey($hrKey) -and [Math]::Abs([double]$pw.hrTotal - [double]$pw.gross) -gt 50.0) {
            $pw.hrStatus = "STALE_TEMPLATE"
            $pw.hrGrid   = $null
        } else {
            $seenHrTotals[$hrKey] = $pw.we
        }
    }
}

$xlsWeeksCount = @($wdbWeeksSorted | Where-Object { $_.src -in @("xls", "xlsx") }).Count
$xlsxWeeksCount = @($wdbWeeksSorted | Where-Object { $_.src -eq "xlsx" }).Count
$googleWeeksCount = @($wdbWeeksSorted | Where-Object { $_.src -eq "gsheet" }).Count

foreach ($pw in $wdbWeeksSorted) {
    foreach ($pi in @($pw.pcItems)) { if ($pi) { [void]$allPcItems.Add($pi) } }
    foreach ($gs in @($pw.grSups)) {
        if (-not $gs) { continue }
        [void]$allGrExport.Add([PSCustomObject]@{
            Store = $pw.store; WeekEnding = $pw.we; Source = $pw.src; File = $pw.file; Supplier = $gs.sup
            Type = if ($gs.food) { "Food & Drink" } else { "Non-Food" }; Amount = $gs.amt
        })
    }
    foreach ($wi in @($pw.wasteItems)) { if ($wi) { [void]$allWasteItems.Add($wi) } }
    foreach ($ri in @($pw.refundItems)) { if ($ri) { [void]$allRefundItems.Add($ri) } }
}

# Compute aggregated genuine Hourly x Day-of-Week Heatmap (dividing each day ONLY by populated days!)
$hourLabels = @("Before 08:00","08:00-09:00","09:00-10:00","10:00-11:00","11:00-12:00","12:00-13:00","13:00-14:00","14:00-15:00","15:00-16:00","16:00-17:00","17:00-18:00","18:00-19:00","19:00-20:00")
$hrSum = @(); $hrMax = @()
for ($h = 0; $h -lt 13; $h++) {
    $hrSum += ,@(0.0,0.0,0.0,0.0,0.0,0.0,0.0)
    $hrMax += ,@(0.0,0.0,0.0,0.0,0.0,0.0,0.0)
}
$dayPopCount = @(0,0,0,0,0,0,0)
$validHrWeeks = 0; $staleHrWeeks = 0
foreach ($w in $wdbWeeksSorted) {
    if ($w.hrStatus -eq "STALE_TEMPLATE") { $staleHrWeeks++; continue }
    if ($w.hrStatus -ne "VALID" -or -not $w.hrGrid) { continue }
    $validHrWeeks++
    for ($d = 0; $d -lt 7; $d++) {
        $dSum = 0.0
        for ($h = 0; $h -lt 13; $h++) { $dSum += $w.hrGrid[$h][$d] }
        if ($dSum -gt 20) {
            $dayPopCount[$d]++
            for ($h = 0; $h -lt 13; $h++) {
                $v = $w.hrGrid[$h][$d]
                $hrSum[$h][$d] += $v
                if ($v -gt $hrMax[$h][$d]) { $hrMax[$h][$d] = $v }
            }
        }
    }
}
$hrAvgGrid = @()
for ($h = 0; $h -lt 13; $h++) {
    $rowAvg = @()
    for ($d = 0; $d -lt 7; $d++) {
        $cnt = $dayPopCount[$d]
        $rowAvg += if ($cnt -gt 0) { [Math]::Round($hrSum[$h][$d] / $cnt, 2) } else { 0.0 }
    }
    $hrAvgGrid += ,$rowAvg
}

# Export clean WDB CSV datasets to 04_Exports_and_Data
$wdbWkCsv = Join-Path $exportDir "Spill_The_Beans_WDB_Weekly.csv"
$wdbPcCsv = Join-Path $exportDir "Spill_The_Beans_WDB_PettyCash.csv"
$wdbGrCsv = Join-Path $exportDir "Spill_The_Beans_WDB_GoodsReceived.csv"
$wdbWsCsv = Join-Path $exportDir "Spill_The_Beans_WDB_Wastage.csv"
$wdbRfCsv = Join-Path $exportDir "Spill_The_Beans_WDB_Refunds.csv"

@($wdbWeeksSorted | ForEach-Object {
    [PSCustomObject]@{
        Store = $_.store; Source = $_.src; WeekStart = $_.ws; WeekEnding = $_.we; Month = $_.m; File = $_.file
        HasSales = $_.hasSales; ForecastSales = $_.fcSales; GrossSales = $_.gross; NetSales = $_.net; VAT = $_.vat
        CardTakings = $_.card; PettyCash = $_.pc; CashToBank = $_.cash; ActualCashBanked = $_.actCash; CashVariance = $_.cashVar
        FoodPurchases = $_.foodPurch; FoodUsage = $_.foodUsage; NonFoodPurchases = $_.nonFoodPurch; FoodGP_Pct = $_.gpPct
        WastageSalesVal = $_.wasteSales; WastageOpsCost = $_.wasteCost; RefundCount = $_.refundCnt; RefundValue = $_.refundVal
        HourlyStatus = $_.hrStatus; RotaForecastHrs = $_.rotFc; RotaActualHrs = $_.rotAct; RotaOperationalHrs = $_.rotOp
    }
}) | Export-Csv -Path $wdbWkCsv -NoTypeInformation -Encoding UTF8
@($allPcItems | Sort-Object dt) | Export-Csv -Path $wdbPcCsv -NoTypeInformation -Encoding UTF8
@($allGrExport | Sort-Object WeekEnding, Store, Supplier) | Export-Csv -Path $wdbGrCsv -NoTypeInformation -Encoding UTF8
if ($allWasteItems.Count -gt 0) {
    @($allWasteItems | Sort-Object dt) | Export-Csv -Path $wdbWsCsv -NoTypeInformation -Encoding UTF8
}
if ($allRefundItems.Count -gt 0) {
    @($allRefundItems | Sort-Object dt) | Export-Csv -Path $wdbRfCsv -NoTypeInformation -Encoding UTF8
}

# Export updated 12-Month Forecast CSV (Dec 2026 - Nov 2027) anchored to WDB Full-Year Till Actuals
$fcCsvPath = Join-Path $exportDir "Spill_The_Beans_12M_Forecast_New_Menu.csv"
try {
    $ttmBankTxns = @($classified | Where-Object { $_.month -ge "2025-11" -and $_.month -le "2026-10" })
    $bankTtmRev  = ($ttmBankTxns | Where-Object { $_.paidIn -gt 0 -and $_.flowType -eq "Operating Income" } | Measure-Object -Property paidIn -Sum).Sum
    $bankTtmCogs = ($ttmBankTxns | Where-Object { $_.withdrawn -gt 0 -and $_.category -in @("Food & Drink COGS","Packaging & Disposables") } | Measure-Object -Property withdrawn -Sum).Sum
    $bankTtmPay  = ($ttmBankTxns | Where-Object { $_.withdrawn -gt 0 -and $_.category -eq "Payroll & Wages" } | Measure-Object -Property withdrawn -Sum).Sum
    $bankTtmFees = ($ttmBankTxns | Where-Object { $_.withdrawn -gt 0 -and $_.category -eq "Card & Bank Fees" } | Measure-Object -Property withdrawn -Sum).Sum
    $otherFcCats = @("Equipment & Maintenance","Contractors & Misc Transfers","Business Credit Card","Professional & Legal","Admin & Supplies","Hospitality & Misc Card")
    $bankTtmOth  = ($ttmBankTxns | Where-Object { $_.withdrawn -gt 0 -and $_.category -in $otherFcCats } | Measure-Object -Property withdrawn -Sum).Sum

    # Build WDB daily calendar-month aggregation (Battlefield sales weeks)
    $wdbMoDaily = @{}
    foreach ($pw in $wdbWeeksSorted) {
        if ($pw.store -ne "Battlefield" -or -not $pw.hasSales) { continue }
        $wsDt2 = [DateTime]::Parse($pw.ws)
        for ($di = 0; $di -lt 7; $di++) {
            $ym2 = $wsDt2.AddDays($di).ToString("yyyy-MM")
            if (-not $wdbMoDaily.ContainsKey($ym2)) {
                $wdbMoDaily[$ym2] = [PSCustomObject]@{ covered = 0; grs = 0.0; pc = 0.0 }
            }
            $wdbMoDaily[$ym2].covered += 1
            $wdbMoDaily[$ym2].grs     += [double]$pw.dSales[$di]
            $wdbMoDaily[$ym2].pc      += [double]$pw.dExp[$di]
        }
    }
    $validWdbMos = @($wdbMoDaily.Keys | Where-Object { $wdbMoDaily[$_].covered -ge 14 } | Sort-Object)
    $fcSeason = @{}
    $fcAvgRev = $bankTtmRev / 12.0
    $fcCogsRatio = if ($bankTtmRev -gt 0) { $bankTtmCogs / $bankTtmRev } else { 0.258 }
    $fcFeeRatio  = if ($bankTtmRev -gt 0) { $bankTtmFees / $bankTtmRev } else { 0.015 }
    if ($validWdbMos.Count -ge 12) {
        $last12 = $validWdbMos[($validWdbMos.Count - 12)..($validWdbMos.Count - 1)]
        $wTot12 = 0.0; $wPc12 = 0.0; $moRevMap = @{}
        foreach ($ym2 in $last12) {
            $yy = [int]$ym2.Substring(0,4); $mm = [int]$ym2.Substring(5,2)
            $calDays = [DateTime]::DaysInMonth($yy, $mm)
            $dObj = $wdbMoDaily[$ym2]
            $sc = if ($dObj.covered -lt $calDays) { $calDays / [double]$dObj.covered } else { 1.0 }
            $rVal = $dObj.grs * $sc
            $moRevMap[$ym2] = $rVal
            $wTot12 += $rVal
            $wPc12  += ($dObj.pc * $sc)
        }
        $fcAvgRev = $wTot12 / 12.0
        $fcCogsRatio = ($bankTtmCogs + $wPc12) / $wTot12
        $fcFeeRatio  = $bankTtmFees / $wTot12
        foreach ($ym2 in $last12) {
            $cm2 = [int]$ym2.Substring(5,2)
            $fcSeason[$cm2] = $moRevMap[$ym2] / $fcAvgRev
        }
    }

    $fcBasePay = $bankTtmPay / 12.0
    $fcAvgOth  = $bankTtmOth / 12.0
    $fcOpenBal = if ($classified.Count -gt 0) { [double]$classified[$classified.Count - 1].balance } else { 8507.62 }
    $fcMonthsOut = @("2026-12","2027-01","2027-02","2027-03","2027-04","2027-05","2027-06","2027-07","2027-08","2027-09","2027-10","2027-11")
    $fcRowsOut = New-Object System.Collections.ArrayList
    foreach ($ymF in $fcMonthsOut) {
        $cmF = [int]$ymF.Substring(5,2)
        $sIdx = if ($fcSeason.ContainsKey($cmF)) { [double]$fcSeason[$cmF] } else { 1.0 }
        $volRev = $fcAvgRev * $sIdx
        $projRev = [Math]::Round($volRev * 1.055, 2)
        $cogsOut = [Math]::Round($volRev * $fcCogsRatio * 1.04, 2)
        $payOut  = [Math]::Round(($fcBasePay * (0.65 + 0.35 * $sIdx) * 1.03) + 548.0, 2)
        $rentOut = if ($cmF -in @(12,3,6,9)) { 7000.0 } else { 0.0 }
        $utilOut = 1910.0
        $incVat  = [Math]::Max(0.0, $projRev - $volRev) / 6.0
        $taxOut  = [Math]::Round(3840.0 + $incVat, 2)
        $othOut  = [Math]::Round(($projRev * $fcFeeRatio) + $fcAvgOth, 2)
        $totOut  = [Math]::Round($cogsOut + $payOut + $rentOut + $utilOut + $taxOut + $othOut, 2)
        $opProf  = [Math]::Round($projRev - $totOut, 2)
        $dirDraw = 2300.0
        $netMove = [Math]::Round($opProf - $dirDraw, 2)
        $closeB  = [Math]::Round($fcOpenBal + $netMove, 2)
        [void]$fcRowsOut.Add([PSCustomObject]@{
            Month                   = $ymF
            SeasonalityIdx          = [Math]::Round($sIdx, 4)
            OpeningBalance          = [Math]::Round($fcOpenBal, 2)
            ProjectedRevenue        = $projRev
            COGS_And_Packaging      = $cogsOut
            Payroll                 = $payOut
            Rent                    = $rentOut
            Utilities_And_Waste     = $utilOut
            HMRC_And_IncrementalVAT = $taxOut
            Fees_And_OtherOpEx      = $othOut
            TotalOperatingOutflows  = $totOut
            OperatingCashProfit     = $opProf
            DirectorTakeHome        = $dirDraw
            NetCashMovement         = $netMove
            ClosingBalance          = $closeB
        })
        $fcOpenBal = $closeB
    }
    $fcRowsOut | Export-Csv -Path $fcCsvPath -NoTypeInformation -Encoding UTF8
} catch {
    Write-BuildLog ("Warning: Could not export 12M Forecast CSV: " + $_.Exception.Message)
}

# Build compact per-week JSON (keep hrGrid for dynamic store/month heatmaps; keep itemized pettyCash/wastage/refunds globally)
$compactWdbWeeks = @($wdbWeeksSorted | ForEach-Object {
    [PSCustomObject]@{
        id = $_.id; store = $_.store; src = $_.src; url = $_.sheetUrl; by = $_.completedBy
        we = $_.we; ws = $_.ws; m = $_.m; file = $_.file; hs = $_.hasSales
        grs = $_.gross; net = $_.net; vat = $_.vat; card = $_.card; pc = $_.pc
        cash = $_.cash; aCash = $_.actCash; cVar = $_.cashVar; uBnk = $_.underBank; oBnk = $_.overBank
        fcS = $_.fcSales; dFc = $_.dFc
        dS = $_.dSales; dC = $_.dCard; dE = $_.dExp; dK = $_.dCash
        hrSt = $_.hrStatus; hrTot = $_.hrTotal; hrG = $_.hrGrid
        fPur = $_.foodPurch; fUse = $_.foodUsage; nfPur = $_.nonFoodPurch; gTot = $_.goodsTotal; gp = $_.gpPct
        sups = @($_.grSups)
        rFc = $_.rotFc; rAct = $_.rotAct; rOp = $_.rotOp
        rFcD = $_.rotFcDay; rActD = $_.rotActDay; rStaff = @($_.rotStaff)
        wQty = $_.wasteQty; wSales = $_.wasteSales; wCost = $_.wasteCost
        refCnt = $_.refundCnt; refVal = $_.refundVal
    }
})

# Build embedded JSON and inject into dashboard template
$compactTxns = @($classified | ForEach-Object {
    [PSCustomObject]@{
        id = $_.id; d = $_.date; m = $_.month; desc = $_.description
        in = $_.paidIn; out = $_.withdrawn; bal = $_.balance
        ft = $_.flowType; cat = $_.category; sub = $_.subcat
        sup = $_.supplier; beh = $_.costBehavior
    }
})

# ===================== MENU COSTING CSV LOADER =====================
$menuCsvPath = Join-Path $exportDir "Spill_The_Beans_Menu_Costing.csv"
$menuItems = New-Object System.Collections.ArrayList
if (Test-Path $menuCsvPath) {
    $idxM = 1
    foreach ($row in @(Import-Csv -Path $menuCsvPath)) {
        if (-not $row.Item) { continue }
        $price = try { [Math]::Round([double]$row.MenuPriceIncVat, 2) } catch { 0.0 }
        $cost  = try { [Math]::Round([double]$row.EstIngredientCost, 2) } catch { 0.0 }
        [void]$menuItems.Add([PSCustomObject]@{
            id    = $idxM++
            cat   = $row.Category.Trim()
            item  = $row.Item.Trim()
            vr    = $row.SizeOrVariant.Trim()
            price = $price
            cost  = $cost
            sup   = $row.PrimarySupplier.Trim()
            notes = $row.DietaryNotes.Trim()
            audit = $row.PriceAuditNote.Trim()
        })
    }
}

# ===================== COMPANY DEBT CSV LOADER =====================
$debtCsvPath = Join-Path $exportDir "Spill_The_Beans_Company_Debt.csv"
$debtItems = New-Object System.Collections.ArrayList
if (Test-Path $debtCsvPath) {
    $idxD = 1
    foreach ($row in @(Import-Csv -Path $debtCsvPath)) {
        if (-not $row.Creditor) { continue }
        $bal = try { [Math]::Round([double]$row.Balance, 2) } catch { 0.0 }
        $pmt = try { [Math]::Round([double]$row.MonthlyPayment, 2) } catch { 0.0 }
        $apr = try { [Math]::Round([double]$row.APR, 2) } catch { 0.0 }
        $inc = if ($row.IncludeInForecast) { ($row.IncludeInForecast.Trim() -match "^(Yes|True|1)$") } else { $true }
        [void]$debtItems.Add([PSCustomObject]@{
            id       = $idxD++
            creditor = $row.Creditor.Trim()
            cat      = if ($row.Category) { $row.Category.Trim() } else { "Other" }
            bal      = $bal
            pmt      = $pmt
            apr      = $apr
            prio     = if ($row.Priority) { $row.Priority.Trim() } else { "Medium" }
            status   = if ($row.Status) { $row.Status.Trim() } else { "Active" }
            incFc    = $inc
            notes    = if ($row.Notes) { $row.Notes.Trim() } else { "" }
        })
    }
}

# ===================== DOUBLE-ENTRY BOOKKEEPING ENGINE =====================
$doubleEntryEnginePath = Join-Path $autoDir "DoubleEntryEngine.ps1"
$bookkeepingSnapshot = $null
if (Test-Path $doubleEntryEnginePath) {
    . $doubleEntryEnginePath
    $adjJsonPath = Join-Path $exportDir "double_entry_adjustments.json"
    $bookkeepingSnapshot = Invoke-DoubleEntryBookkeeping `
        -Statements $stmtSummaryObjs `
        -Transactions $classified `
        -PayrollRuns $compactPayrollRuns `
        -HolidayBalances @($holidayBalances) `
        -WdbWeeks $compactWdbWeeks `
        -AdjustmentsPath $adjJsonPath `
        -ExportDir $exportDir
}

$payload = [PSCustomObject]@{
    account = [PSCustomObject]@{
        name = "SPILL THE BEANS BATTLEFIELD LTD"
        type = "Business Current Account"
    }
    statements = $stmtSummaryObjs
    excluded = @($excludedList)
    txns = $compactTxns
    payroll = [PSCustomObject]@{
        filesCount = $compactPayrollRuns.Count
        uniqueRunsCount = $uniqueRunsCount
        duplicateFilesCount = $dupRunsCount
        taxYears = @($tyDirs | ForEach-Object { $_.Name })
        runs = $compactPayrollRuns
        holidayBalances = @($holidayBalances)
        auditNotes = @($auditNotes)
    }
    wdb = [PSCustomObject]@{
        weeksCount = $compactWdbWeeks.Count
        xlsWeeksCount = $xlsWeeksCount
        xlsxWeeksCount = $xlsxWeeksCount
        googleWeeksCount = $googleWeeksCount
        excludedCount = $wdbExcluded.Count
        validHrWeeks = $validHrWeeks
        staleHrWeeks = $staleHrWeeks
        dayPopCount = $dayPopCount
        hourLabels = $hourLabels
        hrAvgGrid = $hrAvgGrid
        hrMaxGrid = $hrMax
        weeks = $compactWdbWeeks
        pettyCash = @($allPcItems | Sort-Object dt)
        wastage = @($allWasteItems | Sort-Object dt)
        refunds = @($allRefundItems | Sort-Object dt)
        excluded = @($wdbExcluded)
        googleSync = $googleSyncMeta
    }
    menu = [PSCustomObject]@{
        itemsCount = $menuItems.Count
        vatRate = 0.20
        items = @($menuItems)
    }
    debt = [PSCustomObject]@{
        itemsCount = $debtItems.Count
        items = @($debtItems)
    }
    bookkeeping = $bookkeepingSnapshot
}

$jsonData = $payload | ConvertTo-Json -Depth 10 -Compress
$tplHtml  = [System.IO.File]::ReadAllText($templatePath, [System.Text.Encoding]::UTF8)
if ($tplHtml.IndexOf("/*__DATA_PLACEHOLDER__*/") -lt 0) {
    throw "Template placeholder /*__DATA_PLACEHOLDER__*/ not found in $templatePath"
}
$finalHtml = $tplHtml.Replace("/*__DATA_PLACEHOLDER__*/", $jsonData)
$tmpHtml = "$htmlOutPath.tmp"
[System.IO.File]::WriteAllText($tmpHtml, $finalHtml, [System.Text.Encoding]::UTF8)
Move-Item -LiteralPath $tmpHtml -Destination $htmlOutPath -Force

# Also keep web-app/public/business-dashboard.html synced (with PWA embed bridge) if web-app exists
$webAppPublicHtml = Join-Path $RootDir "web-app\public\business-dashboard.html"
$webAppSyncPy     = Join-Path $RootDir "web-app\scripts\sync_workspace_data.py"
if (Test-Path (Split-Path $webAppPublicHtml -Parent)) {
    try {
        $pwaHtml = $finalHtml
        if (Test-Path $webAppSyncPy) {
            $syncSrc = [System.IO.File]::ReadAllText($webAppSyncPy, [System.Text.Encoding]::UTF8)
            $mBridge = [regex]::Match($syncSrc, 'EMBED_BRIDGE_SNIPPET\s*=\s*"""(.*?)"""', [System.Text.RegularExpressions.RegexOptions]::Singleline)
            if ($mBridge.Success -and $pwaHtml.IndexOf("<!-- STB Unified PWA Embed Bridge -->") -lt 0) {
                $bridgeCode = $mBridge.Groups[1].Value
                $bodyIdx = $pwaHtml.LastIndexOf("</body>", [System.StringComparison]::OrdinalIgnoreCase)
                if ($bodyIdx -ge 0) {
                    $pwaHtml = $pwaHtml.Substring(0, $bodyIdx) + $bridgeCode + "`n" + $pwaHtml.Substring($bodyIdx)
                } else {
                    $pwaHtml = $pwaHtml + $bridgeCode
                }
            }
        }
        $tmpPwa = "$webAppPublicHtml.tmp"
        [System.IO.File]::WriteAllText($tmpPwa, $pwaHtml, [System.Text.Encoding]::UTF8)
        Move-Item -LiteralPath $tmpPwa -Destination $webAppPublicHtml -Force
    } catch {
        Write-BuildLog ("Warning: Could not sync web-app/public/business-dashboard.html: " + $_.Exception.Message)
    }
}

$kb = [Math]::Round((Get-Item $htmlOutPath).Length / 1024, 1)
$bkLog = if ($bookkeepingSnapshot) {
    " | DoubleEntry=$($bookkeepingSnapshot.summary.checksPass)/$($bookkeepingSnapshot.summary.checksTotal) Pass (Fail=$($bookkeepingSnapshot.summary.checksFail), TBVar=£$($bookkeepingSnapshot.cashSnapshot.tbVariance))"
} else { "" }
Write-BuildLog ("Rebuilt Spill_The_Beans_Finance_Management.html ({0} KB) & CSV exports | Statements={1} | Txns={2} | PayrollFiles={3} (Unique={4}) | WDBWeeks={5} | MenuItems={6} | ReconciliationErrors={7}{8}" -f $kb, $statements.Count, $classified.Count, $compactPayrollRuns.Count, $uniqueRunsCount, $compactWdbWeeks.Count, $menuItems.Count, $totalErrors, $bkLog)
