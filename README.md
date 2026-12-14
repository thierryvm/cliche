<div align="center">

  <p>
    <strong>🇬🇧 English</strong> · <a href="README.fr.md">🇫🇷 Français</a>
  </p>

  <a href="https://github.com/thierryvm/cliche/releases/latest">
    <img src="docs/assets/hero-banner.svg" alt="Cliché Studio — Zero-network Windows screenshot studio for developers and AI workflows" width="100%" />
  </a>

  <br />

  <h1>Cliché Studio</h1>

  <p>
    <strong>The ultra-fast, 100% local screenshot studio for Windows, macOS &amp; Linux.</strong><br />
    Stack multiple captures, redact secrets destructively, annotate with precision, and paste entire batches into your AI assistant or pull requests in a single <code>Ctrl+V</code> / <code>Cmd+V</code>.
  </p>

  <p>
    <a href="https://github.com/thierryvm/cliche/releases/latest">
      <img src="https://img.shields.io/badge/Download-v0.5.6_Windows_·_macOS_·_Linux-0ea5e9?style=for-the-badge&logo=github&logoColor=white" alt="Download Cliché Studio v0.5.6 for Windows, macOS, and Linux" />
    </a>
    <a href="https://github.com/thierryvm/cliche/actions/workflows/ci.yml">
      <img src="https://img.shields.io/github/actions/workflow/status/thierryvm/cliche/ci.yml?branch=main&style=for-the-badge&label=CI%20Build&logo=githubactions&logoColor=white" alt="CI Status" />
    </a>
    <img src="https://img.shields.io/badge/Platforms-Windows_·_macOS_·_Linux-6366f1?style=for-the-badge" alt="Cross-Platform: Windows, macOS, Linux" />
    <img src="https://img.shields.io/badge/Built_With-Rust_+_Tauri_v2-f97316?style=for-the-badge&logo=rust&logoColor=white" alt="Rust and Tauri v2" />
  </p>

  <p>
    <a href="#-why-cliché-studio">Why Cliché</a> ·
    <a href="#-gallery">Gallery</a> ·
    <a href="#-key-features">Features</a> ·
    <a href="#-keyboard-shortcuts">Shortcuts</a> ·
    <a href="#-installation">Install</a> ·
    <a href="#-privacy--security-architecture">Privacy</a> ·
    <a href="#-development">Development</a>
  </p>

</div>

---

## ⚡ Why Cliché Studio?

Most screenshot utilities force a painful tradeoff: either **basic single-shot capture** (take one screenshot, paste, switch back, repeat 5 times when showing a multi-step bug to an AI assistant) or **bloated cloud suites** asking for accounts, subscriptions, and telemetry.

**Cliché Studio** combines the best developer workflows from **CleanShot X**, **Flameshot**, **Snipaste**, and **Shottr** into a featherweight native **Rust + Tauri v2** desktop studio available on **Windows, macOS, and Linux**, with **zero telemetry and 100% local captures**.

<div align="center">
  <img src="docs/assets/workflow-motion.svg" alt="3-step workflow: Multi-Monitor Capture, Annotate & Redact Secrets, Batch Paste (CF_HDROP)" width="100%" />
</div>

---

## 🖼️ Gallery & Live Demo

### Live Walkthrough: Capture → Pro Editor → Beautify Mode → Batch Paste
Real captures of the live Cliché Studio v0.5.4 interface: multi-monitor picker, self-capture window picker, destructive secret redaction, arrows & circled `① ②` steps, live Beautify gradient switching, and 1-click batch copy.

<div align="center">
  <img src="docs/assets/demo-studio.gif" alt="Real animated demo of Cliché Studio v0.5.4: multi-monitor capture, 15-tool Pro Editor, Beautify Mode, and batch paste" width="96%" />
</div>

### Obsidian Studio Workspace & Multi-Capture Session Tray
Stack region cuts, full-monitor snapshots, and clean window captures automatically. Copy all selected files at once via native Windows `CF_HDROP`, stitch them into numbered contact sheets (`#1`, `#2`, `#3`), or pin any capture floating above your IDE.

<div align="center">
  <img src="docs/assets/screenshot-workspace.png" alt="Cliché Studio Workspace and Session Tray" width="96%" />
</div>

### Dynamic Multi-Monitor Visual Picker
Connected to multiple monitors with mixed resolutions or DPI scaling? Cliché detects every display dynamically, mirrors your real left-to-right physical desk layout, and snaps the frozen capture veil accurately under Windows PerMonitorV2 DPI.

<div align="center">
  <img src="docs/assets/screenshot-monitor-picker.png" alt="Cliché Studio Multi-Monitor Picker" width="88%" />
</div>

### 15-Tool Pro Annotation Editor, Beautify Mode (12 Themes) & 600% Cursor Zoom
Annotate right inside Cliché with arrows, straight lines, outlined/tinted frames & ellipses, highlighter, re-editable text (pill or plain), auto-incrementing circled steps (`① ② ③`), **precision Eraser (`E`) & single-item delete**, **Color Eyedropper (`I`) with instant `#HEX` copy**, **interactive resize handles**, **`Shift` geometric constraints** (45° arrows, perfect squares/circles), **Spotlight focus dimming**, **2×/3× live-draggable Magnifier loupe**, **3 destructive privacy modes (Mosaic, Soft Blur, Solid Blackout)**, **1-click Beautify Mode** (**12 gradient backdrops**, rounded corners, shadow), **25%–600% cursor-centered smooth zoom**, and **`Ctrl+V` / Drag-and-Drop external image import**.

<div align="center">
  <img src="docs/assets/screenshot-editor.png" alt="Cliché Studio Annotation Editor with Zoom and Blur" width="96%" />
</div>

### Fully Customizable Global Shortcuts & Local Save Folder
Bind any global hotkey (including standalone `PrintScreen` and `F1–F12`), paste or browse your preferred local capture folder directly, and switch seamlessly between **Obsidian Dark**, **Alabaster Light**, or **Windows System** themes.

<div align="center">
  <img src="docs/assets/screenshot-settings.png" alt="Cliché Studio Settings Screen" width="96%" />
</div>

---

## ✨ Key Features

| Capability | What It Does |
| --- | --- |
| **Native Batch Clipboard** | Click **Copier le lot** (or press `Ctrl+Shift+4`) to load all stacked screenshots into the OS multi-file clipboard (`CF_HDROP` on Windows, `NSPasteboard` on macOS, `text/uri-list` via `wl-copy`/`xclip` on Linux) and paste 5+ images in **one paste** into Antigravity, Claude, ChatGPT, Slack, Discord, or GitHub. |
| **Numbered Contact Sheets** | Merge 2 or more captures into a single clean PNG — **Vertical Storyboard** (step-by-step bug reproduction) or **2×2 Comparison Grid** (before/after UI reviews) — complete with crisp `#1`, `#2`, `#3` badges rendered in pure Rust. |
| **Multi-Monitor & Clean Window Picker** | Auto-detects all connected displays with a visual left-to-right picker, plus a smart open-window picker that automatically filters ghost system overlays (`NVIDIA GeForce Overlay`, `Program Manager`, `TextInputHost`). |
| **15-Tool Pro Editor + Beautify Mode** | Select/Move/Resize handles (`V`), Arrow (`A`), Line (`L`), Outlined/Tinted Rect (`R`) & Ellipse (`O`), Pen (`P`), Highlighter (`H`), Re-editable Text (`T`), Step (`N`, `① ② ③`), 3-mode Destructive Mask (`B`: Mosaic, Soft Blur, Solid Blackout), Spotlight (`S`), 2×/3× Magnifier (`M`), Color Eyedropper `#HEX` (`I`), Precision Eraser (`E`), Crop (`C`), **Beautify Mode** (**12 gradients**, padding, rounded corners, shadow), **`Ctrl+V`/Drag-and-Drop import**, and 600% cursor-centered Zoom. |
| **Always-On-Top Floating Pins** | Pin any capture as a frameless floating reference window above your code editor or design tool (`Esc` or click `×` to dismiss). |
| **Customizable Global Shortcuts** | Rebind region capture, full-monitor capture, and batch copy globally — supporting `PrintScreen` and `F1–F12` standalone keys with instant rollback if Windows refuses a combo. |
| **Update Alerts & 1-Click Updater** | Non-blocking startup & 30-minute background alert whenever a new GitHub Release is published (toggleable in **Réglages**), live download progress, HTTPS-only host allow-list, pure-Rust **SHA-256 verification**, and 1-click installation. |
| **Built-In Didactic Guide** | Clear French interface and step-by-step onboarding guide built right into the **Aide** tab, complete with live hardware display diagnostics. |
| **Self-Capture Ready** | Pick **Cliché · Cette fenêtre** directly in **Capturer une fenêtre** (cleanly captures Cliché's own window without hiding it), or press `Ctrl+Shift+2` / `Ctrl+Shift+3` while Cliché is open. |

### 📊 How Cliché Studio Compares

| Capability | **Cliché Studio** | CleanShot X | Flameshot | ShareX | Snagit |
| --- | :---: | :---: | :---: | :---: | :---: |
| **Windows · macOS · Linux** | ✅ Native (Rust) | ❌ macOS only | ✅ | ❌ Win only | ⚠️ Win/Mac |
| **Multi-capture tray + 1-paste AI batch copy** | ✅ 1 click | ⚠️ Partial | ❌ | ❌ | ❌ |
| **Numbered contact sheets (`#1 #2 #3`)** | ✅ Vertical & Grid | ❌ | ❌ | ❌ | ⚠️ Manual |
| **15-tool Pro Editor (Spotlight, Loupe, Eraser)** | ✅ | ✅ | ⚠️ Basic | ⚠️ Dated UI | ✅ |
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

### Built-In Editor Shortcuts

| Key | Tool / Action |
| --- | --- |
| `V` · `A` · `L` · `R` · `O` | Move · Arrow · Line · Rectangle · Ellipse |
| `P` · `H` · `T` · `N` | Pen · Highlighter · Text · Numbered Step (`① ② ③`) |
| `B` · `S` · `M` · `I` · `E` · `C` | Destructive Mask (Mosaic / Blur / Blackout) · Spotlight · Magnifier · Eyedropper `#HEX` · Eraser · Crop |
| `+` / `-` / `0` or `Ctrl + Wheel` | Cursor-centered zoom (25%–600%) · Viewport-centered `+`/`-` · Fit to window (`0`) |
| `Space + Drag` or `Middle-Click Drag` | Pan smoothly across a zoomed screenshot |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo |
| `Ctrl + S` / `Ctrl + Enter` | Save annotated PNG & copy to clipboard |
| `Del` / `Esc` | Delete selected shape / Cancel or close editor |

---

## 📦 Installation (Windows · macOS · Linux)

Open the **[Latest GitHub Release (v0.5.6)](https://github.com/thierryvm/cliche/releases/latest)** and pick the installer for your operating system (no GitHub account required):

| Platform | Package | Notes |
| --- | --- | --- |
| **Windows 10 / 11 (x64)** | `Cliche_0.5.6_x64-setup.exe` | French NSIS installer; automatically detects previous versions and offers clean uninstall before upgrading. If SmartScreen warns *"Windows a protégé votre ordinateur"*, click **Informations complémentaires** → **Exécuter quand même**. |
| **macOS (Apple Silicon)** | `Cliche_0.5.6_aarch64.dmg` | Drag **Cliché** into **Applications**. On first launch (unsigned open-source build), allow it in **System Settings → Privacy & Security**, and grant **Screen Recording** permission so Cliché can capture displays. |
| **Linux (x86_64)** | `Cliche_0.5.6_amd64.AppImage` or `.deb` | Run `chmod +x *.AppImage && ./*.AppImage` or install via `sudo apt install ./Cliche_0.5.6_amd64.deb`. For multi-file batch paste, install `wl-copy` (Wayland) or `xclip` (X11). Note: global shortcuts are best supported under X11. |

Every release publishes **SHA-256 checksums** for integrity verification.

---

## 🔒 Privacy & Security Architecture

**Your screenshots never leave your machine. Ever.**

- **Zero telemetry, 100% local captures:** No analytics, no crash reporter, no account, and no image uploads. The *only* outbound HTTPS connection is checking public GitHub Releases (`api.github.com` / `github.com`, with a non-blocking startup notification that can be turned off in Settings for strict manual-only checks), using native Windows WinHTTP TLS and pure-Rust **SHA-256** verification before running any installer.
- **Strict Content Security Policy (CSP):** `connect-src` allows only local Tauri IPC (`ipc:`), never `http:`/`https:` external hosts.
- **Window-scoped IPC ACLs:** Every Rust command enforces caller-window origin checks (`main`, `veil`, `pin-*`) both via Tauri capabilities and Rust-side `ipc::ensure_from`.
- **True destructive redaction:** The Blur tool (`B`) averages raw pixel blocks directly into the saved RGBA bitmap — no reversible CSS filter or hidden layers.
- **Verified WCAG AA contrast:** Every light and dark design token pairing is programmatically verified by `scripts/check-contrast.mjs` (**143/143 pairings passing**).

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
#  TypeScript strict check, 126 Vitest tests, 210 Rust tests)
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
- `src-tauri/target/release/bundle/nsis/Cliche_0.3.1_x64-setup.exe`

### Documentation

| Document | Purpose |
| --- | --- |
| [`docs/RELEASES.md`](docs/RELEASES.md) | Release checklist, NSIS manifest inspection (`scripts/inspect-nsis.py`), SHA-256 rules |
| [`docs/STACK.md`](docs/STACK.md) | Why Rust + Tauri v2 + native Win32 APIs |
| [`docs/PLAN.md`](docs/PLAN.md) | Architectural milestones and engineering invariants |
| [`docs/UPDATES.md`](docs/UPDATES.md) | Explicit trade-off record on offline-only releases vs signed updaters |

---

<div align="center">
  <sub>Built with ❤️ in Rust &amp; React by <a href="https://github.com/thierryvm">Thierry VM</a> · 100% Local · Open Source</sub>
</div>
