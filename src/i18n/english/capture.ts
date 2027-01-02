/** The launcher, the tray, and the two pickers. */
export const CAPTURE = {
  // Where a capture comes from, on its card.
  Zone: 'Region',
  Plein: 'Full screen',
  Fenêtre: 'Window',
  Planche: 'Sheet',
  Annotée: 'Annotated',
  Importée: 'Imported',
  Défilante: 'Scrolling',

  // Messages.
  'Conversion PNG impossible': 'Could not convert to PNG',
  'Ce GIF est déjà dans le bac de session': 'This GIF is already in the session tray',
  'Image importée ({size})': 'Image imported ({size})',
  '{n} images importées dans le bac': '{n} images imported into the tray',
  'Image collée': 'Pasted image',
  'Presse-papiers importé ({size})': 'Clipboard imported ({size})',
  'Dossier introuvable : {dir}. Vos captures vont ailleurs, voyez Réglages.':
    'Folder not found: {dir}. Your captures go somewhere else, see Settings.',
  'Déclenchement dans {seconds} s — ouvrez votre menu déroulant…':
    'Capturing in {seconds} s: open your menu…',
  'Fenêtre {size} ajoutée au bac': 'Window {size} added to the tray',
  '{n} fichier prêt — faites Ctrl+V dans votre IA': '{n} file ready: press Ctrl+V in your AI',
  '{n} fichiers prêts — faites Ctrl+V dans votre IA': '{n} files ready: press Ctrl+V in your AI',
  'Prenez ou cochez au moins 2 vues pour créer une planche.':
    'Take or select at least 2 captures to make a contact sheet.',
  '{label} créée ({size}) et copiée': '{label} created ({size}) and copied',
  'GIF copié — faites Ctrl+V où vous voulez': 'GIF copied: press Ctrl+V wherever you like',
  'Image épinglée au-dessus du bureau': 'Image pinned above the desktop',
  'Exporté : Images\\Cliche\\{file}': 'Exported: Pictures\\Cliche\\{file}',
  'Aucun texte reconnu ({engine})': 'No text recognized ({engine})',
  'Texte OCR copié ({n} mot · {engine})': 'Text copied ({n} word · {engine})',
  'Texte OCR copié ({n} mots · {engine})': 'Text copied ({n} words · {engine})',
  'Défilement auto dans 1,5 s — placez le curseur sur la page à défiler…':
    'Scrolling starts in 1.5 s: put the pointer over the page to scroll…',
  '{label} ({size}) ajoutée au bac': '{label} ({size}) added to the tray',
  'Défilement démarré (1/{max}) — faites défiler puis cliquez + Étape':
    'Scrolling capture started (1/{max}): scroll, then click + Step',
  'Vue refusée : je ne retrouve pas la suite de la page. Remontez un peu, puis refaites + Étape':
    'View refused: it does not follow the previous one. Scroll back up a little, then click + Step again',
  'Vue identique ignorée ({n} étape) — faites défiler davantage':
    'Same view, skipped ({n} step): scroll further',
  'Vue identique ignorée ({n} étapes) — faites défiler davantage':
    'Same view, skipped ({n} steps): scroll further',
  'Étape {step}/{max} ajoutée': 'Step {step}/{max} added',
  '{label} ({size}) assemblée et copiée': '{label} ({size}) combined and copied',
  'Enregistrement GIF en cours (8 img/s · max 15 s)': 'Recording a GIF (8 fps · 15 s max)',
  'Dossier introuvable : {dir}. Ce fichier est avec vos captures.':
    'Folder not found: {dir}. This file is with your captures.',
  '{n} img': '{n} frames',
  'GIF animé enregistré ({file}) — faites Ctrl+V dans GitHub, Slack ou Discord':
    'Animated GIF saved ({file}): press Ctrl+V in GitHub, Slack or Discord',
  'GIF animé enregistré ({file}) — il est dans le bac, pas dans le presse-papiers':
    'Animated GIF saved ({file}): it is in the tray, not on the clipboard',
  'Vue supprimée': 'Capture deleted',
  'Bac vidé': 'Tray emptied',
  '{n} fichier supprimé du disque': '{n} file deleted from the disk',
  '{n} fichiers supprimés du disque': '{n} files deleted from the disk',
  '{n} moniteur détecté': '{n} monitor detected',
  '{n} moniteurs détectés': '{n} monitors detected',

  // Choosing what to capture.
  '100 % local · zéro envoi': '100% local · nothing sent',
  'Écran cible': 'Target screen',
  'Demande quel moniteur utiliser au clic, ou suit le curseur au raccourci clavier':
    'Asks which monitor to use when you click, or follows the pointer with the keyboard shortcut',
  Principal: 'Primary',
  'Re-détecter les moniteurs branchés': 'Detect connected monitors again',
  'Actualiser les moniteurs': 'Refresh monitors',
  Retardateur: 'Timer',
  Délai: 'Delay',
  'Zone sur {name} ({size})': 'Region on {name} ({size})',
  'Choisir le moniteur puis découper': 'Pick a monitor, then select',
  'Zone ajustable + ajout au bac': 'Adjustable region, added to the tray',
  'Prise en cours…': 'Capturing…',
  'Choisir parmi vos moniteurs': 'Pick one of your monitors',
  'Moniteur actif': 'Active monitor',
  'Choisir une fenêtre ouverte': 'Choose an open window',
  'Outils avancés de prise de vue': 'Advanced capture tools',
  'Défilante · {step}/{max} vues': 'Scrolling · {step}/{max} views',
  '+ Étape': '+ Step',
  Assembler: 'Combine',
  'Fait défiler automatiquement la page sous le curseur (délai 1,5 s) et assemble une longue image sans couture':
    'Scrolls the page under the pointer automatically (after 1.5 s) and combines the views into one long, seamless image',
  'Défilement…': 'Scrolling…',
  'Page défilante (Auto)': 'Scrolling capture (Auto)',
  'Mode pas à pas compatible Windows, macOS et Linux : faites défiler manuellement entre chaque étape':
    'Step by step, on Windows, macOS and Linux: scroll by hand between steps',
  'Défilante manuelle': 'Manual scrolling',

  // Recording.
  'Encodage GIF…': 'Encoding GIF…',
  'Arrêter GIF ({seconds} s · {frames} img)': 'Stop GIF ({seconds} s · {frames} frames)',
  'Enregistre le moniteur cible en GIF animé 100 % local (8 img/s, max 15 s) prêt à coller en Ctrl+V':
    'Records the target monitor as an animated GIF, 100% local (8 fps, 15 s max), ready to paste with Ctrl+V',
  'Enregistrer GIF': 'Record GIF',
  'Tracez la zone à filmer, ou reprenez la dernière, puis Entrée. Si Cliché est devant la zone, il se range dans la barre des tâches : rouvrez-le pour arrêter':
    'Draw the region to record, or keep the last one, then press Enter. If Cliché covers the region, it minimizes to the taskbar: open it again to stop',
  'GIF d’une zone': 'GIF of a region',
  'ENREGISTREMENT GIF EN COURS · {seconds} s / {max} s · {frames} images':
    'RECORDING GIF · {seconds} s / {max} s · {frames} frames',
  'Effectuez vos actions sur le moniteur cible, puis cliquez sur « Arrêter & Copier GIF » (arrêt auto à {max} s).':
    'Do what you want to show on the target monitor, then click “Stop & Copy GIF” (stops by itself at {max} s).',
  'Encodage du GIF…': 'Encoding the GIF…',
  'Arrêter & Copier GIF': 'Stop & Copy GIF',
  'GIF prêt': 'GIF ready',
  '{n} image': '{n} frame',
  '{n} images': '{n} frames',
  'dans le bac et dans le presse-papiers : faites Ctrl+V dans GitHub, Slack, Discord ou l’Explorateur':
    'in the tray and on the clipboard: press Ctrl+V in GitHub, Slack, Discord or File Explorer',
  'il est dans le bac de session': 'it is in the session tray',
  'Ouvrir le dossier': 'Open folder',

  // The tray.
  'Bac de session': 'Session tray',
  '{n} cochée': '{n} selected',
  '{n} cochées': '{n} selected',
  "Coller l'image du presse-papiers (PrintScreen ou Ctrl+C)":
    'Paste the image from the clipboard (Print Screen or Ctrl+C)',
  'Presse-papiers': 'Clipboard',
  'Importer une image PNG/JPG (ou Ctrl+V / glisser-déposer)':
    'Import a PNG/JPG image (or Ctrl+V / drag and drop)',
  Importer: 'Import',
  'Tout cocher': 'Select all',
  'Tout décocher': 'Deselect all',
  'Ouvrir le dossier local de captures': 'Open the local captures folder',
  Dossier: 'Folder',
  'Supprimer toutes les vues du bac': 'Delete every capture in the tray',
  'Tout vider': 'Clear all',
  'Confirmer la suppression': 'Confirm deletion',
  'Supprimer toutes les captures de Cliché de ce dossier ?':
    'Delete all of Cliché’s captures in this folder?',
  "C'est définitif : elles ne passent pas par la corbeille. Vos autres images, vos GIF et vos vidéos restent en place.":
    'This is permanent: they do not go to the recycle bin. Your other images, your GIFs and your videos stay where they are.',
  'Tout supprimer': 'Delete all',
  'Actions groupées': 'Batch actions',
  'Charge toutes vos captures du lot dans le presse-papiers fichiers pour un seul Ctrl+V':
    'Puts every capture of the batch on the clipboard as files, for a single Ctrl+V',
  'Fusionner en une image verticale numérotée #1, #2… (scénario étape par étape)':
    'Merge into one vertical image, numbered #1, #2… (step-by-step sequence)',
  'Planche verticale': 'Vertical sheet',
  'Fusionner en grille 2 colonnes numérotée #1, #2… (comparaison Avant/Après)':
    'Merge into a 2-column grid, numbered #1, #2… (before/after comparison)',
  'Planche grille': 'Grid sheet',
  'Imprimer les captures du lot, telles qu’elles sont enregistrées (Ctrl+P)':
    'Print the captures of the batch, the way they were saved (Ctrl+P)',
  'Préparation…': 'Preparing…',
  'Rien à imprimer : cliquez sur les captures à choisir.':
    'Nothing to print: click the captures to choose.',
  'Relit les captures du lot, puis ouvre la fenêtre de partage de Windows (Ctrl+E). Pour Discord : « Copier le lot », puis Ctrl+V':
    'Checks the captures of the batch, then opens the Windows share window (Ctrl+E). For Discord: “Copy batch”, then Ctrl+V',
  Partager: 'Share',
  'Relecture…': 'Checking…',
  'À vérifier avant de partager': 'Check before you share',
  'Un secret semble lisible sur {n} capture.': 'A secret seems readable on {n} capture.',
  'Des secrets semblent lisibles sur {n} captures.': 'Secrets seem readable on {n} captures.',
  'Repéré : {kinds}.': 'Found: {kinds}.',
  '{n} capture n’a pas pu être relue (un GIF ou une vidéo ne se relit pas) : regardez-la vous-même.':
    '{n} capture could not be checked (a GIF or a video cannot be): look at it yourself.',
  '{n} captures n’ont pas pu être relues (un GIF ou une vidéo ne se relit pas) : regardez-les vous-même.':
    '{n} captures could not be checked (a GIF or a video cannot be): look at them yourself.',
  'Rien n’est encore parti.': 'Nothing has left yet.',
  'Masquer d’abord': 'Mask first',
  'Partager quand même': 'Share anyway',
  'Votre bac de session est prêt': 'Your session tray is ready',
  "Enchaînez plusieurs vues (zone, fenêtre ou moniteur complet) : elles s'empilent ici automatiquement. Annotez-les en un clic, puis utilisez « Copier le lot » pour tout coller d'un seul Ctrl+V dans votre IA.":
    'Take several captures (region, window or full screen): they stack up here by themselves. Annotate them in one click, then use “Copy batch” to paste them all into your AI with a single Ctrl+V.',

  // One card of the tray.
  'Retirer la vue #{rank} du lot': 'Remove capture #{rank} from the batch',
  'Sélectionner cette vue pour le lot': 'Select this capture for the batch',
  'Retirer cette capture du lot': 'Remove this capture from the batch',
  'Sélectionner cette capture pour le lot': 'Select this capture for the batch',
  Sélectionner: 'Select',
  'Supprimer cette vue': 'Delete this capture',
  'Sélectionnée (#{rank}) — cliquer pour retirer du lot':
    'Selected (#{rank}): click to remove from the batch',
  'Cliquer pour sélectionner dans le lot': 'Click to select for the batch',
  ' · Double-cliquer pour ouvrir le GIF': ' · Double-click to open the GIF',
  ' · Double-cliquer pour annoter': ' · Double-click to annotate',
  Copiée: 'Copied',
  'Copier le GIF animé, prêt pour un Ctrl+V': 'Copy the animated GIF, ready for Ctrl+V',
  'Copier le GIF': 'Copy GIF',
  Annoter: 'Annotate',
  'Copier le texte de cette image (OCR 100 % local)': 'Copy the text of this image (OCR, 100% local)',
  'OCR Texte': 'Copy text',
  "Copier l'image seule": 'Copy this image only',
  "Copier l'image": 'Copy image',
  'Épingler au-dessus du bureau': 'Pin above the desktop',
  Épingler: 'Pin',
  'Exporter dans Images\\Cliche': 'Export to Pictures\\Cliche',
  Exporter: 'Export',
  Supprimer: 'Delete',
  'Déposez vos images pour les ajouter au bac et les annoter':
    'Drop your images to add them to the tray and annotate them',

  // The « Copier le lot » button.
  'Copier le lot · Ctrl+V IA': 'Copy batch · Ctrl+V to AI',
  'Copier le lot ({n}) · Ctrl+V IA': 'Copy batch ({n}) · Ctrl+V to AI',
  'Prenez 1 ou plusieurs vues ci-dessus pour tout coller en un seul Ctrl+V':
    'Take one or more captures above, then paste them all with a single Ctrl+V',
  '{n} vue': '{n} capture',
  '{n} vues': '{n} captures',
  '{n} vue cochée sur {total} — prête pour un seul Ctrl+V':
    '{n} of {total} selected, ready for a single Ctrl+V',
  '{n} vues cochées sur {total} — prêtes pour un seul Ctrl+V':
    '{n} of {total} selected, ready for a single Ctrl+V',
  '1 vue du bac prête pour un Ctrl+V dans votre IA, PR ou chat':
    '1 capture ready for Ctrl+V in your AI, PR or chat',
  'Toutes les {n} vues partent par défaut — cliquez sur une miniature pour choisir un sous-lot':
    'All {n} captures are copied by default: click a thumbnail to choose only some',
  'Aucune nouvelle vue : cliquez sur celles à copier, ou « Tout cocher »':
    'No new capture: click the ones to copy, or “Select all”',
  'La nouvelle vue part seule — cliquez sur une miniature pour choisir vous-même':
    'Only the new capture is copied: click a thumbnail to choose yourself',
  'Les {n} nouvelles vues partent — cliquez sur une miniature pour choisir vous-même':
    'The {n} new captures are copied: click a thumbnail to choose yourself',

  // Images an AI may refuse.
  '{n} image de ce lot est trop grande : une IA peut la refuser. Claude s’arrête à 8 000 pixels de côté et 10 Mo. Recadrez-la, ou laissez-la hors du lot.':
    '{n} image in this batch is too big: an AI may refuse it. Claude stops at 8,000 pixels per side and 10 MB. Crop it, or leave it out of the batch.',
  '{n} images de ce lot sont trop grandes : une IA peut les refuser. Claude s’arrête à 8 000 pixels de côté et 10 Mo. Recadrez-les, ou laissez-les hors du lot.':
    '{n} images in this batch are too big: an AI may refuse them. Claude stops at 8,000 pixels per side and 10 MB. Crop them, or leave them out of the batch.',
  'Ce lot compte {n} images : Claude en prend {max} par message. Copiez-le en plusieurs fois.':
    'This batch has {n} images: Claude takes {max} per message. Copy it in several goes.',
  'Une IA peut refuser cette image : Claude s’arrête à 8 000 pixels de côté et 10 Mo':
    'An AI may refuse this image: Claude stops at 8,000 pixels per side and 10 MB',
  'Trop grande': 'Too big',

  // The monitor picker.
  'Moniteur principal': 'Primary monitor',
  'À gauche': 'On the left',
  'À droite': 'On the right',
  'Position ({x}, {y})': 'Position ({x}, {y})',
  'Choisir le moniteur cible': 'Choose the target monitor',
  'Choisir le moniteur à photographier': 'Choose the monitor to capture',
  'Choisir le moniteur où filmer une zone': 'Choose the monitor to record a region on',
  'Choisir le moniteur pour découper la zone': 'Choose the monitor to capture a region on',
  'Actualiser les moniteurs détectés': 'Refresh detected monitors',
  'Disposition physique détectée de gauche à droite ({n} moniteur connecté). Cliquez sur celui à utiliser :':
    'Physical layout, from left to right ({n} monitor connected). Click the one to use:',
  'Disposition physique détectée de gauche à droite ({n} moniteurs connectés). Cliquez sur celui à utiliser :':
    'Physical layout, from left to right ({n} monitors connected). Click the one to use:',
  "Mémoriser ce moniteur comme cible fixe (modifiable en haut de l'accueil)":
    'Remember this monitor as the fixed target (you can change it at the top of the Capture tab)',

  // The window picker.
  'Actualiser la liste': 'Refresh the list',
  'Recherche des fenêtres visibles…': 'Looking for visible windows…',
  'Aucune fenêtre ouverte détectée (les fenêtres réduites et overlays système sont masqués).':
    'No open window found (minimized windows and system overlays are hidden).',
  ' · Cette fenêtre': ' · This window',
  'Cliché Studio (auto-capture sans masquer la fenêtre)':
    'Cliché Studio (captures itself without hiding its window)',
  'Application Windows': 'Windows application',
} as const;
