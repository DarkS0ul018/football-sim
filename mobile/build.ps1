param(
    [string]$Sdk = $env:ANDROID_SDK_ROOT,
    [string]$Jdk = $env:JAVA_HOME,
    [string]$Tools = '35.0.0',
    [string]$Store,
    [switch]$TestBuild
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$work = Join-Path $root 'android\work'
if (!$Store) { $Store = Join-Path $root 'android\signing\football.p12' }
$platform = Join-Path $Sdk 'platforms\android-35\android.jar'
$bin = Join-Path $Sdk "build-tools\$Tools"
$java = Join-Path $Jdk 'bin\java.exe'
$release = (Get-Content "$root\downloads\version.json" -Raw | ConvertFrom-Json).version
$code = if ($TestBuild) { $release - 1 } else { $release }
if (!(Test-Path -LiteralPath $Store)) { throw 'Signing key missing. Never replace the original release key.' }
$stage = Join-Path $work ([guid]::NewGuid().ToString('N'))
foreach ($folder in 'classes','dex','res\drawable-nodpi') {
    New-Item -ItemType Directory -Force -Path "$stage\$folder" | Out-Null
}
function Invoke-BuildTool {
    $toolPath, $toolArgs = $args
    & $toolPath @toolArgs
    if ($LASTEXITCODE) { throw "Tool failed: $toolPath" }
}
$payload = Invoke-BuildTool node "$root\tools\package-game.cjs" android
Copy-Item "$root\icons\icon-192.png" "$stage\res\drawable-nodpi\game.png"
Invoke-BuildTool "$bin\aapt2.exe" compile --dir "$stage\res" -o "$stage\resources.zip"
$options = @()
if ($TestBuild) { $options += '--debug-mode' }
Invoke-BuildTool "$bin\aapt2.exe" link -I $platform --manifest "$PSScriptRoot\AndroidManifest.xml" --version-name "$code.0" --version-code "$code" -o "$stage\game.apk" @options "$stage\resources.zip"
Invoke-BuildTool "$Jdk\bin\javac.exe" -encoding UTF-8 -source 8 -target 8 -bootclasspath "$platform;$bin\core-lambda-stubs.jar" -d "$stage\classes" "$PSScriptRoot\GameActivity.java"
Invoke-BuildTool "$Jdk\bin\jar.exe" cf "$stage\game.jar" -C "$stage\classes" .
Invoke-BuildTool $java -cp "$bin\lib\d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib $platform --output "$stage\dex" "$stage\game.jar"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$apk = [IO.Compression.ZipFile]::Open("$stage\game.apk",'Update')
try {
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($apk, "$stage\dex\classes.dex", 'classes.dex') | Out-Null
    # Windows aapt2 may emit backslashes in nested asset names.
    foreach ($file in [IO.Directory]::EnumerateFiles($payload, '*', 'AllDirectories')) {
        $name = 'assets/' + $file.Substring($payload.Length + 1).Replace('\','/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($apk, $file, $name) | Out-Null
    }
} finally { $apk.Dispose() }
Invoke-BuildTool "$bin\zipalign.exe" -f -p 4 "$stage\game.apk" "$stage\aligned.apk"
$sign = "$bin\lib\apksigner.jar"
try {
    if (!$env:FOOTBALL_STORE_PASSWORD) {
        $secret = Get-Content -LiteralPath "$Store.dpapi" -Raw | ConvertTo-SecureString
        $env:FOOTBALL_STORE_PASSWORD = [Net.NetworkCredential]::new('', $secret).Password
    }
    Invoke-BuildTool $java -jar $sign sign --ks $Store --ks-key-alias football --ks-pass env:FOOTBALL_STORE_PASSWORD --v4-signing-enabled false --out "$stage\release.apk" "$stage\aligned.apk"
} finally { $env:FOOTBALL_STORE_PASSWORD = $null }
Invoke-BuildTool $java -jar $sign verify --verbose --print-certs "$stage\release.apk"
Invoke-BuildTool "$bin\zipalign.exe" -c 4 "$stage\release.apk"
$releasePath = if ($TestBuild) { "$work\test.apk" } else { "$root\downloads\FootballSimPro.apk" }
Copy-Item "$stage\release.apk" $releasePath -Force
Get-FileHash $releasePath | Format-List
