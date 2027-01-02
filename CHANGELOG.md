# Changelog

<!-- Generated from src/changelog.json by scripts/changelog.mjs. Edit the JSON, then run: node scripts/changelog.mjs -->

*Everything that changed in Cliché Studio, version by version, in French. In English: https://clichestudio.dev/en/whats-new*

Tout ce qui a changé dans Cliché Studio, de la version la plus récente à la plus ancienne.
L'application montre la même liste dans **Aide → Nouveautés**.

Les numéros 0.2.0 et 0.5.4 n'ont jamais été publiés.

## À venir

**Passer au Store, et des réglages plus clairs**

- **Sécurité** · Version du Microsoft Store : vos captures vont maintenant dans un dossier « Cliché Studio » à vous. Avant, désinstaller Cliché les effaçait. Celles déjà prises y sont déplacées.
- **Nouveau** · Version du Microsoft Store : si l'ancienne version, celle de GitHub, est sur l'ordinateur, Cliché propose de reprendre ses réglages et ses captures, puis d'ouvrir son désinstalleur.
- **Amélioré** · Dans les Réglages, les options à activer ou non sont de vrais interrupteurs : allumés en bleu quand c'est activé, gris quand c'est désactivé. Le cadre de l'éditeur a le même.

## 0.10.0 · 2027-01-02

**Vidéo, impression et partage**

- **Nouveau** · Sous Windows, Cliché filme de vraies vidéos : tout l'écran ou une zone, 60 secondes au maximum, sans son, en trois qualités. Ctrl + Maj + 5 lance, puis arrête. « Pause » suspend le film.
- **Nouveau** · « Images pour IA » parcourt toute la vidéo et garde une vue datée à chaque changement d'écran, sur 10 images au maximum : même une IA qui ne lit pas les vidéos peut la suivre.
- **Sécurité** · Rien n'est masqué dans une vidéo, même par « Auto-secrets » : Cliché le rappelle. Sur les « Images pour IA », vous pouvez masquer.
- **Nouveau** · « Imprimer » (Ctrl+P) : dans l'éditeur, l'image sort avec ses masques et annotations, même pas encore enregistrés. Dans le bac, il imprime les captures du lot. Une longue page défilante se répartit sur plusieurs feuilles.
- **Nouveau** · « Partager » (Ctrl+E), sous Windows : les captures du lot passent à la fenêtre de partage de Windows, où vous choisissez l'application. Cliché les relit avant, et prévient si un secret semble encore lisible.
- **Nouveau** · Le numéro de la version installée est affiché en haut de la fenêtre, à côté de « Studio ».

## 0.9.0 · 2027-01-01

**Plus de confiance**

- **Sécurité** · Quitter Cliché avec des masques non enregistrés pose la question, au lieu de les perdre. Avant, la capture restait dans le bac sans ses masques.
- **Sécurité** · Sans capture cochée, le lot prend seulement les nouvelles captures de la session, pas celles d'avant ni les planches. Une fois copiées, elles laissent la place à la prochaine. « Tout cocher » prend toujours tout.
- **Sécurité** · Sous Windows, une capture à peine prise n'entre plus dans l'historique du presse-papiers (Win+V), ni dans sa synchronisation. Réglages permet de revenir en arrière.
- **Amélioré** · Le bac de session remonte : vos captures se voient dès l'ouverture, sans faire défiler. Le raccourci de « Capturer une zone » est écrit sur son bouton.
- **Amélioré** · Dans l'éditeur, tous les outils restent visibles, « Recadrer » compris, même dans une petite fenêtre.
- **Nouveau** · Cliché prévient avant la copie quand une image risque d'être refusée par une IA, parce qu'elle est trop grande, ou quand le lot compte trop d'images.
- **Sécurité** · « Auto-secrets » masque aussi une adresse e-mail que le lecteur a coupée en deux. Relisez toujours l'image : il peut en manquer.
- **Nouveau** · Une capture supprimée par erreur se récupère : « Annuler » reste affiché quelques secondes.
- **Corrigé** · Le bouton du lot montre votre raccourci, même quand vous l'avez changé.
- **Corrigé** · Quand un raccourci ou le menu près de l'horloge échoue, Cliché le dit au lieu de se taire. Les messages d'erreur restent affichés plus longtemps.
- **Corrigé** · La phrase de l'encadré « GIF prêt » ne sort plus du cadre : elle passe à la ligne.
- **Corrigé** · L'encadré « GIF prêt » disparaît quand vous supprimez ce GIF du bac, ou après « Tout vider ». Avant, il restait, et son bouton « Ouvrir le dossier » ne marchait plus.

## 0.8.0 · 2026-12-26

**GIF d'une zone**

- **Nouveau** · « GIF d'une zone » filme seulement la partie de l'écran que vous tracez à la souris. Le GIF est plus léger, plus lisible, et ne montre pas le reste.
- **Nouveau** · La dernière zone filmée est reproposée, dessinée à l'écran : Entrée pour la refilmer, ou tracez-en une autre.
- **Nouveau** · Pendant le film, une petite fenêtre à côté de la zone montre le temps et permet d'arrêter. Elle annonce ensuite que le GIF est prêt.
- **Nouveau** · Les GIF arrivent dans le bac de session, animés : ouvrez-les d'un double-clic, copiez-les, épinglez-les ou supprimez-les comme une capture.
- **Nouveau** · Cliché parle aussi anglais : Réglages, « Langue de l'interface ». Le changement est immédiat.
- **Nouveau** · Vos GIF peuvent avoir leur propre dossier : Réglages, « Dossier d'enregistrement ». « Tout vider » ne les efface pas.
- **Amélioré** · « Page défilante (Auto) » avance à plus grands pas : c'est plus rapide, et une page peut être deux fois plus longue.
- **Corrigé** · « Page défilante (Auto) » ne s'arrête plus en route sur un tableau à lignes pleine largeur, sous un en-tête qui reste en place.
- **Amélioré** · Sous Windows, la lecture du texte dans une image ne passe plus par PowerShell : Cliché interroge directement le lecteur de Windows.

## 0.7.1 · 2026-12-25

**Les longues clés mieux masquées**

- **Sécurité** · « Auto-secrets » masque bien mieux les longues clés écrites dans un fichier, comme « github_pat_ ». Windows sautait parfois la ligne entière ou le début de la clé. Un long mot que Windows n'arrive pas à lire est maintenant masqué aussi. Relisez toujours l'image : il peut encore en manquer.
- **Corrigé** · « Auto-secrets » ne masque plus pour rien l'onglet d'un fichier au nom en majuscules, comme « SECRETS EN CLAIR ».
- **Corrigé** · Sous Windows, « Capturer une fenêtre » avec le délai garde en entier un menu qui dépasse de la fenêtre. Avant, il était coupé au bord. Ce qui se trouve autour est remplacé par du blanc.
- **Corrigé** · Quand Cliché reste ouvert, il cherche bien une mise à jour toutes les 30 minutes. Avant, la première attente durait une heure.

## 0.7.0 · 2026-12-25

**Vos captures mieux protégées**

- **Sécurité** · Pour masquer, le style de départ est maintenant « Noir plein », à la main comme avec « Auto-secrets ». C'est le seul qui ne laisse rien à retrouver.
- **Sécurité** · « Auto-secrets » reconnaît bien plus de formes : mots de passe après leur libellé, clés privées, téléphones, cartes bancaires… Il peut encore en manquer : relisez toujours l'image.
- **Corrigé** · « Tout vider » demande confirmation et ne supprime que les captures de Cliché. Avant, toutes les images PNG du dossier partaient avec.
- **Corrigé** · Le bouton de mise à jour, en haut à côté de « Réglages », amène maintenant droit au bouton d'installation. Avant, il ouvrait le haut de la page et semblait ne rien faire.
- **Sécurité** · Quand « Auto-secrets » reconnaît une clé écrite sur plusieurs lignes, il la masque en entier, même les lignes que Windows n'a pas su lire.
- **Sécurité** · « Auto-secrets » regarde aussi l'image agrandie, pour les petits textes comme les titres d'onglets, et reconnaît une clé même coupée par des points de suspension. Sur la ligne d'une clé trouvée, il masque aussi ce qui ressemble à une autre clé, même mal lue.
- **Sécurité** · « OCR Texte » ne copie plus les mots placés sous vos masques, et « Épingler » n'affiche plus une capture sans ses masques.
- **Sécurité** · Le lot n'emporte plus une capture dont les masques ne sont pas encore enregistrés.
- **Corrigé** · Quitter l'éditeur avec des masques non enregistrés pose la question, au lieu de les perdre sans prévenir.
- **Corrigé** · Dans l'éditeur, Ctrl+C enregistre et copie l'image masquée, et non plus la capture d'origine.
- **Corrigé** · Tracer un second masque ne déplace plus le premier.
- **Corrigé** · Au-delà de 60 captures, les plus anciennes quittent le bac mais restent dans le dossier. Avant, elles étaient effacées.
- **Corrigé** · Le raccourci clavier du lot copie les captures cochées, comme le bouton « Copier le lot ».
- **Corrigé** · Une capture n'est plus perdue quand le presse-papiers est occupé par un autre programme.
- **Corrigé** · Un GIF qui atteint 15 secondes s'affiche tout seul et ne bloque plus l'enregistrement suivant.
- **Corrigé** · Deux captures de zone coup sur coup ne figent plus l'écran.
- **Corrigé** · Si l'écran de sélection ne répond plus, il se ferme tout seul au lieu de rester noir.
- **Corrigé** · Choisir un raccourci déjà pris par un autre logiciel ne bloque plus Cliché.
- **Corrigé** · Une coupure pendant l'enregistrement n'abîme plus la capture.
- **Corrigé** · L'annonce d'une nouvelle version se voit enfin : elle était cachée derrière la barre du haut.
- **Corrigé** · Une mise à jour ne redémarre plus Cliché pendant un dessin non enregistré, et une version plus ancienne n'est plus acceptée comme nouvelle.
- **Corrigé** · Une mise à jour ne reste plus bloquée sans fin quand Internet coupe, et la version Linux .deb peut enfin s'installer depuis l'application.
- **Corrigé** · « Défilante manuelle » ne photographie plus la fenêtre de Cliché, qui faisait refuser toutes les étapes, et garde sa place quand vous changez d'onglet.
- **Corrigé** · La capture défilante assemble correctement le code et les tableaux. Quand elle n'est pas sûre de la suite, elle le dit au lieu de coller n'importe où.
- **Corrigé** · Sous Mac et Linux, « Page défilante (Auto) » annonce qu'elle ne sait pas défiler, au lieu de rendre un seul écran en parlant de succès.
- **Corrigé** · Déposer une image dans la fenêtre l'ajoute vraiment au bac.
- **Corrigé** · Sans capture cochée, le lot et la planche suivent l'ordre des prises, et non plus l'ordre inverse. Les captures cochées le restent quand vous changez d'onglet.
- **Corrigé** · « Ouvrir l'éditeur après une prise » marche aussi pour une zone lancée depuis l'application.
- **Corrigé** · Un raccourci avec une lettre suit ce qui est écrit sur la touche : sur un clavier AZERTY, A devenait Q.
- **Corrigé** · Essayer un raccourci déjà pris par Cliché affiche un message, au lieu de lancer l'action.
- **Corrigé** · Un dossier de captures introuvable ou interdit en écriture est signalé tout de suite.
- **Corrigé** · Le bouton « Fermer » reste visible dans une fenêtre étroite, la liste des fenêtres se parcourt au clavier, et le menu de navigateur en anglais n'apparaît plus au clic droit.
- **Amélioré** · Le bouton « Flouter » de l'éditeur s'appelle maintenant « Masquer », puisqu'il commence par un cadre noir. Mosaïque et Flou doux sont toujours là.
- **Nouveau** · Un guide dans Aide → Système & Confidentialité : quel outil choisir, et quoi vérifier avant de partager une capture.
- **Nouveau** · Après une mise à jour, une petite fenêtre « Quoi de neuf » présente les changements, une seule fois.
- **Nouveau** · L'historique complet des versions se consulte à tout moment dans Aide → Nouveautés.

## 0.6.7 · 2026-12-25

**Sélection en un clic**

- **Nouveau** · Un clic sur une miniature du bac de session l'ajoute au lot ou l'en retire. Un double-clic, ou le bouton « Annoter », ouvre l'éditeur.
- **Nouveau** · Un badge vert « Copiée » repère les captures que vous venez de copier depuis le bac ou l'éditeur.
- **Amélioré** · La case « Sélectionner » est bien visible et numérote les captures choisies. Les autres s'estompent.
- **Amélioré** · Un bouton « Tout décocher » apparaît dès qu'une capture est sélectionnée.

## 0.6.6 · 2026-12-23

**Mises à jour signées**

- **Sécurité** · Chaque mise à jour est vérifiée par une signature cryptographique avant d'être installée. Si la signature ne correspond pas, l'installation est refusée.
- **Sécurité** · L'application rappelle que « Auto-secrets » peut manquer un secret : vérifiez toujours l'image avant de la partager.
- **Amélioré** · Les outils sont regroupés en quatre familles. L'outil « Cadre » s'appelle désormais « Rectangle », et « Vitrine » devient « Cadre ».
- **Amélioré** · « Copier le lot » devient un grand bouton, toujours visible dans le bac de session.
- **Amélioré** · Les réglages « Cadre » s'ouvrent dans un menu flottant, sans déplacer l'image.
- **Amélioré** · Sous Windows, les mises à jour suivantes s'installent sans passer par l'assistant.
- **Amélioré** · Les messages d'erreur de mise à jour sont plus simples, sans détails techniques.

## 0.6.5 · 2026-12-20

**Cliché se photographie en un clic**

- **Nouveau** · Un bouton dans la barre du haut photographie la fenêtre de Cliché, même pendant une annotation.
- **Amélioré** · Cliché devient un logiciel libre, sous licence GPL-3.0.
- **Amélioré** · Un lien vers le projet GitHub est disponible dans Aide → Système & Confidentialité.

## 0.6.4 · 2026-12-15

**Éditeur plus stable**

- **Corrigé** · L'image ne change plus de taille quand on passe d'un outil à l'autre dans l'éditeur.

## 0.6.3 · 2026-12-15

**Détection des secrets plus précise**

- **Corrigé** · « Auto-secrets » ne masque plus par erreur des mots courants comme « créer » ou « copier », ni la plupart des noms de fichiers.
- **Amélioré** · Deux noms plus clairs dans l'éditeur : « Flouter » pour masquer une zone à la main, « Auto-secrets » pour la détection automatique.

## 0.6.2 · 2026-12-15

**Aide réorganisée**

- **Nouveau** · Le centre d'aide est rangé en trois onglets, avec une recherche instantanée.
- **Amélioré** · Un bouton « Annuler » apparaît pendant la modification d'un raccourci, et chaque outil de l'éditeur peut retrouver sa touche d'origine.
- **Amélioré** · Les nouvelles versions sont signalées plus vite quand Cliché reste ouvert.

## 0.6.1 · 2026-12-15

**Corrections de la 0.6.0**

- **Corrigé** · La lecture du texte d'une capture (OCR) et le masquage automatique des secrets échouaient sous Windows. C'est corrigé.
- **Corrigé** · La capture défilante s'aligne mieux quand la page a des barres latérales fixes, et n'ajoute plus de blocs en double.
- **Nouveau** · Un bandeau rouge avec chronomètre s'affiche pendant l'enregistrement d'un GIF, avec un bouton pour l'arrêter.
- **Nouveau** · Les touches des 16 outils de l'éditeur sont modifiables dans les Réglages.

## 0.6.0 · 2026-12-15

**OCR, secrets, page défilante et GIF**

- **Nouveau** · Le texte d'une capture peut être extrait et copié (OCR), sans quitter votre ordinateur. Sous macOS et Linux, un outil complémentaire doit être installé.
- **Nouveau** · Un bouton de l'éditeur aide à repérer et à masquer des clés API, des e-mails, des adresses IP et des IBAN écrits sans espaces. Il peut en manquer : vérifiez toujours l'image avant de la partager.
- **Nouveau** · La capture défilante assemble une longue page en une seule image : automatique sous Windows, pas à pas sur tous les systèmes.
- **Nouveau** · L'écran peut être enregistré en GIF animé, 15 secondes au maximum.
- **Amélioré** · Fermer la fenêtre ne quitte plus Cliché : il reste actif près de l'horloge. Ce choix se change dans les Réglages.
- **Nouveau** · Cliché peut se lancer au démarrage de l'ordinateur.
- **Nouveau** · Une règle mesure les distances en pixels dans l'éditeur (touche D).
- **Nouveau** · Les captures s'exportent en PNG, WebP ou JPEG.
- **Sécurité** · Une mise à jour sans empreinte de contrôle SHA-256 est refusée.

## 0.5.7 · 2026-12-15

**Fenêtres administrateur**

- **Corrigé** · Sous Windows, la capture d'une fenêtre ouverte en administrateur ne donne plus une image noire.

## 0.5.6 · 2026-12-14

**Menus ouverts dans les fenêtres**

- **Corrigé** · Sous Windows, les menus déroulants et les infobulles restent visibles dans une capture de fenêtre avec retardateur.

## 0.5.5 · 2026-12-14

**Menus déroulants et presse-papiers**

- **Nouveau** · Un bouton « Presse-papiers » importe une image copiée ailleurs, par exemple avec Win + Maj + S.
- **Amélioré** · Sous Windows, les menus ouverts et les infobulles apparaissent dans les captures de zone et d'écran entier, avec le retardateur ou un raccourci clavier.
- **Amélioré** · Cliché reste affiché quand vous capturez une zone ou un écran entier sur un autre écran que le sien.
- **Corrigé** · Sous Windows, une capture de la fenêtre de Cliché ne garde plus de fine bordure.

## 0.5.3 · 2026-12-14

**Cliché dans sa propre liste**

- **Nouveau** · Cliché peut photographier sa propre fenêtre depuis « Capturer une fenêtre », y compris sous Windows.

## 0.5.2 · 2026-12-14

**Gomme et suppression ciblée**

- **Nouveau** · La gomme (touche E) efface une annotation à la fois.
- **Nouveau** · Un bouton « Supprimer » retire l'annotation sélectionnée.
- **Amélioré** · Le mode « Ajuster » montre l'image entière, même quand elle est très haute.

## 0.5.1 · 2026-12-14

**Pipette et nouveaux fonds**

- **Nouveau** · La pipette (touche I) copie le code couleur d'un pixel. Le bouton « Utiliser » en fait ensuite la couleur de dessin.
- **Nouveau** · Six fonds dégradés s'ajoutent au mode Vitrine, soit douze au total.
- **Nouveau** · Dans l'éditeur, un clic sur le titre de la capture permet de la renommer.
- **Amélioré** · Une annotation sélectionnée se déplace à la souris sans changer d'outil, sauf avec le stylet, le surligneur, la pipette ou le recadrage.
- **Amélioré** · Tant que Cliché est ouvert, une nouvelle version est recherchée toutes les 30 minutes.
- **Corrigé** · La zone d'écriture manuscrite et le clavier tactile de Windows n'apparaissent plus dans la liste des fenêtres à capturer.

## 0.5.0 · 2026-12-14

**Éditeur Pro et mode Vitrine**

- **Nouveau** · L'éditeur passe à 13 outils, dont la ligne droite, le projecteur et la loupe.
- **Nouveau** · Formes, flèches, masques et loupes se redimensionnent avec des poignées. La couleur et le texte se modifient après coup.
- **Nouveau** · Le mode Vitrine ajoute un fond dégradé, des marges, des coins arrondis et une ombre.
- **Nouveau** · Une image extérieure s'importe dans le bac avec Ctrl + V ou le bouton « Importer ».
- **Nouveau** · Deux nouvelles façons de couvrir une zone, en plus de la mosaïque : « Flou doux » et « Noir plein ». Pour un secret, utilisez toujours « Noir plein » : un flou peut laisser deviner le texte.
- **Nouveau** · La touche Maj trace un carré ou un cercle parfait, et cale les flèches et les lignes tous les 45°.

## 0.4.0 · 2026-12-14

**macOS et Linux**

- **Nouveau** · Cliché s'installe aussi sur macOS (puces Apple) et sur Linux.
- **Nouveau** · Le collage de plusieurs images à la fois y est possible. Sous Linux, il demande d'installer wl-clipboard ou xclip.

## 0.3.3 · 2026-12-13

**Raccourcis mieux expliqués**

- **Amélioré** · Quand le raccourci de capture de zone ne peut pas être modifié, l'explication reste affichée au lieu de disparaître après 3 secondes.
- **Corrigé** · Si la liste des raccourcis ne se charge pas, un bouton permet de réessayer sans relancer l'application.
- **Amélioré** · L'aide mène directement aux Réglages pour changer un raccourci.

## 0.3.2 · 2026-12-13

**Alerte de mise à jour**

- **Nouveau** · Au démarrage, Cliché signale une nouvelle version. Un clic la télécharge et lance son installeur.
- **Nouveau** · Cette vérification peut être désactivée dans les Réglages.

## 0.3.1 · 2026-12-13

**Zoom plus précis**

- **Amélioré** · Le zoom de l'éditeur (Ctrl + molette) suit le curseur et va jusqu'à 600 %.
- **Nouveau** · Une image zoomée se déplace en maintenant Espace et en la faisant glisser, ou avec le clic molette.

## 0.3.0 · 2026-12-13

**Cliché devient Cliché Studio**

- **Nouveau** · Le bac de session garde vos 60 dernières captures. Le bouton « Copier le lot » permet de les coller toutes, en fichiers, d'un seul Ctrl + V.
- **Nouveau** · Un éditeur permet d'annoter les captures et de flouter une zone.
- **Nouveau** · L'écran entier ou une seule fenêtre peuvent être capturés, avec le choix du moniteur et un retardateur de 3 ou 5 secondes.
- **Nouveau** · Plusieurs captures peuvent être réunies sur une planche numérotée.
- **Nouveau** · Une capture peut rester épinglée au-dessus des autres fenêtres.
- **Nouveau** · Deux nouveaux raccourcis, écran entier et copie du lot, se modifient dans les Réglages. Le dossier d'enregistrement s'y choisit aussi.
- **Nouveau** · Le thème clair, sombre ou identique à celui du système se choisit dans l'application.
- **Nouveau** · Les mises à jour se lancent depuis les Réglages.
- **Corrigé** · Fermer la fenêtre arrête vraiment Cliché, qui ne peut plus tourner en double.
- **Corrigé** · Cliché n'apparaît plus à moitié effacé dans les captures lancées depuis sa fenêtre.
- **Corrigé** · Un cadre vide et un bandeau en anglais n'encombrent plus le bas de l'écran pendant une capture.
- **Corrigé** · Au démarrage, un message d'échec ne s'affiche plus alors que le raccourci fonctionne.

## 0.1.0 · 2026-09-07

**Première version**

- **Nouveau** · Ctrl + Maj + 2 capture une zone de l'écran principal. L'image est copiée, prête à coller dans une autre application.
- **Nouveau** · Le raccourci de capture est modifiable.
- **Nouveau** · L'application passe en clair ou en sombre selon le thème de Windows.
- **Nouveau** · Une page d'aide liste les raccourcis et les écrans détectés.
