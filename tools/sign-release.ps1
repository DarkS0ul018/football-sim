param([string]$Store = "$PSScriptRoot\..\android\signing\football.p12")
$ErrorActionPreference = 'Stop'
Push-Location "$PSScriptRoot\.."
try {
    if (!$env:FOOTBALL_STORE_PASSWORD) {
        $secret = Get-Content -LiteralPath "$Store.dpapi" -Raw | ConvertTo-SecureString
        $env:FOOTBALL_STORE_PASSWORD = [Net.NetworkCredential]::new('', $secret).Password
    }
    $version = (Get-Content downloads/version.json -Raw | ConvertFrom-Json).version
    & "$env:JAVA_HOME\bin\java.exe" mobile/SignRelease.java $version $Store
    if ($LASTEXITCODE) { throw 'Signing failed' }
    node tools/check-release.cjs
    if ($LASTEXITCODE) { throw 'Release verification failed' }
} finally {
    $env:FOOTBALL_STORE_PASSWORD = $null
    Pop-Location
}
