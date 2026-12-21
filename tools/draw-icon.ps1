# Render the app mark in a 256-unit coordinate system with supersampling.
Add-Type -AssemblyName System.Drawing
$master=[Drawing.Bitmap]::new(1024,1024)
$g=[Drawing.Graphics]::FromImage($master)
$g.ScaleTransform(4,4)
$g.SmoothingMode='AntiAlias'
$shape=[Drawing.Drawing2D.GraphicsPath]::new()
$shape.AddArc(3,3,102,102,180,90)
$shape.AddArc(151,3,102,102,270,90)
$shape.AddArc(151,151,102,102,0,90)
$shape.AddArc(3,151,102,102,90,90)
$shape.CloseFigure()
$navy=[Drawing.ColorTranslator]::FromHtml('#061633')
$sky=[Drawing.ColorTranslator]::FromHtml('#71E5FF')
$blue=[Drawing.ColorTranslator]::FromHtml('#2862D8')
$bg=[Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Rectangle]::new(0,0,256,256),$blue,$navy,68)
$g.FillPath($bg,$shape)
$g.DrawPath([Drawing.Pen]::new($sky,5),$shape)
$ink=[Drawing.SolidBrush]::new($navy)
$light=[Drawing.SolidBrush]::new($sky)
function Paint-Panel($brush,[int[]]$xy) {
    $points=for($i=0;$i -lt $xy.Count;$i+=2) { [Drawing.Point]::new($xy[$i],$xy[$i+1]) }
    $g.FillPolygon($brush,[Drawing.Point[]]$points)
}
Paint-Panel $light @(15,119,109,66,119,97)
Paint-Panel $light @(13,159,112,106,108,140)
Paint-Panel $light @(24,198,103,153,124,184)
$g.TranslateTransform(149,124)
$g.RotateTransform(14)
$g.FillEllipse($ink,-85,-85,170,170)
$ball=[Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Rectangle]::new(-80,-80,160,160),[Drawing.Color]::White,$sky,85)
$g.FillEllipse($ball,-78,-78,156,156)
$seam=[Drawing.Pen]::new($navy,5)
for ($i=0;$i -lt 5;$i++) {
    $g.DrawLine($seam,0,-24,0,-60)
    Paint-Panel $ink @(0,-54,28,-69,20,-79,-20,-79,-28,-69)
    $g.RotateTransform(72)
}
Paint-Panel $ink @(0,-32,31,-10,19,26,-19,26,-31,-10)
$g.Dispose()
foreach($size in 16,24,32,48,64,96,128,180,192,256,512) {
    $img=[Drawing.Bitmap]::new($size,$size)
    $canvas=[Drawing.Graphics]::FromImage($img)
    $canvas.InterpolationMode='HighQualityBicubic'
    $canvas.PixelOffsetMode='HighQuality'
    $canvas.DrawImage($master,0,0,$size,$size)
    $canvas.Dispose()
    $name = switch ($size) {32 {'favicon-32'} 180 {'apple-touch-icon'} default {"icon-$size"}}
    $img.Save("$PSScriptRoot\..\icons\$name.png",[Drawing.Imaging.ImageFormat]::Png)
    $img.Dispose()
}
$mask=[Drawing.Bitmap]::new(512,512)
$canvas=[Drawing.Graphics]::FromImage($mask)
$canvas.Clear($navy)
$canvas.InterpolationMode='HighQualityBicubic'
$canvas.DrawImage($master,52,52,408,408)
$canvas.Dispose()
$mask.Save("$PSScriptRoot\..\icons\icon-maskable-512.png",[Drawing.Imaging.ImageFormat]::Png)
$mask.Dispose()
$master.Dispose()
