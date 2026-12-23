$ErrorActionPreference='Stop'
$installer=New-Object -ComObject WindowsInstaller.Installer
$msi = (Resolve-Path (Join-Path $PSScriptRoot '..\downloads\FootballSimPro-Setup.msi')).Path
$db = $installer.OpenDatabase($msi,0)
function Read-InstallerRows([string] $query) {
    $view=$db.OpenView($query)
    [void]$view.Execute()
    while($row=$view.Fetch()) {
        $items = @()
        for ($i=1; $i -le $row.GetType().InvokeMember('FieldCount','GetProperty',$null,$row,$null); $i++) {
            $items += $row.GetType().InvokeMember('StringData','GetProperty',$null,$row,@($i))
        }
        $items -join ' | '
    }
    [void]$view.Close()
}
$links = Read-InstallerRows 'SELECT `Directory_`, `Target` FROM `Shortcut`'
foreach ($dir in 'DesktopFolder', 'ProgramMenuFolder') {
    if ($links -notcontains "$dir | [#Launcher]") { throw "Shortcut missing in $dir" }
}
$events = Read-InstallerRows 'SELECT `Control_`,`Event`,`Argument` FROM `ControlEvent` WHERE `Dialog_` = ''SetupGame'''
foreach ($action in 'Repair | [REINSTALL] | ALL','Repair | [REINSTALLMODE] | amus','Uninstall | [REMOVE] | ALL') {
    if ($events -notcontains $action) { throw "Maintenance missing: $action" }
}
if (Read-InstallerRows 'SELECT * FROM `Property` WHERE `Property` = ''ALLUSERS''') { throw 'Expected a per-user package' }
# Dry-run the actual upgrade search and directory checks. No InstallExecuteSequence.
$installer.UILevel = 2
$session = $installer.OpenPackage($msi, 0)
foreach ($action in 'FindRelatedProducts','CostInitialize','FileCost','CostFinalize') {
    if ($session.DoAction($action) -ne 1) { throw "Failed installer action: $action" }
}
$expectedVersion = (Get-Content "$PSScriptRoot\..\downloads\version.json" -Raw | ConvertFrom-Json).version
if ($session.Property('ProductVersion') -ne "$expectedVersion.0.0") { throw 'Incorrect release version' }
$related = $installer.RelatedProducts($session.Property('UpgradeCode'))
foreach ($id in $related) {
    if ($id -ne $session.Property('ProductCode') -and !$session.Property('WIX_UPGRADE_DETECTED').Contains($id)) {
        throw 'Previous product not detected for upgrade'
    }
}
Write-Output ("PASS MSI v{0} upgrade search and costing, previous product: {1}" -f $expectedVersion, $session.Property('WIX_UPGRADE_DETECTED'))
$session = $null
# Extract an administrative image without registering the product or touching real shortcuts.
$dest = Join-Path $PSScriptRoot ('obj\test-' + [guid]::NewGuid().ToString('N'))
$proc = Start-Process -FilePath 'msiexec.exe' -WindowStyle Hidden -ArgumentList @('/a', ('"' + $msi + '"'), '/qn', ('TARGETDIR="' + $dest + '"')) -Wait -PassThru
if ($proc.ExitCode) { throw "MSI extraction failed: $($proc.ExitCode)" }
foreach ($file in 'FootballSimPro.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll') {
    $actual = Get-FileHash (Join-Path $dest "Football Sim Pro\$file")
    $expected = Get-FileHash (Join-Path $PSScriptRoot "obj\$file")
    if ($actual.Hash -ne $expected.Hash) { throw "Incorrect payload: $file" }
}
Write-Output 'PASS Windows MSI, per-user setup, shortcut targets, maintenance actions and payload'
