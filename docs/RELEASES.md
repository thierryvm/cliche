# Cliché — publier une version

Ce document est la procédure de publication. Il est écrit pour être exécutable
par quelqu'un d'autre que son auteur, et pour rester valable le jour où la
décision sur les mises à jour automatiques s'inversera.

**Décision en vigueur (mise à jour du 20 décembre 2026) : updater authentifié Ed25519 minisign (`tauri-plugin-updater` + `reqwest`).**
L'arbitrage historique et la mise à jour du 20 décembre 2026 (dont le risque résiduel de transition depuis v0.6.5) sont documentés dans [`UPDATES.md §9`](UPDATES.md#9-mise-à-jour-de-la-décision--20-décembre-2026-passage-à-lupdater-authentifié-minisign).

---

## 1. Ce qu'une release doit contenir

| Élément | Pourquoi |
| --- | --- |
| Installeurs 4 OS (`.exe`, `.dmg`, `.app.tar.gz`, `.deb`, `.AppImage`) | téléchargement humain + paquets updater |
| Signatures **minisign `.sig`** + manifeste **`latest.json`** | **authenticité cryptographique** vérifiée par l'app (fail-closed) |
| **Ordre strict des signatures** | Authenticode (SignPath) d'abord sur `.exe`, puis **une seule passe minisign en dernier** sur l'artefact final, vérifiée en CI par `scripts/verify-updater-sig.mjs` |
| Fichier `SHA256SUMS.txt` + sommes dans les notes | audit humain + transition unique depuis les clients v0.6.5 (voir `UPDATES.md §9`, retiré ensuite) |
| Les notes de version & tag `vX.Y.Z` | alignés sur les 3 fichiers de version (`scripts/check-version.mjs`) |

---

## 2. Avant de publier — les contrôles, dans cet ordre

Aucun n'est facultatif. Le build en particulier n'est pas une étape optionnelle :
certaines erreurs n'apparaissent que là.

```powershell
work perso -NoCd; node scripts/check-version.mjs          # les 3 versions concordent
work perso -NoCd; node scripts/changelog.mjs --check      # la version a son entrée, CHANGELOG.md est à jour
work perso -NoCd; pnpm typecheck                          # tsc --noEmit, strict
work perso -NoCd; cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
work perso -NoCd; cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
work perso -NoCd; pnpm test                               # check-version + check-contrast + cargo test
work perso -NoCd; pnpm tauri build                        # produit l'installeur NSIS
```

Puis **contrôler le manifeste du binaire qui sera RÉELLEMENT publié**, sans
l'installer ni le lancer :

```powershell
python scripts/inspect-nsis.py <chemin de l'installeur telecharge depuis la CI>
```

Il doit rendre 0, avec **0 octet non-ASCII** et `dpiAware` / `dpiAwareness` /
`longPathAware` présents. Deux pièges que cet outil existe pour éviter, tous
deux mesurés le 7 septembre 2026 :

- l'installeur NSIS porte **son propre** manifeste, en clair au début du fichier
  (1297 octets), différent de celui de l'application (1565). Le lire là donne un
  OK sur le mauvais fichier ;
- contrôler le binaire de `target/release` ne dit rien de celui publié : les
  deux sommes SHA-256 diffèrent, le build n'est pas reproductible bit à bit.

*(Ce script demande Python, qui n'est une dépendance ni du build ni de la CI —
seulement de cette procédure-ci.)*

Puis **lancer l'installeur produit et l'application installée**. Un binaire
compilé n'est pas un binaire qui démarre : le 2 septembre 2026, `cargo build`
rendait 0 sur un exécutable que Windows refusait de lancer (manifeste transcodé
en Latin-1, `os error 14001`). Le build ne l'a pas vu. Seul le lancement l'a vu.

> **Cette dernière étape n'a PAS été faite pour la v0.1.0**, publiée le
> 7 septembre 2026 : Thierry l'a arbitré, et le corps de la release le dit en
> toutes lettres. Le contrôle du manifeste ci-dessus est ce qui a été fait à la
> place — il écarte la cause connue, il ne prouve pas le démarrage.

---

## 3. Le numéro de version — trois fichiers, un seul fait

La version vit dans **trois** fichiers, parce que trois chaînes d'outils
différentes lisent chacune la leur :

| Fichier | Qui le lit |
| --- | --- |
| `package.json` | pnpm, vite |
| `src-tauri/Cargo.toml` | cargo, et la version embarquée dans le binaire |
| `src-tauri/tauri.conf.json` | le bundler, l'installeur, et la chaîne que la page Aide affichera (lot 2) |

Trois copies d'un même fait, c'est exactement le motif que ce projet s'interdit
ailleurs. Il est toléré ici pour une raison précise et temporaire : **aucun
mécanisme de source unique n'a été vérifié** pour cette version de Tauri. La
documentation consultée le 2 septembre 2026 via Context7 ne répond pas sur le
comportement du champ `version` absent de `tauri.conf.json`, et une supposition
sur ce point se paierait le jour d'une release.

Donc les copies ne sont pas *crues*, elles sont **contrôlées** :
`scripts/check-version.mjs` échoue si elles divergent, et il est branché dans
`pnpm test` et dans la CI. Vérifié le 2 septembre 2026 dans les deux sens —
il rend 0 quand les trois concordent, 1 quand on en fait diverger une.

**À faire un jour** : vérifier empiriquement si retirer `version` de
`tauri.conf.json` fait bien retomber Tauri sur la version du `Cargo.toml`. Si
c'est le cas, deux fichiers suffisent et le script se simplifie. Tant que ce
n'est pas mesuré sur un binaire construit, on ne touche à rien.

### Le changelog — un seul fichier écrit à la main

`src/changelog.json` contient toutes les phrases, en français, de la version la
plus récente à la plus ancienne. Tout le reste en découle, sans rien retaper :

| Ce qui s'affiche | D'où ça vient |
| --- | --- |
| La fenêtre « Quoi de neuf », montrée une fois après une mise à jour | l'application lit le JSON (`src/changelog.ts`) et affiche les 4 premières lignes |
| L'onglet **Aide → Nouveautés** | l'application lit le JSON, au complet |
| `CHANGELOG.md` | `node scripts/changelog.mjs` |
| Les pages [Nouveautés](https://clichestudio.dev/nouveautes) et [What's new](https://clichestudio.dev/en/whats-new) du site | la même commande (`site/public/nouveautes.html` et `site/public/en/whats-new.html`, sans l'entrée `unreleased`) |
| Les notes montrées avant d'installer une mise à jour (`latest.json`) | `release.yml`, par `--notes` |
| Le corps de la release GitHub | `release.yml`, par `--section` |

**Pendant le développement**, chaque changement visible s'ajoute à l'entrée
`"unreleased"`, en tête du fichier (à créer si elle n'y est plus). L'application
ne montre jamais cette entrée.

**Pour publier**, dans le même commit que les trois numéros de version :

1. remplacer `"unreleased"` par le numéro, et `null` par la date du jour (`"2026-12-25"`) ;
2. mettre les 4 changements les plus importants en premier ;
3. lancer `node scripts/changelog.mjs`, puis committer ensemble le JSON, `CHANGELOG.md`, `site/public/nouveautes.html` et `site/public/en/whats-new.html`.

Un numéro de version sans entrée fait échouer `pnpm test`, la CI et la release.
Dans le workflow de release, laisser le champ `notes` vide : un texte tapé là
remplace celui du changelog.

---

## 4. La somme SHA-256 — ce qu'elle prouve, et ce qu'elle ne prouve pas

```powershell
work perso -NoCd; Get-FileHash .\src-tauri\target\release\bundle\nsis\*.exe -Algorithm SHA256
```

> **Elle protège d'un téléchargement corrompu. Elle ne protège pas d'un
> attaquant qui contrôle la page de release** — celui-là modifierait aussi la
> somme affichée à côté. C'est un contrôle d'**intégrité**, pas
> d'**authenticité**.

Cette phrase doit rester dans le corps de la release. Une somme publiée sans
elle laisse croire à une garantie qui n'existe pas.

L'authenticité, c'est la signature de code Authenticode — un sujet différent,
chiffré dans [`UPDATES.md §5`](UPDATES.md), et non résolu à ce jour.

---

## 5. Publier

```powershell
work perso -NoCd; git tag -a v0.1.0 -m "Cliche v0.1.0"
work perso -NoCd; git push origin v0.1.0
work perso -NoCd; gh release create v0.1.0 `
    ".\src-tauri\target\release\bundle\nsis\Cliche_0.1.0_x64-setup.exe" `
    --title "Cliché v0.1.0" --notes-file .\notes-v0.1.0.md
```

Le nom exact de l'installeur dépend de `productName` et de la version : le lire
dans la sortie de `pnpm tauri build` plutôt que le recopier d'ici.

**Retour arrière** : `gh release delete vX.Y.Z --yes` puis
`git push --delete origin vX.Y.Z`. À faire vite — une release téléchargée ne se
rattrape plus.

---

## 6. Le jour du passage à l'option B (updater)

Le déclencheur est écrit dans [`UPDATES.md §6`](UPDATES.md), et il mérite d'être
répété ici parce qu'il se manifeste **pendant** une release, pas avant :

> **L'updater ne peut mettre à jour que depuis une version qui le contient
> déjà.** Une copie installée sans updater devra être remplacée à la main, une
> dernière fois.

Conséquence concrète, et c'est le point qui décide du calendrier : le bon moment
pour activer B n'est pas « quand il y aura des utilisateurs », c'est **avant la
première copie distribuée à quelqu'un d'autre**. Chaque installation faite avant
est une réinstallation manuelle à organiser plus tard.

Aujourd'hui, une seule machine est concernée, et c'est celle qui compile : le
coût est nul. Il cesse de l'être à la première copie qui sort d'ici.

### Ce qui est déjà prêt, et ce qui resterait à faire

| Prêt aujourd'hui | Où |
| --- | --- |
| L'arbitrage écrit, chiffré, avec ses sources | `docs/UPDATES.md` |
| La liste exacte des 11 emplacements à modifier | `docs/UPDATES.md §7.2` |
| Cette procédure de publication | ce fichier |
| Le contrôle de cohérence des versions | `scripts/check-version.mjs`, branché en CI |
| Une CI qui construit l'installeur et le conserve en artefact | `.github/workflows/ci.yml` |
| `capabilities/` sans aucun plugin — l'ajout de l'updater y sera visible en une ligne de diff | `src-tauri/capabilities/` |

| Resterait à faire, le jour venu | Coût |
| --- | --- |
| Générer la paire de clés (`pnpm tauri signer generate`) | 30 s — **délibérément pas fait aujourd'hui**, voir ci-dessous |
| Déposer la clé privée dans le coffre SecretStore `DevContext` **et la sauvegarder** | sa perte est irréversible : `UPDATES.md §3.3` |
| Ajouter la clé publique dans `tauri.conf.json` (valeur littérale, jamais un chemin) | — |
| Les 10 autres emplacements de `UPDATES.md §7.2` | — |
| Rendre les artefacts accessibles anonymement | implique un dépôt public : `UPDATES.md §4.5` |

**Pourquoi la clé n'est pas générée aujourd'hui**, alors que c'est gratuit : une
clé privée qui existe est un actif à protéger pour toujours, et elle ne rend
aucun service tant qu'aucune clé publique n'est embarquée dans un binaire
distribué. Une clé générée un an avant son premier usage est une clé dont
personne ne sait plus où elle est. Le geste coûte trente secondes le jour venu ;
la garder coûte tous les jours d'ici là.

---

## 7. Signature de code Windows

Les installeurs Windows publiés sur GitHub Releases ne sont actuellement **pas signés Authenticode** (SmartScreen peut afficher un avertissement à l'installation). La demande Open Source gratuite auprès de SignPath Foundation (déposée le 21 décembre 2026) a été refusée car le projet n'est pas encore suffisamment connu ; une nouvelle demande pourra être tentée plus tard. En attendant, l'intégrité des téléchargements est vérifiable par **SHA-256** ; la `v0.6.5` utilise encore l'ancien contrôle SHA-256 pour ses mises à jour intégrées, et l'authentification cryptographique **Ed25519 minisign** (`tauri-plugin-updater`, avec `REQUIRE_AUTHENTICODE = false`) entre en vigueur à partir de la **`v0.6.6`**. Voir [`UPDATES.md §9`](UPDATES.md).

---

## 8. Distribution gestionnaires de paquets (`winget` & Homebrew Cask)

Après publication d'une release GitHub `vX.Y.Z`, le workflow `.github/workflows/publish-packages.yml` (ou les scripts locaux) génère les manifestes à partir des empreintes SHA-256 réelles des binaires publiés :

```powershell
# Manifestes winget 1.9.0 (`thierryvm.Cliche`) pour PR vers microsoft/winget-pkgs
node scripts/generate-winget-manifests.mjs `
  --version 0.6.5 `
  --sha256 <SHA256_WINDOWS_NSIS> `
  --out ./dist-packages/winget/manifests/t/thierryvm/Cliche/0.6.5

# Cask Homebrew (`Casks/cliche.rb`) pour thierryvm/homebrew-tap (inclut la notice Gatekeeper)
node scripts/generate-homebrew-cask.mjs `
  --version 0.6.5 `
  --sha256 <SHA256_MACOS_DMG> `
  --out ./dist-packages/homebrew/Casks/cliche.rb
```

Les générateurs refusent tout numéro de version invalide, toute empreinte SHA-256 mal formée et toute URL hors `https://github.com/thierryvm/cliche/releases/download/`. Le Cask macOS embarque un bloc `caveats` honnête documentant le contournement Gatekeeper (application non notarisée).
