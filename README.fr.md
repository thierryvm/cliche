<div align="center">

  <p>
    <a href="README.md">🇬🇧 English</a> · <strong>🇫🇷 Français</strong>
  </p>

  <a href="https://github.com/thierryvm/cliche/releases/latest">
    <img src="docs/assets/hero-banner-fr.png" alt="Cliché Studio v0.6.5 — Studio de capture d'écran 100 % local pour Windows, macOS et Linux" width="100%" />
  </a>

  <br />

  <h1>Cliché Studio</h1>

  <p>
    <strong>Le studio de capture d'écran ultra-rapide et 100 % local pour Windows, macOS &amp; Linux.</strong><br />
    Empile plusieurs captures, floute tes secrets de manière irréversible, annote avec précision et colle tout un lot dans ton assistant IA ou tes pull requests en un seul <code>Ctrl+V</code> / <code>Cmd+V</code>.
  </p>

  <p>
    <a href="https://github.com/thierryvm/cliche/releases/latest">
      <img src="https://img.shields.io/badge/Télécharger-v0.6.5_Windows_·_macOS_·_Linux-0ea5e9?style=for-the-badge&logo=github&logoColor=white" alt="Télécharger Cliché Studio v0.6.5 pour Windows, macOS et Linux" />
    </a>
    <a href="https://github.com/thierryvm/cliche/actions/workflows/ci.yml">
      <img src="https://img.shields.io/github/actions/workflow/status/thierryvm/cliche/ci.yml?branch=main&style=for-the-badge&label=CI%20Build&logo=githubactions&logoColor=white" alt="Statut CI" />
    </a>
    <img src="https://img.shields.io/badge/Plateformes-Windows_·_macOS_·_Linux-6366f1?style=for-the-badge" alt="Multiplateforme : Windows, macOS, Linux" />
    <img src="https://img.shields.io/badge/Conçu_avec-Rust_+_Tauri_v2-f97316?style=for-the-badge&logo=rust&logoColor=white" alt="Rust et Tauri v2" />
  </p>

  <p>
    <a href="#-pourquoi-cliché-studio-">Pourquoi Cliché</a> ·
    <a href="#️-démonstrations-animées-de-chaque-fonctionnalité">Démos en direct</a> ·
    <a href="#-fonctionnalités-clés">Fonctionnalités</a> ·
    <a href="#️-raccourcis-clavier">Raccourcis</a> ·
    <a href="#-installation-windows--macos--linux">Installation</a> ·
    <a href="#-confidentialité--architecture-de-sécurité">Sécurité</a> ·
    <a href="#code-signing-policy">Code signing policy</a> ·
    <a href="#️-développement">Développement</a>
  </p>

</div>

---

## ⚡ Pourquoi Cliché Studio ?

La plupart des outils de capture imposent un compromis pénible : soit des **captures unitaires basiques** (prendre une capture, coller, revenir, recommencer 5 fois pour montrer un bug en plusieurs étapes à un assistant IA), soit des **suites cloud lourdes** qui réclament un compte, un abonnement et de la télémétrie.

**Cliché Studio** réunit les meilleurs workflows développeurs inspirés de **CleanShot X**, **Flameshot**, **Snipaste** et **Shottr** dans une application native ultra-légère développée en **Rust + Tauri v2**, disponible sur **Windows, macOS et Linux**, **sans télémétrie et 100 % locale**.

<div align="center">
  <img src="docs/assets/showcase-workflow-fr.png" alt="Workflow en 3 étapes : Tout Capturer (Multi-écrans, Défilement, GIF), Éditeur 16 Outils avec OCR Local et Auto-secrets, Collage en Lot IA (1 Clic)" width="100%" />
</div>

---

## 🖼️ Démonstrations animées de chaque fonctionnalité

Chaque animation ci-dessous est enregistrée directement depuis la **vraie interface Cliché Studio v0.6.5** — aucune maquette inventée.

### 1. Capture Multi-Écrans, Menus Déroulants, Auto-Capture & Collage en Lot IA (`CF_HDROP`)
Choisis ton écran (`Auto`, `Écran 1`, `Écran 2`), fige tes menus déroulants `<select>` et clics droits avec le délai `3 s / 5 s` (`GetDC + CAPTUREBLT`), photographie Cliché lui-même, récupère un `Impr. écran` en 1 clic via **Presse-papiers**, copie tout ton lot pour ton IA en **un seul `Ctrl+V`**, ou assemble une planche contact numérotée (`#1 #2 #3`).

<div align="center">
  <img src="docs/assets/demo-capture.gif" alt="Démo réelle : sélecteur multi-écrans, délai menus déroulants, auto-capture Cliché, import presse-papiers, copie en lot IA et planches contact" width="96%" />
</div>

### 2. Éditeur Pro 16 Outils en action (chaque outil sur le vrai canvas)
Démonstration complète des outils natifs : **Floutage manuel (`B` — `Mosaïque`, `Flou doux`, `Noir plein`)** en plus du scanner **`Auto-secrets`** en 1 clic, **Cadre (`R`)**, **Flèche (`A`)**, **Ligne (`L`)**, **Surligneur (`H`)**, **Pastilles numérotées (`① ② ③`)**, **Projecteur / Spotlight (`S`)**, **Loupe ×2/×3 déplaçable en direct (`M`)**, **Pipette couleur `#HEX` (`I`)**, **Règle pixels (`D`)**, **Gomme précise (`E`)** et **Recadrage (`C`) + Zoom 600 % centré sur le curseur**.

<div align="center">
  <img src="docs/assets/demo-editor-pro.gif" alt="Démo réelle des outils de l'Éditeur Pro : floutage destructif, flèches, étapes numérotées, Projecteur, Loupe, Pipette, Gomme et Recadrage" width="96%" />
</div>

### 3. Mode Vitrine (Beautify) — 12 Fonds Dégradés, Marges, Coins Arrondis & Ombres
Transforme une capture brute en visuel de présentation en 1 clic : parcours en direct des **12 dégradés Studio**, réglage des **marges (`S / M / L`)**, des **coins arrondis (`0 / 12 / 20 px`)** et de **l'ombre portée**.

<div align="center">
  <img src="docs/assets/demo-beautify.gif" alt="Démo réelle du Mode Vitrine avec les 12 thèmes dégradés, marges, coins arrondis et ombres" width="96%" />
</div>

### 4. 19 Raccourcis Modifiables, Export Multi-Formats, Thèmes Obsidienne / Albâtre & Centre d'aide 3 Onglets
Modifie les **3 raccourcis globaux** (dont `Impr. écran` et `F1–F12`) ainsi que les **16 raccourcis de l'éditeur** (avec protection anti-conflits multi-OS et réinitialisation en 1 clic), choisis ton format d'export **PNG / WebP / JPEG**, active la barre système, bascule entre **Obsidienne Sombre** et **Albâtre Clair** (143/143 contrastes WCAG AA validés) et explore le nouveau **Centre d'aide en 3 onglets avec recherche instantanée**.

<div align="center">
  <img src="docs/assets/demo-settings-themes.gif" alt="Démo réelle des Réglages, raccourcis globaux, thèmes sombre et clair, et guide d'aide intégré" width="96%" />
</div>

<details>
<summary><strong>📸 Voir les captures statiques haute résolution v0.6.5 (Accueil · Multi-Écrans · Éditeur Pro 16 Outils · Réglages · Centre d'aide)</strong></summary>
<br />
<p align="center"><img src="docs/assets/screenshot-workspace.png" alt="Accueil Cliché Studio v0.6.5 avec Page défilante, Enregistreur GIF et Bac de session" width="94%" /></p>
<p align="center"><img src="docs/assets/screenshot-monitor-picker.png" alt="Sélecteur multi-écrans Cliché Studio" width="88%" /></p>
<p align="center"><img src="docs/assets/screenshot-editor.png" alt="Éditeur Pro v0.6.5 16 outils avec Flouter, Auto-secrets, OCR Texte, Règle pixels et Mode Vitrine" width="94%" /></p>
<p align="center"><img src="docs/assets/screenshot-settings.png" alt="Écran des réglages Cliché Studio v0.6.5 avec 19 raccourcis modifiables" width="94%" /></p>
<p align="center"><img src="docs/assets/screenshot-help.png" alt="Nouveau Centre d'aide Cliché Studio v0.6.5 en 3 onglets avec recherche instantanée" width="94%" /></p>
</details>

---

## ✨ Fonctionnalités clés

| Capacité | Ce qu'elle apporte |
| --- | --- |
| **Presse-papiers multi-fichiers natif** | Clique sur **Copier le lot** (ou `Ctrl+Maj+4`) pour charger toutes tes captures empilées dans le presse-papiers fichiers du système (`CF_HDROP` sur Windows, `NSPasteboard` sur macOS, `text/uri-list` via `wl-copy`/`xclip` sur Linux) et coller 5+ images en **un seul geste** dans Antigravity, Claude, ChatGPT, Slack, Discord ou GitHub. |
| **Planches contact numérotées** | Fusionne 2 captures ou plus en un seul PNG propre — **Storyboard vertical** (reproduction de bug étape par étape) ou **Grille 2×2** (comparaisons avant/après) — avec badges `#1`, `#2`, `#3` rendus en Rust pur. |
| **Multi-écrans, menus, Admin & fenêtres propres** | Détecte automatiquement tous les écrans connectés avec sélecteur visuel gauche-droite, fige les menus déroulants `<select>` et popups (`GetDC + CAPTUREBLT` avec délai `3 s / 5 s`), capture automatiquement les **fenêtres Administrateur** (PowerShell / Windows Terminal) via bascule DWM sans demander d'élévation UAC, importe le **Presse-papiers** en 1 clic et filtre les overlays fantômes (`NVIDIA GeForce Overlay`, `Program Manager`, `Shell Handwriting Canvas`). |
| **Éditeur Pro 16 outils + Mode Vitrine** | Poignées de redimensionnement (`V`), Flèche (`A`), Ligne (`L`), Cadre (`R`) & Cercle (`O`) contour/teinté, Stylet (`P`), Surligneur (`H`), Texte ré-éditable (`T`), Étape (`N`, `① ② ③`), **Floutage destructif manuel (`B` : Mosaïque, Flou doux, Noir plein)**, Projecteur (`S`), Loupe ×2/×3 (`M`), Pipette couleur `#HEX` (`I`), **Règle pixels (`D`)**, Gomme précise (`E`), Recadrage (`C`), **Mode Vitrine** (**12 dégradés**, marges, coins arrondis, ombre), **import `Ctrl+V`/glisser-déposer** et Zoom 600 %. |
| **OCR 100 % local & Auto-secrets en 1 clic** | Extrait le texte de n'importe quelle capture dans ton presse-papiers via l'OCR natif du système (**Windows WinRT OCR**, **macOS Vision** ou **Tesseract** sous Linux — zéro cloud). Dans l'éditeur, clique sur **Auto-secrets** pour repérer par motifs et flouter clés API (`sk-…`, `ghp_…`, `AKIA…`, JWT, `Bearer …`), variables `.env`, e-mails, IP et IBAN (`Ctrl+Z` possible). **La détection par motifs est une aide et peut manquer des secrets — vérifie toujours visuellement l'image avant de la partager** et complète si besoin avec l'outil manuel **Flouter (`B`)**. |
| **Capture défilante (Auto & Manuelle)** | Assemble sans couture de longues pages web, terminaux ou discussions en un seul PNG net par détection de chevauchement en Rust pur (ignore les en-têtes fixes) — mode **Auto** sous Windows et **Pas à pas** sur tous les OS. |
| **Enregistreur GIF animé intégré** | Filme ton moniteur en **`.gif` animé** léger en Rust pur (8 img/s, jusqu'à 15 s, sans FFmpeg), enregistré localement et placé prêt à coller en **un seul `Ctrl+V`** dans GitHub, Slack ou Discord. |
| **Barre système, Démarrage auto & Export multi-formats** | Reste discret près de l'horloge avec menu clic droit rapide, lancement automatique optionnel au démarrage (Registre Windows, LaunchAgent macOS, Autostart Linux) et choix du format d'export **PNG / WebP / JPEG** dans **Réglages**. |
| **Épingles flottantes toujours au premier plan** | Épingle n'importe quelle capture dans une fenêtre flottante sans bordure au-dessus de ton éditeur de code ou outil de design (`Échap` ou clic `×` pour fermer). |
| **Raccourcis globaux 100 % modifiables** | Personnalise la capture de zone, la capture d'écran complet et la copie de lot — y compris `Impr. écran` et `F1–F12`, avec retour automatique en arrière si Windows refuse une combinaison. |
| **Notifications & mise à jour intégrée** | Vérification automatique au démarrage et périodique dès qu'une nouvelle version est publiée sur GitHub (désactivable dans **Réglages**), barre de progression, liste blanche HTTPS stricte via le client Rust `reqwest` (`tauri-plugin-updater`, sans `curl` externe), **vérification cryptographique Ed25519 minisign** (fail-closed) et installation en 1 clic. |
| **Centre d'aide interactif avec recherche** | Centre d'aide structuré en 3 onglets (**Guide & Outils**, **Raccourcis**, **Système & Confidentialité**) avec recherche instantanée, filtres par catégorie, affichage en direct de tes raccourcis personnalisés et diagnostic matériel. |
| **Auto-capture en 1 clic** | Clique sur l'**icône diaphragme** en haut à droite depuis n'importe quel onglet (y compris pendant que l'Éditeur Pro est ouvert) pour photographier proprement la fenêtre Cliché en 1 clic (copiée + ajoutée au bac), ou utilise **Cliché · Cette fenêtre** / `Ctrl+Maj+2` / `Ctrl+Maj+3`. |

### 📊 Comparatif rapide face aux standards du marché

| Critère | **Cliché Studio** | CleanShot X | Flameshot | ShareX | Snagit |
| --- | :---: | :---: | :---: | :---: | :---: |
| **Windows · macOS · Linux** | ✅ Natif (Rust) | ❌ macOS seul | ✅ | ❌ Win seul | ⚠️ Win/Mac |
| **Bac multi-captures + collage en lot IA** | ✅ 1 clic | ⚠️ Partiel | ❌ | ❌ | ❌ |
| **Planches contact numérotées (`#1 #2 #3`)** | ✅ Vertical & Grille | ❌ | ❌ | ❌ | ⚠️ Manuel |
| **Éditeur Pro (16 outils, Projecteur, Loupe, Règle, Gomme)** | ✅ | ✅ | ⚠️ Basique | ⚠️ Daté | ✅ |
| **OCR 100 % local + Masquage auto des secrets** | ✅ Local + Auto | ⚠️ OCR seul | ❌ | ⚠️ OCR seul | ⚠️ OCR seul |
| **Capture défilante & Enregistreur GIF animé** | ✅ Rust pur | ✅ | ❌ | ✅ | ✅ |
| **Mode Vitrine (12 dégradés, coins arrondis, ombre)** | ✅ 1 clic | ✅ | ❌ | ❌ | ❌ |
| **Masquage destructif 3 modes (anti-fuite secrets)** | ✅ | ✅ | ⚠️ Flou seul | ✅ | ✅ |
| **100 % local · zéro compte · zéro télémétrie** | ✅ | ❌ Cloud | ✅ | ✅ | ❌ Compte |

---

## ⌨️ Raccourcis clavier

### Raccourcis globaux *(actifs partout, modifiables dans Réglages)*

| Action | Raccourci par défaut | Notes |
| --- | --- | --- |
| **Capturer une zone** | `Ctrl + Maj + 2` | Ouvre le voile figé sur l'écran cible (ou l'écran sous le curseur en mode `Auto`) |
| **Capturer l'écran complet** | `Ctrl + Maj + 3` | Capture instantanée ajoutée au bac de session |
| **Copier le lot (`CF_HDROP`)** | `Ctrl + Maj + 4` | Place toutes les captures du bac dans le presse-papiers multi-fichiers Windows |

### Raccourcis de l'éditeur intégré *(les 16 outils sont tous modifiables dans Réglages avec protection anti-conflits multi-OS)*

| Touche | Outil / Action |
| --- | --- |
| `V` · `A` · `L` · `R` · `O` | Déplacer · Flèche · Ligne · Cadre · Cercle |
| `P` · `H` · `T` · `N` | Stylet · Surligneur · Texte · Étape numérotée (`① ② ③`) |
| `B` · `S` · `M` · `I` · `D` · `E` · `C` | Flouter manuellement (Mosaïque / Flou / Noir) · Projecteur · Loupe · Pipette `#HEX` · Règle pixels · Gomme · Recadrer |
| `+` / `-` / `0` ou `Ctrl + Molette` | Zoom centré sur le curseur (25 %–600 %) · `+`/`-` centré · Ajuster à la fenêtre (`0`) |
| `Espace + Glisser` ou `Clic molette` | Déplacer la capture zoomée avec fluidité |
| `Ctrl + Z` / `Ctrl + Y` | Annuler / Rétablir |
| `Ctrl + S` / `Ctrl + Entrée` | Enregistrer le PNG annoté et copier dans le presse-papiers |
| `Suppr` / `Échap` | Supprimer la forme sélectionnée / Annuler ou fermer l'éditeur |

---

## 📦 Installation (Windows · macOS · Linux)

Ouvre la **[dernière release GitHub (v0.6.5)](https://github.com/thierryvm/cliche/releases/latest)** et télécharge le paquet adapté à ton système (aucun compte GitHub requis) :

| Système | Installeur | Notes |
| --- | --- | --- |
| **Windows 10 / 11 (64 bits)** | `Cliche_0.6.5_x64-setup.exe` | Installeur NSIS en français ; détecte automatiquement les anciennes versions et propose **Désinstaller avant d'installer** en conservant tes réglages. Si SmartScreen affiche *« Windows a protégé votre ordinateur »*, clique sur **Informations complémentaires** → **Exécuter quand même**. |
| **macOS (Apple Silicon)** | `Cliche_0.6.5_aarch64.dmg` | Glisse **Cliché** dans **Applications**. Au premier lancement (application non notarisée), autorise l'ouverture dans **Réglages Système → Confidentialité et sécurité** et accorde la permission **Enregistrement de l'écran**. |
| **Linux (x86_64)** | `Cliche_0.6.5_amd64.AppImage` ou `.deb` | Lance `chmod +x *.AppImage && ./*.AppImage` ou installe via `sudo apt install ./Cliche_0.6.5_amd64.deb`. Pour la copie en lot, installe `wl-copy` (Wayland) ou `xclip` (X11) ; pour l'OCR local, installe `tesseract-ocr`. |

Chaque release publie ses **empreintes SHA-256** pour vérifier l'intégrité des fichiers téléchargés.

---

## 🔒 Confidentialité & Architecture de sécurité

**Tes captures d'écran ne quittent jamais ton ordinateur. Jamais.**

- **Aucune télémétrie, vos captures restent 100 % locales :** aucun compte, aucun rapport de crash, aucun traceur, aucun envoi d'image. La *seule* requête HTTPS sortante est la vérification des nouvelles versions sur GitHub Releases (`github.com/thierryvm/cliche/releases/latest/download/latest.json`, activée au démarrage avec notification discrète et désactivable en 1 clic dans Réglages pour un mode 100 % manuel), via le client Rust `reqwest` de `tauri-plugin-updater` (sans sous-processus `curl` externe) et vérification cryptographique **Ed25519 minisign** obligatoire avant exécution. Voir [`PRIVACY.md`](PRIVACY.md) pour le détail RGPD & AI Act.
- **Content Security Policy (CSP) stricte :** `connect-src` autorise uniquement l'IPC local Tauri (`ipc:`), jamais aucun hôte externe `http:`/`https:`.
- **Contrôle d'accès IPC par fenêtre :** chaque commande Rust vérifie l'origine de la fenêtre appelante (`main`, `veil`, `pin-*`) via les capabilities Tauri et `ipc::ensure_from` côté Rust.
- **Vrai masquage destructif :** l'outil Floutage (`B`) moyenne directement les blocs de pixels RGBA dans l'image enregistrée — aucun filtre CSS réversible ni calque caché.
- **Contraste WCAG AA vérifié :** chaque paire de couleurs des thèmes clair et sombre est contrôlée automatiquement par `scripts/check-contrast.mjs` (**143/143 paires conformes**).

---

## Code signing policy

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org) *(signature de code gratuite fournie par SignPath.io, certificat émis par SignPath Foundation)*.

> **Statut actuel :** la demande auprès de SignPath Foundation pour `thierryvm/cliche` est **en cours d'examen**. Les installeurs actuellement publiés (y compris `v0.6.5`) ne sont **PAS encore** signés Authenticode.

- **Committer, Reviewer et Approver :** [thierryvm](https://github.com/thierryvm)
- **Politique d'approbation :** chaque demande de signature est vérifiée et approuvée manuellement avant publication, exclusivement à partir de builds automatisés sur runners hébergés GitHub Actions.
- **Politique de confidentialité :** voir [`PRIVACY.md`](PRIVACY.md). Cliché Studio ne collecte aucune donnée personnelle et n'effectue qu'un seul appel réseau HTTPS optionnel pour vérifier les mises à jour sur GitHub Releases (désactivable en 1 clic dans **Réglages** pour un fonctionnement 100 % hors ligne / manuel).

---

## 🛠️ Développement

### Prérequis

- **Windows 10 / 11**, **macOS 13+** ou **Linux (Ubuntu 22.04+ / Debian / Fedora)**
- **Node.js 22+** et **pnpm 11+**
- **Rust stable** (`rustfmt`, `clippy`) + outils de build Tauri v2 de la plateforme (MSVC sur Windows, Xcode CLI sur macOS, `libwebkit2gtk-4.1-dev` + `libxcb` + `libpipewire` sur Linux)

### Commandes locales

```powershell
# Installer les dépendances front-end
pnpm install

# Lancer en mode développement (hot reload)
pnpm tauri dev

# Lancer la suite complète de vérifications locales
# (synchro version, 143 vérifications contraste WCAG, invariants textes/icônes,
#  TypeScript strict, 136 tests Vitest, 230 tests Rust)
pnpm typecheck
pnpm test

# Vérification formatage Rust & Clippy strict
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings

# Compiler l'exécutable de production et l'installateur NSIS français
pnpm tauri build
```

Les fichiers compilés sont générés dans :
- `src-tauri/target/release/cliche.exe`
- `src-tauri/target/release/bundle/nsis/Cliche_0.6.5_x64-setup.exe`

### Documentation technique

| Document | Rôle |
| --- | --- |
| [`docs/RELEASES.md`](docs/RELEASES.md) | Check-list de release, inspection du manifeste NSIS (`scripts/inspect-nsis.py`), règles SHA-256 |
| [`docs/STACK.md`](docs/STACK.md) | Pourquoi Rust + Tauri v2 + API Win32 natives |
| [`docs/PLAN.md`](docs/PLAN.md) | Jalons d'architecture et invariants techniques |
| [`docs/UPDATES.md`](docs/UPDATES.md) | Arbitrage documenté sur les mises à jour opt-in vs exécutables signés |
| [`PRIVACY.md`](PRIVACY.md) | Politique de confidentialité bilingue (conformité RGPD & AI Act) |

---

## 📜 Licence

**Copyright © 2026 [thierryvm](https://github.com/thierryvm/cliche).**

Cliché Studio est un logiciel libre, distribué sous la **licence GNU General Public License version 3 (GPL-3.0-only)** — voir [`LICENSE`](LICENSE) pour le texte complet. Tu peux l'utiliser, le copier, l'étudier, le modifier et le redistribuer librement ; si tu diffuses une version modifiée, tu dois partager tes modifications sous la même licence GPL-3.0 et rendre le code source correspondant disponible. Le programme est fourni **sans aucune garantie**, comme l'indique la licence.

Cliché Studio est développé par une seule personne, sur son temps libre. S'il t'est utile, **les dons sont les bienvenus** : ils aident à couvrir le temps de développement et à garder le projet gratuit, local et sans tracking.

---

<div align="center">
  <sub>Conçu avec ❤️ en Rust &amp; React par <a href="https://github.com/thierryvm/cliche">thierryvm</a> · 100 % Local · <a href="LICENSE">GPL-3.0</a></sub>
</div>

