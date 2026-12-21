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
    $sizes = @(16,24,32,48,64,96,128,192,256)
    $writer.Write([uint16]$sizes.Count)
    $offset = 6 + 16 * $sizes.Count
    $paths = foreach ($size in $sizes) {
        $path = if ($size -eq 32) { "$root\icons\favicon-32.png" } else { "$root\icons\icon-$size.png" }
        $pixel = $size % 256
        $writer.Write([byte[]]@($pixel,$pixel,0,0))
        $writer.Write([uint16]1)
        $writer.Write([uint16]32)
        $length = [int](Get-Item $path).Length
        $writer.Write($length)
        $writer.Write([int]$offset)
        $offset += $length
        $path
    }
    foreach ($path in $paths) { $writer.Write([IO.File]::ReadAllBytes($path)) }
} finally { $writer.Dispose() }

$version = (Get-Content "$out\version.json" -Raw | ConvertFrom-Json).version
$payload = node "$root\tools\package-game.cjs" windows
if ($LASTEXITCODE) { throw 'Packaging failed' }
$sdk = "$work\webview2"
if (!(Test-Path "$sdk.zip")) {
    Invoke-WebRequest 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3405.78/microsoft.web.webview2.1.0.3405.78.nupkg' -OutFile "$sdk.zip"
}
if ((Get-FileHash "$sdk.zip").Hash -ne 'D035807B2AABA871E8C014759626F566E96934E6CE6F0587056EE81D5228C373') { throw 'Incorrect SDK checksum' }
Expand-Archive "$sdk.zip" -DestinationPath $sdk -Force
Copy-Item "$sdk\lib\net462\Microsoft.Web.WebView2.Core.dll","$sdk\lib\net462\Microsoft.Web.WebView2.WinForms.dll","$sdk\runtimes\win-x86\native\WebView2Loader.dll" $work -Force
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = Join-Path $work ([guid]::NewGuid().ToString('N') + '.zip')
[IO.Compression.ZipFile]::CreateFromDirectory($payload,$zip)
& "$env:WINDIR\Microsoft.NET\Framework\v4.0.30319\csc.exe" /nologo /target:winexe /codepage:65001 /optimize+ /platform:x86 "/win32icon:$icon" "/out:$work\FootballSimPro.exe" "/resource:$zip,Game.zip" "/reference:$work\Microsoft.Web.WebView2.Core.dll" "/reference:$work\Microsoft.Web.WebView2.WinForms.dll" /reference:System.Drawing.dll /reference:System.IO.Compression.dll /reference:System.Windows.Forms.dll "$PSScriptRoot\Launcher.cs"
if ($LASTEXITCODE) { throw 'Launcher compilation failed' }
& "$WixBin\candle.exe" -nologo "-dBinaryDir=$work" "-dRelease=$version" -out "$work\Game.wixobj" "$PSScriptRoot\FootballSim.wxs"
if ($LASTEXITCODE) { throw 'WiX compilation failed' }
& "$WixBin\light.exe" -nologo -ext WixUIExtension -cultures:ru-ru -spdb -out "$out\FootballSimPro-Setup.msi" "$work\Game.wixobj"
if ($LASTEXITCODE) { throw 'MSI build failed' }
Get-FileHash "$out\FootballSimPro-Setup.msi" | Format-List
