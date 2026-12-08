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
            account = "10997085 (Personal Reward A/C)"
            reason = "Personal account archived separately in 01_Bank_Statements\Personal_10997085"
        })
    }
}
if (Test-Path $quarantineDir) {
    foreach ($qf in @(Get-ChildItem -Path $quarantineDir -File | Sort-Object Name)) {
        $acctLabel = if ($qf.Name -match "10997085") { "10997085 (Personal Reward A/C)" } elseif ($qf.Name -match "19241641") { "19241641 (Business Current A/C)" } else { "Other / Duplicate" }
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

# Export clean CSV datasets to 04_Exports_and_Data
if (-not (Test-Path $exportDir)) { New-Item -ItemType Directory -Path $exportDir -Force | Out-Null }
$txnCsvPath  = Join-Path $exportDir "Spill_The_Beans_Transactions_Reconciled.csv"
$stmtCsvPath = Join-Path $exportDir "Spill_The_Beans_Statements_Audit.csv"
$classified | Export-Csv -Path $txnCsvPath -NoTypeInformation -Encoding UTF8
$stmtSummaryObjs | Export-Csv -Path $stmtCsvPath -NoTypeInformation -Encoding UTF8

# Build embedded JSON and inject into dashboard template
$compactTxns = @($classified | ForEach-Object {
    [PSCustomObject]@{
        id = $_.id; d = $_.date; m = $_.month; desc = $_.description
        in = $_.paidIn; out = $_.withdrawn; bal = $_.balance
        ft = $_.flowType; cat = $_.category; sub = $_.subcat
        sup = $_.supplier; beh = $_.costBehavior
    }
})

$payload = [PSCustomObject]@{
    account = [PSCustomObject]@{
        name = "SPILL THE BEANS BATTLEFIELD LTD"
        type = "Business Current Account"
        bank = "Royal Bank of Scotland"
        sortCode = "83-20-22"
        accountNo = "19241641"
        iban = "GB14RBOS83202219241641"
    }
    statements = $stmtSummaryObjs
    excluded = @($excludedList)
    txns = $compactTxns
}

$jsonData = $payload | ConvertTo-Json -Depth 5 -Compress
$tplHtml  = [System.IO.File]::ReadAllText($templatePath, [System.Text.Encoding]::UTF8)
if ($tplHtml.IndexOf("/*__DATA_PLACEHOLDER__*/") -lt 0) {
    throw "Template placeholder /*__DATA_PLACEHOLDER__*/ not found in $templatePath"
}
$finalHtml = $tplHtml.Replace("/*__DATA_PLACEHOLDER__*/", $jsonData)
$tmpHtml = "$htmlOutPath.tmp"
[System.IO.File]::WriteAllText($tmpHtml, $finalHtml, [System.Text.Encoding]::UTF8)
Move-Item -LiteralPath $tmpHtml -Destination $htmlOutPath -Force

$kb = [Math]::Round((Get-Item $htmlOutPath).Length / 1024, 1)
Write-BuildLog ("Rebuilt Spill_The_Beans_Finance_Management.html ({0} KB) & CSV exports | Statements={1} | Txns={2} | ReconciliationErrors={3}" -f $kb, $statements.Count, $classified.Count, $totalErrors)
