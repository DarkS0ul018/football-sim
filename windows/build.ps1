param([Parameter(Mandatory)][string]$WixBin)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$work = Join-Path $PSScriptRoot 'obj'
$out = Join-Path $root 'downloads'
New-Item -ItemType Directory -Force -Path $work, $out | Out-Null
# PNG images in an ICO container, using the same artwork as the web app.
$icon = Join-Path $work 'football.ico'
$writer = [IO.BinaryWriter]::new([IO.File]::Create($icon))
try {
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]2)
    $offset = 38
    foreach ($size in 32,192) {
        $path = if ($size -eq 32) { "$root\icons\favicon-32.png" } else { "$root\icons\icon-192.png" }
        $writer.Write([byte[]]@($size,$size,0,0))
        $writer.Write([uint16]1)
        $writer.Write([uint16]32)
        $length = [int](Get-Item $path).Length
        $writer.Write($length)
        $writer.Write([int]$offset)
        $offset += $length
    }
    $writer.Write([IO.File]::ReadAllBytes("$root\icons\favicon-32.png"))
    $writer.Write([IO.File]::ReadAllBytes("$root\icons\icon-192.png"))
} finally { $writer.Dispose() }

& "$env:WINDIR\Microsoft.NET\Framework\v4.0.30319\csc.exe" /nologo /target:winexe /codepage:65001 /optimize+ /platform:anycpu "/win32icon:$icon" "/out:$work\FootballSimPro.exe" /reference:System.Windows.Forms.dll "$PSScriptRoot\Launcher.cs"
if ($LASTEXITCODE) { throw 'Launcher compilation failed' }
& "$WixBin\candle.exe" -nologo "-dBinaryDir=$work" -out "$work\Game.wixobj" "$PSScriptRoot\FootballSim.wxs"
if ($LASTEXITCODE) { throw 'WiX compilation failed' }
& "$WixBin\light.exe" -nologo -ext WixUIExtension -cultures:ru-ru -spdb -out "$out\FootballSimPro-Setup.msi" "$work\Game.wixobj"
if ($LASTEXITCODE) { throw 'MSI build failed' }
Get-FileHash "$out\FootballSimPro-Setup.msi" | Format-List
