# Privacy Policy · Politique de confidentialité

**Cliché Studio** — *Last updated / Dernière mise à jour : 2026-12-15*

---

## 🇫🇷 Français (Conformité RGPD & AI Act)

### 1. Principe fondamental : 100 % local, zéro collecte
**Cliché Studio ne collecte, ne stocke et ne transmet aucune donnée personnelle.**
- **Tes captures d'écran ne quittent jamais ton ordinateur.** Elles sont enregistrées uniquement dans ton dossier local (dossier applicatif par défaut ou dossier personnalisé dans *Réglages*).
- **Aucun compte utilisateur**, aucun cookie, aucun outil d'analyse (analytics), aucun traceur publicitaire et aucun rapport de plantage automatique.
- **Suppression immédiate :** supprimer une capture dans le bac de session ou cliquer sur **Vider** efface immédiatement le fichier PNG correspondant de ton disque.

### 2. Unique flux réseau sortant (Vérification des mises à jour)
Le **seul** appel réseau effectué par Cliché Studio sert à vérifier si une nouvelle version est disponible sur GitHub Releases :
- **Hôtes autorisés exclusivement en HTTPS :** `api.github.com`, `github.com`, `objects.githubusercontent.com` et `release-assets.githubusercontent.com`.
- **Donnée technique exposée :** lors de cette requête HTTPS publique, ton **adresse IP** et l'en-tête technique `User-Agent: Cliche-Studio/<version>` sont reçus par GitHub (Microsoft) conformément à la politique de confidentialité de GitHub. Aucun identifiant unique, aucune capture et aucune donnée personnelle ne sont envoyés.
- **Contrôle complet :** tu peux désactiver la vérification automatique à tout moment dans **Réglages → Vérifier les mises à jour au démarrage** (mode 100 % manuel / hors ligne).
- **Intégrité :** tout installeur téléchargé est vérifié obligatoirement par empreinte **SHA-256** avant exécution ; en cas d'empreinte absente ou invalide, l'installation est immédiatement refusée.

### 3. Statut vis-à-vis de l'AI Act européen
Cliché Studio **n'embarque aucun modèle d'intelligence artificielle**, n'effectue aucun appel vers une API d'IA et ne réalise aucun profilage ni décision automatisée. Il copie uniquement des fichiers PNG dans le presse-papiers local de ton système. L'application est donc **hors du champ d'application du règlement européen sur l'IA (EU AI Act)**.

### 4. Contact & droits RGPD
Éditeur : **Thierry VM** — Contact via [github.com/thierryvm/cliche](https://github.com/thierryvm/cliche).  
Étant donné qu'aucune donnée personnelle n'est collectée ni conservée par l'éditeur, tu gardes un contrôle total et direct sur tes fichiers locaux à tout moment.

---

## 🇬🇧 English (GDPR & EU AI Act Compliance)

### 1. Core Principle: 100% Local, Zero Collection
**Cliché Studio does not collect, store, or transmit any personal data.**
- **Your screenshots never leave your machine.** Captures are stored strictly on your local disk (default app data directory or your custom save folder in *Settings*).
- **No user account**, no cookies, no analytics, no tracking SDKs, and no automatic crash telemetry.
- **Immediate deletion:** deleting a capture from the Session Tray or clicking **Clear** immediately deletes the underlying PNG file from disk.

### 2. Sole Outbound Network Call (Update Checks)
The **only** outbound network request made by Cliché Studio checks public GitHub Releases for newer versions:
- **Strict HTTPS-only host allow-list:** `api.github.com`, `github.com`, `objects.githubusercontent.com`, and `release-assets.githubusercontent.com`.
- **Technical metadata involved:** like any standard HTTPS request, your **IP address** and the generic header `User-Agent: Cliche-Studio/<version>` are received by GitHub (Microsoft) under GitHub's privacy statement. No unique identifier, screenshot, filename, or personal data is ever transmitted.
- **Full user control:** automatic startup/periodic checks can be disabled in one click under **Settings → Check for updates at startup** for strict offline / manual-only operation.
- **Integrity:** every downloaded installer requires a valid **SHA-256** checksum verified in pure Rust before writing or launching; missing or mismatched digests abort installation immediately.

### 3. EU AI Act Status
Cliché Studio **embeds zero AI models**, makes zero calls to AI APIs, and performs zero profiling or automated decision-making. It strictly copies local PNG files to your operating system clipboard. It is therefore **out of scope of the EU AI Act**.

### 4. Contact & GDPR Rights
Publisher: **Thierry VM** — Contact via [github.com/thierryvm/cliche](https://github.com/thierryvm/cliche).  
Because no personal data is collected or stored by the publisher, you retain direct, complete control over all local files at all times.
