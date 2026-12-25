# Installs the TEST package, runs it, and checks from OUTSIDE the package what
# another application would see. Run by `.github/workflows/msix-test.yml`.
#
# Windows PowerShell 5.1, elevated: `-AllowUnsigned` needs an administrator, the
# Appx cmdlets are native there, and its main thread is STA, which the clipboard
# requires. ASCII only: 5.1 reads a file without a byte-order mark as ANSI.
#
# It takes real full-screen captures and replaces the clipboard, so it is meant
# for a disposable machine.

param(
    [Parameter(Mandatory)] [string] $Package,
    # The compiled `cliche_lib` test binary, run with the package's identity.
    [Parameter(Mandatory)] [string] $TestBinary,
    [Parameter(Mandatory)] [string] $Evidence
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$IdentityName = 'thierryvm.ClicheStudio.Test'
$ApplicationId = 'Cliche'
New-Item -ItemType Directory -Force $Evidence | Out-Null

function Wait-For([string] $What, [int] $Seconds, [scriptblock] $Condition) {
    $deadline = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $deadline) {
        $value = & $Condition
        if ($value) { Write-Host "OK: $What"; return $value }
        Start-Sleep -Milliseconds 500
    }
    throw "Not within $Seconds s: $What"
}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -Namespace Cliche -Name Keyboard -MemberDefinition @'
[DllImport("user32.dll")]
public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
'@

# Ctrl + Shift + <digit>, the way a real keyboard sends it.
function Send-Shortcut([byte] $Digit) {
    $keys = @(0x11, 0x10, $Digit)
    foreach ($key in $keys) { [Cliche.Keyboard]::keybd_event($key, 0, 0, [UIntPtr]::Zero) }
    Start-Sleep -Milliseconds 80
    [array]::Reverse($keys)
    foreach ($key in $keys) { [Cliche.Keyboard]::keybd_event($key, 0, 2, [UIntPtr]::Zero) }
}

function Find-Element([System.Windows.Automation.AutomationElement] $Root, [string] $Pattern) {
    $all = $Root.FindAll(
        [System.Windows.Automation.TreeScope]::Descendants,
        [System.Windows.Automation.Condition]::TrueCondition)
    foreach ($element in $all) {
        if ($element.Current.Name -match $Pattern) { return $element }
    }
}

Write-Host '--- Install'
Add-AppxPackage -Path $Package -AllowUnsigned
$installed = Get-AppxPackage -Name $IdentityName
if (-not $installed) { throw 'The package is not registered after Add-AppxPackage' }
$family = $installed.PackageFamilyName
$localState = Join-Path $env:LOCALAPPDATA "Packages\$family\LocalState"
Write-Host "OK: $($installed.PackageFullName)"

Write-Host '--- Rust calls, with the identity of the package'
$log = Join-Path $Evidence 'packaged-tests.txt'
$filter = 'packaged::tests::inside_the_package_windows_answers'
$command = "/d /c `"`"$TestBinary`" --ignored --exact $filter > `"$log`" 2>&1`""
Invoke-CommandInDesktopPackage -PackageFamilyName $family -AppId $ApplicationId `
    -Command $env:ComSpec -Args $command -PreventBreakaway
try {
    Wait-For 'startup task and LocalState answer inside the package' 60 {
        (Test-Path $log) -and ((Get-Content -Raw $log) -match 'test result: ok\. 1 passed')
    } | Out-Null
} finally {
    if (Test-Path $log) { Get-Content $log }
}

Write-Host '--- Launch from the Start menu entry'
Start-Process "shell:AppsFolder\$family!$ApplicationId"
$process = Wait-For 'the process runs from the package folder' 60 {
    Get-Process cliche -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -like "$($installed.InstallLocation)*" }
}
$tray = Join-Path $localState 'tray'
Wait-For 'the captures folder is LocalState\tray' 60 { Test-Path $tray } | Out-Null
$window = Wait-For 'the main window is on screen' 60 {
    $process.Refresh()
    if ($process.MainWindowHandle -ne [IntPtr]::Zero) {
        [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
    }
}
Start-Sleep -Seconds 5

Write-Host '--- Settings screen: updates belong to the Store'
$settingsTab = Wait-For 'the settings tab is there' 60 { Find-Element $window '^R.glages$' }
$settingsTab.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
$storeText = Wait-For 'the settings screen speaks of the Microsoft Store' 30 {
    Find-Element $window 'arrivent par le Microsoft Store'
}
if (Find-Element $window 'GitHub Releases') { throw 'The GitHub update panel is still shown' }
$scroll = [System.Windows.Automation.ScrollItemPattern]::Pattern
$pattern = $null
if ($storeText.TryGetCurrentPattern($scroll, [ref] $pattern)) { $pattern.ScrollIntoView() }
Start-Sleep -Seconds 2

Write-Host '--- Two captures, then the batch copy'
foreach ($expected in 1..2) {
    Send-Shortcut 0x33
    Wait-For "capture $expected is on disk, seen from outside the package" 30 {
        @(Get-ChildItem $tray -Filter *.png -ErrorAction SilentlyContinue).Count -ge $expected
    } | Out-Null
    Start-Sleep -Seconds 2
}
[System.Windows.Forms.Clipboard]::Clear()
Send-Shortcut 0x34
$files = Wait-For 'the clipboard holds a list of files' 30 {
    $list = [System.Windows.Forms.Clipboard]::GetFileDropList()
    if ($list.Count -gt 0) { , @($list) }
}
$files | ForEach-Object { Write-Host "  $_" }
if ($files.Count -ne 2) { throw "Expected 2 files in the clipboard, found $($files.Count)" }
foreach ($file in $files) {
    if (-not (Test-Path -LiteralPath $file)) { throw "Another application cannot open $file" }
    if (-not $file.StartsWith($localState)) { throw "$file is outside LocalState" }
    Copy-Item -LiteralPath $file $Evidence
}
Write-Host 'OK: every pasted file opens from outside the package'

Write-Host '--- What Windows redirected (the reason for LocalState)'
Get-ChildItem (Join-Path $env:LOCALAPPDATA "Packages\$family\LocalCache") -Recurse -Depth 3 `
    -Directory -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "  $($_.FullName)" }

Write-Host '--- Uninstall'
Stop-Process -Id $process.Id -Force
Start-Sleep -Seconds 2
Remove-AppxPackage -Package $installed.PackageFullName
if (Get-AppxPackage -Name $IdentityName) { throw 'The package is still registered' }
Write-Host 'OK: uninstalled'
