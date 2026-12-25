/**
 * What to check before a capture leaves the machine, as data.
 *
 * # Why this is a module and not markup inside `Help.tsx`
 *
 * Same rule as `help-rows.ts`: what is worth a test lives outside the
 * component. Two things are worth one here. The guide quotes the interface
 * (« Noir plein », « Tout vider »), and a guide that names a button nobody can
 * find is worse than no guide - `sharing-guide.test.ts` holds every quoted
 * label against the source that draws it. And the help search has to reach
 * these cards, because somebody who needs them types « mot de passe », not
 * « confidentialité ».
 *
 * # Every sentence describes what the application does TODAY
 *
 * Nothing here is a promise. When a behaviour changes - a confirmation in
 * front of « Tout vider », a safer default for Auto-secrets - the sentence
 * about it changes in the same pull request.
 */

export type SharingTipId =
  | 'auto-secrets-limits'
  | 'solid-mask'
  | 'save-the-mask'
  | 'check-the-batch'
  | 'plain-files'
  | 'clipboard-history';

export interface SharingTip {
  readonly id: SharingTipId;
  readonly tag: string;
  readonly title: string;
  readonly body: string;
  readonly actionLabel: string;
  readonly action: string;
  /** What people type when they look for this card, lowercased. Never drawn. */
  readonly keywords: string;
}

export const SHARING_GUIDE_TITLE = 'Avant de partager une capture';

export const SHARING_GUIDE_WARNING =
  'Auto-secrets est une aide, pas une garantie. Relisez toujours l’image avant de la coller dans une IA ou une messagerie.';

export const SHARING_GUIDE_LEAK =
  'Secret déjà partagé ? Changez d’abord la clé ou le mot de passe auprès du service concerné. Supprimer l’image ne suffit pas : elle a pu être copiée.';

export const SHARING_TIPS: readonly SharingTip[] = [
  {
    id: 'auto-secrets-limits',
    tag: 'À savoir',
    title: 'Auto-secrets peut en manquer',
    body: 'Il lit le texte de l’image, puis cherche des formes connues : clés API, e-mails, IBAN… Si un caractère est mal lu ou si la forme est inconnue, le secret reste visible. Les mots de passe, les longues clés et les petits caractères sont les plus exposés.',
    actionLabel: 'Le bon réflexe',
    action: 'Zoomez et relisez toute l’image, même après « Aucun secret détecté ».',
    keywords: 'mot de passe, clé api, token, secret, donnée sensible',
  },
  {
    id: 'solid-mask',
    tag: 'Masquage',
    title: 'Pour un secret, préférez « Noir plein »',
    body: 'La mosaïque et le flou sont calculés à partir des vrais pixels : un outil peut retrouver le texte, surtout sous « Flou doux ». « Noir plein » recouvre la zone d’un aplat opaque, sans rien laisser paraître.',
    actionLabel: 'Comment faire',
    action: 'Choisissez « Flouter » (B), puis « Noir plein », avant de lancer Auto-secrets ou de tracer la zone.',
    keywords: 'masquer, flou, pixel, caviarder, mot de passe, secret',
  },
  {
    id: 'save-the-mask',
    tag: 'Éditeur',
    title: 'Un masque non enregistré est perdu',
    body: 'Un masque n’entre dans l’image qu’une fois enregistré, avec « Enregistrer & Copier ». Si vous quittez l’éditeur avant, la capture non masquée reste dans le bac. « Épingler » et « OCR Texte » partent eux aussi de l’image enregistrée, sans les masques en cours.',
    actionLabel: 'Vérification',
    action: 'De retour dans le bac, regardez la miniature : les zones doivent être masquées.',
    keywords: 'sauvegarder, échap, annotation perdue',
  },
  {
    id: 'check-the-batch',
    tag: 'Partage IA',
    title: 'Le lot part tel quel',
    body: '« Copier le lot » ne masque rien : chaque image est copiée comme elle est enregistrée. « Dupliquer » garde aussi l’original non masqué dans le bac. Et le raccourci global « Copier tout le bac » prend toutes les vues, cochées ou non.',
    actionLabel: 'Le bon réflexe',
    action: 'Cochez seulement les vues relues, puis cliquez sur le bouton « Copier le lot ».',
    keywords: 'sélection, envoyer, coller, fuite',
  },
  {
    id: 'plain-files',
    tag: 'Stockage',
    title: 'Vos captures sont de simples fichiers',
    body: 'Chaque capture est une image PNG lisible sur votre disque, et elle reste dans le bac après un redémarrage. Si le dossier est synchronisé (OneDrive, iCloud, Dropbox…), une copie part dans ce cloud.',
    actionLabel: 'Attention',
    action: 'Réservez un dossier à Cliché : « Tout vider » supprime toutes les images PNG du dossier d’enregistrement, sans passer par la corbeille.',
    keywords: 'supprimer, effacer, dossier, cloud, sauvegarde',
  },
  {
    id: 'clipboard-history',
    tag: 'Presse-papiers',
    title: 'L’image non masquée est déjà copiée',
    body: 'Chaque capture part dans le presse-papiers dès la prise : tant que vous n’avez pas enregistré vos masques, Ctrl+V colle l’image en clair. L’historique de Windows (Windows + V), s’il est activé, peut la garder et la synchroniser sur vos autres appareils.',
    actionLabel: 'Où régler l’historique',
    action: 'Paramètres de Windows → Système → Presse-papiers.',
    keywords: 'copier, coller, win + v, clipboard',
  },
];

/**
 * The cards a search keeps. `query` arrives trimmed and lowercased, as
 * `Help.tsx` already hands it to its two other filters.
 */
export function matchingSharingTips(query: string): readonly SharingTip[] {
  if (query === '') return SHARING_TIPS;
  return SHARING_TIPS.filter((tip) =>
    [SHARING_GUIDE_TITLE, tip.tag, tip.title, tip.body, tip.action, tip.keywords]
      .join(' ')
      .toLowerCase()
      .includes(query),
  );
}

/**
 * French typography, applied when drawing: no line may break inside « » or
 * before a double punctuation mark. Kept out of the data so that a search typed
 * with an ordinary space still matches.
 */
export function typeset(text: string): string {
  return text.replace(/« /g, '«\u00A0').replace(/ ([»:;?!])/g, '\u00A0$1');
}
