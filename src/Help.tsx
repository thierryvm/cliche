/*
 * Cliché Studio v0.3 — Complete didactic user guide, shortcut reference
 * (derived from the Rust registry + Studio shortcuts + Editor shortcuts), and
 * connected monitors diagnostic card.
 */

import { getVersion } from '@tauri-apps/api/app';
import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Columns2,
  Keyboard,
  Layers,
  Monitor,
  Pencil,
  Pin,
  RefreshCw,
  Ruler,
  ScanText,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Video,
} from 'lucide-react';

import DisplaysProbe from './DisplaysProbe';
import Keys from './Keys';
import { helpSections } from './help-rows';
import type { HelpSection } from './help-rows';
import { readRegistry, waiting } from './shortcut-probe';
import type { RegistryRead } from './shortcut-hint';
import { describeShortcuts, describeShortcutStatus } from './shortcuts';
import { UI_STRINGS } from './strings';
import BrandLogo from './studio/BrandLogo';
import { getStudioPrefs } from './studio/api';
import type { ExtraShortcutState } from './studio/api';

import './design/components.css';
import './studio/studio.css';

const EDITOR_TOOL_SHORTCUTS: readonly {
  readonly toolId: string;
  readonly defaultKey: string;
  readonly label: string;
}[] = [
  { toolId: 'select', defaultKey: 'V', label: 'Sélectionner, déplacer ou redimensionner' },
  { toolId: 'arrow', defaultKey: 'A', label: 'Tracer une flèche (Maj : verrouiller à 45°)' },
  { toolId: 'line', defaultKey: 'L', label: 'Tracer une ligne droite' },
  { toolId: 'rect', defaultKey: 'R', label: 'Encadrer · Contour ou Teinté (Maj : carré)' },
  { toolId: 'ellipse', defaultKey: 'O', label: 'Entourer · Contour ou Teinté (Maj : cercle)' },
  { toolId: 'pen', defaultKey: 'P', label: 'Dessiner au stylet libre' },
  { toolId: 'highlighter', defaultKey: 'H', label: 'Surligner du texte ou du code' },
  { toolId: 'text', defaultKey: 'T', label: 'Ajouter un texte (double-clic pour éditer)' },
  { toolId: 'step', defaultKey: 'N', label: 'Poser une pastille numérotée ① ② ③' },
  { toolId: 'blur', defaultKey: 'B', label: 'Masquer des secrets (Mosaïque / Flou / Noir)' },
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

export default function Help() {
  const [appVersion, setAppVersion] = useState('0.6.2');
  const [read, setRead] = useState<RegistryRead>({ status: 'reading' });
  const [extraShortcuts, setExtraShortcuts] = useState<readonly ExtraShortcutState[]>([]);
  const [editorShortcuts, setEditorShortcuts] = useState<Readonly<Record<string, string>>>({});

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

  return (
    <div className="s-page">
      {/* HERO */}
      <header className="s-page__hero">
        <div className="s-page__hero-left">
          <BrandLogo size={42} />
          <div>
            <h1 className="c-screen__name">Guide Cliché Studio</h1>
            <p className="s-page__lede">
              Tout ce qu&apos;il faut savoir pour maîtriser Cliché en 2 minutes : prendre
              plusieurs vues d&apos;affilée, les annoter proprement, masquer vos données sensibles
              et tout envoyer en un seul Ctrl+V.
            </p>
          </div>
        </div>
        <span className="s-badge">
          <span className="s-badge__dot" aria-hidden="true" />
          v{appVersion} · 100 % local
        </span>
      </header>

      {/* QUICK START 3 STEPS */}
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
              Utilisez les boutons en haut ou vos raccourcis clavier. Dans le voile de zone,
              ajustez les 8 poignées puis validez avec Entrée (ou double-clic).
            </p>
          </article>

          <article className="s-step-card">
            <span className="s-step-card__num">2</span>
            <h3 className="s-step-card__title">Annotez et masquez si besoin</h3>
            <p className="s-step-card__desc">
              Cliquez une miniature dans le Bac de session pour ajouter flèches, pastilles
              numérotées (1, 2, 3…) ou un flou destructif sur une clé API ou un e-mail.
            </p>
          </article>

          <article className="s-step-card">
            <span className="s-step-card__num">3</span>
            <h3 className="s-step-card__title">Collez tout en une seule fois</h3>
            <p className="s-step-card__desc">
              Cliquez « Copier le lot » (ou son raccourci global) puis faites un seul Ctrl+V dans
              votre IA, Discord, Slack ou l&apos;Explorateur : toutes les images partent ensemble.
            </p>
          </article>
        </div>
      </section>

      {/* DETAILED FEATURE GUIDE */}
      <section className="s-panel" aria-label="À quoi sert chaque fonctionnalité">
        <div className="s-panel__title-row">
          <Layers size={18} strokeWidth={2} aria-hidden="true" />
          <h2 className="s-heading">À quoi sert chaque fonctionnalité ?</h2>
        </div>

        <div className="s-guide-grid">
          <article className="s-guide-card">
            <div className="s-guide-card__head">
              <Layers size={17} strokeWidth={2} aria-hidden="true" />
              <h3 className="s-guide-card__title">Bac de session &amp; Copier le lot</h3>
            </div>
            <p className="s-guide-card__body">
              Normalement, chaque nouvelle image écrase la précédente dans le presse-papiers. Ici,
              toutes vos prises s&apos;empilent dans le bac. Le bouton « Copier le lot » place la
              liste de fichiers Windows (CF_HDROP) dans le presse-papiers.
            </p>
            <p className="s-guide-card__example">
              <strong>Cas concret :</strong> vous montrez un bug en 4 vues à une IA → prenez les 4
              vues d&apos;affilée → un clic sur « Copier le lot » → un seul Ctrl+V dans le chat.
            </p>
          </article>

          <article className="s-guide-card">
            <div className="s-guide-card__head">
              <Columns2 size={17} strokeWidth={2} aria-hidden="true" />
              <h3 className="s-guide-card__title">Planche verticale vs Planche grille</h3>
            </div>
            <p className="s-guide-card__body">
              Fusionne plusieurs vues cochées en une seule image PNG proprement bordée et
              numérotée (#1, #2, #3…), directement copiée dans le presse-papiers.
            </p>
            <p className="s-guide-card__example">
              <strong>Verticale :</strong> raconter un bug étape par étape (formulaire → erreur →
              log). <strong>Grille :</strong> comparer un Avant / Après ou Desktop + Mobile côte
              à côte.
            </p>
          </article>

          <article className="s-guide-card">
            <div className="s-guide-card__head">
              <Pencil size={17} strokeWidth={2} aria-hidden="true" />
              <h3 className="s-guide-card__title">Éditeur Pro (16 outils) &amp; Règle pixels</h3>
            </div>
            <p className="s-guide-card__body">
              Flèches, lignes, cadres et cercles (contour ou teinté), stylet, surligneur, textes
              ré-éditables au double-clic, pastilles <strong>① Étape 1·2·3</strong>,{' '}
              <strong>Masquer</strong> (Mosaïque, Flou doux destructif ou Noir plein opaque),{' '}
              <strong>Projecteur</strong>, <strong>Loupe ×2/×3</strong>,{' '}
              <strong>Pipette #HEX</strong>, <strong>Règle pixels (D)</strong> pour mesurer
              précisément des écarts en pixels et <strong>Gomme (E)</strong> pour effacer un
              élément isolé.
            </p>
            <p className="s-guide-card__example">
              <strong>Astuce Pro :</strong> chaque objet sélectionné se déplace directement à la
              souris et se redimensionne via ses poignées ; maintenez <strong>Maj</strong> pour un
              carré parfait ou une mesure parfaitement horizontale/verticale.
            </p>
          </article>

          <article className="s-guide-card">
            <div className="s-guide-card__head">
              <ScanText size={17} strokeWidth={2} aria-hidden="true" />
              <h3 className="s-guide-card__title">OCR local &amp; Masquage auto des secrets</h3>
            </div>
            <p className="s-guide-card__body">
              Le bouton <strong>OCR Texte</strong> extrait le texte d&apos;une image 100 %
              localement (via le moteur natif Windows OCR, macOS Vision ou Tesseract sous Linux)
              et le copie dans votre presse-papiers. Dans l&apos;éditeur,{' '}
              <strong>Masquer secrets</strong> repère automatiquement clés API, tokens GitHub/JWT,
              e-mails, IP, IBAN et variables <code>.env</code> pour poser un flou destructif en
              1 clic.
            </p>
            <p className="s-guide-card__example">
              <strong>Cas concret :</strong> vous partagez un fichier <code>.env</code> ou des logs
              d&apos;erreur → cliquez <strong>Masquer secrets</strong> → vérifiez ou ajustez les
              zones (Ctrl+Z possible) → Enregistrer &amp; Copier.
            </p>
          </article>

          <article className="s-guide-card">
            <div className="s-guide-card__head">
              <ScrollText size={17} strokeWidth={2} aria-hidden="true" />
              <h3 className="s-guide-card__title">Page défilante (Auto &amp; Manuelle)</h3>
            </div>
            <p className="s-guide-card__body">
              Assemble automatiquement plusieurs vues verticales en une seule longue image sans
              couture, en détectant le chevauchement exact au pixel près. Le mode{' '}
              <strong>Auto</strong> fait défiler la page sous votre curseur après 1,5 s (Windows),
              tandis que <strong>Défilante manuelle</strong> fonctionne pas à pas sur Windows,
              macOS et Linux.
            </p>
            <p className="s-guide-card__example">
              <strong>Cas concret :</strong> immortaliser une longue page web, une documentation ou
              une trace d&apos;erreur complète en un seul PNG net.
            </p>
          </article>

          <article className="s-guide-card">
            <div className="s-guide-card__head">
              <Video size={17} strokeWidth={2} aria-hidden="true" />
              <h3 className="s-guide-card__title">Enregistreur GIF animé &amp; Export multi-formats</h3>
            </div>
            <p className="s-guide-card__body">
              Cliquez sur <strong>Enregistrer GIF</strong> : un bandeau rouge clignotant{' '}
              <strong>ENREGISTREMENT GIF EN COURS</strong> indique le chronomètre et le nombre
              d&apos;images en direct (8 img/s, max 15 s). Cliquez sur{' '}
              <strong>Arrêter &amp; Copier GIF</strong> : le fichier <code>.gif</code> est enregistré
              dans votre dossier local et prêt à coller en <strong>Ctrl+V</strong> dans GitHub,
              Slack ou Discord. Dans <strong>{UI_STRINGS.settingsTitle}</strong>, choisissez aussi
              votre format d&apos;export par défaut : <strong>PNG</strong>, <strong>WebP</strong> ou{' '}
              <strong>JPEG</strong>.
            </p>
            <p className="s-guide-card__example">
              <strong>Cas concret :</strong> montrer un bug d&apos;animation ou une micro-interaction
              UI en 6 secondes au lieu d&apos;écrire un paragraphe.
            </p>
          </article>

          <article className="s-guide-card">
            <div className="s-guide-card__head">
              <Ruler size={17} strokeWidth={2} aria-hidden="true" />
              <h3 className="s-guide-card__title">Barre système &amp; Démarrage automatique</h3>
            </div>
            <p className="s-guide-card__body">
              Cliché Studio reste discret près de l&apos;horloge (icône barre système) avec un menu
              clic droit rapide : ouvrir, zone, moniteur complet, copier le lot ou quitter. Activez
              ou désactivez la réduction en barre système et le lancement au démarrage dans{' '}
              <strong>{UI_STRINGS.settingsTitle}</strong>.
            </p>
            <p className="s-guide-card__example">
              <strong>Confidentialité (RGPD) :</strong> zéro compte, zéro télémétrie. Le seul appel
              réseau optionnel vérifie les mises à jour sur GitHub Releases (désactivable dans{' '}
              {UI_STRINGS.settingsTitle}).
            </p>
          </article>

          <article className="s-guide-card">
            <div className="s-guide-card__head">
              <Sparkles size={17} strokeWidth={2} aria-hidden="true" />
              <h3 className="s-guide-card__title">Mode Vitrine &amp; Import Ctrl+V</h3>
            </div>
            <p className="s-guide-card__body">
              Dans l&apos;éditeur, cliquez sur <strong>Vitrine</strong> pour habiller votre capture
              en 1 clic : 12 fonds dégradés, marges S/M/L, coins arrondis et ombre portée. Depuis
              le bac, collez (<strong>Ctrl+V</strong>) ou glissez-déposez n&apos;importe quelle
              image PNG/JPG/WebP pour l&apos;annoter ou la flouter.
            </p>
            <p className="s-guide-card__example">
              <strong>Cas concret :</strong> capturez une interface → activez Vitrine → posez un
              Projecteur sur le bouton clé → copiez un visuel digne d&apos;une présentation.
            </p>
          </article>

          <article className="s-guide-card">
            <div className="s-guide-card__head">
              <Pin size={17} strokeWidth={2} aria-hidden="true" />
              <h3 className="s-guide-card__title">Épingler au-dessus du bureau</h3>
            </div>
            <p className="s-guide-card__body">
              Ouvre une vue dans une fenêtre légère toujours visible au premier plan. Déplacez-la
              où vous voulez, ajustez sa transparence avec Ctrl + Molette, fermez-la par
              double-clic ou Échap.
            </p>
            <p className="s-guide-card__example">
              <strong>Cas concret :</strong> garder une maquette, un message d&apos;erreur ou un
              extrait de doc flottant juste à côté de votre éditeur de code.
            </p>
          </article>

          <article className="s-guide-card">
            <div className="s-guide-card__head">
              <Timer size={17} strokeWidth={2} aria-hidden="true" />
              <h3 className="s-guide-card__title">Multi-moniteurs &amp; Retardateur</h3>
            </div>
            <p className="s-guide-card__body">
              Sur une configuration à plusieurs moniteurs, choisissez votre cible dans la barre
              du haut (ou laissez « Auto » pour viser le moniteur sous votre souris). Le délai
              3 s / 5 s laisse le temps d&apos;ouvrir un menu déroulant.
            </p>
            <p className="s-guide-card__example">
              <strong>Cas concret :</strong> réglez le délai sur 3 s → cliquez sur le bouton →
              ouvrez votre menu contextuel → la prise part au bon moment.
            </p>
          </article>

          <article className="s-guide-card">
            <div className="s-guide-card__head">
              <ShieldCheck size={17} strokeWidth={2} aria-hidden="true" />
              <h3 className="s-guide-card__title">Zéro réseau &amp; Dossier libre</h3>
            </div>
            <p className="s-guide-card__body">
              Aucune image ne quitte votre ordinateur : pas de cloud, pas de compte, pas de
              télémétrie. Vous pouvez choisir votre propre dossier dans l&apos;onglet dédié, et
              chaque suppression efface réellement le fichier du disque.
            </p>
            <p className="s-guide-card__example">
              <strong>Bon réflexe :</strong> utilisez la croix × sur une vignette pour retirer une
              seule image, ou « Tout vider » en fin de session.
            </p>
          </article>
        </div>
      </section>

      {/* SHORTCUTS REFERENCE */}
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
          <div key={section.category}>
            <dl className="c-keymap">
              {section.lines.map((line) => (
                <Fragment key={line.id}>
                  <dt>
                    <Keys keys={line.keys} />
                  </dt>
                  <dd>{line.description}</dd>
                  {line.refused && (
                    <dd className="c-keymap__note c-field__message c-field__message--error">
                      <AlertTriangle size={15} strokeWidth={2} aria-hidden="true" />
                      <span>
                        {UI_STRINGS.helpShortcutRefused} {UI_STRINGS.helpChangeInSettings}{' '}
                        <button type="button" className="s-inline-link" onClick={goToSettings}>
                          {UI_STRINGS.settingsTitle}
                        </button>
                        .
                      </span>
                    </dd>
                  )}
                </Fragment>
              ))}
              {extraShortcuts.map((extra) => (
                <Fragment key={extra.id}>
                  <dt>
                    <Keys keys={extra.keys} />
                  </dt>
                  <dd>{extra.label}</dd>
                  {extra.error && (
                    <dd className="c-keymap__note c-field__message c-field__message--error">
                      <AlertTriangle size={15} strokeWidth={2} aria-hidden="true" />
                      <span>
                        {extra.error} {UI_STRINGS.helpChangeInSettings}{' '}
                        <button type="button" className="s-inline-link" onClick={goToSettings}>
                          {UI_STRINGS.settingsTitle}
                        </button>
                        .
                      </span>
                    </dd>
                  )}
                </Fragment>
              ))}
            </dl>
          </div>
        ))}

        <h3 className="s-step-card__title">
          Dans l&apos;éditeur d&apos;annotations (tous modifiables dans {UI_STRINGS.settingsTitle})
        </h3>
        <div className="s-shortcut-grid">
          {EDITOR_TOOL_SHORTCUTS.map((item) => (
            <div key={item.toolId} className="s-shortcut-chip-row">
              <span className="s-shortcut-chip-label">{item.label}</span>
              <span className="s-shortcut-chip-keys">
                <Keys keys={[editorShortcuts[item.toolId] ?? item.defaultKey]} />
              </span>
            </div>
          ))}
          {EDITOR_FIXED_SHORTCUTS.map((item) => (
            <div key={item.label} className="s-shortcut-chip-row">
              <span className="s-shortcut-chip-label">{item.label}</span>
              <span className="s-shortcut-chip-keys">
                <Keys keys={item.keys} />
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* HARDWARE DIAGNOSTIC */}
      <section className="s-panel" aria-label="Diagnostic matériel">
        <div className="s-panel__title-row">
          <Monitor size={18} strokeWidth={2} aria-hidden="true" />
          <h2 className="s-heading">Diagnostic matériel</h2>
        </div>
        <DisplaysProbe />
      </section>
    </div>
  );
}
