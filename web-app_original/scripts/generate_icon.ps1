# Generates c:\Cafe Finance\web-app\public\spill-the-beans.ico
# Matching Spill The Beans Deep Espresso-Pine & Botanical Sage palette (#17231E, #23372F, #2E4A3E, #4A9477, #C9E0D3, #F2F6F4)
param(
    [string]$OutPath = (Join-Path $PSScriptRoot "..\public\spill-the-beans.ico")
)

Add-Type -AssemblyName System.Drawing

function New-RoundedRectPath {
    param([float]$X, [float]$Y, [float]$W, [float]$H, [float]$R)
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $R * 2
    $path.AddArc($X, $Y, $d, $d, 180, 90)
    $path.AddArc($X + $W - $d, $Y, $d, $d, 270, 90)
    $path.AddArc($X + $W - $d, $Y + $H - $d, $d, $d, 0, 90)
    $path.AddArc($X, $Y + $H - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    return $path
}

function Render-IconPngBytes {
    param([int]$Size)

    $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear([System.Drawing.Color]::Transparent)

    $s = $Size / 512.0

    # Background rounded square with pine gradient (#17231E -> #23372F -> #2E4A3E)
    $bgPath = New-RoundedRectPath -X (8 * $s) -Y (8 * $s) -W (496 * $s) -H (496 * $s) -R (112 * $s)
    $gradBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        (New-Object System.Drawing.PointF(0, 0)),
        (New-Object System.Drawing.PointF($Size, $Size)),
        ([System.Drawing.ColorTranslator]::FromHtml("#17231E")),
        ([System.Drawing.ColorTranslator]::FromHtml("#2E4A3E"))
    )
    $blend = New-Object System.Drawing.Drawing2D.ColorBlend(3)
    $blend.Colors = @(
        [System.Drawing.ColorTranslator]::FromHtml("#17231E"),
        [System.Drawing.ColorTranslator]::FromHtml("#23372F"),
        [System.Drawing.ColorTranslator]::FromHtml("#2E4A3E")
    )
    $blend.Positions = @(0.0, 0.58, 1.0)
    $gradBrush.InterpolationColors = $blend
    $g.FillPath($gradBrush, $bgPath)

    # Inner botanical sage frame (#4A9477 @ 70% opacity)
    if ($Size -ge 32) {
        $borderPath = New-RoundedRectPath -X (32 * $s) -Y (32 * $s) -W (448 * $s) -H (448 * $s) -R (90 * $s)
        $sageBorderColor = [System.Drawing.Color]::FromArgb(180, 0x4A, 0x94, 0x77)
        $borderPen = New-Object System.Drawing.Pen($sageBorderColor, [Math]::Max(1.2, 10 * $s))
        $g.DrawPath($borderPen, $borderPath)
        $borderPen.Dispose()
        $borderPath.Dispose()
    }

    # Translate to match icon.svg (106, 128)
    $ox = 106.0 * $s
    $oy = 128.0 * $s

    # Coffee cup body (#F2F6F4)
    $cupPath = New-Object System.Drawing.Drawing2D.GraphicsPath
    $cupPath.AddLine($ox + 40 * $s, $oy + 96 * $s, $ox + 224 * $s, $oy + 96 * $s)
    $cupPath.AddLine($ox + 224 * $s, $oy + 96 * $s, $ox + 224 * $s, $oy + 200 * $s)
    $cupPath.AddBezier(
        ($ox + 224 * $s), ($oy + 200 * $s),
        ($ox + 224 * $s), ($oy + 248 * $s),
        ($ox + 186 * $s), ($oy + 286 * $s),
        ($ox + 132 * $s), ($oy + 286 * $s)
    )
    $cupPath.AddBezier(
        ($ox + 132 * $s), ($oy + 286 * $s),
        ($ox + 78 * $s), ($oy + 286 * $s),
        ($ox + 40 * $s), ($oy + 248 * $s),
        ($ox + 40 * $s), ($oy + 200 * $s)
    )
    $cupPath.CloseFigure()
    $cupBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#F2F6F4"))
    $g.FillPath($cupBrush, $cupPath)

    # Coffee cup handle (#F2F6F4 stroke)
    $handlePath = New-Object System.Drawing.Drawing2D.GraphicsPath
    $handlePath.AddLine($ox + 220 * $s, $oy + 124 * $s, $ox + 254 * $s, $oy + 124 * $s)
    $handlePath.AddBezier(
        ($ox + 254 * $s), ($oy + 124 * $s),
        ($ox + 276 * $s), ($oy + 124 * $s),
        ($ox + 292 * $s), ($oy + 140 * $s),
        ($ox + 292 * $s), ($oy + 162 * $s)
    )
    $handlePath.AddBezier(
        ($ox + 292 * $s), ($oy + 162 * $s),
        ($ox + 292 * $s), ($oy + 184 * $s),
        ($ox + 276 * $s), ($oy + 200 * $s),
        ($ox + 254 * $s), ($oy + 200 * $s)
    )
    $handlePath.AddLine($ox + 254 * $s, $oy + 200 * $s, $ox + 220 * $s, $oy + 200 * $s)
    $handlePen = New-Object System.Drawing.Pen([System.Drawing.ColorTranslator]::FromHtml("#F2F6F4"), [Math]::Max(1.8, 24 * $s))
    $handlePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $handlePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $handlePen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $g.DrawPath($handlePen, $handlePath)

    # Saucer (#4A9477)
    $saucerPath = New-RoundedRectPath -X ($ox + 26 * $s) -Y ($oy + 302 * $s) -W (212 * $s) -H ([Math]::Max(2.0, 22 * $s)) -R ([Math]::Max(1.0, 11 * $s))
    $sageBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#4A9477"))
    $g.FillPath($sageBrush, $saucerPath)

    # Right botanical leaf (#4A9477)
    $rightLeaf = New-Object System.Drawing.Drawing2D.GraphicsPath
    $rightLeaf.AddBezier(
        ($ox + 132 * $s), ($oy + 76 * $s),
        ($ox + 132 * $s), ($oy + 36 * $s),
        ($ox + 164 * $s), ($oy + 14 * $s),
        ($ox + 196 * $s), ($oy + 14 * $s)
    )
    $rightLeaf.AddBezier(
        ($ox + 196 * $s), ($oy + 14 * $s),
        ($ox + 196 * $s), ($oy + 48 * $s),
        ($ox + 170 * $s), ($oy + 76 * $s),
        ($ox + 132 * $s), ($oy + 76 * $s)
    )
    $rightLeaf.CloseFigure()
    $g.FillPath($sageBrush, $rightLeaf)

    # Left botanical leaf (#C9E0D3)
    $leftLeaf = New-Object System.Drawing.Drawing2D.GraphicsPath
    $leftLeaf.AddBezier(
        ($ox + 126 * $s), ($oy + 76 * $s),
        ($ox + 126 * $s), ($oy + 42 * $s),
        ($ox + 98 * $s), ($oy + 22 * $s),
        ($ox + 72 * $s), ($oy + 22 * $s)
    )
    $leftLeaf.AddBezier(
        ($ox + 72 * $s), ($oy + 22 * $s),
        ($ox + 72 * $s), ($oy + 52 * $s),
        ($ox + 94 * $s), ($oy + 76 * $s),
        ($ox + 126 * $s), ($oy + 76 * $s)
    )
    $leftLeaf.CloseFigure()
    $mintBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#C9E0D3"))
    $g.FillPath($mintBrush, $leftLeaf)

    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $bytes = $ms.ToArray()

    $ms.Dispose()
    $mintBrush.Dispose()
    $leftLeaf.Dispose()
    $rightLeaf.Dispose()
    $sageBrush.Dispose()
    $saucerPath.Dispose()
    $handlePen.Dispose()
    $handlePath.Dispose()
    $cupBrush.Dispose()
    $cupPath.Dispose()
    $gradBrush.Dispose()
    $bgPath.Dispose()
    $g.Dispose()
    $bmp.Dispose()

    return ,([byte[]]$bytes)
}

$sizes = @(16, 24, 32, 48, 64, 128, 256)
$frames = New-Object System.Collections.Generic.List[object]
foreach ($sz in $sizes) {
    [byte[]]$pngBytes = Render-IconPngBytes -Size $sz
    $frames.Add([PSCustomObject]@{
        Size = $sz
        Data = $pngBytes
    })
}

$resolvedOut = [System.IO.Path]::GetFullPath($OutPath)
$outDir = [System.IO.Path]::GetDirectoryName($resolvedOut)
if (-not (Test-Path $outDir)) {
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}

$fs = [System.IO.File]::Create($resolvedOut)
$bw = New-Object System.IO.BinaryWriter($fs)
try {
    # ICONDIR header: reserved (2), type=1 (2), count (2)
    $bw.Write([UInt16]0)
    $bw.Write([UInt16]1)
    $bw.Write([UInt16]$frames.Count)

    $offset = 6 + (16 * $frames.Count)
    foreach ($f in $frames) {
        $dim = if ($f.Size -ge 256) { [byte]0 } else { [byte]$f.Size }
        $bw.Write($dim)              # width
        $bw.Write($dim)              # height
        $bw.Write([byte]0)           # color count
        $bw.Write([byte]0)           # reserved
        $bw.Write([UInt16]1)         # color planes
        $bw.Write([UInt16]32)        # bits per pixel
        $bw.Write([UInt32]$f.Data.Length)
        $bw.Write([UInt32]$offset)
        $offset += $f.Data.Length
    }

    foreach ($f in $frames) {
        [byte[]]$buf = $f.Data
        $bw.Write($buf)
    }
} finally {
    $bw.Dispose()
    $fs.Dispose()
}

Write-Output "Generated icon: $resolvedOut ($((Get-Item $resolvedOut).Length) bytes)"
