/** The annotation editor. */
export const EDITOR = {
  "Éditeur d'annotations": 'Annotation editor',
  'Chargement de la capture haute définition…': 'Loading the full-resolution capture…',

  // Tools.
  Déplacer: 'Move',
  Flèche: 'Arrow',
  Ligne: 'Line',
  Rectangle: 'Rectangle',
  Cercle: 'Circle',
  Stylet: 'Pen',
  Surligner: 'Highlight',
  Texte: 'Text',
  Étape: 'Step',
  Masquer: 'Mask',
  Projecteur: 'Spotlight',
  Loupe: 'Magnifier',
  Pipette: 'Color picker',
  Règle: 'Ruler',
  Gomme: 'Eraser',
  Recadrer: 'Crop',
  'Masquer une zone ({key}) · Noir plein pour un secret, Mosaïque ou Flou doux pour l’esthétique seulement':
    'Mask an area ({key}) · Solid black for a secret, Mosaic or Soft blur for looks only',
  '{tool} ({key}) · Maintenez Maj pour contraindre': '{tool} ({key}) · Hold Shift to constrain',

  // Their options.
  Mosaïque: 'Mosaic',
  'Flou doux': 'Soft blur',
  'Noir plein': 'Solid black',
  'Pour l’esthétique seulement : le texte dessous peut parfois être retrouvé':
    'For looks only: the text underneath can sometimes be recovered',
  'Pour l’esthétique seulement : le texte dessous peut être retrouvé':
    'For looks only: the text underneath can be recovered',
  'Pour un secret : rien ne reste sous le masque': 'For a secret: nothing is left under the mask',
  Contour: 'Outline',
  Teinté: 'Tinted',
  Pilule: 'Pill',
  'Sans fond': 'No background',
  Rouge: 'Red',
  Cyan: 'Cyan',
  Ambre: 'Amber',
  Vert: 'Green',
  Violet: 'Purple',
  Blanc: 'White',
  Noir: 'Black',
  Fin: 'Thin',
  Moyen: 'Medium',
  Épais: 'Thick',
  "Outils d'annotation": 'Annotation tools',
  'Palette de couleurs': 'Color palette',
  'Couleur {name}': 'Color: {name}',
  'Épaisseur du trait': 'Stroke width',
  'Épaisseur {name}': 'Stroke: {name}',
  'Style de masquage': 'Mask style',
  'Remplissage de forme': 'Shape fill',
  'Style du texte': 'Text style',
  'Grossissement loupe': 'Magnifier zoom',

  // Reading the image.
  'Détection automatique par motifs via OCR local (clés API, tokens, e-mails, IP, IBAN). Peut manquer certains secrets : vérifiez toujours visuellement avant de partager et couvrez ce qui reste avec Masquer (B), puis Noir plein.':
    'Looks for known patterns with local OCR (API keys, tokens, emails, IPs, IBANs). It can miss some secrets: always check the image yourself before sharing, and cover what is left with Mask (B), then Solid black.',
  'Analyse…': 'Analyzing…',
  'Auto-secrets': 'Auto-secrets',
  'Extrait 100 % localement tout le texte visible sur cette image et le copie dans le presse-papiers':
    'Reads all the text visible in this image, 100% locally, and copies it to the clipboard',
  'OCR…': 'Reading…',
  'Relisez toujours l’image avant de partager : la détection automatique peut manquer des secrets.':
    'Always check the image yourself before sharing: automatic detection can miss secrets.',
  'Masques pas encore enregistrés : terminez par « Enregistrer & Copier ».':
    'Masks not saved yet: finish with “Save & Copy”.',
  'Aucun secret détecté ({n} mot analysé · {engine}).': 'No secret found ({n} word read · {engine}).',
  'Aucun secret détecté ({n} mots analysés · {engine}).': 'No secret found ({n} words read · {engine}).',
  '{n} secret masqué ({kinds} · Ctrl+Z pour annuler).': '{n} secret masked ({kinds} · Ctrl+Z to undo).',
  '{n} secrets masqués ({kinds} · Ctrl+Z pour annuler).':
    '{n} secrets masked ({kinds} · Ctrl+Z to undo).',
  '{n} mot sous vos masques, laissé de côté.': '{n} word under your masks, left out.',
  '{n} mots sous vos masques, laissés de côté.': '{n} words under your masks, left out.',
  'Aucun texte reconnu dans cette vue ({engine}).': 'No text recognized in this capture ({engine}).',
  'OCR copié ({n} mot · {engine}) : « {preview} ».': 'Text copied ({n} word · {engine}): “{preview}”.',
  'OCR copié ({n} mots · {engine}) : « {preview} ».': 'Text copied ({n} words · {engine}): “{preview}”.',

  // The frame.
  "Cadre : fond dégradé, marges, coins arrondis et ombre (sans déplacer l'image)":
    'Frame: gradient background, padding, rounded corners and shadow (without moving the image)',
  'Cadre actif': 'Frame on',
  Cadre: 'Frame',
  'Options du cadre': 'Frame options',
  'Cadre & fond dégradé': 'Frame & gradient background',
  'Fond dégradé (12 thèmes)': 'Gradient background (12 themes)',
  'Fonds dégradés': 'Gradient backgrounds',
  'Fond {name}': 'Background: {name}',
  'Marge extérieure': 'Outer padding',
  Marge: 'Padding',
  'Coins arrondis': 'Rounded corners',
  Coins: 'Corners',
  Ombre: 'Shadow',
  'Nuit polaire': 'Polar night',
  'Océan boréal': 'Northern ocean',
  'Aurore corail': 'Coral aurora',
  Émeraude: 'Emerald',
  Améthyste: 'Amethyst',
  'Ardoise claire': 'Light slate',
  Crépuscule: 'Dusk',
  'Forêt nordique': 'Nordic forest',
  'Or solaire': 'Solar gold',
  'Minuit indigo': 'Indigo midnight',
  'Sable doux': 'Soft sand',
  'Carbone mat': 'Matte carbon',

  // Zoom.
  "Zoom de l'image": 'Image zoom',
  'Dézoomer (- ou Ctrl+Molette sur le point visé)': 'Zoom out (- or Ctrl+Wheel over a point)',
  Dézoomer: 'Zoom out',
  'Basculer entre 100 % et ajusté à la fenêtre (0) · Espace+Glisser pour déplacer':
    'Switch between 100% and fit to window (0) · Space+Drag to move around',
  Ajuster: 'Fit',
  'Zoomer (+ ou Ctrl+Molette sur le point visé)': 'Zoom in (+ or Ctrl+Wheel over a point)',
  Zoomer: 'Zoom in',
  'Ajuster à la fenêtre (0)': 'Fit to window (0)',
  'Ajuster à la fenêtre': 'Fit to window',

  // What floats over the image.
  'Saisissez une note…': 'Type a note…',
  'Copié !': 'Copied!',
  'Copier HEX': 'Copy HEX',
  Utiliser: 'Use',
  'Recadrage :': 'Crop:',
  'Appliquer & Enregistrer': 'Apply & Save',

  // The top bar.
  'Retour au bac': 'Back to the tray',
  'Renommer cette capture': 'Rename this capture',
  '{label} — Cliquer pour renommer': '{label}: click to rename',
  'Annuler (Ctrl+Z)': 'Undo (Ctrl+Z)',
  'Annuler|undo': 'Undo',
  'Rétablir (Ctrl+Y)': 'Redo (Ctrl+Y)',
  Rétablir: 'Redo',
  "Supprimer l'élément sélectionné (Suppr)": 'Delete the selected item (Del)',
  "Supprimer l'élément sélectionné": 'Delete the selected item',
  'Effacer tout': 'Clear all',
  'Épingler cette image au-dessus du bureau': 'Pin this image above the desktop',
  Imprimer: 'Print',
  'Imprimer cette image avec ses masques et annotations (Ctrl+P)':
    'Print this image with its masks and annotations (Ctrl+P)',
  'Impression impossible : image illisible': 'Could not print: the image cannot be read',
  Dupliquer: 'Duplicate',
  'Enregistrement…': 'Saving…',
  'Enregistrer & Copier': 'Save & Copy',

  // Leaving, saving, and what can go wrong.
  'Modifications non enregistrées': 'Unsaved changes',
  'Pas encore enregistré.': 'Not saved yet.',
  'Si vous quittez maintenant, vos masques et annotations sont perdus, et la capture reste dans le bac sans aucun masque.':
    'If you leave now, your masks and annotations will be lost, and the capture will stay in the tray without any masks.',
  'Quitter sans enregistrer': 'Leave without saving',
  'Continuer à annoter': 'Keep annotating',
  'Pas encore épinglé : la fenêtre montrerait la capture sans vos masques. Faites « Enregistrer & Copier », puis épinglez-la depuis le bac.':
    'Not pinned yet: the pinned window would show the capture without your masks. Click “Save & Copy”, then pin it from the tray.',
  'Cette capture n’est pas partie avec le lot : ses modifications ne sont pas enregistrées. Faites « Enregistrer & Copier », puis recopiez le lot.':
    'This capture was left out of the batch: its changes are not saved. Click “Save & Copy”, then copy the batch again.',
  'Image non chargée': 'Image not loaded',
  'Contexte recadrage indisponible': 'Could not prepare the crop',
  'Contexte du cadre indisponible': 'Could not prepare the frame',
  'Encodage PNG impossible': 'Could not encode the PNG',
  'Copie annotée ajoutée ({size})': 'Annotated copy added ({size})',
  'Image annotée enregistrée et copiée ({size})': 'Annotated image saved and copied ({size})',
} as const;
