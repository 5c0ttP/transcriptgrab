Add-Type -AssemblyName System.Drawing
$iconDirectory = Join-Path $PSScriptRoot 'extension\icons'
New-Item -ItemType Directory -Path $iconDirectory -Force | Out-Null

# Draw on a 16-unit grid. The three strokes land on whole pixels at toolbar size.
foreach ($size in @(16, 20, 24, 32, 48, 128)) {
    $image = [System.Drawing.Bitmap]::new($size, $size)
    $g = [System.Drawing.Graphics]::FromImage($image)
    $tile = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $red = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
        [System.Drawing.Point]::new(0, 0), [System.Drawing.Point]::new(4, 20),
        [System.Drawing.Color]::FromArgb(250, 51, 58), [System.Drawing.Color]::FromArgb(199, 10, 47))
    $pen = [System.Drawing.Pen]::new([System.Drawing.Color]::White, 2)
    try {
        $g.SmoothingMode = 'AntiAlias'
        $g.PixelOffsetMode = 'Half'
        $g.ScaleTransform(($size / 16), ($size / 16))
        $tile.AddArc(0, 0, 8, 8, 180, 90)
        $tile.AddArc(8, 0, 8, 8, 270, 90)
        $tile.AddArc(8, 8, 8, 8, 0, 90)
        $tile.AddArc(0, 8, 8, 8, 90, 90)
        $tile.CloseFigure()
        $g.FillPath($red, $tile)

        $g.FillPolygon([System.Drawing.Brushes]::White, [System.Drawing.PointF[]]@(
            [System.Drawing.PointF]::new(3, 3),
            [System.Drawing.PointF]::new(8, 6),
            [System.Drawing.PointF]::new(3, 9)
        ))
        $pen.StartCap = $pen.EndCap = 'Round'
        $g.DrawLine($pen, 10, 4, 12, 4)
        $g.DrawLine($pen, 10, 8, 12, 8)
        $g.DrawLine($pen, 4, 12, 12, 12)
        $image.Save((Join-Path $iconDirectory "$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $pen.Dispose()
        $red.Dispose()
        $tile.Dispose()
        $g.Dispose()
        $image.Dispose()
    }
}
