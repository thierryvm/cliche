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
  FolderOpen,
  History,
  Keyboard,
  Layers,
  Monitor,
  Pencil,
  Pin,
  RefreshCw,
  Ruler,
  ScanText,
  ScrollText,
  Search,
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
import ReleaseHistory from './ReleaseHistory';
import { helpSections } from './help-rows';
import type { HelpSection } from './help-rows';
import { readRegistry, waiting } from './shortcut-probe';
import type { RegistryRead } from './shortcut-hint';
import { describeShortcuts, describeShortcutStatus } from './shortcuts';
import { UI_STRINGS } from './strings';
import BrandLogo from './studio/BrandLogo';
import { getStudioPrefs, openProjectRepo } from './studio/api';
import type { ExtraShortcutState } from './studio/api';

import './design/components.css';
import './studio/studio.css';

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
    tag: 'Partage IA',
    title: 'Bac de session & Copier le lot',
    body: 'Toutes vos vues s’empilent dans le bac au lieu de s’écraser. Cliquez sur une miniature (ou sur « Sélectionner ») pour choisir les vues du lot, double-cliquez ou utilisez « Annoter » pour ouvrir l’éditeur. Un badge vert « Copiée » signale les vues déjà copiées.',
    exampleLabel: 'Cas concret',
    example: 'Prenez 4 vues d’un bug → cliquez sur celles à garder (ou laissez tout par défaut) → « Copier le lot » → un seul Ctrl+V dans votre IA ou Discord.',
    Icon: Layers,
  },
  {
    id: 'contact-sheets',
    category: 'workflow',
    tag: 'Planches',
    title: 'Planche verticale vs Planche grille',
    body: 'Assemble plusieurs vues cochées en un seul PNG proprement bordé et numéroté (#1, #2, #3…), prêt à coller directement.',
    exampleLabel: 'Usage',
    example: 'Verticale : déroulé d’un bug étape par étape. Grille : comparatif Avant / Après côte à côte.',
    Icon: Columns2,
  },
  {
    id: 'editor-pro',
    category: 'editor',
    tag: '16 outils',
    title: 'Éditeur Pro & Règle pixels (D)',
    body: 'Flèches, rectangles, cercles, stylet, surligneur, texte ré-éditable, pastilles ① ② ③, Projecteur, Loupe ×2/×3, Pipette #HEX, Règle pixels (D) et Gomme précise (E).',
    exampleLabel: 'Astuce Pro',
    example: 'Chaque forme se déplace et se redimensionne à la souris ; maintenez Maj pour contraindre à 45° ou 1:1.',
    Icon: Pencil,
  },
  {
    id: 'ocr-secrets',
    category: 'editor',
    tag: '100 % local',
    title: 'OCR Texte, Masquage manuel (B) & Auto-secrets',
    body: 'Couvrez n’importe quelle zone à la souris via « Masquer » (B) : « Noir plein » pour un secret, Mosaïque ou Flou doux pour l’esthétique seulement. Extrayez le texte par OCR natif 100 % local ou lancez « Auto-secrets » pour repérer par motifs clés API, JWT, .env, e-mails, IP et IBAN. La détection par motifs n’est pas exhaustive : vérifiez toujours visuellement avant de partager.',
    exampleLabel: 'Vérification',
    example: 'Après « Auto-secrets », contrôlez toujours la capture à l’œil nu et couvrez ce qui reste avec « Masquer » (B), puis « Noir plein ».',
    Icon: ScanText,
  },
  {
    id: 'scroll-capture',
    category: 'capture',
    tag: 'Longue page',
    title: 'Page défilante (Auto & Manuelle)',
    body: 'Assemble sans couture plusieurs vues verticales en détectant automatiquement la colonne qui défile (ignore les barres latérales fixes). En Auto, Cliché s’arrête seul en bas de la page ; si elle est trop longue (40 vues au maximum), il vous prévient que la fin manque peut-être.',
    exampleLabel: 'Modes',
    example: 'Auto sous Windows (placez le curseur sur la page pendant 1,5 s) · Pas à pas sur Windows, macOS et Linux.',
    Icon: ScrollText,
  },
  {
    id: 'gif-recorder',
    category: 'capture',
    tag: 'Animation',
    title: 'GIF animé du moniteur entier ou d’une zone',
    body: '« Enregistrer GIF » filme le moniteur entier, « GIF d’une zone » seulement ce que vous tracez à la souris (la dernière zone est reproposée). 8 images par seconde, 15 s au maximum, avec un compteur et un bouton « Arrêter » à côté de la zone.',
    exampleLabel: 'Astuce',
    example: 'Si Cliché est devant la zone, il se range dans la barre des tâches pendant le film : rouvrez-le pour arrêter avant les 15 s.',
    Icon: Video,
  },
  {
    id: 'gif-tray-folder',
    category: 'capture',
    tag: 'Animation',
    title: 'Retrouver et ranger ses GIF',
    body: `Le GIF arrive tout seul dans le bac de session. Double-cliquez dessus pour l’ouvrir, ou « Copier le GIF » pour le coller ailleurs, animé. Pour les ranger à part de vos captures, remplissez « Dossier des GIF » dans les ${UI_STRINGS.settingsTitle}, sous « Dossier d’enregistrement ».`,
    exampleLabel: 'Bon à savoir',
    example: '« Tout vider » retire les GIF du bac sans effacer les fichiers. La croix sur un GIF, elle, efface vraiment le fichier.',
    Icon: FolderOpen,
  },
  {
    id: 'beautify-import',
    category: 'editor',
    tag: 'Présentation',
    title: 'Cadre & Import Presse-papiers',
    body: 'Ouvrez le menu flottant « Cadre » dans l’éditeur pour ajouter un fond dégradé (12 thèmes), des marges, des coins arrondis et une ombre sans déplacer votre image. Importez toute image via Ctrl+V ou glisser-déposer.',
    exampleLabel: 'Cas concret',
    example: 'Sublimez une interface en 1 clic avant de la partager dans une PR, une doc ou sur les réseaux.',
    Icon: Sparkles,
  },
  {
    id: 'monitors-delay',
    category: 'capture',
    tag: 'Multi-moniteurs',
    title: 'Multi-moniteurs, Menus & Fenêtres Admin',
    body: 'Choisissez le moniteur cible (ou Auto), figez vos menus déroulants avec le délai 3 s / 5 s, photographiez même un terminal Administrateur sans vue noire ou cliquez l’icône diaphragme en haut à droite pour photographier Cliché lui-même en 1 clic (même éditeur ouvert).',
    exampleLabel: 'Cas concret',
    example: 'Délai 3 s → cliquez sur le bouton → ouvrez votre menu déroulant → prise nette au bon moment.',
    Icon: Timer,
  },
  {
    id: 'floating-pins',
    category: 'workflow',
    tag: 'Référence',
    title: 'Épingles flottantes au premier plan',
    body: 'Affiche n’importe quelle vue dans une fenêtre légère toujours au-dessus de votre code. Réglez son opacité via Ctrl + Molette ; fermez par double-clic ou Échap.',
    exampleLabel: 'Cas concret',
    example: 'Gardez une maquette Figma ou une trace d’erreur juste à côté de votre éditeur de code.',
    Icon: Pin,
  },
  {
    id: 'systray-export',
    category: 'workflow',
    tag: 'Système',
    title: 'Barre système, Démarrage & Export multi-formats',
    body: 'Cliché reste discret près de l’horloge avec clic droit rapide et lancement auto optionnel. Choisissez PNG, WebP ou JPEG (qualité réglable) pour vos exports.',
    exampleLabel: 'Personnalisation',
    example: 'Tous ces comportements ainsi que vos 19 raccourcis clavier se règlent dans l’onglet dédié.',
    Icon: Ruler,
  },
];

const CATEGORY_FILTERS: readonly { readonly id: FeatureCategory; readonly label: string }[] = [
  { id: 'all', label: 'Toutes (10)' },
  { id: 'capture', label: `${UI_STRINGS.helpCategoryCapture} & GIF` },
  { id: 'editor', label: 'Éditeur Pro & OCR' },
  { id: 'workflow', label: 'Partage & Système' },
];

const EDITOR_TOOL_SHORTCUTS: readonly {
  readonly toolId: string;
  readonly defaultKey: string;
  readonly label: string;
}[] = [
  { toolId: 'select', defaultKey: 'V', label: 'Sélectionner, déplacer ou redimensionner' },
  { toolId: 'arrow', defaultKey: 'A', label: 'Tracer une flèche (Maj : verrouiller à 45°)' },
  { toolId: 'line', defaultKey: 'L', label: 'Tracer une ligne droite' },
  { toolId: 'rect', defaultKey: 'R', label: 'Rectangle · Contour ou Teinté (Maj : carré)' },
  { toolId: 'ellipse', defaultKey: 'O', label: 'Entourer · Contour ou Teinté (Maj : cercle)' },
  { toolId: 'pen', defaultKey: 'P', label: 'Dessiner au stylet libre' },
  { toolId: 'highlighter', defaultKey: 'H', label: 'Surligner du texte ou du code' },
  { toolId: 'text', defaultKey: 'T', label: 'Ajouter un texte (double-clic pour éditer)' },
  { toolId: 'step', defaultKey: 'N', label: 'Poser une pastille numérotée ① ② ③' },
  { toolId: 'blur', defaultKey: 'B', label: 'Masquer une zone (secret : Noir plein)' },
  { toolId: 'spotlight', defaultKey: 'S', label: 'Projecteur (met en avant la zone clé)' },
  { toolId: 'magnifier', defaultKey: 'M', label: 'Loupe grossissante (×2 ou ×3)' },
  { toolId: 'eyedropper', defaultKey: 'I', label: 'Pipette couleur (copie #HEX + RGB)' },
  { toolId: 'ruler', defaultKey: 'D', label: 'Règle de mesure en pixels (Maj : H / V)' },
  { toolId: 'eraser', defaultKey: 'E', label: 'Gomme (effacer un élément précis)' },
  { toolId: 'crop', defaultKey: 'C', label: 'Recadrer l’image' },
];

const EDITOR_FIXED_SHORTCUTS: readonly { readonly keys: readonly string[]; readonly label: string }[] = [
  { keys: ['Ctrl', 'Molette'], label: 'Zoomer sur le curseur (25 % à 600 %)' },
  { keys: ['Espace'], label: 'Maintenir + glisser pour déplacer la vue' },
  { keys: ['Ctrl', 'V'], label: 'Importer une image du presse-papiers' },
  { keys: ['Ctrl', 'Z'], label: 'Annuler la dernière action' },
  { keys: ['Ctrl', 'Y'], label: 'Rétablir' },
  { keys: ['Ctrl', 'S'], label: 'Enregistrer et copier' },
  { keys: ['Suppr'], label: 'Retirer l’annotation sélectionnée' },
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
            <h1 className="c-screen__name">Centre d&apos;aide Cliché Studio</h1>
            <p className="s-page__lede">
              Guide rapide, catalogue complet des outils, raccourcis clavier en direct et
              diagnostic matériel — 100 % local, sans compte ni télémétrie.
            </p>
          </div>
        </div>
        <span className="s-badge">
          <span className="s-badge__dot" aria-hidden="true" />
          v{appVersion} · 100 % local
        </span>
      </header>

      {/* UNIFIED NAVIGATION TABS + LIVE SEARCH */}
      <div className="s-help-toolbar">
        <div className="s-help-tabs" role="tablist" aria-label="Sections du centre d'aide">
          <button
            type="button"
            role="tab"
            className="s-help-tab"
            aria-selected={activeTab === 'guide'}
            onClick={() => setActiveTab('guide')}
          >
            <BookOpen size={15} strokeWidth={2} aria-hidden="true" />
            <span>Guide &amp; Outils</span>
          </button>
          <button
            type="button"
            role="tab"
            className="s-help-tab"
            aria-selected={activeTab === 'shortcuts'}
            onClick={() => setActiveTab('shortcuts')}
          >
            <Keyboard size={15} strokeWidth={2} aria-hidden="true" />
            <span>Raccourcis</span>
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
            <span>Système &amp; Confidentialité</span>
          </button>
        </div>

        <div className="s-help-search">
          <Search size={14} strokeWidth={2} className="s-help-search__icon" aria-hidden="true" />
          <input
            type="search"
            className="s-help-search__input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un outil ou un raccourci (ex. OCR, GIF, flou)…"
            aria-label="Rechercher dans l'aide"
          />
          {query.length > 0 && (
            <button
              type="button"
              className="s-help-search__clear"
              aria-label="Effacer la recherche"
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
            <section className="s-panel" aria-label="Démarrage rapide">
              <div className="s-panel__title-row">
                <Sparkles size={18} strokeWidth={2} aria-hidden="true" />
                <h2 className="s-heading">Bien démarrer en 3 étapes</h2>
              </div>

              <div className="s-steps-grid">
                <article className="s-step-card">
                  <span className="s-step-card__num">1</span>
                  <h3 className="s-step-card__title">Prenez une ou plusieurs vues</h3>
                  <p className="s-step-card__desc">
                    Zone, moniteur complet, fenêtre (même Administrateur), page défilante ou GIF
                    animé : chaque image s&apos;empile proprement dans le Bac de session.
                  </p>
                </article>

                <article className="s-step-card">
                  <span className="s-step-card__num">2</span>
                  <h3 className="s-step-card__title">Annotez, mesurez ou masquez</h3>
                  <p className="s-step-card__desc">
                    Double-cliquez une miniature (ou « Annoter ») pour ouvrir les 16 outils Pro,
                    lancer l&apos;OCR local ou repérer vos secrets avec Auto-secrets, à relire
                    avant de partager.
                  </p>
                </article>

                <article className="s-step-card">
                  <span className="s-step-card__num">3</span>
                  <h3 className="s-step-card__title">Collez tout en une seule fois</h3>
                  <p className="s-step-card__desc">
                    Cliquez « Copier le lot » puis faites un seul Ctrl+V dans votre IA, GitHub,
                    Slack ou Discord : toutes vos images partent ensemble.
                  </p>
                </article>
              </div>
            </section>
          )}

          <section className="s-panel" aria-label="Catalogue des fonctionnalités">
            <div className="s-panel__header">
              <div className="s-panel__title-row">
                <Layers size={18} strokeWidth={2} aria-hidden="true" />
                <h2 className="s-heading">À quoi sert chaque fonctionnalité ?</h2>
              </div>
              {!isSearching && (
                <div className="s-help-cats" role="group" aria-label="Filtrer par catégorie">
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
              <p className="c-hint">Aucune fiche trouvée pour « {query} ».</p>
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
                      <p className="s-guide-card__body">{card.body}</p>
                      <p className="s-guide-card__example">
                        <strong>{card.exampleLabel} :</strong> {card.example}
                      </p>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* SHARING SAFELY: first in the third tab, and reachable by search from any tab */}
      {(activeTab === 'system' || isSearching) && <SharingGuide query={normalizedQuery} />}

      {/* TAB 2: SHORTCUTS (or shown during global search) */}
      {(activeTab === 'shortcuts' || isSearching) && (
        <section className="s-panel" aria-label="Raccourcis clavier">
          <div className="s-panel__header">
            <div className="s-panel__title-row">
              <Keyboard size={18} strokeWidth={2} aria-hidden="true" />
              <h2 className="s-heading">Raccourcis clavier</h2>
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
              <h3 className="s-step-card__title">Raccourcis globaux (actifs partout)</h3>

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
            Dans l&apos;éditeur d&apos;annotations (les 16 outils sont modifiables dans{' '}
            {UI_STRINGS.settingsTitle})
          </h3>
          {filteredToolShortcuts.length === 0 && filteredFixedShortcuts.length === 0 ? (
            <p className="c-hint">Aucun raccourci trouvé pour « {query} ».</p>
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
          <section className="s-panel" aria-label="Diagnostic matériel">
            <div className="s-panel__title-row">
              <Monitor size={18} strokeWidth={2} aria-hidden="true" />
              <h2 className="s-heading">Diagnostic matériel des moniteurs</h2>
            </div>
            <DisplaysProbe />
          </section>

          <section className="s-panel" aria-label="Confidentialité et licence">
            <div className="s-panel__title-row">
              <ShieldCheck size={18} strokeWidth={2} aria-hidden="true" />
              <h2 className="s-heading">Confidentialité (RGPD), AI Act &amp; Licence</h2>
            </div>
            <div className="s-guide-grid">
              <article className="s-guide-card">
                <div className="s-guide-card__head">
                  <div className="s-guide-card__head-left">
                    <ShieldCheck size={17} strokeWidth={2} aria-hidden="true" />
                    <h3 className="s-guide-card__title">100 % local · Zéro télémétrie</h3>
                  </div>
                  <span className="s-guide-card__tag">RGPD</span>
                </div>
                <p className="s-guide-card__body">
                  Aucune image, aucun texte OCR et aucune donnée personnelle ne quittent votre
                  machine.{' '}
                  {managedByStore
                    ? 'L’application ne se connecte pas à Internet : le Microsoft Store s’occupe des mises à jour.'
                    : `Le seul flux HTTPS optionnel vérifie les nouvelles versions sur GitHub Releases (désactivable en 1 clic dans ${UI_STRINGS.settingsTitle}).`}
                </p>
                <p className="s-guide-card__example">
                  <strong>Authenticité :</strong>{' '}
                  {managedByStore
                    ? 'Microsoft signe l’application et chacune de ses mises à jour.'
                    : 'chaque mise à jour est vérifiée en Rust par signature cryptographique Ed25519 (minisign) contre la clé publique embarquée avant installation (refus strict en cas d’anomalie).'}
                </p>
              </article>

              <article className="s-guide-card">
                <div className="s-guide-card__head">
                  <div className="s-guide-card__head-left">
                    <Cpu size={17} strokeWidth={2} aria-hidden="true" />
                    <h3 className="s-guide-card__title">Hors AI Act &amp; Licence libre GPL-3.0</h3>
                  </div>
                  <span className="s-guide-card__tag">v{appVersion}</span>
                </div>
                <p className="s-guide-card__body">
                  Cliché Studio n&apos;embarque aucun modèle d&apos;IA ni profilage (hors périmètre
                  AI Act européen). Logiciel libre distribué sous GNU GPL v3 (GPL-3.0-only · © 2026{' '}
                  <button
                    type="button"
                    className="s-inline-link"
                    title="Ouvrir https://github.com/thierryvm/cliche"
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
                  <strong>Détails :</strong> consultez PRIVACY.md et LICENSE sur le dépôt officiel
                  GitHub.
                </p>
              </article>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
