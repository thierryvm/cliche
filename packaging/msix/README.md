# Microsoft Store package (MSIX)

Status: **test only**. Nothing here is submitted to the Store, and no workflow
publishes the package.

## Why a second format

The GitHub installer is not signed, so Windows SmartScreen warns about it. A
paid certificate is out of budget. Microsoft signs MSIX packages for free once
they pass the Store's certification, so the Store becomes a second door next to
GitHub, not a replacement.

## What differs from the GitHub edition

Same source, same build. The app asks Windows whether it runs from a package
(`src-tauri/src/packaged.rs`) and changes three things:

| | GitHub installer | Store package |
| --- | --- | --- |
| Captures folder | `%LOCALAPPDATA%\dev.thierryvm.cliche\tray` | `%LOCALAPPDATA%\Packages\<package>\LocalState\tray` |
| Updates | GitHub Releases, minisign | Microsoft Store; both updater commands are refused |
| Start with Windows | `Run` registry value | startup task of the package |

## Build and try it

On Windows 11, with the Windows SDK installed:

```powershell
pnpm tauri build --no-bundle
node scripts/build-msix.mjs --out dist-packages/msix

# Elevated PowerShell. Quit the installed Cliché first: both editions share the
# single-instance lock and the global shortcuts.
Add-AppxPackage -Path dist-packages\msix\ClicheStudio_1.6.7.0_x64.msix -AllowUnsigned

# To remove it, captures included:
Get-AppxPackage thierryvm.ClicheStudio.Test | Remove-AppxPackage
```

The `MSIX test package` workflow does this on a GitHub runner and keeps the
package and its evidence for 14 days. `smoke-test.ps1` checks, from outside the
package, that every file the batch copy puts in the clipboard can be opened.

## Version number

The Store refuses a version that starts with 0 and reserves the fourth number.
`0.6.7` is therefore packaged as `1.6.7.0`, and `1.0.0` will be `2.0.0.0`. The
app itself keeps showing its real version.

## Before a submission

- Pass the identity shown in Partner Center (Product identity) through
  `--identity-name`, `--publisher` and `--publisher-display-name`. The default
  test identity carries a marker the Store refuses.
- Describe the Store edition in `PRIVACY.md` and in the Help screen: both still
  say that updates come from GitHub.
- Replace the OCR call to `powershell.exe`: Microsoft advises packaged apps not
  to start command-line tools.
- Get the owner's explicit approval.

## Known limits

- Uninstalling the package deletes the captures kept in its default folder.
- Captures of an existing GitHub installation are not imported.
- A custom captures folder chosen under `AppData` is redirected by Windows, so
  the batch copy would not work from there.
- Without the WebView2 Runtime (rare: it ships with Windows 11 and current
  Windows 10) the app cannot start, and an MSIX cannot install it.
