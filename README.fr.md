<div align="center">

  <p>
    <a href="README.md">🇬🇧 English</a> · <strong>🇫🇷 Français</strong>
  </p>

  <h1>Cliché Studio</h1>

  <p>
    <strong>5 captures, 1 <code>Ctrl+V</code>, ton IA voit tout.</strong><br />
    Un studio de capture d'écran rapide et 100 % local pour Windows, macOS &amp; Linux, écrit en Rust + Tauri v2.<br />
    Empile tes vues dans le bac de session, couvre tes secrets de noir avant de partager, annote proprement et colle tout le lot en un seul geste.
  </p>

  <p>
    <a href="https://clichestudio.dev">
      <img src="https://img.shields.io/badge/Site-Cliché_Studio-0369a1?style=for-the-badge" alt="Voir la page de Cliché Studio" />
    </a>
    <a href="https://github.com/thierryvm/cliche/releases/latest">
      <img src="https://img.shields.io/badge/Télécharger-v0.10.0_Windows_·_macOS_·_Linux-0ea5e9?style=for-the-badge&logo=github&logoColor=white" alt="Télécharger Cliché Studio v0.10.0 pour Windows, macOS et Linux" />
    </a>
    <a href="https://github.com/thierryvm/cliche/actions/workflows/ci.yml">
      <img src="https://img.shields.io/github/actions/workflow/status/thierryvm/cliche/ci.yml?branch=main&style=for-the-badge&label=CI%20Build&logo=githubactions&logoColor=white" alt="Statut CI" />
    </a>
    <img src="https://img.shields.io/badge/Licence-GPL--3.0--only-22c55e?style=for-the-badge" alt="Licence : GPL-3.0-only" />
    <img src="https://img.shields.io/badge/Conçu_avec-Rust_+_Tauri_v2-f97316?style=for-the-badge&logo=rust&logoColor=white" alt="Rust et Tauri v2" />
  </p>

  <p>
    <a href="#-installation-windows--macos--linux">Installation</a> ·
    <a href="#-fonctionnalités-clés">Fonctionnalités</a> ·
    <a href="#️-autres-démonstrations-en-direct">Autres démos</a> ·
    <a href="#️-raccourcis-clavier">Raccourcis</a> ·
    <a href="#-confidentialité--architecture-de-sécurité">Sécurité</a> ·
    <a href="#code-signing-policy">Code signing policy</a> ·
    <a href="#️-développement">Développement</a>
  </p>

  <img src="docs/assets/demo-capture.gif" alt="Démo réelle de 10 secondes : capture multi-écrans, délai menus déroulants, bac de session, copie en lot IA (Ctrl+V) et planches contact numérotées" width="96%" />

  <p><sub><em>Enregistré directement depuis la vraie application Cliché Studio — aucune maquette inventée.</em></sub></p>

</div>

---

## ⚡ Pourquoi Cliché Studio ?

Montrer un bug en plusieurs étapes à un assistant IA ou dans une pull request oblige d'habitude à répéter la même boucle cinq fois : capturer, coller, revenir, recommencer.

**Cliché Studio** empile chaque capture dans un **Bac de session** local au lieu d'écraser la précédente. Quand tu es prêt, clique sur **Copier le lot · Ctrl+V IA** (ou appuie sur `Ctrl+Maj+4`) et colle toutes tes images d'un seul coup dans Antigravity, Claude, ChatGPT, GitHub, Slack ou Discord — **sans cloud, sans compte et sans télémétrie**.

### Ce que garantit Cliché Studio (vérifiable dans ce dépôt)

- **Binaire natif multiplateforme :** Rust + Tauri v2 pour **Windows, macOS et Linux** — sans runtime Electron.
- **Captures & OCR 100 % locaux :** aucune image et aucun texte OCR ne quittent ta machine (CSP stricte qui bloque le réseau dans les webviews).
- **Mises à jour authentifiées (à partir de la `v0.6.6`) :** client Rust `reqwest` + vérification cryptographique **Ed25519 minisign** bloquante (`tauri-plugin-updater`) ; la `v0.6.5` utilise encore l'ancien contrôle SHA-256.
- **Les masques font partie de l'image :** ils sont écrits dans les pixels du PNG enregistré, sans calque caché à retirer. Pour un secret, utilise **Noir plein** ; Mosaïque et Flou doux sont esthétiques, et le texte dessous peut parfois être retrouvé.
- **Accessibilité & tests contrôlés :** **143/143 paires de contraste WCAG AA**, TypeScript strict (`zéro any`), tests Vitest et Rust vérifiés à chaque PR.
- **Logiciel libre :** **GNU GPL-3.0-only**, code source et workflows de build transparents.

---

## ✨ Fonctionnalités clés

| Capacité | Ce qu'elle apporte |
| --- | --- |
| **Presse-papiers multi-fichiers natif (`Ctrl+Maj+4`)** | Clique sur **Copier le lot · Ctrl+V IA** dans la barre d'action toujours visible du bac pour charger toutes tes captures empilées (ou cochées) dans le presse-papiers fichiers du système (`CF_HDROP` sur Windows, `NSPasteboard` sur macOS, `text/uri-list` via `wl-copy`/`xclip` sur Linux) et tout coller en **un seul `Ctrl+V` / `Cmd+V`**. |
| **Planches contact numérotées** | Fusionne 2 captures ou plus en un seul PNG propre — **Storyboard vertical** (reproduction de bug étape par étape) ou **Grille 2×2** (comparaisons avant/après) — avec badges `#1`, `#2`, `#3` rendus en Rust pur. |
| **Multi-écrans, menus, Admin & fenêtres propres** | Détecte automatiquement tous les écrans connectés avec sélecteur visuel gauche-droite, fige les menus déroulants `<select>` et popups (`GetDC + CAPTUREBLT` avec délai `3 s / 5 s`), capture automatiquement les **fenêtres Administrateur** (PowerShell / Windows Terminal) via bascule DWM sans demander d'élévation UAC, importe le **Presse-papiers** en 1 clic et filtre les overlays fantômes (`NVIDIA GeForce Overlay`, `Program Manager`, `Shell Handwriting Canvas`). |
| **Éditeur Pro 16 outils + Popover `Cadre`** | Regroupé en 4 familles (`Sélection` · `Dessin & Texte` · `Masquage & Focus` · `Mesure & Recadrage`) : Déplacer/Redimensionner (`V`), Flèche (`A`), Ligne (`L`), **Rectangle** (`R`) & Cercle (`O`) contour/teinté, Stylet (`P`), Surligneur (`H`), Texte ré-éditable (`T`), Étape (`N`, `① ② ③`), **Masquage manuel (`B` : Noir plein pour les secrets, Mosaïque et Flou doux pour l'esthétique)**, Projecteur (`S`), Loupe ×2/×3 (`M`), Pipette couleur `#HEX` (`I`), **Règle pixels (`D`)**, Gomme précise (`E`), Recadrage (`C`), **popover flottant `Cadre`** (**12 dégradés**, marges, coins arrondis, ombre — **0 px de saut de canvas**), **import `Ctrl+V`/glisser-déposer** et Zoom 600 %. |
| **OCR 100 % local & Auto-secrets en 1 clic** | Extrait le texte de n'importe quelle capture dans ton presse-papiers via l'OCR natif du système (**Windows WinRT OCR**, **macOS Vision** ou **Tesseract** sous Linux — zéro cloud). Dans l'éditeur, clique sur **Auto-secrets** pour repérer par motifs et masquer clés API (`sk-…`, `ghp_…`, `AKIA…`, JWT, `Bearer …`), mots de passe après leur libellé, variables `.env`, blocs de clé privée, e-mails, téléphones, adresses IP, IBAN et cartes bancaires (`Ctrl+Z` possible). **La détection par motifs est une aide et peut manquer des secrets — vérifie toujours visuellement l'image avant de la partager** et couvre ce qui reste avec **Noir plein** (`B`). |
| **Capture défilante (Auto & Manuelle)** | Assemble sans couture de longues pages web, terminaux ou discussions en un seul PNG net par détection de chevauchement en Rust pur (ignore les barres latérales et en-têtes fixes) — mode **Auto** sous Windows et **Pas à pas** sur tous les OS. |
| **Enregistreur GIF animé intégré** | Filme ton moniteur, ou seulement la zone que tu traces, en **`.gif` animé** léger en Rust pur (8 img/s, jusqu'à 15 s, sans FFmpeg) avec un indicateur d'enregistrement en direct, enregistré localement, ajouté au bac de session et placé prêt à coller en **un seul `Ctrl+V`** dans GitHub, Slack ou Discord. |
| **Vidéos courtes qu'une IA peut lire (Windows)** | Filme tout l'écran ou une zone en **`.mp4`** à la taille réelle (15, 30 ou 60 images par seconde, 60 s au maximum, sans son) avec l'encodeur de Windows : rien à installer, rien d'envoyé. Beaucoup d'IA ne lisent pas les vidéos : **Images pour IA** la parcourt du début à la fin, garde une vue chaque fois que l'écran change et les range, avec le moment où elles apparaissent, sur 10 images au maximum, prêtes pour un seul `Ctrl+V`. **Rien n'est masqué dans une vidéo, même par Auto-secrets : regarde-la avant de la partager.** |
| **Barre système, Démarrage auto & Export multi-formats** | Reste discret près de l'horloge avec menu clic droit rapide, lancement automatique optionnel au démarrage (Registre Windows, LaunchAgent macOS, Autostart Linux) et choix du format d'export **PNG / WebP / JPEG** dans **Réglages**. |
| **Épingles flottantes toujours au premier plan** | Épingle n'importe quelle capture dans une fenêtre flottante sans bordure au-dessus de ton éditeur de code ou outil de design (`Échap` ou clic `×` pour fermer). |
| **19 raccourcis clavier personnalisables** | Modifie les **3 raccourcis globaux** (dont `Impr. écran` et `F1–F12`, avec retour arrière si l'OS refuse) et les **16 touches d'outils de l'éditeur** avec protection anti-conflits multi-OS et réinitialisation en 1 clic. |
| **Notifications & mise à jour authentifiée** | Vérification automatique au démarrage et périodique dès qu'une nouvelle version est publiée sur GitHub (désactivable dans **Réglages**), liste blanche HTTPS stricte via le client Rust `reqwest` (`tauri-plugin-updater`, sans `curl` externe), **vérification cryptographique Ed25519 minisign** bloquante à partir de la `v0.6.6` (SHA-256 en `v0.6.5`) et installation en 1 clic. |
| **Auto-capture en 1 clic & Centre d'aide 3 onglets** | Clique sur l'**icône diaphragme** en haut à droite depuis n'importe quel écran (y compris pendant que l'Éditeur Pro est ouvert) pour photographier proprement Cliché en 1 clic, et explore le Centre d'aide en 3 onglets (**Guide & Outils**, **Raccourcis**, **Système & Confidentialité**). |

---

## 🖼️ Autres démonstrations en direct

Chaque enregistrement ci-dessous provient de la vraie application Cliché Studio :

### Éditeur Pro 16 outils
Masquage manuel (`B` — Noir plein pour les secrets / Mosaïque / Flou doux) + Auto-secrets, Flèche (`A`), Ligne (`L`), Rectangle (`R`), Surligneur (`H`), Pastilles numérotées (`① ② ③`), Projecteur (`S`), Loupe ×2/×3 (`M`), Pipette `#HEX` (`I`), Règle pixels (`D`), Gomme précise (`E`) et Recadrage (`C`).

<div align="center">
  <img src="docs/assets/demo-editor-pro.gif" alt="Démo réelle des outils de l'Éditeur Pro : floutage, flèches, étapes numérotées, Projecteur, Loupe, Pipette, Gomme et Recadrage" width="96%" />
</div>

### Cadre & fonds dégradés (Popover `Cadre`)
Parcours des **12 dégradés Studio**, marges (`S / M / L`), coins arrondis (`0 / 12 / 20 px`) et ombre portée en 1 clic.

<div align="center">
  <img src="docs/assets/demo-beautify.gif" alt="Démo réelle du mode Cadre avec les 12 thèmes dégradés, marges, coins arrondis et ombres" width="96%" />
</div>

### 19 raccourcis, thèmes & Centre d'aide 3 onglets
Obsidienne Sombre et Albâtre Clair (143/143 contrastes WCAG AA vérifiés), format d'export et Centre d'aide avec recherche instantanée.

<div align="center">
  <img src="docs/assets/demo-settings-themes.gif" alt="Démo réelle des Réglages, raccourcis globaux, thèmes sombre et clair, et guide d'aide intégré" width="96%" />
</div>

<details>
<summary><strong>📸 Voir les captures statiques haute résolution (Workflow · Accueil · Multi-Écrans · Éditeur · Réglages · Aide)</strong></summary>
<br />
<p align="center"><img src="docs/assets/showcase-workflow-fr.png" alt="Workflow en 3 étapes : Tout Capturer, Éditeur 16 Outils avec OCR Local, Collage en Lot IA (1 Clic)" width="94%" /></p>
<p align="center"><img src="docs/assets/screenshot-workspace.png" alt="Accueil Cliché Studio avec Page défilante, Enregistreur GIF et Bac de session" width="94%" /></p>
<p align="center"><img src="docs/assets/screenshot-monitor-picker.png" alt="Sélecteur multi-écrans Cliché Studio" width="88%" /></p>
<p align="center"><img src="docs/assets/screenshot-editor.png" alt="Éditeur Pro 16 outils avec Flouter, Auto-secrets, OCR Texte et Règle pixels" width="94%" /></p>
<p align="center"><img src="docs/assets/screenshot-settings.png" alt="Écran des réglages Cliché Studio avec 19 raccourcis modifiables" width="94%" /></p>
<p align="center"><img src="docs/assets/screenshot-help.png" alt="Centre d'aide Cliché Studio en 3 onglets avec recherche instantanée" width="94%" /></p>
</details>

---

## ⌨️ Raccourcis clavier

### Raccourcis globaux *(actifs partout, modifiables dans Réglages)*

| Action | Raccourci par défaut | Notes |
| --- | --- | --- |
| **Capturer une zone** | `Ctrl + Maj + 2` | Ouvre le voile figé sur l'écran cible (ou l'écran sous le curseur en mode `Auto`) |
| **Capturer l'écran complet** | `Ctrl + Maj + 3` | Capture instantanée ajoutée au bac de session |
| **Copier le lot (`CF_HDROP`)** | `Ctrl + Maj + 4` | Place les captures cochées (ou les nouvelles de la session si aucune ne l'est) dans le presse-papiers multi-fichiers du système |

### Raccourcis de l'éditeur intégré *(les 16 outils sont tous modifiables dans Réglages avec protection anti-conflits multi-OS)*

| Touche | Outil / Action |
| --- | --- |
| `V` · `A` · `L` · `R` · `O` | Déplacer · Flèche · Ligne · Rectangle · Cercle |
| `P` · `H` · `T` · `N` | Stylet · Surligneur · Texte · Étape numérotée (`① ② ③`) |
| `B` · `S` · `M` · `I` · `D` · `E` · `C` | Masquer à la main (Noir plein pour les secrets / Mosaïque / Flou doux) · Projecteur · Loupe · Pipette `#HEX` · Règle pixels · Gomme · Recadrer |
| `+` / `-` / `0` ou `Ctrl + Molette` | Zoom centré sur le curseur (25 %–600 %) · `+`/`-` centré · Ajuster à la fenêtre (`0`) |
| `Espace + Glisser` ou `Clic molette` | Déplacer la capture zoomée avec fluidité |
| `Ctrl + Z` / `Ctrl + Y` | Annuler / Rétablir |
| `Ctrl + S` / `Ctrl + Entrée` | Enregistrer le PNG annoté et copier dans le presse-papiers |
| `Ctrl + P` | Imprimer l'image avec ses masques et annotations (dans le bac : les captures du lot) |
| `Ctrl + E` | Dans le bac, sous Windows : partager les captures du lot avec une autre application |
| `Suppr` / `Échap` | Supprimer la forme sélectionnée / Fermer le popover, annuler ou quitter l'éditeur |

---

## 📦 Installation (Windows · macOS · Linux)

Ouvre la **[dernière release GitHub (v0.10.0)](https://github.com/thierryvm/cliche/releases/latest)** et télécharge le paquet adapté à ton système (aucun compte GitHub requis) :

| Système | Installeur | Notes |
| --- | --- | --- |
| **Windows 10 / 11 (64 bits)** | `Cliche_0.10.0_x64-setup.exe` | Installeur NSIS en français ; détecte automatiquement les anciennes versions et propose **Désinstaller avant d'installer** en conservant tes réglages. Si SmartScreen affiche *« Windows a protégé votre ordinateur »*, clique sur **Informations complémentaires** → **Exécuter quand même**. |
| **macOS (Apple Silicon)** | `Cliche_0.10.0_aarch64.dmg` | Glisse **Cliché** dans **Applications**. Au premier lancement (application non notarisée), autorise l'ouverture dans **Réglages Système → Confidentialité et sécurité** et accorde la permission **Enregistrement de l'écran**. |
| **Linux (x86_64)** | `Cliche_0.10.0_amd64.AppImage` ou `.deb` | Lance `chmod +x *.AppImage && ./*.AppImage` ou installe via `sudo apt install ./Cliche_0.10.0_amd64.deb`. Pour la copie en lot, installe `wl-copy` (Wayland) ou `xclip` (X11) ; pour l'OCR local, installe `tesseract-ocr`. |

Chaque release publie ses **empreintes SHA-256** pour vérifier l'intégrité des fichiers téléchargés.

### Gestionnaires de paquets (`winget` & Homebrew Tap)

Les générateurs de manifestes sont inclus dans `scripts/generate-winget-manifests.mjs` et `scripts/generate-homebrew-cask.mjs` (automatisés via `.github/workflows/publish-packages.yml`) :

```powershell
# Windows (une fois le manifeste publié sur microsoft/winget-pkgs)
winget install thierryvm.Cliche
```

```bash
# macOS Apple Silicon (via thierryvm/homebrew-tap)
brew install --cask thierryvm/tap/cliche
```

> **Note Gatekeeper macOS :** Cliché Studio est un logiciel libre GPL-3.0 gratuit et n'est **pas notarisé chez Apple** (aucun compte Apple Developer payant). Au premier lancement après installation via Homebrew ou `.dmg`, fais un clic droit sur `/Applications/Cliche.app` → **Ouvrir** (ou autorise l'app dans **Réglages Système → Confidentialité et sécurité**, ou exécute `xattr -cr /Applications/Cliche.app`), puis accorde la permission **Enregistrement de l'écran**.

---

## 🔒 Confidentialité & Architecture de sécurité

**Cliché n'envoie jamais tes captures d'écran. Jamais.** Elles ne partent que si tu les colles, les imprimes ou les partages toi-même.

- **Aucune télémétrie, vos captures restent 100 % locales :** aucun compte, aucun rapport de crash, aucun traceur, aucun envoi d'image. La *seule* requête HTTPS sortante est la vérification des nouvelles versions sur GitHub Releases (`github.com/thierryvm/cliche/releases/latest`, activée au démarrage avec notification discrète et désactivable en 1 clic dans Réglages pour un mode 100 % manuel). À partir de la `v0.6.6`, les mises à jour transitent par le client Rust `reqwest` de `tauri-plugin-updater` (`latest.json`, sans sous-processus `curl` externe) avec vérification cryptographique **Ed25519 minisign** obligatoire (la `v0.6.5` utilise encore l'ancien contrôle SHA-256). Voir [`PRIVACY.md`](PRIVACY.md) pour le détail RGPD & AI Act.
- **Content Security Policy (CSP) stricte :** `connect-src` autorise uniquement l'IPC local Tauri (`ipc:`), jamais aucun hôte externe `http:`/`https:`.
- **Contrôle d'accès IPC par fenêtre :** chaque commande Rust vérifie l'origine de la fenêtre appelante (`main`, `veil`, `film`, `pin-*`) via les capabilities Tauri et `ipc::ensure_from` côté Rust.
- **Seul « Noir plein » cache un secret :** l'outil Masquer (`B`) réécrit les pixels de l'image enregistrée, il ne reste donc ni filtre CSS ni calque caché à retirer. Noir plein les remplace entièrement. Mosaïque et Flou doux sont calculés à partir des vrais pixels, et le texte dessous peut parfois être retrouvé : jamais pour un mot de passe, une clé ou une donnée personnelle.
- **Contraste WCAG AA vérifié :** chaque paire de couleurs des thèmes clair et sombre est contrôlée automatiquement par `scripts/check-contrast.mjs` (**143/143 paires conformes**).

---

## Code signing policy

> **Statut actuel :** les installeurs Windows publiés sur GitHub Releases (y compris `v0.10.0`) ne sont **pas signés Authenticode**. Windows SmartScreen peut afficher un avertissement *« Éditeur inconnu »* à l'installation (clique sur **Informations complémentaires** → **Exécuter quand même**).

- **Intégrité des téléchargements (SHA-256) :** chaque release publie des empreintes SHA-256 (`SHA256SUMS.txt` / notes de release) permettant de contrôler l'intégrité des fichiers téléchargés.
- **Mises à jour intégrées authentifiées (Ed25519 minisign, à partir de la `v0.6.6`) :** la `v0.6.5` utilise encore l'ancien contrôle d'intégrité **SHA-256** ; à partir de la `v0.6.6`, les mises à jour automatiques dans Cliché Studio sont vérifiées cryptographiquement par **Ed25519 minisign** (`tauri-plugin-updater` via Rust `reqwest`) contre la clé publique embarquée dans l'application (refus strict en cas d'échec).
- **Mainteneur & provenance des builds :** [thierryvm](https://github.com/thierryvm) (Committer, Reviewer et Approver). Les binaires de release sont compilés exclusivement sur des runners hébergés GitHub Actions et vérifiés manuellement avant publication.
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
#  TypeScript strict, suite Vitest, tests unitaires Rust)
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
- `src-tauri/target/release/bundle/nsis/Cliche_0.10.0_x64-setup.exe`

### Documentation technique

| Document | Rôle |
| --- | --- |
| [`CHANGELOG.md`](CHANGELOG.md) | Ce qui a changé dans chaque version (généré depuis `src/changelog.json`) |
| [`docs/RELEASES.md`](docs/RELEASES.md) | Check-list de release, inspection du manifeste NSIS (`scripts/inspect-nsis.py`), règles SHA-256 |
| [`docs/STACK.md`](docs/STACK.md) | Pourquoi Rust + Tauri v2 + API Win32 natives |
| [`docs/PLAN.md`](docs/PLAN.md) | Jalons d'architecture et invariants techniques |
| [`docs/UPDATES.md`](docs/UPDATES.md) | Décision documentée sur les mises à jour authentifiées minisign & transition v0.6.5 |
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
