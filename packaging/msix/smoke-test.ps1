# Installs the TEST package, runs it, and checks from OUTSIDE the package what
# another application would see. Run by `.github/workflows/msix-test.yml`.
#
# Windows PowerShell 5.1, elevated: `-AllowUnsigned` needs an administrator, the
# Appx cmdlets are native there, and its main thread is STA, which the clipboard
# requires. ASCII only: 5.1 reads a file without a byte-order mark as ANSI.
#
# It takes real full-screen captures, replaces the clipboard and writes the
# preferences of the GitHub edition, so it is meant for a disposable machine and
# stops when Cliche has already been used on this one.

param(
    [Parameter(Mandatory)] [string] $Package,
    # The compiled `cliche_lib` test binary, run with the package's identity.
    [Parameter(Mandatory)] [string] $TestBinary,
    # `cliche.exe` as the GitHub installer would lay it down, without a package.
    [Parameter(Mandatory)] [string] $GitHubEdition,
    [Parameter(Mandatory)] [string] $Evidence
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$IdentityName = 'thierryvm.ClicheStudio.Test'
$ApplicationId = 'Cliche'
$gitHubPrefs = Join-Path $env:APPDATA 'dev.thierryvm.cliche\studio-prefs.tsv'
if (Test-Path $gitHubPrefs) {
    throw "$gitHubPrefs exists: this test would erase the settings of an installed Cliche"
}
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
        # The page redraws while it is read: an element may be gone already.
        try { $name = $element.Current.Name } catch { continue }
        if ($name -match $Pattern) { return $element }
    }
}

# A plain button answers to Invoke, one that carries `aria-pressed` to Toggle.
function Push-Button([System.Windows.Automation.AutomationElement] $Root, [string] $Pattern) {
    $isButton = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
        [System.Windows.Automation.ControlType]::Button)
    $button = Wait-For "the button $Pattern is there" 60 {
        $Root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $isButton) |
            Where-Object { $_.Current.Name -match $Pattern } | Select-Object -First 1
    }
    $action = $null
    if ($button.TryGetCurrentPattern(
            [System.Windows.Automation.InvokePattern]::Pattern, [ref] $action)) {
        $action.Invoke()
    } elseif ($button.TryGetCurrentPattern(
            [System.Windows.Automation.TogglePattern]::Pattern, [ref] $action)) {
        $action.Toggle()
    } else {
        throw "The button $Pattern cannot be pushed"
    }
}

function Get-Window([System.Diagnostics.Process] $Of) {
    $Of.Refresh()
    if ($Of.MainWindowHandle -ne [IntPtr]::Zero) {
        [System.Windows.Automation.AutomationElement]::FromHandle($Of.MainWindowHandle)
    }
}

function Start-StoreEdition {
    Start-Process "shell:AppsFolder\$family!$ApplicationId"
    Wait-For 'the Store edition runs from the package folder' 60 {
        Get-Process cliche -ErrorAction SilentlyContinue |
            Where-Object { $_.Path -like "$($installed.InstallLocation)*" }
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

Write-Host '--- Next to a running GitHub edition'
# An existing preference file is the case that matters: Windows lets a packaged
# app edit in place what is already in AppData, and only redirects new files.
New-Item -ItemType Directory -Force (Split-Path $gitHubPrefs) | Out-Null
[System.IO.File]::WriteAllText($gitHubPrefs, "theme`tdark`n")
$gitHub = Start-Process $GitHubEdition -PassThru
Wait-For 'the GitHub edition is on screen' 60 { Get-Window $gitHub } | Out-Null
$process = Start-StoreEdition
Wait-For 'the Store edition opens its own window' 60 { Get-Window $process } | Out-Null
if ($gitHub.HasExited) { throw 'The Store edition closed the GitHub one' }
Stop-Process -Id $gitHub.Id, $process.Id -Force
Start-Sleep -Seconds 3
$gitHubPrefsBefore = (Get-FileHash $gitHubPrefs).Hash

Write-Host '--- Launch from the Start menu entry'
$process = Start-StoreEdition
$tray = Join-Path $localState 'tray'
Wait-For 'the captures folder is LocalState\tray' 60 { Test-Path $tray } | Out-Null
$window = Wait-For 'the main window is on screen' 60 { Get-Window $process }
Start-Sleep -Seconds 5

Write-Host '--- Settings screen: updates belong to the Store'
# The app follows the language of Windows: English here, French on some machines.
Push-Button $window '^(Settings|R.glages)$'
$storeText = Wait-For 'the settings screen speaks of the Microsoft Store' 30 {
    Find-Element $window 'come through the Microsoft Store|arrivent par le Microsoft Store'
}
if (Find-Element $window 'GitHub Releases') { throw 'The GitHub update panel is still shown' }
$scroll = [System.Windows.Automation.ScrollItemPattern]::Pattern
$pattern = $null
if ($storeText.TryGetCurrentPattern($scroll, [ref] $pattern)) { $pattern.ScrollIntoView() }
Start-Sleep -Seconds 2

Write-Host '--- A changed setting stays inside the package'
Push-Button $window '^(Light|Clair)$'
Wait-For 'the setting is saved in the private folder of the package' 30 {
    Get-ChildItem (Join-Path $env:LOCALAPPDATA "Packages\$family\LocalCache") -Recurse `
        -Filter studio-prefs.tsv -ErrorAction SilentlyContinue |
        Where-Object { (Get-Content -Raw $_.FullName) -match "theme`tlight" }
} | Out-Null
if ((Get-FileHash $gitHubPrefs).Hash -ne $gitHubPrefsBefore) {
    throw 'The Store edition rewrote the preferences of the GitHub edition'
}
Write-Host 'OK: the preferences of the GitHub edition did not change'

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
Remove-Item $gitHubPrefs
Write-Host 'OK: uninstalled'
