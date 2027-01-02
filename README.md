<div align="center">

  <p>
    <strong>🇬🇧 English</strong> · <a href="README.fr.md">🇫🇷 Français</a>
  </p>

  <h1>Cliché Studio</h1>

  <p>
    <strong>5 screenshots, 1 <code>Ctrl+V</code>, your AI sees everything.</strong><br />
    A fast, 100% local screenshot studio for Windows, macOS &amp; Linux built with Rust + Tauri v2.<br />
    Stack captures in your session tray, black out secrets before you share, annotate cleanly, and paste the whole batch in one shot.
  </p>

  <p>
    <a href="https://clichestudio.dev/en/">
      <img src="https://img.shields.io/badge/Website-Cliché_Studio-0369a1?style=for-the-badge" alt="Visit the Cliché Studio website" />
    </a>
    <a href="https://github.com/thierryvm/cliche/releases/latest">
      <img src="https://img.shields.io/badge/Download-v0.10.0_Windows_·_macOS_·_Linux-0ea5e9?style=for-the-badge&logo=github&logoColor=white" alt="Download Cliché Studio v0.10.0 for Windows, macOS, and Linux" />
    </a>
    <a href="https://github.com/thierryvm/cliche/actions/workflows/ci.yml">
      <img src="https://img.shields.io/github/actions/workflow/status/thierryvm/cliche/ci.yml?branch=main&style=for-the-badge&label=CI%20Build&logo=githubactions&logoColor=white" alt="CI Status" />
    </a>
    <img src="https://img.shields.io/badge/License-GPL--3.0--only-22c55e?style=for-the-badge" alt="License: GPL-3.0-only" />
    <img src="https://img.shields.io/badge/Built_With-Rust_+_Tauri_v2-f97316?style=for-the-badge&logo=rust&logoColor=white" alt="Rust and Tauri v2" />
  </p>

  <p>
    <a href="#-installation-windows--macos--linux">Install</a> ·
    <a href="#-key-features">Features</a> ·
    <a href="#️-more-live-demos">More Demos</a> ·
    <a href="#️-keyboard-shortcuts">Shortcuts</a> ·
    <a href="#-privacy--security-architecture">Privacy</a> ·
    <a href="#code-signing-policy">Code signing policy</a> ·
    <a href="#️-development">Development</a>
  </p>

  <img src="docs/assets/demo-capture.gif" alt="10-second real UI demo: multi-monitor capture, dropdown delay, session tray stacking, 1-click AI batch copy (Ctrl+V), and numbered contact sheets" width="96%" />

  <p><sub><em>Recorded directly from the real Cliché Studio desktop app — zero mockups.</em></sub></p>

</div>

---

## ⚡ Why Cliché Studio?

Showing a multi-step bug or UI flow to an AI assistant or in a pull request usually means repeating the same loop five times: capture, paste, switch back, capture again.

**Cliché Studio** keeps every capture stacked in a local **Session Tray** instead of overwriting the previous one. When you are ready, click **Copier le lot · Ctrl+V IA** (or press `Ctrl+Shift+4`) and paste every screenshot at once into Antigravity, Claude, ChatGPT, GitHub, Slack, or Discord — with **zero cloud, zero account, and zero telemetry**.

### What Cliché Studio guarantees (verifiable in this repo)

- **Native cross-platform binary:** Rust + Tauri v2 for **Windows, macOS, and Linux** — no Electron runtime.
- **100% local captures & OCR:** images and OCR text never leave your machine (strict CSP blocks outbound webview network calls).
- **Authenticated updates (starting with `v0.6.6`):** in-app updater uses Rust `reqwest` + fail-closed **Ed25519 minisign** signature verification (`tauri-plugin-updater`); `v0.6.5` still uses SHA-256 integrity checks.
- **Masks are part of the picture:** they are written into the pixels of the saved PNG, with no hidden layer to peel off. Use **Solid Blackout** for secrets; Mosaic and Soft Blur are cosmetic, and text under them can sometimes be recovered.
- **Verified accessibility & test suite:** **143/143 WCAG AA contrast pairings**, strict TypeScript (`zero any`), Vitest, and Rust unit tests enforced on every PR.
- **Free software:** **GNU GPL-3.0-only**, transparent source code and build workflows.

---

## ✨ Key Features

| Capability | What It Does |
| --- | --- |
| **Native Batch Clipboard (`Ctrl+Shift+4`)** | Click **Copier le lot · Ctrl+V IA** in the always-visible tray action bar to load all stacked (or checked) screenshots into the OS multi-file clipboard (`CF_HDROP` on Windows, `NSPasteboard` on macOS, `text/uri-list` via `wl-copy`/`xclip` on Linux) and paste them all in **one `Ctrl+V` / `Cmd+V`**. |
| **Numbered Contact Sheets** | Merge 2 or more captures into a single clean PNG — **Vertical Storyboard** (step-by-step bug reproduction) or **2×2 Comparison Grid** (before/after UI reviews) — complete with crisp `#1`, `#2`, `#3` badges rendered in pure Rust. |
| **Multi-Monitor, Popups, Admin & Clean Window Picker** | Auto-detects all connected displays with a visual left-to-right picker, captures open `<select>` dropdowns & context menus (`GetDC + CAPTUREBLT` with `3 s / 5 s` delay), captures **elevated Administrator windows** (PowerShell / Windows Terminal) via DWM screen-compositor fallback without requesting UAC elevation, includes **1-click OS Clipboard Import** (`Presse-papiers`), and filters ghost overlays (`NVIDIA GeForce Overlay`, `Program Manager`, `Shell Handwriting Canvas`). |
| **16-Tool Pro Editor + Floating `Cadre` Popover** | Grouped into 4 families (`Select` · `Draw & Text` · `Mask & Focus` · `Measure & Crop`): Move/Resize (`V`), Arrow (`A`), Line (`L`), Outlined/Tinted **Rectangle** (`R`) & Ellipse (`O`), Pen (`P`), Highlighter (`H`), Re-editable Text (`T`), Step (`N`, `① ② ③`), **Manual Masking (`B`: Solid Blackout for secrets, Mosaic and Soft Blur for looks)**, Spotlight (`S`), 2×/3× Magnifier (`M`), Color Eyedropper `#HEX` (`I`), **Pixel Ruler (`D`)**, Precision Eraser (`E`), Crop (`C`), floating **`Cadre` popover** (**12 gradients**, padding, rounded corners, shadow — **0 px canvas shift**), **`Ctrl+V`/Drag-and-Drop import**, and 600% cursor-centered Zoom. |
| **100% Local OS OCR & 1-Click Auto-Secrets** | Extract text from any screenshot directly into your clipboard using native OS OCR (**Windows WinRT OCR**, **macOS Vision**, or local Linux **Tesseract** — zero cloud). Click **Auto-secrets** in the editor to detect and mask common text patterns such as API keys (`sk-…`, `ghp_…`, `AKIA…`, JWTs, `Bearer …`), labelled passwords, `.env` assignments, private key blocks, emails, phone numbers, IP addresses, IBANs and bank cards (`Ctrl+Z` undoable). **Pattern-based detection is a helper and can miss secrets — always inspect the image visually before sharing** and cover anything left with **Noir plein** (Solid Blackout, `B`). |
| **Scrolling Capture (Auto & Manual)** | Seamlessly stitch long web pages, terminals, or chats into one crisp tall PNG using pure-Rust vertical overlap detection (ignores sticky sidebars/headers) — supports **Auto-Scroll** on Windows and universal **Manual Step-by-Step** across all OSes. |
| **Built-In Animated GIF Recorder** | Record your target monitor, or just the zone you draw, directly into a lightweight pure-Rust animated **`.gif`** (8 FPS, up to 15 s, zero FFmpeg required) with a live recording indicator, saved locally, listed in the session tray, and placed straight into your file clipboard for 1-step `Ctrl+V` pasting into GitHub, Slack, or Discord. |
| **Short Screen Videos an AI Can Read (Windows)** | Record the whole screen or a zone as an **`.mp4`** at actual size (15, 30 or 60 FPS, up to 60 s, no sound) with Windows' own encoder: nothing to install, nothing uploaded. Many assistants cannot play a video, so **Images for AI** goes through it from start to end, keeps a view each time the screen changes, and lays them out with their times on 10 images at most, ready for one `Ctrl+V`. **Nothing is masked in a video, not even by Auto-secrets — watch it before sharing.** |
| **System Tray, Autostart & Multi-Format Export** | Stays quietly ready near your clock with a native quick-action menu, optional OS launch-at-startup (Windows Registry, macOS LaunchAgent, Linux XDG autostart), and configurable **PNG / WebP / JPEG** export format in **Réglages**. |
| **Always-On-Top Floating Pins** | Pin any capture as a frameless floating reference window above your code editor or design tool (`Esc` or click `×` to dismiss). |
| **19 Customizable Shortcuts** | Rebind all **3 global hotkeys** (supporting `PrintScreen` and `F1–F12` with rollback on OS refusal) and all **16 editor tool keys** with cross-OS conflict protection and 1-click reset. |
| **Update Alerts & Authenticated 1-Click Updater** | Non-blocking startup & periodic alert whenever a new GitHub Release is published (toggleable in **Réglages**), HTTPS-only host allow-list over Rust `reqwest` (`tauri-plugin-updater`, zero external `curl`), fail-closed **Ed25519 minisign** verification starting with `v0.6.6` (SHA-256 in `v0.6.5`), and 1-click installation. |
| **1-Click Self-Capture & 3-Tab Help Center** | Click the **shutter icon** in the top title bar from any screen (including inside the open Pro Editor) to photograph Cliché cleanly in 1 click, and browse the searchable 3-tab Help Center (**Guide & Outils**, **Raccourcis**, **Système & Confidentialité**). |

---

## 🖼️ More Live Demos

Every recording below comes from the real Cliché Studio desktop interface:

### 16-Tool Pro Annotation Editor
Manual Masking (`B` — Blackout for secrets / Mosaic / Soft Blur) + Auto-secrets, Arrow (`A`), Line (`L`), Rectangle (`R`), Highlighter (`H`), Circled Steps (`① ② ③`), Spotlight (`S`), 2×/3× Magnifier (`M`), `#HEX` Eyedropper (`I`), Pixel Ruler (`D`), Precision Eraser (`E`), and Crop (`C`).

<div align="center">
  <img src="docs/assets/demo-editor-pro.gif" alt="Live demo of the Pro Editor tools: blur, arrows, steps, Spotlight, Magnifier, Eyedropper, Eraser, and Crop" width="96%" />
</div>

### Frame & Gradient Mode (`Cadre` Popover)
Cycle across **12 Studio gradients**, padding (`S / M / L`), corner radius (`0 / 12 / 20 px`), and drop shadow in 1 click.

<div align="center">
  <img src="docs/assets/demo-beautify.gif" alt="Live demo of Frame Mode cycling through Studio gradients, padding, rounded corners, and shadows" width="96%" />
</div>

### 19 Shortcuts, Themes & 3-Tab Help Center
Obsidian Dark & Alabaster Light (143/143 WCAG AA contrasts verified), export format selection, and searchable Help Center.

<div align="center">
  <img src="docs/assets/demo-settings-themes.gif" alt="Live demo of Settings, global shortcuts, Obsidian Dark and Alabaster Light themes, and built-in Help guide" width="96%" />
</div>

<details>
<summary><strong>📸 View High-Resolution Screenshots (Workflow · Workspace · Multi-Monitor · Editor · Settings · Help)</strong></summary>
<br />
<p align="center"><img src="docs/assets/showcase-workflow-en.png" alt="3-step workflow overview: Capture Everything, 16-Tool Pro Editor with Local OCR, 1-Click AI Batch Paste" width="94%" /></p>
<p align="center"><img src="docs/assets/screenshot-workspace.png" alt="Cliché Studio Workspace with Scrolling Capture, GIF Recorder, and Session Tray" width="94%" /></p>
<p align="center"><img src="docs/assets/screenshot-monitor-picker.png" alt="Cliché Studio Multi-Monitor Picker" width="88%" /></p>
<p align="center"><img src="docs/assets/screenshot-editor.png" alt="Cliché Studio 16-Tool Pro Editor with Flouter, Auto-secrets, OCR Texte, and Pixel Ruler" width="94%" /></p>
<p align="center"><img src="docs/assets/screenshot-settings.png" alt="Cliché Studio Settings Screen with 19 Customizable Shortcuts" width="94%" /></p>
<p align="center"><img src="docs/assets/screenshot-help.png" alt="Cliché Studio 3-Tab Searchable Help Center" width="94%" /></p>
</details>

---

## ⌨️ Keyboard Shortcuts

### Global Shortcuts *(work from anywhere, fully editable in Réglages)*

| Action | Default Shortcut | Notes |
| --- | --- | --- |
| **Capture Region** | `Ctrl + Maj + 2` | Opens the frozen veil on the target monitor (or monitor under cursor in `Auto` mode) |
| **Capture Full Monitor** | `Ctrl + Maj + 3` | Instant full-display snapshot stacked in the Session Tray |
| **Copy Batch (`CF_HDROP`)** | `Ctrl + Maj + 4` | Places the ticked captures (or the new ones of this session when none is ticked) in the OS multi-file clipboard |

### Built-In Editor Shortcuts *(all 16 tool keys customizable in Réglages with cross-OS conflict protection)*

| Key | Tool / Action |
| --- | --- |
| `V` · `A` · `L` · `R` · `O` | Move · Arrow · Line · Rectangle · Ellipse |
| `P` · `H` · `T` · `N` | Pen · Highlighter · Text · Numbered Step (`① ② ③`) |
| `B` · `S` · `M` · `I` · `D` · `E` · `C` | Manual Masking (Blackout for secrets / Mosaic / Soft Blur) · Spotlight · Magnifier · Eyedropper `#HEX` · Pixel Ruler · Eraser · Crop |
| `+` / `-` / `0` or `Ctrl + Wheel` | Cursor-centered zoom (25%–600%) · Viewport-centered `+`/`-` · Fit to window (`0`) |
| `Space + Drag` or `Middle-Click Drag` | Pan smoothly across a zoomed screenshot |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo |
| `Ctrl + S` / `Ctrl + Enter` | Save annotated PNG & copy to clipboard |
| `Ctrl + P` | Print the image with its masks and annotations (in the tray: the captures of the batch) |
| `Ctrl + E` | In the tray, on Windows: share the captures of the batch with another app |
| `Del` / `Esc` | Delete selected shape / Close popover, cancel, or exit editor |

---

## 📦 Installation (Windows · macOS · Linux)

Open the **[Latest GitHub Release (v0.10.0)](https://github.com/thierryvm/cliche/releases/latest)** and pick the installer for your operating system (no GitHub account required):

| Platform | Package | Notes |
| --- | --- | --- |
| **Windows 10 / 11 (x64)** | `Cliche_0.10.0_x64-setup.exe` | French NSIS installer; automatically detects previous versions and offers clean uninstall before upgrading. If SmartScreen warns *"Windows a protégé votre ordinateur"*, click **Informations complémentaires** → **Exécuter quand même**. |
| **macOS (Apple Silicon)** | `Cliche_0.10.0_aarch64.dmg` | Drag **Cliché** into **Applications**. On first launch (unsigned build), allow it in **System Settings → Privacy & Security**, and grant **Screen Recording** permission so Cliché can capture displays. |
| **Linux (x86_64)** | `Cliche_0.10.0_amd64.AppImage` or `.deb` | Run `chmod +x *.AppImage && ./*.AppImage` or install via `sudo apt install ./Cliche_0.10.0_amd64.deb`. For multi-file batch paste, install `wl-copy` (Wayland) or `xclip` (X11); for local OCR, install `tesseract-ocr`. |

Every release publishes **SHA-256 checksums** for integrity verification.

### Package Managers (`winget` & Homebrew Tap)

Manifest generators live in `scripts/generate-winget-manifests.mjs` and `scripts/generate-homebrew-cask.mjs` (automated via `.github/workflows/publish-packages.yml`):

```powershell
# Windows (once published to microsoft/winget-pkgs)
winget install thierryvm.Cliche
```

```bash
# macOS Apple Silicon (via thierryvm/homebrew-tap)
brew install --cask thierryvm/tap/cliche
```

> **macOS Gatekeeper note:** Cliché Studio is free GPL-3.0 open-source software and is **not Apple-notarized** (no paid Apple Developer subscription). On first launch after installing via Homebrew or `.dmg`, right-click `/Applications/Cliche.app` → **Open** (or allow it in **System Settings → Privacy & Security**, or run `xattr -cr /Applications/Cliche.app`), then grant **Screen Recording** permission.

---

## 🔒 Privacy & Security Architecture

**Cliché never sends your screenshots. Ever.** They only leave if you paste, print or share them yourself.

- **Zero telemetry, 100% local captures:** No analytics, no crash reporter, no account, and no image uploads. The *only* outbound HTTPS connection is checking public GitHub Releases (`github.com/thierryvm/cliche/releases/latest`, with a non-blocking startup notification that can be turned off in Settings for strict manual-only checks). Starting with `v0.6.6`, updates use Rust `reqwest` TLS via `tauri-plugin-updater` (`latest.json`, no external `curl` subprocess) and mandatory fail-closed **Ed25519 minisign** verification (`v0.6.5` still uses SHA-256 integrity verification). See [`PRIVACY.md`](PRIVACY.md) for full GDPR & EU AI Act details.
- **Strict Content Security Policy (CSP):** `connect-src` allows only local Tauri IPC (`ipc:`), never `http:`/`https:` external hosts.
- **Window-scoped IPC ACLs:** Every Rust command enforces caller-window origin checks (`main`, `veil`, `film`, `pin-*`) both via Tauri capabilities and Rust-side `ipc::ensure_from`.
- **Only Solid Blackout hides a secret:** The Mask tool (`B`) rewrites the pixels of the saved bitmap, so no CSS filter or hidden layer is left to remove. Solid Blackout replaces them entirely. Mosaic and Soft Blur are computed from the original pixels, and text under them can sometimes be recovered: never use them for passwords, keys, or personal data.
- **Verified WCAG AA contrast:** Every light and dark design token pairing is programmatically verified by `scripts/check-contrast.mjs` (**143/143 pairings passing**).

---

## Code signing policy

> **Current status:** Windows installers published on GitHub Releases (including `v0.10.0`) are **not Authenticode-signed**. Windows SmartScreen may display an *"Unknown publisher"* warning during installation (click **More info** → **Run anyway**).

- **Download integrity (SHA-256):** every release publishes SHA-256 checksums (`SHA256SUMS.txt` / release notes) so you can verify file integrity after download.
- **Authenticated in-app updates (Ed25519 minisign, starting with `v0.6.6`):** `v0.6.5` still uses the legacy **SHA-256** integrity check; starting with `v0.6.6`, automatic updates inside Cliché Studio are cryptographically verified via **Ed25519 minisign** (`tauri-plugin-updater` over Rust `reqwest`) against the public key embedded in the application binary (fail-closed).
- **Maintainer & release provenance:** [thierryvm](https://github.com/thierryvm) (Committer, Reviewer and Approver). Release binaries are built exclusively on automated GitHub-hosted runners and reviewed manually before publication.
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
#  TypeScript strict check, Vitest suite, Rust unit tests)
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
- `src-tauri/target/release/bundle/nsis/Cliche_0.10.0_x64-setup.exe`

### Documentation

| Document | Purpose |
| --- | --- |
| [`CHANGELOG.md`](CHANGELOG.md) | What changed in each version, in French (generated from `src/changelog.json`). [In English on the website](https://clichestudio.dev/en/whats-new) |
| [`docs/RELEASES.md`](docs/RELEASES.md) | Release checklist, NSIS manifest inspection (`scripts/inspect-nsis.py`), SHA-256 rules |
| [`docs/STACK.md`](docs/STACK.md) | Why Rust + Tauri v2 + native Win32 APIs |
| [`docs/PLAN.md`](docs/PLAN.md) | Architectural milestones and engineering invariants |
| [`docs/UPDATES.md`](docs/UPDATES.md) | Decision record on minisign-authenticated updates & v0.6.5 transition |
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
