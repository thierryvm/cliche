/*
 * Cliché Studio v0.6.2 — Structured Help Center:
 * - Clean 4-tab navigation (Guide & Outils · Raccourcis · Nouveautés · Système & Confidentialité)
 * - Instant search across all features and keyboard shortcuts
 * - Equal-height 2-column feature cards with category filters
 * - Live customized shortcut reference synced with Settings + hardware display probe
 */

import { getVersion } from '@tauri-apps/api/app';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Columns2,
  Cpu,
  Film,
  FolderOpen,
  History,
  Keyboard,
  Layers,
  Monitor,
  Pencil,
  Pin,
  Printer,
  RefreshCw,
  Ruler,
  ScanText,
  ScrollText,
  Search,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Video,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import DisplaysProbe from './DisplaysProbe';
import Keys from './Keys';
import SharingGuide from './SharingGuide';
import SpreadTheWord from './studio/share/SpreadTheWord';
import ReleaseHistory from './ReleaseHistory';
import { helpSections } from './help-rows';
import type { HelpSection } from './help-rows';
import { readRegistry, waiting } from './shortcut-probe';
import type { RegistryRead } from './shortcut-hint';
import { describeShortcuts, describeShortcutStatus } from './shortcuts';
import { UI_STRINGS } from './strings';
import BrandLogo from './studio/BrandLogo';
import { getStudioPrefs, ON_WINDOWS, openProjectRepo } from './studio/api';
import type { ExtraShortcutState } from './studio/api';

import './design/components.css';
import './studio/studio.css';
import { typeset } from './sharing-guide';
import { t } from './i18n/translate';

export type HelpTab = 'guide' | 'shortcuts' | 'releases' | 'system';
type FeatureCategory = 'all' | 'capture' | 'editor' | 'workflow';

interface FeatureGuideCard {
  readonly id: string;
  readonly category: Exclude<FeatureCategory, 'all'>;
  readonly tag: string;
  readonly title: string;
  readonly body: string;
  readonly exampleLabel: string;
  readonly example: string;
  readonly Icon: LucideIcon;
}

const FEATURE_CARDS: readonly FeatureGuideCard[] = [
  {
    id: 'tray-batch',
    category: 'workflow',
    tag: t('Partage IA'),
    title: t('Bac de session & Copier le lot'),
    body: t('Toutes vos vues s’empilent dans le bac au lieu de s’écraser. Cliquez sur une miniature (ou sur « Sélectionner ») pour choisir les vues du lot, double-cliquez ou utilisez « Annoter » pour ouvrir l’éditeur. Un badge vert « Copiée » signale les vues déjà copiées.'),
    exampleLabel: t('Cas concret'),
    example: t('Prenez 4 vues d’un bug → cliquez sur celles à garder (ou laissez tout par défaut) → « Copier le lot » → un seul Ctrl+V dans votre IA ou Discord.'),
    Icon: Layers,
  },
  {
    id: 'contact-sheets',
    category: 'workflow',
    tag: t('Planches'),
    title: t('Planche verticale vs Planche grille'),
    body: t('Assemble plusieurs vues cochées en un seul PNG proprement bordé et numéroté (#1, #2, #3…), prêt à coller directement.'),
    exampleLabel: t('Usage'),
    example: t('Verticale : déroulé d’un bug étape par étape. Grille : comparatif Avant / Après côte à côte.'),
    Icon: Columns2,
  },
  {
    id: 'editor-pro',
    category: 'editor',
    tag: t('16 outils'),
    title: t('Éditeur Pro & Règle pixels (D)'),
    body: t('Flèches, rectangles, cercles, stylet, surligneur, texte ré-éditable, pastilles ① ② ③, Projecteur, Loupe ×2/×3, Pipette #HEX, Règle pixels (D) et Gomme précise (E).'),
    exampleLabel: t('Astuce Pro'),
    example: t('Chaque forme se déplace et se redimensionne à la souris ; maintenez Maj pour contraindre à 45° ou 1:1.'),
    Icon: Pencil,
  },
  {
    id: 'ocr-secrets',
    category: 'editor',
    tag: t('100 % local'),
    title: t('OCR Texte, Masquage manuel (B) & Auto-secrets'),
    body: t('Couvrez n’importe quelle zone à la souris via « Masquer » (B) : « Noir plein » pour un secret, Mosaïque ou Flou doux pour l’esthétique seulement. Extrayez le texte par OCR natif 100 % local ou lancez « Auto-secrets » pour repérer par motifs clés API, JWT, .env, e-mails, IP et IBAN. La détection par motifs n’est pas exhaustive : vérifiez toujours visuellement avant de partager.'),
    exampleLabel: t('Vérification'),
    example: t('Après « Auto-secrets », contrôlez toujours la capture à l’œil nu et couvrez ce qui reste avec « Masquer » (B), puis « Noir plein ».'),
    Icon: ScanText,
  },
  {
    id: 'scroll-capture',
    category: 'capture',
    tag: t('Longue page'),
    title: t('Page défilante (Auto & Manuelle)'),
    body: t('Assemble sans couture plusieurs vues verticales en détectant automatiquement la colonne qui défile (ignore les barres latérales fixes). En Auto, Cliché s’arrête seul en bas de la page ; si elle est trop longue (40 vues au maximum), il vous prévient que la fin manque peut-être.'),
    exampleLabel: t('Modes'),
    example: t('Auto sous Windows (placez le curseur sur la page pendant 1,5 s) · Pas à pas sur Windows, macOS et Linux.'),
    Icon: ScrollText,
  },
  {
    id: 'gif-recorder',
    category: 'capture',
    tag: t('Animation'),
    title: t('GIF animé du moniteur entier ou d’une zone'),
    body: t('« Enregistrer GIF » filme le moniteur entier, « GIF d’une zone » seulement ce que vous tracez à la souris (la dernière zone est reproposée). 8 images par seconde, 15 s au maximum, avec un compteur et un bouton « Arrêter » à côté de la zone.'),
    exampleLabel: t('Astuce'),
    example: t('Si Cliché est devant la zone, il se range dans la barre des tâches pendant le film : rouvrez-le pour arrêter avant les 15 s.'),
    Icon: Video,
  },
  {
    id: 'video-recorder',
    category: 'capture',
    tag: t('Vidéo'),
    title: t('Vidéo courte de l’écran (Windows)'),
    body: t('À l’accueil, passez de « GIF » à « Vidéo », puis filmez tout l’écran ou une zone : taille réelle, souris visible, 60 s au maximum, sans son. « Pause » arrête le film et le temps, « Reprendre » continue. Trois qualités : « Légère » (15 images par seconde, fichier plus petit), « Nette » (30) et « Fluide » (60, pour montrer un mouvement).'),
    exampleLabel: t('À savoir'),
    example: t('Rien n’est masqué dans une vidéo, même par Auto-secrets. Fermez ce qui est privé avant de filmer, et regardez-la avant de l’envoyer.'),
    Icon: Video,
  },
  {
    id: 'video-for-ai',
    category: 'capture',
    tag: t('Vidéo & IA'),
    title: t('Faire analyser une vidéo par une IA'),
    body: t('Beaucoup d’IA ne lisent pas les vidéos. « Images pour IA » parcourt la vôtre du début à la fin, garde une vue chaque fois que l’écran change, et les range sur 10 images au maximum, avec le moment où chacune apparaît. Ces images vont dans le bac et dans le presse-papiers : un seul Ctrl+V suffit.'),
    exampleLabel: t('Limites'),
    example: t('Un changement de moins d’un dixième de seconde peut manquer, et une vidéo très agitée est résumée. Relisez les images : vous pouvez les annoter et y passer Auto-secrets comme sur une capture.'),
    Icon: Film,
  },
  {
    id: 'gif-tray-folder',
    category: 'capture',
    tag: t('Animation'),
    title: t('Retrouver et ranger ses GIF'),
    body: t('Le GIF arrive tout seul dans le bac de session. Double-cliquez dessus pour l’ouvrir, ou « Copier le GIF » pour le coller ailleurs, animé. Pour les ranger à part de vos captures, remplissez « Dossier des GIF » ou « Dossier des vidéos » dans les Réglages, sous « Dossier d’enregistrement ».'),
    exampleLabel: t('Bon à savoir'),
    example: t('« Tout vider » retire les GIF et les vidéos du bac sans effacer les fichiers. La croix sur l’un d’eux, elle, efface vraiment le fichier.'),
    Icon: FolderOpen,
  },
  {
    id: 'beautify-import',
    category: 'editor',
    tag: t('Présentation'),
    title: t('Cadre & Import Presse-papiers'),
    body: t('Ouvrez le menu flottant « Cadre » dans l’éditeur pour ajouter un fond dégradé (12 thèmes), des marges, des coins arrondis et une ombre sans déplacer votre image. Importez toute image via Ctrl+V ou glisser-déposer.'),
    exampleLabel: t('Cas concret'),
    example: t('Sublimez une interface en 1 clic avant de la partager dans une PR, une doc ou sur les réseaux.'),
    Icon: Sparkles,
  },
  {
    id: 'monitors-delay',
    category: 'capture',
    tag: t('Multi-moniteurs'),
    title: t('Multi-moniteurs, Menus & Fenêtres Admin'),
    body: t('Choisissez le moniteur cible (ou Auto), figez vos menus déroulants avec le délai 3 s / 5 s, photographiez même un terminal Administrateur sans vue noire ou cliquez l’icône diaphragme en haut à droite pour photographier Cliché lui-même en 1 clic (même éditeur ouvert).'),
    exampleLabel: t('Cas concret'),
    example: t('Délai 3 s → cliquez sur le bouton → ouvrez votre menu déroulant → prise nette au bon moment.'),
    Icon: Timer,
  },
  {
    id: 'floating-pins',
    category: 'workflow',
    tag: t('Référence'),
    title: t('Épingles flottantes au premier plan'),
    body: t('Affiche n’importe quelle vue dans une fenêtre légère toujours au-dessus de votre code. Réglez son opacité via Ctrl + Molette ; fermez par double-clic ou Échap.'),
    exampleLabel: t('Cas concret'),
    example: t('Gardez une maquette Figma ou une trace d’erreur juste à côté de votre éditeur de code.'),
    Icon: Pin,
  },
  {
    id: 'print',
    category: 'workflow',
    tag: t('Papier'),
    title: t('Imprimer (Ctrl+P)'),
    body: t('« Imprimer » dans l’éditeur imprime l’image avec ses masques et annotations, même pas encore enregistrés. Dans le bac, « Imprimer » prend les mêmes vues que « Copier le lot », telles qu’elles sont enregistrées : cochez celles à garder. Une longue page défilante se répartit sur plusieurs feuilles.'),
    exampleLabel: t('Le bon réflexe'),
    example: t('La fenêtre d’impression s’ouvre toujours avant : regardez son aperçu, rien de secret ne doit y être lisible.'),
    Icon: Printer,
  },
  ...(ON_WINDOWS
    ? [
        {
          id: 'share',
          category: 'workflow',
          tag: t('Envoi'),
          title: t('Partager (Ctrl+E)'),
          body: t('« Partager », dans le bac, ouvre la fenêtre de partage de Windows avec les mêmes vues que « Copier le lot ». Vous y choisissez l’application, WhatsApp par exemple. Cliché relit d’abord les images et vous prévient si un secret semble encore lisible. Seules les applications qui se sont déclarées à Windows y figurent.'),
          exampleLabel: t('Pour Discord'),
          example: t('Discord ne s’y est pas déclaré pour le moment : « Copier le lot », puis Ctrl+V dans la conversation.'),
          Icon: Share2,
        } as const,
      ]
    : []),
  {
    id: 'systray-export',
    category: 'workflow',
    tag: t('Système'),
    title: t('Barre système, Démarrage & Export multi-formats'),
    body: t('Cliché reste discret près de l’horloge avec clic droit rapide et lancement auto optionnel. Choisissez PNG, WebP ou JPEG (qualité réglable) pour vos exports.'),
    exampleLabel: t('Personnalisation'),
    example: t('Tous ces comportements ainsi que vos raccourcis clavier se règlent dans l’onglet dédié.'),
    Icon: Ruler,
  },
];

const CATEGORY_FILTERS: readonly { readonly id: FeatureCategory; readonly label: string }[] = [
  { id: 'all', label: t('Toutes ({n})', { n: FEATURE_CARDS.length }) },
  { id: 'capture', label: t('Capture, GIF & vidéo') },
  { id: 'editor', label: t('Éditeur Pro & OCR') },
  { id: 'workflow', label: t('Partage & Système') },
];

const EDITOR_TOOL_SHORTCUTS: readonly {
  readonly toolId: string;
  readonly defaultKey: string;
  readonly label: string;
}[] = [
  { toolId: 'select', defaultKey: 'V', label: t('Sélectionner, déplacer ou redimensionner') },
  { toolId: 'arrow', defaultKey: 'A', label: t('Tracer une flèche (Maj : verrouiller à 45°)') },
  { toolId: 'line', defaultKey: 'L', label: t('Tracer une ligne droite') },
  { toolId: 'rect', defaultKey: 'R', label: t('Rectangle · Contour ou Teinté (Maj : carré)') },
  { toolId: 'ellipse', defaultKey: 'O', label: t('Entourer · Contour ou Teinté (Maj : cercle)') },
  { toolId: 'pen', defaultKey: 'P', label: t('Dessiner au stylet libre') },
  { toolId: 'highlighter', defaultKey: 'H', label: t('Surligner du texte ou du code') },
  { toolId: 'text', defaultKey: 'T', label: t('Ajouter un texte (double-clic pour éditer)') },
  { toolId: 'step', defaultKey: 'N', label: t('Poser une pastille numérotée ① ② ③') },
  { toolId: 'blur', defaultKey: 'B', label: t('Masquer une zone (secret : Noir plein)') },
  { toolId: 'spotlight', defaultKey: 'S', label: t('Projecteur (met en avant la zone clé)') },
  { toolId: 'magnifier', defaultKey: 'M', label: t('Loupe grossissante (×2 ou ×3)') },
  { toolId: 'eyedropper', defaultKey: 'I', label: t('Pipette couleur (copie #HEX + RGB)') },
  { toolId: 'ruler', defaultKey: 'D', label: t('Règle de mesure en pixels (Maj : H / V)') },
  { toolId: 'eraser', defaultKey: 'E', label: t('Gomme (effacer un élément précis)') },
  { toolId: 'crop', defaultKey: 'C', label: t('Recadrer l’image') },
];

const EDITOR_FIXED_SHORTCUTS: readonly { readonly keys: readonly string[]; readonly label: string }[] = [
  { keys: ['Ctrl', 'Molette'], label: t('Zoomer sur le curseur (25 % à 600 %)') },
  { keys: ['Espace'], label: t('Maintenir + glisser pour déplacer la vue') },
  { keys: ['Ctrl', 'V'], label: t('Importer une image du presse-papiers') },
  { keys: ['Ctrl', 'Z'], label: t('Annuler la dernière action') },
  { keys: ['Ctrl', 'Y'], label: t('Rétablir') },
  { keys: ['Ctrl', 'S'], label: t('Enregistrer et copier') },
  { keys: ['Ctrl', 'P'], label: t('Imprimer (dans le bac : les vues du lot)') },
  ...(ON_WINDOWS ? [{ keys: ['Ctrl', 'E'], label: t('Partager les vues du lot (dans le bac)') }] : []),
  { keys: ['Suppr'], label: t('Retirer l’annotation sélectionnée') },
];

interface HelpProps {
  /** The tab to open on. Read once: `App` gives each route its own `key`. */
  readonly initialTab?: HelpTab;
}

export default function Help({ initialTab = 'guide' }: HelpProps) {
  const [appVersion, setAppVersion] = useState('0.6.5');
  const [activeTab, setActiveTab] = useState<HelpTab>(initialTab);
  const [category, setCategory] = useState<FeatureCategory>('all');
  const [query, setQuery] = useState('');
  const [read, setRead] = useState<RegistryRead>({ status: 'reading' });
  const [extraShortcuts, setExtraShortcuts] = useState<readonly ExtraShortcutState[]>([]);
  const [editorShortcuts, setEditorShortcuts] = useState<Readonly<Record<string, string>>>({});
  const [managedByStore, setManagedByStore] = useState(false);

  const loadShortcuts = useCallback(() => {
    setRead({ status: 'reading' });
    const wait = waiting({
      set: (run, inMs) => window.setTimeout(run, inMs),
      clear: (handle) => window.clearTimeout(handle),
    });

    readRegistry(
      () => Promise.all([describeShortcuts(), describeShortcutStatus()]),
      wait.later,
    ).then((settled) => {
      if (wait.abandoned()) return;
      setRead(settled);
    });

    return () => wait.stop();
  }, []);

  useEffect(() => {
    let abandoned = false;

    getVersion().then(
      (ver) => {
        if (!abandoned) setAppVersion(ver);
      },
      () => {
        /* Plain browser tab fallback */
      },
    );

    const stopRegistry = loadShortcuts();

    getStudioPrefs().then(
      (prefs) => {
        if (!abandoned) {
          setExtraShortcuts(prefs.extraShortcuts);
          setManagedByStore(prefs.managedByStore);
          if (prefs.editorShortcuts) setEditorShortcuts(prefs.editorShortcuts);
        }
      },
      () => {
        /* Plain browser tab fallback */
      },
    );

    return () => {
      abandoned = true;
      stopRegistry();
    };
  }, [loadShortcuts]);

  const sections: readonly HelpSection[] =
    read.status === 'read' ? helpSections(read.entries, read.registration) : [];

  const goToSettings = () => {
    window.location.hash = '#/reglages';
  };

  const normalizedQuery = query.trim().toLowerCase();

  const filteredCards = useMemo(() => {
    return FEATURE_CARDS.filter((card) => {
      if (category !== 'all' && card.category !== category) return false;
      if (!normalizedQuery) return true;
      const haystack = `${card.title} ${card.tag} ${card.body} ${card.example}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [category, normalizedQuery]);

  const filteredToolShortcuts = useMemo(() => {
    if (!normalizedQuery) return EDITOR_TOOL_SHORTCUTS;
    return EDITOR_TOOL_SHORTCUTS.filter((item) => {
      const k = (editorShortcuts[item.toolId] ?? item.defaultKey).toLowerCase();
      return item.label.toLowerCase().includes(normalizedQuery) || k.includes(normalizedQuery);
    });
  }, [editorShortcuts, normalizedQuery]);

  const filteredFixedShortcuts = useMemo(() => {
    if (!normalizedQuery) return EDITOR_FIXED_SHORTCUTS;
    return EDITOR_FIXED_SHORTCUTS.filter((item) => {
      const joined = item.keys.join(' ').toLowerCase();
      return item.label.toLowerCase().includes(normalizedQuery) || joined.includes(normalizedQuery);
    });
  }, [normalizedQuery]);

  const isSearching = normalizedQuery.length > 0;

  return (
    <div className="s-page">
      {/* HERO */}
      <header className="s-page__hero">
        <div className="s-page__hero-left">
          <BrandLogo size={42} />
          <div>
            <h1 className="c-screen__name">{t("Centre d'aide Cliché Studio")}</h1>
            <p className="s-page__lede">
              {t('Guide rapide, catalogue complet des outils, raccourcis clavier en direct et diagnostic matériel — 100 % local, sans compte ni télémétrie.')}
            </p>
          </div>
        </div>
        <span className="s-badge">
          <span className="s-badge__dot" aria-hidden="true" />
          v{appVersion} · {t('100 % local')}
        </span>
      </header>

      {/* UNIFIED NAVIGATION TABS + LIVE SEARCH */}
      <div className="s-help-toolbar">
        <div className="s-help-tabs" role="tablist" aria-label={t("Sections du centre d'aide")}>
          <button
            type="button"
            role="tab"
            className="s-help-tab"
            aria-selected={activeTab === 'guide'}
            onClick={() => setActiveTab('guide')}
          >
            <BookOpen size={15} strokeWidth={2} aria-hidden="true" />
            <span>{t('Guide & Outils')}</span>
          </button>
          <button
            type="button"
            role="tab"
            className="s-help-tab"
            aria-selected={activeTab === 'shortcuts'}
            onClick={() => setActiveTab('shortcuts')}
          >
            <Keyboard size={15} strokeWidth={2} aria-hidden="true" />
            <span>{t('Raccourcis')}</span>
          </button>
          <button
            type="button"
            role="tab"
            className="s-help-tab"
            aria-selected={activeTab === 'releases'}
            // Coming from the dialog shown after an update, whose button is
            // gone: without this the arrow keys would scroll nothing.
            autoFocus={initialTab === 'releases'}
            onClick={() => setActiveTab('releases')}
          >
            <History size={15} strokeWidth={2} aria-hidden="true" />
            <span>{UI_STRINGS.releaseHistoryTab}</span>
          </button>
          <button
            type="button"
            role="tab"
            className="s-help-tab"
            aria-selected={activeTab === 'system'}
            onClick={() => setActiveTab('system')}
          >
            <Cpu size={15} strokeWidth={2} aria-hidden="true" />
            <span>{t('Système & Confidentialité')}</span>
          </button>
        </div>

        <div className="s-help-search">
          <Search size={14} strokeWidth={2} className="s-help-search__icon" aria-hidden="true" />
          <input
            type="search"
            className="s-help-search__input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('Rechercher un outil ou un raccourci (ex. OCR, vidéo, flou)…')}
            aria-label={t("Rechercher dans l'aide")}
          />
          {query.length > 0 && (
            <button
              type="button"
              className="s-help-search__clear"
              aria-label={t('Effacer la recherche')}
              onClick={() => setQuery('')}
            >
              <X size={13} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: GUIDE & FEATURES (or shown during global search) */}
      {(activeTab === 'guide' || isSearching) && (
        <>
          {!isSearching && (
            <section className="s-panel" aria-label={t('Démarrage rapide')}>
              <div className="s-panel__title-row">
                <Sparkles size={18} strokeWidth={2} aria-hidden="true" />
                <h2 className="s-heading">{t('Bien démarrer en 3 étapes')}</h2>
              </div>

              <div className="s-steps-grid">
                <article className="s-step-card">
                  <span className="s-step-card__num">1</span>
                  <h3 className="s-step-card__title">{t('Prenez une ou plusieurs vues')}</h3>
                  <p className="s-step-card__desc">
                    {t("Zone, moniteur complet, fenêtre (même Administrateur), page défilante, GIF animé ou vidéo : chaque image s'empile proprement dans le Bac de session.")}
                  </p>
                </article>

                <article className="s-step-card">
                  <span className="s-step-card__num">2</span>
                  <h3 className="s-step-card__title">{t('Annotez, mesurez ou masquez')}</h3>
                  <p className="s-step-card__desc">
                    {t("Double-cliquez une miniature (ou « Annoter ») pour ouvrir les 16 outils Pro, lancer l'OCR local ou repérer vos secrets avec Auto-secrets, à relire avant de partager.")}
                  </p>
                </article>

                <article className="s-step-card">
                  <span className="s-step-card__num">3</span>
                  <h3 className="s-step-card__title">{t('Collez tout en une seule fois')}</h3>
                  <p className="s-step-card__desc">
                    {t('Cliquez « Copier le lot » puis faites un seul Ctrl+V dans votre IA, GitHub, Slack ou Discord : toutes vos images partent ensemble.')}
                  </p>
                </article>
              </div>
            </section>
          )}

          <section className="s-panel" aria-label={t('Catalogue des fonctionnalités')}>
            <div className="s-panel__header">
              <div className="s-panel__title-row">
                <Layers size={18} strokeWidth={2} aria-hidden="true" />
                <h2 className="s-heading">{t('À quoi sert chaque fonctionnalité ?')}</h2>
              </div>
              {!isSearching && (
                <div className="s-help-cats" role="group" aria-label={t('Filtrer par catégorie')}>
                  {CATEGORY_FILTERS.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className="s-btn-compact"
                      aria-pressed={category === cat.id}
                      onClick={() => setCategory(cat.id)}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {filteredCards.length === 0 ? (
              <p className="c-hint">{t('Aucune fiche trouvée pour « {query} ».', { query })}</p>
            ) : (
              <div className="s-guide-grid">
                {filteredCards.map((card) => {
                  const IconComp = card.Icon;
                  return (
                    <article key={card.id} className="s-guide-card">
                      <div className="s-guide-card__head">
                        <div className="s-guide-card__head-left">
                          <IconComp size={17} strokeWidth={2} aria-hidden="true" />
                          <h3 className="s-guide-card__title">{card.title}</h3>
                        </div>
                        <span className="s-guide-card__tag">{card.tag}</span>
                      </div>
                      <p className="s-guide-card__body">{typeset(card.body)}</p>
                      <p className="s-guide-card__example">
                        <strong>{t('{label} :', { label: card.exampleLabel })}</strong> {typeset(card.example)}
                      </p>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {activeTab === 'guide' && !isSearching && <SpreadTheWord />}

      {/* SHARING SAFELY: first in the third tab, and reachable by search from any tab */}
      {(activeTab === 'system' || isSearching) && <SharingGuide query={normalizedQuery} />}

      {/* TAB 2: SHORTCUTS (or shown during global search) */}
      {(activeTab === 'shortcuts' || isSearching) && (
        <section className="s-panel" aria-label={t('Raccourcis clavier')}>
          <div className="s-panel__header">
            <div className="s-panel__title-row">
              <Keyboard size={18} strokeWidth={2} aria-hidden="true" />
              <h2 className="s-heading">{t('Raccourcis clavier')}</h2>
            </div>
            <button type="button" className="s-btn-compact" onClick={goToSettings}>
              <SlidersHorizontal size={14} strokeWidth={2} aria-hidden="true" />
              <span>
                {UI_STRINGS.shortcutChange} · {UI_STRINGS.settingsTitle}
              </span>
            </button>
          </div>

          {!isSearching && (
            <>
              <h3 className="s-step-card__title">{t('Raccourcis globaux (actifs partout)')}</h3>

              {read.status === 'reading' && (
                <p className="c-hint" aria-busy="true">
                  <span>{UI_STRINGS.shortcutLoading}</span>
                </p>
              )}

              {read.status === 'unreadable' && (
                <div className="c-note c-note--danger s-note-with-action" role="alert">
                  <div className="s-note-with-action__text">
                    <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
                    <span>
                      <strong>{UI_STRINGS.failure}</strong> —{' '}
                      {read.reason
                        ? `${UI_STRINGS.shortcutRegistryUnreadableWithReason} ${read.reason}`
                        : UI_STRINGS.shortcutRegistryUnreadable}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="s-btn-compact"
                    onClick={() => {
                      loadShortcuts();
                    }}
                  >
                    <RefreshCw size={14} strokeWidth={2} aria-hidden="true" />
                    <span>{UI_STRINGS.shortcutRetry}</span>
                  </button>
                </div>
              )}

              {sections.map((section) => (
                <div key={section.category} className="s-shortcut-grid">
                  {section.lines.map((line) => (
                    <Fragment key={line.id}>
                      <div className="s-shortcut-chip-row">
                        <span className="s-shortcut-chip-label">{line.description}</span>
                        <span className="s-shortcut-chip-keys">
                          <Keys keys={line.keys} />
                        </span>
                      </div>
                      {line.refused && (
                        <div className="c-note c-note--danger" role="alert">
                          <AlertTriangle size={15} strokeWidth={2} aria-hidden="true" />
                          <span>
                            {UI_STRINGS.helpShortcutRefused} {UI_STRINGS.helpChangeInSettings}{' '}
                            <button type="button" className="s-inline-link" onClick={goToSettings}>
                              {UI_STRINGS.settingsTitle}
                            </button>
                            .
                          </span>
                        </div>
                      )}
                    </Fragment>
                  ))}
                  {extraShortcuts.map((extra) => (
                    <Fragment key={extra.id}>
                      <div className="s-shortcut-chip-row">
                        <span className="s-shortcut-chip-label">{extra.label}</span>
                        <span className="s-shortcut-chip-keys">
                          <Keys keys={extra.keys} />
                        </span>
                      </div>
                      {extra.error && (
                        <div className="c-note c-note--danger" role="alert">
                          <AlertTriangle size={15} strokeWidth={2} aria-hidden="true" />
                          <span>
                            {extra.error} {UI_STRINGS.helpChangeInSettings}{' '}
                            <button type="button" className="s-inline-link" onClick={goToSettings}>
                              {UI_STRINGS.settingsTitle}
                            </button>
                            .
                          </span>
                        </div>
                      )}
                    </Fragment>
                  ))}
                </div>
              ))}
            </>
          )}

          <h3 className="s-step-card__title">
            {t("Dans l'éditeur d'annotations (les 16 outils sont modifiables dans Réglages)")}
          </h3>
          {filteredToolShortcuts.length === 0 && filteredFixedShortcuts.length === 0 ? (
            <p className="c-hint">{t('Aucun raccourci trouvé pour « {query} ».', { query })}</p>
          ) : (
            <div className="s-shortcut-grid">
              {filteredToolShortcuts.map((item) => (
                <div key={item.toolId} className="s-shortcut-chip-row">
                  <span className="s-shortcut-chip-label">{item.label}</span>
                  <span className="s-shortcut-chip-keys">
                    <Keys keys={[editorShortcuts[item.toolId] ?? item.defaultKey]} />
                  </span>
                </div>
              ))}
              {filteredFixedShortcuts.map((item) => (
                <div key={item.label} className="s-shortcut-chip-row">
                  <span className="s-shortcut-chip-label">{item.label}</span>
                  <span className="s-shortcut-chip-keys">
                    <Keys keys={item.keys} />
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: RELEASE HISTORY */}
      {activeTab === 'releases' && !isSearching && <ReleaseHistory installed={appVersion} />}

      {/* TAB 4: HARDWARE & PRIVACY */}
      {activeTab === 'system' && !isSearching && (
        <>
          <section className="s-panel" aria-label={t('Diagnostic matériel')}>
            <div className="s-panel__title-row">
              <Monitor size={18} strokeWidth={2} aria-hidden="true" />
              <h2 className="s-heading">{t('Diagnostic matériel des moniteurs')}</h2>
            </div>
            <DisplaysProbe />
          </section>

          <section className="s-panel" aria-label={t('Confidentialité et licence')}>
            <div className="s-panel__title-row">
              <ShieldCheck size={18} strokeWidth={2} aria-hidden="true" />
              <h2 className="s-heading">{t('Confidentialité (RGPD), AI Act & Licence')}</h2>
            </div>
            <div className="s-guide-grid">
              <article className="s-guide-card">
                <div className="s-guide-card__head">
                  <div className="s-guide-card__head-left">
                    <ShieldCheck size={17} strokeWidth={2} aria-hidden="true" />
                    <h3 className="s-guide-card__title">{t('100 % local · Zéro télémétrie')}</h3>
                  </div>
                  <span className="s-guide-card__tag">{t('RGPD')}</span>
                </div>
                <p className="s-guide-card__body">
                  {t('Cliché n’envoie aucune image, aucun texte OCR et aucune donnée personnelle. Une capture ne part que si vous la collez, l’imprimez ou la partagez vous-même.')}{' '}
                  {managedByStore
                    ? t('L’application ne se connecte pas à Internet : le Microsoft Store s’occupe des mises à jour.')
                    : t('Le seul flux HTTPS optionnel vérifie les nouvelles versions sur GitHub Releases (désactivable en 1 clic dans Réglages).')}
                </p>
                <p className="s-guide-card__example">
                  <strong>{t('Authenticité :')}</strong>{' '}
                  {managedByStore
                    ? t('Microsoft signe l’application et chacune de ses mises à jour.')
                    : t('chaque mise à jour est vérifiée en Rust par signature cryptographique Ed25519 (minisign) contre la clé publique embarquée avant installation (refus strict en cas d’anomalie).')}
                </p>
              </article>

              <article className="s-guide-card">
                <div className="s-guide-card__head">
                  <div className="s-guide-card__head-left">
                    <Cpu size={17} strokeWidth={2} aria-hidden="true" />
                    <h3 className="s-guide-card__title">{t('Hors AI Act & Licence libre GPL-3.0')}</h3>
                  </div>
                  <span className="s-guide-card__tag">v{appVersion}</span>
                </div>
                <p className="s-guide-card__body">
                  {t("Cliché Studio n'embarque aucun modèle d'IA ni profilage (hors périmètre AI Act européen). Logiciel libre distribué sous GNU GPL v3 (GPL-3.0-only · © 2026")}{' '}
                  <button
                    type="button"
                    className="s-inline-link"
                    title={t('Ouvrir https://github.com/thierryvm/cliche')}
                    onClick={() => {
                      void openProjectRepo().catch(() => {
                        window.open('https://github.com/thierryvm/cliche', '_blank', 'noopener');
                      });
                    }}
                  >
                    thierryvm
                  </button>
                  ).
                </p>
                <p className="s-guide-card__example">
                  <strong>{t('Détails :')}</strong> {t('consultez PRIVACY.md et LICENSE sur le dépôt officiel GitHub.')}
                </p>
              </article>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
