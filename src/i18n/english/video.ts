/** Recording a video, and turning it into pictures for an AI. */
export const VIDEO = {
  // The capture bar
  'Format du film': 'Recording format',
  'Animation courte (15 s au maximum), lue partout': 'Short animation (15 s at most), plays everywhere',
  'Vidéo nette (60 s au maximum), à transformer en images pour les IA':
    'Sharp video (60 s at most), can be turned into images for an AI',
  Vidéo: 'Video',
  'Enregistrer vidéo': 'Record video',
  'Vidéo d’une zone': 'Video of a region',
  'Filme tout l’écran cible, sur cet ordinateur seulement. Cliché se range dans la barre des tâches : rouvrez-le pour arrêter':
    'Records the whole target screen, on this computer only. Cliché goes to the taskbar: reopen it to stop',
  'Qualité de la vidéo': 'Video quality',
  Qualité: 'Quality',
  Légère: 'Light',
  Nette: 'Sharp',
  Fluide: 'Smooth',
  'Fichier plus petit : 15 images par seconde, réduit à 1 280 pixels':
    'Smaller file: 15 frames per second, reduced to 1,280 pixels',
  'Taille réelle de l’écran, 30 images par seconde : le texte reste lisible':
    'Actual screen size, 30 frames per second: text stays readable',
  'Taille réelle, 60 images par seconde : pour montrer un mouvement':
    'Actual size, 60 frames per second: to show movement',
  'Sans son, 60 s au maximum.': 'No sound, 60 s at most.',
  'Rien n’est masqué dans une vidéo, même par Auto-secrets :':
    'Nothing is masked in a video, not even by Auto-secrets:',
  'fermez ce qui est privé avant de filmer.': 'close anything private before you record.',
  'Choisir le moniteur à filmer': 'Choose the monitor to record',

  // While it records
  'Arrêter la vidéo ({seconds} s)': 'Stop video ({seconds} s)',
  'Finition de la vidéo…': 'Finishing the video…',
  'Arrêter & Copier la vidéo': 'Stop & Copy video',
  'ENREGISTREMENT VIDÉO EN COURS · {seconds} s / {max} s': 'RECORDING VIDEO · {seconds} s / {max} s',
  'Montrez ce que vous voulez filmer, puis arrêtez ici ou avec le raccourci (arrêt auto à {max} s).':
    'Show what you want to record, then stop here or with the shortcut (stops by itself at {max} s).',

  'VIDÉO EN PAUSE · {seconds} s / {max} s': 'VIDEO PAUSED · {seconds} s / {max} s',
  'Rien n’est enregistré pendant la pause, et le temps est arrêté.':
    'Nothing is recorded during the pause, and the time stands still.',
  Pause: 'Pause',
  Reprendre: 'Resume',

  // Once it is made
  'Vidéo prête': 'Video ready',
  'regardez-la avant de l’envoyer, rien n’y est masqué. Claude ne lit pas les vidéos : prenez « Images pour IA ».':
    'watch it before you share it, nothing in it is masked. Claude cannot play videos: use “Images for AI”.',
  'Vidéo enregistrée — regardez-la avant de l’envoyer': 'Video saved: watch it before you share it',
  'Images pour IA': 'Images for AI',
  'Préparation…': 'Preparing…',
  'Garde les moments où l’écran change, datés, sur quelques images que toutes les IA lisent':
    'Keeps the moments when the screen changes, with their times, on a few images any AI can read',
  'Copier la vidéo': 'Copy video',
  'Copier la vidéo elle-même, sans rien masquer': 'Copy the video itself, with nothing masked',
  'Vidéo copiée — faites Ctrl+V où vous voulez': 'Video copied: press Ctrl+V wherever you like',
  ' · Double-cliquer pour regarder la vidéo': ' · Double-click to watch the video',
  '{n} image prête': '{n} image ready',
  '{n} images prêtes': '{n} images ready',
  '{n} moment de la vidéo': '{n} moment of the video',
  '{n} moments de la vidéo': '{n} moments of the video',
  '{sheets} avec {moments} — relisez, puis Ctrl+V dans votre IA':
    '{sheets} with {moments}: check them, then press Ctrl+V in your AI',
  '{sheets} avec {moments} — dans le bac, pas dans le presse-papiers':
    '{sheets} with {moments}: in the tray, not on the clipboard',
  'Ce lot contient une vidéo : rien n’y est masqué, et Claude ne lit pas les vidéos. Prenez plutôt « Images pour IA » sur sa vignette.':
    'This batch contains a video: nothing in it is masked, and Claude cannot play videos. Use “Images for AI” on its card instead.',

  // Settings
  'Une fois pour tracer la zone à filmer, une autre pour arrêter. La qualité est celle choisie à l’accueil.':
    'Press once to draw the region to record, and again to stop. The quality is the one chosen on the main screen.',

  // Help
  'Vidéo courte de l’écran (Windows)': 'Short video of the screen (Windows)',
  'À l’accueil, passez de « GIF » à « Vidéo », puis filmez tout l’écran ou une zone : taille réelle, souris visible, 60 s au maximum, sans son. « Pause » arrête le film et le temps, « Reprendre » continue. Trois qualités : « Légère » (15 images par seconde, fichier plus petit), « Nette » (30) et « Fluide » (60, pour montrer un mouvement).':
    'On the main screen, switch from “GIF” to “Video”, then record the whole screen or a region: actual size, mouse pointer included, 60 s at most, no sound. “Pause” holds the recording and its time, “Resume” goes on. Three qualities: “Light” (15 frames per second, smaller file), “Sharp” (30) and “Smooth” (60, to show movement).',
  'Rien n’est masqué dans une vidéo, même par Auto-secrets. Fermez ce qui est privé avant de filmer, et regardez-la avant de l’envoyer.':
    'Nothing is masked in a video, not even by Auto-secrets. Close anything private before you record, and watch the video before you share it.',
  'Vidéo & IA': 'Video & AI',
  'Faire analyser une vidéo par une IA': 'Have an AI analyze a video',
  'Beaucoup d’IA ne lisent pas les vidéos. « Images pour IA » parcourt la vôtre du début à la fin, garde une vue chaque fois que l’écran change, et les range sur 10 images au maximum, avec le moment où chacune apparaît. Ces images vont dans le bac et dans le presse-papiers : un seul Ctrl+V suffit.':
    'Many AIs cannot play videos. “Images for AI” goes through yours from start to end, keeps a view each time the screen changes, and lays them out on 10 images at most, with the moment each one appears. These images go to the tray and the clipboard: a single Ctrl+V is enough.',
  Limites: 'Limits',
  'Un changement de moins d’un dixième de seconde peut manquer, et une vidéo très agitée est résumée. Relisez les images : vous pouvez les annoter et y passer Auto-secrets comme sur une capture.':
    'A change shorter than a tenth of a second can be missed, and a very busy video is summarized. Check the images: you can annotate them and run Auto-secrets on them, like on a capture.',

  // Before sharing
  'Une vidéo montre tout': 'A video shows everything',
  'Ni « Masquer » ni Auto-secrets n’agissent sur une vidéo ou un GIF : une notification, un onglet ou un mot de passe affiché une seconde y reste pour toujours. Sur les « Images pour IA », en revanche, vous pouvez masquer comme sur une capture.':
    'Neither “Mask” nor Auto-secrets works on a video or a GIF: a notification, a tab or a password shown for one second stays in it forever. On the “Images for AI”, however, you can mask things like on a capture.',
  'Filmez une zone plutôt que tout l’écran, coupez vos notifications, et regardez la vidéo jusqu’au bout avant de l’envoyer.':
    'Record a region rather than the whole screen, turn off your notifications, and watch the video to the end before you share it.',
  'vidéo, film, gif, mp4, enregistrement, notification':
    'video, film, gif, mp4, recording, notification',
} as const;
