<div align="center">

  <p>
    <strong>🇬🇧 English</strong> · <a href="README.fr.md">🇫🇷 Français</a>
  </p>

  <a href="https://github.com/thierryvm/cliche/releases/latest">
    <img src="docs/assets/hero-banner-en.png" alt="Cliché Studio v0.6.5 — 100% local cross-platform screenshot studio for Windows, macOS, and Linux" width="100%" />
  </a>

  <br />

  <h1>Cliché Studio</h1>

  <p>
    <strong>The ultra-fast, 100% local screenshot studio for Windows, macOS &amp; Linux.</strong><br />
    Stack multiple captures, redact secrets destructively, annotate with precision, and paste entire batches into your AI assistant or pull requests in a single <code>Ctrl+V</code> / <code>Cmd+V</code>.
  </p>

  <p>
    <a href="https://github.com/thierryvm/cliche/releases/latest">
      <img src="https://img.shields.io/badge/Download-v0.6.5_Windows_·_macOS_·_Linux-0ea5e9?style=for-the-badge&logo=github&logoColor=white" alt="Download Cliché Studio v0.6.5 for Windows, macOS, and Linux" />
    </a>
    <a href="https://github.com/thierryvm/cliche/actions/workflows/ci.yml">
      <img src="https://img.shields.io/github/actions/workflow/status/thierryvm/cliche/ci.yml?branch=main&style=for-the-badge&label=CI%20Build&logo=githubactions&logoColor=white" alt="CI Status" />
    </a>
    <img src="https://img.shields.io/badge/Platforms-Windows_·_macOS_·_Linux-6366f1?style=for-the-badge" alt="Cross-Platform: Windows, macOS, Linux" />
    <img src="https://img.shields.io/badge/Built_With-Rust_+_Tauri_v2-f97316?style=for-the-badge&logo=rust&logoColor=white" alt="Rust and Tauri v2" />
  </p>

  <p>
    <a href="#-why-cliché-studio">Why Cliché</a> ·
    <a href="#️-interactive-feature-demos">Live Demos</a> ·
    <a href="#-key-features">Features</a> ·
    <a href="#️-keyboard-shortcuts">Shortcuts</a> ·
    <a href="#-installation-windows--macos--linux">Install</a> ·
    <a href="#-privacy--security-architecture">Privacy</a> ·
    <a href="#code-signing-policy">Code signing policy</a> ·
    <a href="#️-development">Development</a>
  </p>

</div>

---

## ⚡ Why Cliché Studio?

Most screenshot utilities force a painful tradeoff: either **basic single-shot capture** (take one screenshot, paste, switch back, repeat 5 times when showing a multi-step bug to an AI assistant) or **bloated cloud suites** asking for accounts, subscriptions, and telemetry.

**Cliché Studio** combines the best developer workflows from **CleanShot X**, **Flameshot**, **Snipaste**, and **Shottr** into a featherweight native **Rust + Tauri v2** desktop studio available on **Windows, macOS, and Linux**, with **zero telemetry and 100% local captures**.

<div align="center">
  <img src="docs/assets/showcase-workflow-en.png" alt="3-step workflow: Capture Everything (Multi-Monitor, Scroll, GIF), 16-Tool Pro Editor with Local OCR and Auto-Secrets, 1-Click AI Batch Paste" width="100%" />
</div>

---

## 🖼️ Interactive Feature Demos

Every animation below is recorded directly from the **real Cliché Studio v0.6.5 desktop interface** — zero mockups, zero fake renders.

### 1. Multi-Monitor Capture, Popups/Dropdowns, Self-Capture & AI Batch Paste (`CF_HDROP`)
Choose any display (`Auto`, `Écran 1`, `Écran 2`), freeze open `<select>` dropdowns and context menus with `3 s / 5 s` delay (`GetDC + CAPTUREBLT`), screenshot Cliché itself, import `PrintScreen` directly via **Presse-papiers**, copy your entire batch for your AI assistant in **one `Ctrl+V`**, or stitch numbered contact sheets (`#1 #2 #3`).

<div align="center">
  <img src="docs/assets/demo-capture.gif" alt="Live demo: multi-monitor picker, dropdown delay, self-capture, clipboard import, AI batch paste, and numbered contact sheets" width="96%" />
</div>

### 2. 16-Tool Pro Annotation Editor in Action
Every core annotation tool demonstrated live on the canvas: **manual Blur (`B` — `Mosaic`, `Soft Blur`, `Solid Blackout`)** alongside 1-click **`Auto-secrets`** OCR scanning, **Frame (`R`)**, **Arrow (`A`)**, **Line (`L`)**, **Highlighter (`H`)**, **Circled Steps (`① ② ③`)**, **Spotlight focus dimming (`S`)**, **2×/3× live-draggable Magnifier (`M`)**, **#HEX Color Eyedropper (`I`)**, **Pixel Ruler (`D`)**, **Precision Eraser (`E`)**, and **Crop (`C`) + 600% cursor-centered zoom**.

<div align="center">
  <img src="docs/assets/demo-editor-pro.gif" alt="Live demo of the Pro Editor tools: destructive blur, arrows, steps, Spotlight, Magnifier, Eyedropper, Eraser, and Crop" width="96%" />
</div>

### 3. Beautify Mode (Vitrine) — 12 Curated Gradient Themes, Padding, Corners & Shadow
Turn any raw screenshot into a presentation-ready visual in 1 click: switch live across **12 Studio gradients**, adjust **padding (`S / M / L`)**, **corner radius (`0 / 12 / 20 px`)**, and **drop shadow**.

<div align="center">
  <img src="docs/assets/demo-beautify.gif" alt="Live demo of Beautify Mode cycling through Studio gradients, padding, rounded corners, and shadows" width="96%" />
</div>

### 4. 19 Customizable Shortcuts, Export Formats, Obsidian Dark / Alabaster Light & 3-Tab Help Center
Rebind all **3 global hotkeys** (including standalone `PrintScreen` and `F1–F12`) and all **16 editor tool shortcuts** (with cross-OS conflict protection and 1-click reset), choose **PNG / WebP / JPEG** export format, toggle System Tray & autostart, switch cleanly between **Obsidian Dark** and **Alabaster Light** (143/143 WCAG AA contrasts verified), and browse the redesigned **3-tab searchable Help Center**.

<div align="center">
  <img src="docs/assets/demo-settings-themes.gif" alt="Live demo of Settings, global shortcuts, Obsidian Dark and Alabaster Light themes, and built-in Help guide" width="96%" />
</div>

<details>
<summary><strong>📸 View High-Resolution v0.6.5 Screenshots (Workspace · Multi-Monitor · 16-Tool Editor · Settings · Help Center)</strong></summary>
<br />
<p align="center"><img src="docs/assets/screenshot-workspace.png" alt="Cliché Studio v0.6.5 Workspace with Scrolling Capture, GIF Recorder, and Session Tray" width="94%" /></p>
<p align="center"><img src="docs/assets/screenshot-monitor-picker.png" alt="Cliché Studio Multi-Monitor Picker" width="88%" /></p>
<p align="center"><img src="docs/assets/screenshot-editor.png" alt="Cliché Studio v0.6.5 16-Tool Pro Editor with Flouter, Auto-secrets, OCR Texte, Pixel Ruler, and Beautify Mode" width="94%" /></p>
<p align="center"><img src="docs/assets/screenshot-settings.png" alt="Cliché Studio v0.6.5 Settings Screen with 19 Customizable Shortcuts" width="94%" /></p>
<p align="center"><img src="docs/assets/screenshot-help.png" alt="Cliché Studio v0.6.5 Redesigned 3-Tab Searchable Help Center" width="94%" /></p>
</details>

---

## ✨ Key Features

| Capability | What It Does |
| --- | --- |
| **Native Batch Clipboard** | Click **Copier le lot** (or press `Ctrl+Shift+4`) to load all stacked screenshots into the OS multi-file clipboard (`CF_HDROP` on Windows, `NSPasteboard` on macOS, `text/uri-list` via `wl-copy`/`xclip` on Linux) and paste 5+ images in **one paste** into Antigravity, Claude, ChatGPT, Slack, Discord, or GitHub. |
| **Numbered Contact Sheets** | Merge 2 or more captures into a single clean PNG — **Vertical Storyboard** (step-by-step bug reproduction) or **2×2 Comparison Grid** (before/after UI reviews) — complete with crisp `#1`, `#2`, `#3` badges rendered in pure Rust. |
| **Multi-Monitor, Popups, Admin & Clean Window Picker** | Auto-detects all connected displays with a visual left-to-right picker, captures open `<select>` dropdowns & context menus (`GetDC + CAPTUREBLT` with `3 s / 5 s` delay), automatically captures **elevated Administrator windows** (PowerShell / Windows Terminal) via DWM screen-compositor fallback without requiring UAC elevation, includes **1-click OS Clipboard Import** (`Presse-papiers`), and filters ghost overlays (`NVIDIA GeForce Overlay`, `Program Manager`, `Shell Handwriting Canvas`). |
| **16-Tool Pro Editor + Beautify Mode** | Select/Move/Resize handles (`V`), Arrow (`A`), Line (`L`), Outlined/Tinted Rect (`R`) & Ellipse (`O`), Pen (`P`), Highlighter (`H`), Re-editable Text (`T`), Step (`N`, `① ② ③`), **Manual Destructive Blur (`B`: Mosaic, Soft Blur, Solid Blackout)**, Spotlight (`S`), 2×/3× Magnifier (`M`), Color Eyedropper `#HEX` (`I`), **Pixel Ruler (`D`)**, Precision Eraser (`E`), Crop (`C`), **Beautify Mode** (**12 gradients**, padding, rounded corners, shadow), **`Ctrl+V`/Drag-and-Drop import**, and 600% cursor-centered Zoom. |
| **100% Local OS OCR & 1-Click Auto-Secrets** | Extract text from any screenshot directly into your clipboard using native OS OCR (**Windows WinRT OCR**, **macOS Vision**, or local Linux **Tesseract** — zero cloud). Click **Auto-secrets** in the editor to detect and destructively blur common text patterns such as API keys (`sk-…`, `ghp_…`, `AKIA…`, JWTs, `Bearer …`), `.env` assignments, emails, IPv4 addresses, and IBANs (`Ctrl+Z` undoable). **Pattern-based detection is a helper and can miss secrets — always inspect the image visually before sharing** and complement with manual **Flouter (`B`)**. |
| **Scrolling Capture (Auto & Manual)** | Seamlessly stitch long web pages, terminals, or chats into one crisp tall PNG using pure-Rust vertical overlap detection (ignores sticky headers/footers) — supports **Auto-Scroll** on Windows and universal **Manual Step-by-Step** across all OSes. |
| **Built-In Animated GIF Recorder** | Record your target monitor directly into a lightweight pure-Rust animated **`.gif`** (8 FPS, up to 15 s, zero FFmpeg required) saved locally and placed straight into your file clipboard for 1-step `Ctrl+V` pasting into GitHub, Slack, or Discord. |
| **System Tray, Autostart & Multi-Format Export** | Stays quietly ready near your clock with a native quick-action menu, optional OS launch-at-startup (Windows Registry, macOS LaunchAgent, Linux XDG autostart), and configurable **PNG / WebP / JPEG** export format in **Réglages**. |
| **Always-On-Top Floating Pins** | Pin any capture as a frameless floating reference window above your code editor or design tool (`Esc` or click `×` to dismiss). |
| **Customizable Global Shortcuts** | Rebind region capture, full-monitor capture, and batch copy globally — supporting `PrintScreen` and `F1–F12` standalone keys with instant rollback if Windows refuses a combo. |
| **Update Alerts & 1-Click Updater** | Non-blocking startup & periodic alert whenever a new GitHub Release is published (toggleable in **Réglages**), live download progress, HTTPS-only host allow-list over Rust `reqwest` (`tauri-plugin-updater`, zero external `curl`), fail-closed **Ed25519 minisign** verification, and 1-click installation. |
| **Structured Searchable Help Center** | Tabbed French onboarding & reference center (**Guide & Outils**, **Raccourcis**, **Système & Confidentialité**) with live search, category filters, customized shortcut display, and hardware display diagnostics. |
| **1-Click Self-Capture** | Click the **shutter icon** in the top title bar from any screen (including inside the open Pro Editor, Settings, or Help) to photograph Cliché's own window cleanly in 1 click (copied to clipboard + stacked in tray), or use **Cliché · Cette fenêtre** / `Ctrl+Shift+2` / `Ctrl+Shift+3`. |

### 📊 How Cliché Studio Compares

| Capability | **Cliché Studio** | CleanShot X | Flameshot | ShareX | Snagit |
| --- | :---: | :---: | :---: | :---: | :---: |
| **Windows · macOS · Linux** | ✅ Native (Rust) | ❌ macOS only | ✅ | ❌ Win only | ⚠️ Win/Mac |
| **Multi-capture tray + 1-paste AI batch copy** | ✅ 1 click | ⚠️ Partial | ❌ | ❌ | ❌ |
| **Numbered contact sheets (`#1 #2 #3`)** | ✅ Vertical & Grid | ❌ | ❌ | ❌ | ⚠️ Manual |
| **16-tool Pro Editor (Spotlight, Loupe, Pixel Ruler, Eraser)** | ✅ | ✅ | ⚠️ Basic | ⚠️ Dated UI | ✅ |
| **100% Local OCR + 1-click Auto-Secret Redaction** | ✅ Local + Auto | ⚠️ OCR only | ❌ | ⚠️ OCR only | ⚠️ OCR only |
| **Scrolling Capture & Animated GIF Recorder** | ✅ Pure Rust | ✅ | ❌ | ✅ | ✅ |
| **Beautify Mode (12 gradients, corners, shadow)** | ✅ 1 click | ✅ | ❌ | ❌ | ❌ |
| **3-mode destructive secret redaction** | ✅ | ✅ | ⚠️ Blur only | ✅ | ✅ |
| **100% local · zero account · zero telemetry** | ✅ | ❌ Cloud | ✅ | ✅ | ❌ Account |

---

## ⌨️ Keyboard Shortcuts

### Global Shortcuts *(work from anywhere, fully editable in Réglages)*

| Action | Default Shortcut | Notes |
| --- | --- | --- |
| **Capture Region** | `Ctrl + Maj + 2` | Opens the frozen veil on the target monitor (or monitor under cursor in `Auto` mode) |
| **Capture Full Monitor** | `Ctrl + Maj + 3` | Instant full-display snapshot stacked in the Session Tray |
| **Copy Batch (`CF_HDROP`)** | `Ctrl + Maj + 4` | Places all tray captures in the Windows multi-file clipboard |

### Built-In Editor Shortcuts *(all 16 tool keys customizable in Réglages with cross-OS conflict protection)*

| Key | Tool / Action |
| --- | --- |
| `V` · `A` · `L` · `R` · `O` | Move · Arrow · Line · Rectangle · Ellipse |
| `P` · `H` · `T` · `N` | Pen · Highlighter · Text · Numbered Step (`① ② ③`) |
| `B` · `S` · `M` · `I` · `D` · `E` · `C` | Manual Blur (Mosaic / Soft Blur / Blackout) · Spotlight · Magnifier · Eyedropper `#HEX` · Pixel Ruler · Eraser · Crop |
| `+` / `-` / `0` or `Ctrl + Wheel` | Cursor-centered zoom (25%–600%) · Viewport-centered `+`/`-` · Fit to window (`0`) |
| `Space + Drag` or `Middle-Click Drag` | Pan smoothly across a zoomed screenshot |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo |
| `Ctrl + S` / `Ctrl + Enter` | Save annotated PNG & copy to clipboard |
| `Del` / `Esc` | Delete selected shape / Cancel or close editor |

---

## 📦 Installation (Windows · macOS · Linux)

Open the **[Latest GitHub Release (v0.6.5)](https://github.com/thierryvm/cliche/releases/latest)** and pick the installer for your operating system (no GitHub account required):

| Platform | Package | Notes |
| --- | --- | --- |
| **Windows 10 / 11 (x64)** | `Cliche_0.6.5_x64-setup.exe` | French NSIS installer; automatically detects previous versions and offers clean uninstall before upgrading. If SmartScreen warns *"Windows a protégé votre ordinateur"*, click **Informations complémentaires** → **Exécuter quand même**. |
| **macOS (Apple Silicon)** | `Cliche_0.6.5_aarch64.dmg` | Drag **Cliché** into **Applications**. On first launch (unsigned build), allow it in **System Settings → Privacy & Security**, and grant **Screen Recording** permission so Cliché can capture displays. |
| **Linux (x86_64)** | `Cliche_0.6.5_amd64.AppImage` or `.deb` | Run `chmod +x *.AppImage && ./*.AppImage` or install via `sudo apt install ./Cliche_0.6.5_amd64.deb`. For multi-file batch paste, install `wl-copy` (Wayland) or `xclip` (X11); for local OCR, install `tesseract-ocr`. |

Every release publishes **SHA-256 checksums** for integrity verification.

---

## 🔒 Privacy & Security Architecture

**Your screenshots never leave your machine. Ever.**

- **Zero telemetry, 100% local captures:** No analytics, no crash reporter, no account, and no image uploads. The *only* outbound HTTPS connection is checking public GitHub Releases (`github.com/thierryvm/cliche/releases/latest/download/latest.json`, with a non-blocking startup notification that can be turned off in Settings for strict manual-only checks), using Rust `reqwest` TLS via `tauri-plugin-updater` (no external `curl` subprocess) and mandatory fail-closed **Ed25519 minisign** verification before running any update. See [`PRIVACY.md`](PRIVACY.md) for full GDPR & EU AI Act details.
- **Strict Content Security Policy (CSP):** `connect-src` allows only local Tauri IPC (`ipc:`), never `http:`/`https:` external hosts.
- **Window-scoped IPC ACLs:** Every Rust command enforces caller-window origin checks (`main`, `veil`, `pin-*`) both via Tauri capabilities and Rust-side `ipc::ensure_from`.
- **True destructive redaction:** The Blur tool (`B`) averages raw pixel blocks directly into the saved RGBA bitmap — no reversible CSS filter or hidden layers.
- **Verified WCAG AA contrast:** Every light and dark design token pairing is programmatically verified by `scripts/check-contrast.mjs` (**143/143 pairings passing**).

---

## Code signing policy

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

> **Current status:** the SignPath Foundation application for `thierryvm/cliche` is currently **pending review**. Existing published installers (including `v0.6.5`) are **NOT yet Authenticode-signed**.

- **Committer, Reviewer and Approver:** [thierryvm](https://github.com/thierryvm)
- **Approval policy:** every code signing request is reviewed and approved manually before publication, exclusively from automated builds on GitHub-hosted runners.
- **Privacy policy:** see [`PRIVACY.md`](PRIVACY.md). Cliché Studio collects no personal data and makes only one optional outbound HTTPS request to check for newer versions on GitHub Releases (which can be disabled in **Settings** for strict offline / manual-only operation).

---

## 🛠️ Development

### Prerequisites

- **Windows 10 / 11**, **macOS 13+**, or **Linux (Ubuntu 22.04+ / Debian / Fedora)**
- **Node.js 22+** and **pnpm 11+**
- **Rust stable** (`rustfmt`, `clippy`) + platform Tauri v2 build tools (MSVC on Windows, Xcode CLI on macOS, `libwebkit2gtk-4.1-dev` + `libxcb` + `libpipewire` on Linux)

### Local Commands

```powershell
# Install frontend dependencies
pnpm install

# Launch in development mode (hot reload)
pnpm tauri dev

# Run the complete local verification suite
# (version sync, 143 WCAG contrast checks, string/icon/hidden invariants,
#  TypeScript strict check, 136 Vitest tests, 230 Rust tests)
pnpm typecheck
pnpm test

# Rust formatting & Clippy strict check
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings

# Build production executable & French NSIS installer
pnpm tauri build
```

Built artifacts are emitted to:
- `src-tauri/target/release/cliche.exe`
- `src-tauri/target/release/bundle/nsis/Cliche_0.6.5_x64-setup.exe`

### Documentation

| Document | Purpose |
| --- | --- |
| [`docs/RELEASES.md`](docs/RELEASES.md) | Release checklist, NSIS manifest inspection (`scripts/inspect-nsis.py`), SHA-256 rules |
| [`docs/STACK.md`](docs/STACK.md) | Why Rust + Tauri v2 + native Win32 APIs |
| [`docs/PLAN.md`](docs/PLAN.md) | Architectural milestones and engineering invariants |
| [`docs/UPDATES.md`](docs/UPDATES.md) | Explicit trade-off record on offline-only releases vs signed updaters |
| [`PRIVACY.md`](PRIVACY.md) | Bilingual Privacy Policy (GDPR & EU AI Act compliance statement) |

---

## 📜 License

**Copyright © 2026 [thierryvm](https://github.com/thierryvm/cliche).**

Cliché Studio is free software, distributed under the **GNU General Public License version 3 (GPL-3.0-only)** — see [`LICENSE`](LICENSE) for the full text. You are free to use, copy, study, modify and redistribute it; if you distribute a modified version, you must share your changes under the same GPL-3.0 license and make the corresponding source code available. The program comes with **no warranty**, as stated in the license.

Cliché Studio is developed by one person, in his spare time. If it is useful to you, **donations are welcome** — they help cover development time and keep the project free, local and without tracking.

---

<div align="center">
  <sub>Built with ❤️ in Rust &amp; React by <a href="https://github.com/thierryvm/cliche">thierryvm</a> · 100% Local · <a href="LICENSE">GPL-3.0</a></sub>
</div>

