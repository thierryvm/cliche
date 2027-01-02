/** « Avant de partager une capture », on the help page. */
export const SHARING = {
  Attention: 'Caution',
  'Avant de partager une capture': 'Before you share a capture',
  'Auto-secrets est une aide, pas une garantie. Relisez toujours l’image avant de la coller dans une IA ou une messagerie.':
    'Auto-secrets helps, but it is not a guarantee. Always check the image yourself before pasting it into an AI or a message.',
  'Secret déjà partagé ? Changez d’abord la clé ou le mot de passe auprès du service concerné. Supprimer l’image ne suffit pas : elle a pu être copiée.':
    'Already shared a secret? First, change the key or password on the service it belongs to. Deleting the image is not enough: it may have been copied.',
  '{label} :': '{label}:',

  'Quel outil pour quoi faire ?': 'Which tool should you use?',
  'Pour cacher': 'To hide',
  'Une seule règle à retenir : un secret se couvre avec « Noir plein », jamais avec un flou.':
    'Just one rule to remember: cover a secret with “Solid black”, never with a blur.',
  'Un mot de passe, une clé, un IBAN, une adresse': 'A password, a key, an IBAN, an address',
  'Aplat opaque : le texte n’est plus dans l’image enregistrée. Débordez un peu de chaque côté.':
    'A solid block: the text is no longer in the saved image. Go a little past it on each side.',
  'Toute une partie de l’image': 'An entire part of the image',
  'Ce qui est coupé n’est pas dans l’image enregistrée.': 'What you cut off is not in the saved image.',
  'Un détail sans importance, pour l’esthétique': 'An unimportant detail, for looks',
  'Les pixels sont mélangés, pas effacés : le texte peut parfois être retrouvé. Jamais pour un secret.':
    'The pixels are blended, not erased: the text can sometimes be recovered. Never for a secret.',
  'Des secrets à repérer vite': 'Secrets to spot quickly',
  'Une aide à la relecture, qui peut en manquer. Elle masque toujours en « Noir plein ».':
    'It helps you check, and it can miss some. It always masks with “Solid black”.',
  'Pour montrer': 'To show',
  'Ces outils ne cachent rien : le texte reste lisible dessous et autour.':
    'These tools hide nothing: the text stays readable under and around them.',
  'Désigner un endroit précis': 'Point at an exact spot',
  'Même « Teinté », un rectangle ou un cercle laisse lire le texte.':
    'Even “Tinted”, a rectangle or a circle leaves the text readable.',
  'Faire ressortir une zone': 'Make an area stand out',
  'Le reste s’assombrit, mais reste lisible.': 'The rest gets darker, but stays readable.',
  'Souligner un passage de texte': 'Highlight a piece of text',
  'La couleur est transparente.': 'The color is see-through.',
  'Montrer un petit détail en grand': 'Show a small detail larger',
  'Grossit ×2 ou ×3 ce qui se trouve sous le cercle.': 'Enlarges what is under the circle, ×2 or ×3.',
  'Expliquer dans l’ordre': 'Explain in order',
  'Des pastilles numérotées, avec un mot à côté si besoin.':
    'Numbered badges, with a word next to them if needed.',
  'Donner une taille ou une couleur': 'Show a size or a color',
  'Une mesure en pixels, ou le code de la couleur.': 'A measurement in pixels, or the color code.',

  'À savoir': 'Good to know',
  'Auto-secrets peut en manquer': 'Auto-secrets can miss some',
  'Il lit le texte de l’image, puis cherche des formes connues : clés API, mots de passe après leur libellé, e-mails, téléphones, IBAN, cartes… Si le texte est mal lu ou si la forme est inconnue, le secret reste visible. Les petits caractères sont les plus exposés.':
    'It reads the text of the image, then looks for known patterns: API keys, passwords that follow a label, emails, phone numbers, IBANs, bank cards… If the text is misread or the pattern is unknown, the secret stays visible. Small text is the most at risk.',
  'Le bon réflexe': 'A good habit',
  'Zoomez et relisez toute l’image, même après « Aucun secret détecté ».':
    'Zoom in and check the whole image, even after “No secret found”.',
  'mot de passe, clé api, token, secret, donnée sensible':
    'password, api key, token, secret, sensitive data',
  Masquage: 'Masking',
  'Pour un secret, gardez « Noir plein »': 'For a secret, keep “Solid black”',
  'La mosaïque et le flou sont calculés à partir des vrais pixels : un outil peut retrouver le texte, surtout sous « Flou doux ». « Noir plein » recouvre la zone d’un aplat opaque, sans rien laisser paraître.':
    'Mosaic and blur are computed from the real pixels: a tool can recover the text, especially under “Soft blur”. “Solid black” covers the area with an opaque block, and nothing shows through.',
  'Comment faire': 'How to do it',
  'Avec « Masquer » (B), « Noir plein » est déjà choisi : tracez la zone en débordant un peu. Pour déplacer un masque, prenez « Déplacer » (V).':
    'With “Mask” (B), “Solid black” is already selected: draw the area a little larger than the text. To move a mask, use “Move” (V).',
  'masquer, flou, pixel, caviarder, mot de passe, secret':
    'mask, hide, blur, pixel, redact, password, secret',
  Éditeur: 'Editor',
  'Un masque non enregistré est perdu': 'A mask that is not saved is lost',
  'Un masque n’entre dans l’image qu’une fois enregistré, avec « Enregistrer & Copier » ou Ctrl+C. Si vous quittez l’éditeur ou l’application avant, Cliché vous demande quoi en faire. « Épingler » attend que l’image soit enregistrée. « OCR Texte » ne copie pas les mots placés sous vos masques, et le lot part sans la capture en cours.':
    'A mask only becomes part of the image once it is saved, with “Save & Copy” or Ctrl+C. If you leave the editor or the application before that, Cliché asks you what to do. “Pin” waits until the image is saved. “Copy text” leaves out the words under your masks, and the batch leaves out the capture you are editing.',
  'De retour dans le bac, regardez la miniature : les zones doivent être masquées.':
    'Back in the tray, look at the thumbnail: make sure the areas are masked.',
  'sauvegarder, échap, annotation perdue': 'save, escape, esc, lost annotation',
  'Imprimer peut laisser des copies': 'Printing can leave copies behind',
  '« Imprimer » dans l’éditeur garde vos masques. Dans le bac, l’image s’imprime comme elle est enregistrée : sans masque enregistré, le secret sort sur le papier. Cliché n’envoie rien sur Internet, mais une imprimante partagée ou connectée peut garder l’image en mémoire, et une impression en PDF crée un nouveau fichier.':
    '“Print” in the editor keeps your masks. In the tray, the image is printed the way it was saved: without a saved mask, the secret ends up on paper. Cliché sends nothing over the Internet, but a shared or connected printer can keep the image in its memory, and printing to PDF creates a new file.',
  'Relisez l’image avant de lancer l’impression, et récupérez vite vos feuilles sur une imprimante partagée.':
    'Check the image before you print, and pick up your pages quickly from a shared printer.',
  'imprimante, papier, pdf, ctrl + p': 'printer, paper, pdf, ctrl + p',
  'Partager : la dernière relecture est la vôtre': 'Sharing: the last check is yours',
  'Avant d’ouvrir la fenêtre de Windows, « Partager » cherche les secrets encore lisibles. Il peut en manquer, et ne relit ni un GIF ni une vidéo. Cliché n’envoie rien lui-même : l’application que vous choisissez reçoit les images enregistrées, et les envoie selon ses propres règles.':
    'Before opening the Windows share window, “Share” looks for secrets that can still be read. It can miss some, and checks neither a GIF nor a video. Cliché sends nothing itself: the app you choose receives the saved images, and sends them under its own rules.',
  'Choisissez l’application et la personne sans vous presser : une image envoyée ne se rattrape pas toujours.':
    'Take your time to choose the app and the person: an image that was sent cannot always be taken back.',
  'whatsapp, discord, envoyer, partage, ctrl + e': 'whatsapp, discord, send, sharing, ctrl + e',
  'Le lot part tel quel': 'The batch is copied as is',
  '« Copier le lot » ne masque rien : chaque image est copiée comme elle est enregistrée. « Dupliquer » garde aussi l’original non masqué dans le bac. Sans aucune vue cochée, le lot prend les nouvelles vues de cette session, pas celles d’avant.':
    '“Copy batch” masks nothing: each image is copied the way it was saved. “Duplicate” also keeps the unmasked original in the tray. When nothing is selected, the batch takes the new captures of this session, not the older ones.',
  'Cochez seulement les vues relues, puis copiez avec « Copier le lot » ou son raccourci : les deux prennent les mêmes.':
    'Select only the captures you have checked, then copy with “Copy batch” or its shortcut: both copy the same ones.',
  'sélection, envoyer, coller, fuite': 'selection, send, paste, leak',
  Stockage: 'Storage',
  'Vos captures sont de simples fichiers': 'Your captures are plain files',
  'Chaque capture est une image PNG lisible sur votre disque, et elle reste dans le bac après un redémarrage. Au-delà de 60 vues, les plus anciennes quittent le bac mais restent dans le dossier. Si ce dossier est synchronisé (OneDrive, iCloud, Dropbox…), une copie part dans ce cloud.':
    'Each capture is a readable PNG image on your disk, and it stays in the tray after a restart. Past 60 captures, the oldest leave the tray but stay in the folder. If that folder is synced (OneDrive, iCloud, Dropbox…), a copy also goes to that cloud service.',
  '« Tout vider » supprime toutes les captures de Cliché du dossier, sans passer par la corbeille. Vos autres images, vos GIF et vos vidéos restent en place.':
    '“Clear all” deletes all of Cliché’s captures in the folder, without going through the recycle bin. Your other images, your GIFs and your videos stay where they are.',
  'L’image non masquée est déjà copiée': 'The unmasked image is already copied',
  'Chaque capture part dans le presse-papiers dès la prise : tant que vous n’avez pas enregistré vos masques, Ctrl+V colle l’image en clair. L’historique de Windows (Windows + V), s’il est activé, peut la garder et la synchroniser sur vos autres appareils.':
    'Each capture goes to the clipboard as soon as it is taken: until you save your masks, Ctrl+V pastes the image with nothing hidden. The Windows clipboard history (Windows + V), if it is on, can keep it and sync it to your other devices.',
  'Où régler l’historique': 'Where to change this setting',
  'Paramètres de Windows → Système → Presse-papiers.': 'Windows Settings → System → Clipboard.',
  'copier, coller, win + v, clipboard': 'copy, paste, win + v, clipboard',
  'supprimer, effacer, dossier, cloud, sauvegarde': 'delete, erase, folder, cloud, backup',
} as const;
