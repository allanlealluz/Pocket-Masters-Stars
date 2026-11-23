# tools/preparar-imagem-chefe.ps1
# Prepara a arte enviada para os sprites de chefe: remove fundo branco/cinza (se pedido),
# recorta as bordas transparentes, escala para caber num quadrado e apoia o personagem
# na base (como os sprites da arena).
# Uso:
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools/preparar-imagem-chefe.ps1 `
#       -Source "caminho\arte.png" -Dest "img\bosses\boss_cthulhu.png" -Size 256 [-WhiteBackground]
# -WhiteBackground: preenchimento a partir das bordas de pixels neutros e claros (fundo liso ou texturizado).
param(
    [Parameter(Mandatory = $true)][string]$Source,
    [Parameter(Mandatory = $true)][string]$Dest,
    [int]$Size = 256,
    [switch]$WhiteBackground
)

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Runtime.InteropServices

$img = [System.Drawing.Bitmap]::FromFile((Resolve-Path $Source))
$w = $img.Width
$h = $img.Height
$rect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)

# Cópia gravável: o fundo (quando houver) é removido por preenchimento a partir das bordas.
$work = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$gWork = [System.Drawing.Graphics]::FromImage($work)
$gWork.DrawImage($img, 0, 0, $w, $h)
$gWork.Dispose()

$data = $work.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadWrite, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$bytes = New-Object byte[] ($data.Stride * $h)
[System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)

if ($WhiteBackground) {
    $count = $w * $h
    $near = [System.Boolean[]]::new($count)          # fundo: cinza/branco neutro e claro
    for ($i = 0; $i -lt $count; $i++) {
        $p = $i * 4
        $r = [int]$bytes[$p]; $g = [int]$bytes[$p + 1]; $bl = [int]$bytes[$p + 2]
        $spread = [math]::Max($r, [math]::Max($g, $bl)) - [math]::Min($r, [math]::Min($g, $bl))
        $brightness = ($r + $g + $bl) / 3
        if ($spread -le 14 -and $brightness -ge 100) { $near[$i] = $true }
    }

    # Preenchimento a partir das bordas: só o fundo conectado à borda some (brancos internos ficam).
    $queued = [System.Boolean[]]::new($count)
    $queue = [System.Collections.Generic.Queue[int]]::new()
    $lastRow = ($h - 1) * $w
    for ($x = 0; $x -lt $w; $x++) {
        $topIdx = $x
        $bottomIdx = $lastRow + $x
        if ($near[$topIdx] -and -not $queued[$topIdx]) { $queued[$topIdx] = $true; $queue.Enqueue($topIdx) }
        if ($near[$bottomIdx] -and -not $queued[$bottomIdx]) { $queued[$bottomIdx] = $true; $queue.Enqueue($bottomIdx) }
    }
    for ($y = 0; $y -lt $h; $y++) {
        $row0 = $y * $w
        $row1 = $row0 + $w - 1
        if ($near[$row0] -and -not $queued[$row0]) { $queued[$row0] = $true; $queue.Enqueue($row0) }
        if ($near[$row1] -and -not $queued[$row1]) { $queued[$row1] = $true; $queue.Enqueue($row1) }
    }
    while ($queue.Count -gt 0) {
        $idx = $queue.Dequeue()
        $bytes[$idx * 4 + 3] = 0                     # vira transparente
        $x = $idx % $w
        if ($x -gt 0) {
            $n = $idx - 1
            if ($near[$n] -and -not $queued[$n]) { $queued[$n] = $true; $queue.Enqueue($n) }
        }
        if ($x -lt $w - 1) {
            $n = $idx + 1
            if ($near[$n] -and -not $queued[$n]) { $queued[$n] = $true; $queue.Enqueue($n) }
        }
        if ($idx -ge $w) {
            $n = $idx - $w
            if ($near[$n] -and -not $queued[$n]) { $queued[$n] = $true; $queue.Enqueue($n) }
        }
        if ($idx -lt $count - $w) {
            $n = $idx + $w
            if ($near[$n] -and -not $queued[$n]) { $queued[$n] = $true; $queue.Enqueue($n) }
        }
    }
}

# Bounding box do que é visível (alpha > 8).
$minX = $w; $minY = $h; $maxX = -1; $maxY = -1
for ($y = 0; $y -lt $h; $y++) {
    $row = $y * $data.Stride
    for ($x = 0; $x -lt $w; $x++) {
        if ($bytes[$row + $x * 4 + 3] -gt 8) {
            if ($x -lt $minX) { $minX = $x }
            if ($x -gt $maxX) { $maxX = $x }
            if ($y -lt $minY) { $minY = $y }
            if ($y -gt $maxY) { $maxY = $y }
        }
    }
}
if ($maxX -lt 0) { throw "A imagem '$Source' ficou toda transparente." }

# Refina o recorte: ruído isolado (pixels escuros que sobraram do fundo) não deve
# inflar a caixa e fazer o personagem parecer menor. Ignora linhas/colunas com poucos pixels visíveis.
$minColCount = [math]::Max(4, [int]($h * 0.01))    # coluna real do personagem tem muitos pixels visíveis
$minRowCount = [math]::Max(3, [int]($w * 0.005))   # linha pode ser fina (ponta de chifre), mas não um pixel isolado
$minX2 = $w; $minY2 = $h; $maxX2 = -1; $maxY2 = -1
for ($x = 0; $x -lt $w; $x++) {
    $cnt = 0
    for ($y = 0; $y -lt $h; $y++) {
        if ($bytes[$y * $data.Stride + $x * 4 + 3] -gt 8) { $cnt++; if ($cnt -ge $minColCount) { break } }
    }
    if ($cnt -ge $minColCount) { if ($x -lt $minX2) { $minX2 = $x }; if ($x -gt $maxX2) { $maxX2 = $x } }
}
for ($y = 0; $y -lt $h; $y++) {
    $cnt = 0; $row = $y * $data.Stride
    for ($x = 0; $x -lt $w; $x++) {
        if ($bytes[$row + $x * 4 + 3] -gt 8) { $cnt++; if ($cnt -ge $minRowCount) { break } }
    }
    if ($cnt -ge $minRowCount) { if ($y -lt $minY2) { $minY2 = $y }; if ($y -gt $maxY2) { $maxY2 = $y } }
}
if ($maxX2 -ge 0) { $minX = $minX2; $minY = $minY2; $maxX = $maxX2; $maxY = $maxY2 }

[System.Runtime.InteropServices.Marshal]::Copy($bytes, 0, $data.Scan0, $bytes.Length)
$work.UnlockBits($data)

$cropW = $maxX - $minX + 1
$cropH = $maxY - $minY + 1
$crop = New-Object System.Drawing.Bitmap($cropW, $cropH, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g0 = [System.Drawing.Graphics]::FromImage($crop)
$g0.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
$g0.DrawImage($work, (New-Object System.Drawing.Rectangle(0, 0, $cropW, $cropH)),
    (New-Object System.Drawing.Rectangle($minX, $minY, $cropW, $cropH)), [System.Drawing.GraphicsUnit]::Pixel)
$g0.Dispose()

$scale = [math]::Min($Size / $cropW, $Size / $cropH)
$drawW = [int][math]::Round($cropW * $scale)
$drawH = [int][math]::Round($cropH * $scale)
$drawX = [int][math]::Floor(($Size - $drawW) / 2)
$drawY = $Size - $drawH                      # pés no chão

$out = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($out)
$g.Clear([System.Drawing.Color]::Transparent)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$g.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
$g.DrawImage($crop, (New-Object System.Drawing.Rectangle($drawX, $drawY, $drawW, $drawH)))
$g.Dispose()

$out.Save((Resolve-Path (Split-Path $Dest)).Path + '\' + (Split-Path $Dest -Leaf), [System.Drawing.Imaging.ImageFormat]::Png)
$out.Dispose(); $crop.Dispose(); $work.Dispose(); $img.Dispose()
Write-Output "$Dest : ${Size}x${Size} (arte ${drawW}x${drawH}, recorte ${cropW}x${cropH}, base ancorada)"
