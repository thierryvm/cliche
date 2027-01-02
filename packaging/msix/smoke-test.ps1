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
    # The installer people got from GitHub Releases.
    [Parameter(Mandatory)] [string] $GitHubInstaller,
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
# ASCII only in this file: the e with an acute accent is spelled out.
$captures = Join-Path $env:USERPROFILE "Clich$([char]0xE9) Studio"
if (Test-Path $captures) { throw "$captures exists: this test takes and deletes captures in it" }
New-Item -ItemType Directory -Force $Evidence | Out-Null

# A capture as Cliche lists it: the picture, and its line in the index.
function Add-Capture([string] $Folder, [string] $Id, [string] $Stamp, [string] $Label) {
    New-Item -ItemType Directory -Force $Folder | Out-Null
    $bitmap = New-Object System.Drawing.Bitmap 320, 200
    $bitmap.Save((Join-Path $Folder "$Id.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $bitmap.Dispose()
    $line = "$Id`t$Id.png`t320`t200`t1000`t$Stamp`tregion`t1`t$Label`n"
    [System.IO.File]::AppendAllText((Join-Path $Folder 'tray.tsv'), $line)
}

function Save-Screen([string] $Name) {
    $area = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $bitmap = New-Object System.Drawing.Bitmap $area.Width, $area.Height
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
    $bitmap.Save((Join-Path $Evidence "$Name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose(); $bitmap.Dispose()
}

function Wait-For([string] $What, [int] $Seconds, [scriptblock] $Condition) {
    $deadline = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $deadline) {
        $value = & $Condition
        if ($value) { Write-Host "OK: $What"; return $value }
        Start-Sleep -Milliseconds 500
    }
    throw "Not within $Seconds s: $What"
}

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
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
# What a first Store version left in the folder Windows deletes with the package.
$packageTray = Join-Path $localState 'tray'
Add-Capture $packageTray 'cap-1700000000000-1' '1700000000000' 'FromPackage'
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
$tray = $captures
Wait-For 'the captures left the folder of the package' 60 {
    (Test-Path (Join-Path $tray 'cap-1700000000000-1.png')) -and
    -not (Test-Path (Join-Path $packageTray 'cap-1700000000000-1.png'))
} | Out-Null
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
        @(Get-ChildItem $tray -Filter *.png -ErrorAction SilentlyContinue).Count -ge ($expected + 1)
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
    if (-not $file.StartsWith($captures)) { throw "$file is outside $captures" }
    Copy-Item -LiteralPath $file $Evidence
}
Write-Host 'OK: every pasted file opens from outside the package'

Write-Host '--- What Windows redirected (the reason for a folder outside AppData)'
Get-ChildItem (Join-Path $env:LOCALAPPDATA "Packages\$family\LocalCache") -Recurse -Depth 3 `
    -Directory -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "  $($_.FullName)" }

Write-Host '--- Taking over the GitHub edition, then its uninstaller'
Stop-Process -Id $process.Id -Force
Start-Process $GitHubInstaller -ArgumentList '/S' -Wait
$uninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Cliche'
Wait-For 'the released GitHub edition is installed' 60 { Test-Path $uninstallKey } | Out-Null
$gitHubProgram = (Get-ItemProperty $uninstallKey).UninstallString.Trim('"')
Get-Process cliche -ErrorAction SilentlyContinue | Stop-Process -Force
$gitHubTray = Join-Path $env:LOCALAPPDATA 'dev.thierryvm.cliche\tray'
Add-Capture $gitHubTray 'cap-1600000000000-7' '1600000000000' 'FromGitHub'
$process = Start-StoreEdition
$window = Wait-For 'the main window is on screen' 60 { Get-Window $process }
Wait-For 'the offer is on screen' 30 { Find-Element $window '^(Import my settings|Reprendre mes r)' } | Out-Null
Save-Screen 'offer-import'
Push-Button $window '^(Import my settings|Reprendre mes r)'
Wait-For 'the capture of the GitHub edition is copied' 30 {
    Test-Path (Join-Path $captures 'cap-1600000000000-7.png')
} | Out-Null
Wait-For 'its settings are taken over' 30 {
    Get-ChildItem (Join-Path $env:LOCALAPPDATA "Packages\$family\LocalCache") -Recurse `
        -Filter studio-prefs.tsv -ErrorAction SilentlyContinue | Where-Object {
            $text = Get-Content -Raw $_.FullName
            ($text -match "theme`tdark") -and ($text -match "github_edition_imported`ttrue")
        }
} | Out-Null
if (-not (Test-Path (Join-Path $gitHubTray 'cap-1600000000000-7.png'))) {
    throw 'The import took the capture away from the GitHub edition'
}
# The settings it brings say French, the language of an edition that never chose.
Push-Button $window '^(Uninstall the earlier|D.sinstaller l.ancienne)'
# TEMPORARY: says what stands on screen, three ways of opening it.
function Show-State([string] $Name) {
    Write-Host "### $Name"
    Get-Process | Where-Object { $_.MainWindowTitle -or $_.ProcessName -match 'nsu|^Un|uninst|cliche' } |
        ForEach-Object { Write-Host "  $($_.Id) $($_.ProcessName) [$($_.MainWindowTitle)] $($_.Path)" }
    Save-Screen $Name
    $full = [System.Drawing.Image]::FromFile((Join-Path $Evidence "$Name.png"))
    $small = New-Object System.Drawing.Bitmap $full, 900, ([int](900 * $full.Height / $full.Width))
    $stream = New-Object System.IO.MemoryStream
    $small.Save($stream, [System.Drawing.Imaging.ImageFormat]::Jpeg)
    $text = [Convert]::ToBase64String($stream.ToArray())
    for ($i = 0; $i -lt $text.Length; $i += 4000) {
        Write-Host "JPG:${Name}:$($text.Substring($i, [Math]::Min(4000, $text.Length - $i)))"
    }
    $full.Dispose(); $small.Dispose()
}
Start-Sleep -Seconds 8
Show-State 'by-button'
Get-Process | Where-Object { $_.ProcessName -match 'nsu|^Un_|uninstall' } | Stop-Process -Force
Invoke-CommandInDesktopPackage -PackageFamilyName $family -AppId $ApplicationId `
    -Command $env:ComSpec -Args "/d /c explorer.exe `"$gitHubProgram`""
Start-Sleep -Seconds 8
Show-State 'by-explorer'
Get-Process | Where-Object { $_.ProcessName -match 'nsu|^Un_|uninstall' } | Stop-Process -Force
Start-Process $gitHubProgram
Start-Sleep -Seconds 5
Show-State 'from-outside'
Get-Process | Where-Object { $_.ProcessName -match 'nsu|^Un_|uninstall' } | Stop-Process -Force
Push-Button $window '^(Uninstall the earlier|D.sinstaller l.ancienne)'
$uninstaller = Wait-For 'the uninstaller of the GitHub edition opens' 30 {
    Get-Process | Where-Object { $_.MainWindowTitle -match 'Cliche' -and $_.Id -ne $process.Id } |
        Select-Object -First 1
}
Start-Sleep -Seconds 2
Save-Screen 'uninstaller'
# Its second page carries the button that starts the work.
$deadline = (Get-Date).AddSeconds(60)
while ((Test-Path $gitHubProgram) -and (Get-Date) -lt $deadline) {
    $dialog = Get-Window $uninstaller
    if ($dialog) {
        $buttons = New-Object System.Windows.Automation.PropertyCondition(
            [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
            [System.Windows.Automation.ControlType]::Button)
        $next = $dialog.FindAll([System.Windows.Automation.TreeScope]::Descendants, $buttons) |
            Where-Object { $_.Current.Name -match '^(Next|Suivant|Uninstall|D.sinstaller)' } |
            Select-Object -First 1
        if ($next) {
            $next.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
        }
    }
    Start-Sleep -Seconds 2
}
Save-Screen 'uninstaller-done'
Wait-For 'the GitHub edition is gone, and Windows no longer lists it' 30 {
    -not (Test-Path $gitHubProgram) -and -not (Test-Path $uninstallKey)
} | Out-Null
if (-not (Test-Path (Join-Path $captures 'cap-1600000000000-7.png'))) { throw 'A capture was lost' }

Write-Host '--- Uninstall'
Stop-Process -Id $process.Id -Force
Start-Sleep -Seconds 2
Remove-AppxPackage -Package $installed.PackageFullName
if (Get-AppxPackage -Name $IdentityName) { throw 'The package is still registered' }
if (@(Get-ChildItem $captures -Filter *.png).Count -lt 4) { throw 'Uninstalling deleted captures' }
Write-Host 'OK: the captures outlive the package'
Remove-Item $gitHubPrefs
Write-Host 'OK: uninstalled'
