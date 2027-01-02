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
 * Nothing here is a promise. When a behaviour changes, what « Tout vider »
 * deletes or the mask Auto-secrets draws, the sentence about it changes in the
 * same pull request.
 */

import { language } from './i18n/language';
import { t } from './i18n/translate';

export type SharingTipId =
  | 'auto-secrets-limits'
  | 'solid-mask'
  | 'save-the-mask'
  | 'check-the-batch'
  | 'videos-show-all'
  | 'printing'
  | 'share-window'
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

export const SHARING_GUIDE_TITLE = t('Avant de partager une capture');

export const SHARING_GUIDE_WARNING =
  t('Auto-secrets est une aide, pas une garantie. Relisez toujours l’image avant de la coller dans une IA ou une messagerie.');

export const SHARING_GUIDE_LEAK =
  t('Secret déjà partagé ? Changez d’abord la clé ou le mot de passe auprès du service concerné. Supprimer l’image ne suffit pas : elle a pu être copiée.');

/** One line of « Quel outil pour quoi faire ? »: what somebody wants, then what does it. */
export interface ToolChoice {
  readonly need: string;
  readonly note: string;
  /** Labels exactly as the editor draws them. */
  readonly tools: readonly string[];
}

export interface ToolChoiceGroup {
  readonly id: 'hide' | 'show';
  readonly title: string;
  readonly hint: string;
  readonly choices: readonly ToolChoice[];
}

/** The only mask that removes what it covers; the guide sets it apart. */
export const SAFE_MASK = t('Noir plein');

export const TOOL_GUIDE_TITLE = t('Quel outil pour quoi faire ?');

/**
 * Two groups, because the mistake that leaks something is crossing from one to
 * the other: blurring or tinting a password, and believing it hidden.
 */
export const TOOL_CHOICES: readonly ToolChoiceGroup[] = [
  {
    id: 'hide',
    title: t('Pour cacher'),
    hint: t('Une seule règle à retenir : un secret se couvre avec « Noir plein », jamais avec un flou.'),
    choices: [
      {
        need: t('Un mot de passe, une clé, un IBAN, une adresse'),
        note: t('Aplat opaque : le texte n’est plus dans l’image enregistrée. Débordez un peu de chaque côté.'),
        tools: [SAFE_MASK],
      },
      {
        need: t('Toute une partie de l’image'),
        note: t('Ce qui est coupé n’est pas dans l’image enregistrée.'),
        tools: [t('Recadrer')],
      },
      {
        need: t('Un détail sans importance, pour l’esthétique'),
        note: t('Les pixels sont mélangés, pas effacés : le texte peut parfois être retrouvé. Jamais pour un secret.'),
        tools: [t('Mosaïque'), t('Flou doux')],
      },
      {
        need: t('Des secrets à repérer vite'),
        note: t('Une aide à la relecture, qui peut en manquer. Elle masque toujours en « Noir plein ».'),
        tools: [t('Auto-secrets')],
      },
    ],
  },
  {
    id: 'show',
    title: t('Pour montrer'),
    hint: t('Ces outils ne cachent rien : le texte reste lisible dessous et autour.'),
    choices: [
      {
        need: t('Désigner un endroit précis'),
        note: t('Même « Teinté », un rectangle ou un cercle laisse lire le texte.'),
        tools: [t('Flèche'), t('Rectangle'), t('Cercle')],
      },
      {
        need: t('Faire ressortir une zone'),
        note: t('Le reste s’assombrit, mais reste lisible.'),
        tools: [t('Projecteur')],
      },
      {
        need: t('Souligner un passage de texte'),
        note: t('La couleur est transparente.'),
        tools: [t('Surligner')],
      },
      {
        need: t('Montrer un petit détail en grand'),
        note: t('Grossit ×2 ou ×3 ce qui se trouve sous le cercle.'),
        tools: [t('Loupe')],
      },
      {
        need: t('Expliquer dans l’ordre'),
        note: t('Des pastilles numérotées, avec un mot à côté si besoin.'),
        tools: [t('Étape'), t('Texte')],
      },
      {
        need: t('Donner une taille ou une couleur'),
        note: t('Une mesure en pixels, ou le code de la couleur.'),
        tools: [t('Règle'), t('Pipette')],
      },
    ],
  },
];

export const SHARING_TIPS: readonly SharingTip[] = [
  {
    id: 'auto-secrets-limits',
    tag: t('À savoir'),
    title: t('Auto-secrets peut en manquer'),
    body: t('Il lit le texte de l’image, puis cherche des formes connues : clés API, mots de passe après leur libellé, e-mails, téléphones, IBAN, cartes… Si le texte est mal lu ou si la forme est inconnue, le secret reste visible. Les petits caractères sont les plus exposés.'),
    actionLabel: t('Le bon réflexe'),
    action: t('Zoomez et relisez toute l’image, même après « Aucun secret détecté ».'),
    keywords: t('mot de passe, clé api, token, secret, donnée sensible'),
  },
  {
    id: 'solid-mask',
    tag: t('Masquage'),
    title: t('Pour un secret, gardez « Noir plein »'),
    body: t('La mosaïque et le flou sont calculés à partir des vrais pixels : un outil peut retrouver le texte, surtout sous « Flou doux ». « Noir plein » recouvre la zone d’un aplat opaque, sans rien laisser paraître.'),
    actionLabel: t('Comment faire'),
    action: t('Avec « Masquer » (B), « Noir plein » est déjà choisi : tracez la zone en débordant un peu. Pour déplacer un masque, prenez « Déplacer » (V).'),
    keywords: t('masquer, flou, pixel, caviarder, mot de passe, secret'),
  },
  {
    id: 'save-the-mask',
    tag: t('Éditeur'),
    title: t('Un masque non enregistré est perdu'),
    body: t('Un masque n’entre dans l’image qu’une fois enregistré, avec « Enregistrer & Copier » ou Ctrl+C. Si vous quittez l’éditeur ou l’application avant, Cliché vous demande quoi en faire. « Épingler » attend que l’image soit enregistrée. « OCR Texte » ne copie pas les mots placés sous vos masques, et le lot part sans la capture en cours.'),
    actionLabel: t('Vérification'),
    action: t('De retour dans le bac, regardez la miniature : les zones doivent être masquées.'),
    keywords: t('sauvegarder, échap, annotation perdue'),
  },
  {
    id: 'check-the-batch',
    tag: t('Partage IA'),
    title: t('Le lot part tel quel'),
    body: t('« Copier le lot » ne masque rien : chaque image est copiée comme elle est enregistrée. « Dupliquer » garde aussi l’original non masqué dans le bac. Sans aucune vue cochée, le lot prend les nouvelles vues de cette session, pas celles d’avant.'),
    actionLabel: t('Le bon réflexe'),
    action: t('Cochez seulement les vues relues, puis copiez avec « Copier le lot » ou son raccourci : les deux prennent les mêmes.'),
    keywords: t('sélection, envoyer, coller, fuite'),
  },
  {
    id: 'videos-show-all',
    tag: t('Vidéo'),
    title: t('Une vidéo montre tout'),
    body: t('Ni « Masquer » ni Auto-secrets n’agissent sur une vidéo ou un GIF : une notification, un onglet ou un mot de passe affiché une seconde y reste pour toujours. Sur les « Images pour IA », en revanche, vous pouvez masquer comme sur une capture.'),
    actionLabel: t('Le bon réflexe'),
    action: t('Filmez une zone plutôt que tout l’écran, coupez vos notifications, et regardez la vidéo jusqu’au bout avant de l’envoyer.'),
    keywords: t('vidéo, film, gif, mp4, enregistrement, notification'),
  },
  {
    id: 'printing',
    tag: t('Papier'),
    title: t('Imprimer peut laisser des copies'),
    body: t('« Imprimer » dans l’éditeur garde vos masques. Dans le bac, l’image s’imprime comme elle est enregistrée : sans masque enregistré, le secret sort sur le papier. Cliché n’envoie rien sur Internet, mais une imprimante partagée ou connectée peut garder l’image en mémoire, et une impression en PDF crée un nouveau fichier.'),
    actionLabel: t('Le bon réflexe'),
    action: t('Relisez l’image avant de lancer l’impression, et récupérez vite vos feuilles sur une imprimante partagée.'),
    keywords: t('imprimante, papier, pdf, ctrl + p'),
  },
  {
    id: 'share-window',
    tag: t('Envoi'),
    title: t('Partager : la dernière relecture est la vôtre'),
    body: t('Avant d’ouvrir la fenêtre de Windows, « Partager » cherche les secrets encore lisibles. Il peut en manquer, et ne relit ni un GIF ni une vidéo. Cliché n’envoie rien lui-même : l’application que vous choisissez reçoit les images enregistrées, et les envoie selon ses propres règles.'),
    actionLabel: t('Le bon réflexe'),
    action: t('Choisissez l’application et la personne sans vous presser : une image envoyée ne se rattrape pas toujours.'),
    keywords: t('whatsapp, discord, envoyer, partage, ctrl + e'),
  },
  {
    id: 'plain-files',
    tag: t('Stockage'),
    title: t('Vos captures sont de simples fichiers'),
    body: t('Chaque capture est une image PNG lisible sur votre disque, et elle reste dans le bac après un redémarrage. Au-delà de 60 vues, les plus anciennes quittent le bac mais restent dans le dossier. Si ce dossier est synchronisé (OneDrive, iCloud, Dropbox…), une copie part dans ce cloud.'),
    actionLabel: t('Attention'),
    action: t('« Tout vider » supprime toutes les captures de Cliché du dossier, sans passer par la corbeille. Vos autres images, vos GIF et vos vidéos restent en place.'),
    keywords: t('supprimer, effacer, dossier, cloud, sauvegarde'),
  },
  {
    id: 'clipboard-history',
    tag: t('Presse-papiers'),
    title: t('L’image non masquée est déjà copiée'),
    body: t('Chaque capture part dans le presse-papiers dès la prise : tant que vous n’avez pas enregistré vos masques, Ctrl+V colle l’image en clair. L’historique de Windows (Windows + V), s’il est activé, peut la garder et la synchroniser sur vos autres appareils.'),
    actionLabel: t('Où régler l’historique'),
    action: t('Paramètres de Windows → Système → Presse-papiers.'),
    keywords: t('copier, coller, win + v, clipboard'),
  },
];

/** The rows a search keeps, group by group; a group left empty disappears. */
export function matchingToolChoices(query: string): readonly ToolChoiceGroup[] {
  if (query === '') return TOOL_CHOICES;
  return TOOL_CHOICES.map((group) => ({
    ...group,
    choices: group.choices.filter((choice) =>
      [TOOL_GUIDE_TITLE, group.title, choice.need, choice.note, ...choice.tools]
        .join(' ')
        .toLowerCase()
        .includes(query),
    ),
  })).filter((group) => group.choices.length > 0);
}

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
  if (language() === 'en') return text;
  return text.replace(/« /g, '«\u00A0').replace(/ ([»:;?!])/g, '\u00A0$1');
}
