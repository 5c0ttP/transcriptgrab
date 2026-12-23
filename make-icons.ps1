Add-Type -AssemblyName System.Drawing

$iconDirectory = Join-Path $PSScriptRoot 'extension\icons'
New-Item -ItemType Directory -Path $iconDirectory -Force | Out-Null

foreach ($size in @(16, 32, 48, 128)) {
    $image = [System.Drawing.Bitmap]::new($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($image)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.Clear([System.Drawing.Color]::Transparent)

    $red = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(230, 37, 50))
    $white = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
    $line = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(230, 37, 50))

    $graphics.FillEllipse($red, 0, 0, $size - 1, $size - 1)
    $graphics.FillRectangle($white, $size * 0.29, $size * 0.19, $size * 0.42, $size * 0.61)
    foreach ($y in @(0.34, 0.47, 0.60)) {
        $graphics.FillRectangle($line, $size * 0.36, $size * $y, $size * 0.28, [Math]::Max(1, $size * 0.045))
    }

    $image.Save((Join-Path $iconDirectory "$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $line.Dispose()
    $white.Dispose()
    $red.Dispose()
    $graphics.Dispose()
    $image.Dispose()
}
