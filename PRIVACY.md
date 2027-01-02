# Privacy Policy · Politique de confidentialité

**Cliché Studio** — *Last updated / Dernière mise à jour : 2026-12-25*

---

## 🇫🇷 Français (Conformité RGPD & AI Act)

### 1. Principe fondamental : 100 % local, zéro collecte
**Cliché Studio ne collecte, ne stocke et ne transmet aucune donnée personnelle.**
- **Cliché n'envoie jamais tes captures d'écran.** Elles sont enregistrées uniquement dans ton dossier local (dossier applicatif par défaut ou dossier personnalisé dans *Réglages*).
- **Impression :** l'image va uniquement à l'imprimante que tu choisis dans la fenêtre d'impression de ton système. Une imprimante partagée ou connectée peut en garder une copie, selon ses propres réglages.
- **Partage (Windows) :** « Partager » ouvre la fenêtre de partage de Windows. Cliché n'envoie rien : l'application que tu y choisis reçoit les images enregistrées, et applique ses propres règles. Fermer cette fenêtre n'envoie rien.
- **Aucun compte utilisateur**, aucun cookie, aucun outil d'analyse (analytics), aucun traceur publicitaire et aucun rapport de plantage automatique.
- **Suppression immédiate :** supprimer une capture dans le bac de session ou cliquer sur **Tout vider** efface immédiatement le fichier PNG correspondant de ton disque.
- **GIF et vidéos :** ils sont créés et enregistrés uniquement sur ton ordinateur, sans son. **Tout vider** les retire du bac mais laisse les fichiers ; la croix d'une vignette efface le fichier.

### 2. Unique flux réseau sortant (Vérification des mises à jour)
**Version du Microsoft Store :** l'application n'effectue aucun appel réseau. Le Microsoft Store installe les mises à jour, selon la politique de confidentialité de Microsoft. Le reste de cette section concerne la version téléchargée depuis GitHub.

Le **seul** appel réseau effectué par Cliché Studio sert à vérifier si une nouvelle version est disponible sur GitHub Releases :
- **Hôtes autorisés exclusivement en HTTPS :** `github.com/thierryvm/cliche/releases/...`, `objects.githubusercontent.com` et `release-assets.githubusercontent.com` via le client Rust `reqwest` intégré à `tauri-plugin-updater` (aucun appel `curl` externe).
- **Donnée technique exposée :** lors de cette requête HTTPS publique vers le manifeste statique `latest.json`, ton **adresse IP** et l'en-tête technique `User-Agent` sont reçus par GitHub (Microsoft) conformément à la politique de confidentialité de GitHub. Aucun identifiant unique, aucune capture et aucune donnée personnelle ne sont envoyés.
- **Contrôle complet :** tu peux désactiver la vérification automatique à tout moment dans **Réglages → Vérifier les mises à jour au démarrage** (mode 100 % manuel / hors ligne).
- **Authenticité cryptographique (fail-closed) :** tout paquet de mise à jour téléchargé est vérifié obligatoirement par signature **Ed25519 minisign** contre la clé publique embarquée dans le binaire ; toute signature absente, altérée ou émise par une autre clé bloque immédiatement l'installation.

### 3. Statut vis-à-vis de l'AI Act européen
Cliché Studio **n'embarque aucun modèle d'intelligence artificielle**, n'effectue aucun appel vers une API d'IA et ne réalise aucun profilage ni décision automatisée. Il copie uniquement tes propres fichiers (images, GIF, vidéos) dans le presse-papiers local de ton système. L'application est donc **hors du champ d'application du règlement européen sur l'IA (EU AI Act)**.

### 4. Contact & droits RGPD
Éditeur : **thierryvm** — Contact : contact@clichestudio.dev  
Étant donné qu'aucune donnée personnelle n'est collectée ni conservée par l'éditeur, tu gardes un contrôle total et direct sur tes fichiers locaux à tout moment.

---

## 🇬🇧 English (GDPR & EU AI Act Compliance)

### 1. Core Principle: 100% Local, Zero Collection
**Cliché Studio does not collect, store, or transmit any personal data.**
- **Cliché never sends your screenshots.** Captures are stored strictly on your local disk (default app data directory or your custom save folder in *Settings*).
- **Printing:** the image only goes to the printer you pick in your system's print window. A shared or connected printer may keep a copy, depending on its own settings.
- **Sharing (Windows):** “Share” opens the Windows share window. Cliché sends nothing: the app you choose there receives the saved images, and applies its own rules. Closing that window sends nothing.
- **No user account**, no cookies, no analytics, no tracking SDKs, and no automatic crash telemetry.
- **Immediate deletion:** deleting a capture from the Session Tray or clicking **Clear all** immediately deletes the underlying PNG file from disk.
- **GIFs and videos:** they are made and saved on your computer only, without sound. **Clear all** takes them out of the tray but leaves the files; the X on a card deletes the file.

### 2. Sole Outbound Network Call (Update Checks)
**Microsoft Store edition:** the app makes no network request. The Microsoft Store installs its updates, under Microsoft's privacy statement. The rest of this section is about the edition downloaded from GitHub.

The **only** outbound network request made by Cliché Studio checks public GitHub Releases for newer versions:
- **Strict HTTPS-only host allow-list:** `github.com/thierryvm/cliche/releases/...`, `objects.githubusercontent.com`, and `release-assets.githubusercontent.com` over Rust `reqwest` via `tauri-plugin-updater` (zero external `curl` subprocess).
- **Technical metadata involved:** like any standard HTTPS request to the static `latest.json` manifest, your **IP address** and standard `User-Agent` header are received by GitHub (Microsoft) under GitHub's privacy statement. No unique identifier, screenshot, filename, or personal data is ever transmitted.
- **Full user control:** automatic startup/periodic checks can be disabled in one click under **Settings → Check for updates at startup** for strict offline / manual-only operation.
- **Cryptographic authenticity (fail-closed):** every downloaded update package is verified against an **Ed25519 minisign** signature using the public key embedded in the binary; missing, tampered, or untrusted signatures abort installation immediately.

### 3. EU AI Act Status
Cliché Studio **embeds zero AI models**, makes zero calls to AI APIs, and performs zero profiling or automated decision-making. It strictly copies your own local files (images, GIFs, videos) to your operating system clipboard. It is therefore **out of scope of the EU AI Act**.

### 4. Contact & GDPR Rights
Publisher: **thierryvm** — Contact: contact@clichestudio.dev  
Because no personal data is collected or stored by the publisher, you retain direct, complete control over all local files at all times.
