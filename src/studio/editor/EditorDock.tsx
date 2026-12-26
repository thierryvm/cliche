import { Fragment, useRef } from 'react';
import { Maximize2, ScanText, ShieldAlert, Sparkles, ZoomIn, ZoomOut } from 'lucide-react';

import { ANNOTATION_COLORS, STROKE_WEIGHTS } from '../annotations';
import type {
  BeautifyOptions,
  BlurMode,
  MagnifierZoom,
  ShapeFillMode,
  TextStyleMode,
  ToolKind,
} from '../annotations';
import BeautifyBar from './BeautifyBar';
import { BLUR_MODES, FILL_MODES, TEXT_STYLES } from './constants';
import type { ToolMeta } from './constants';
import type { OcrBusyKind } from './types';
import { t } from '../../i18n/translate';

interface EditorDockProps {
  readonly tools: readonly ToolMeta[];
  readonly activeTool: ToolKind;
  readonly activeColor: string;
  readonly activeWidth: number;
  readonly activeBlurMode: BlurMode;
  readonly activeFillMode: ShapeFillMode;
  readonly activeTextStyle: TextStyleMode;
  readonly activeMagZoom: MagnifierZoom;
  readonly showBlurModes: boolean;
  readonly showFillModes: boolean;
  readonly showTextModes: boolean;
  readonly showMagModes: boolean;
  readonly ocrBusy: OcrBusyKind;
  readonly beautify: BeautifyOptions;
  readonly beautifyBarOpen: boolean;
  readonly zoom: number | null;
  readonly onSelectTool: (tool: ToolKind) => void;
  readonly onSelectColor: (color: string) => void;
  readonly onSelectWidth: (width: number) => void;
  readonly onSelectBlurMode: (mode: BlurMode) => void;
  readonly onSelectFillMode: (mode: ShapeFillMode) => void;
  readonly onSelectTextStyle: (style: TextStyleMode) => void;
  readonly onSelectMagnifierZoom: (factor: MagnifierZoom) => void;
  readonly onAutoMaskSecrets: () => void;
  readonly onExtractOcr: () => void;
  readonly onToggleBeautifyBar: () => void;
  readonly onCloseBeautifyBar: () => void;
  readonly onChangeBeautify: (updater: (prev: BeautifyOptions) => BeautifyOptions) => void;
  readonly onZoomStep: (direction: 1 | -1) => void;
  readonly onToggleZoomFit: () => void;
  readonly onResetZoomFit: () => void;
}

export default function EditorDock({
  tools,
  activeTool,
  activeColor,
  activeWidth,
  activeBlurMode,
  activeFillMode,
  activeTextStyle,
  activeMagZoom,
  showBlurModes,
  showFillModes,
  showTextModes,
  showMagModes,
  ocrBusy,
  beautify,
  beautifyBarOpen,
  zoom,
  onSelectTool,
  onSelectColor,
  onSelectWidth,
  onSelectBlurMode,
  onSelectFillMode,
  onSelectTextStyle,
  onSelectMagnifierZoom,
  onAutoMaskSecrets,
  onExtractOcr,
  onToggleBeautifyBar,
  onCloseBeautifyBar,
  onChangeBeautify,
  onZoomStep,
  onToggleZoomFit,
  onResetZoomFit,
}: EditorDockProps) {
  const frameTriggerRef = useRef<HTMLButtonElement | null>(null);

  return (
    <div className="s-editor__dock" role="toolbar" aria-label={t("Outils d'annotation")}>
      <div className="s-editor__dock-row s-editor__dock-row--tools">
        {tools.map((tool, index) => {
          const IconComp = tool.Icon;
          const prevTool = index > 0 ? tools[index - 1] : undefined;
          const needsGroupDivider = prevTool !== undefined && prevTool.group !== tool.group;
          return (
            <Fragment key={tool.kind}>
              {needsGroupDivider && (
                <span className="s-editor__divider s-editor__divider--tools" aria-hidden="true" />
              )}
              <button
                type="button"
                className="s-tool-btn"
                aria-pressed={activeTool === tool.kind}
                title={
                  tool.kind === 'blur'
                    ? t('Masquer une zone ({key}) · Noir plein pour un secret, Mosaïque ou Flou doux pour l’esthétique seulement', {
                        key: tool.keyHint,
                      })
                    : t('{tool} ({key}) · Maintenez Maj pour contraindre', { tool: tool.label, key: tool.keyHint })
                }
                onClick={() => onSelectTool(tool.kind)}
              >
                <IconComp size={15} strokeWidth={2} aria-hidden="true" />
                <span>{tool.label}</span>
              </button>
            </Fragment>
          );
        })}
      </div>

      <div className="s-editor__dock-row s-editor__dock-row--props">
        <div className="s-swatch-group" role="group" aria-label={t('Palette de couleurs')}>
          {ANNOTATION_COLORS.map((swatch) => (
            <button
              key={swatch.id}
              type="button"
              className="s-swatch"
              style={{ backgroundColor: swatch.value }}
              aria-label={t('Couleur {name}', { name: swatch.label })}
              title={swatch.label}
              aria-pressed={activeColor === swatch.value}
              onClick={() => onSelectColor(swatch.value)}
            />
          ))}
        </div>

        <span className="s-editor__divider" aria-hidden="true" />

        <div className="s-editor__cluster" role="group" aria-label={t('Épaisseur du trait')}>
          {STROKE_WEIGHTS.map((weight) => (
            <button
              key={weight.id}
              type="button"
              className="s-tool-btn s-tool-btn--compact"
              aria-pressed={activeWidth === weight.width}
              title={t('Épaisseur {name}', { name: weight.label })}
              onClick={() => onSelectWidth(weight.width)}
            >
              {weight.label}
            </button>
          ))}
        </div>

        {showBlurModes && (
          <>
            <span className="s-editor__divider" aria-hidden="true" />
            <div className="s-editor__cluster" role="group" aria-label={t('Style de masquage')}>
              {BLUR_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="s-tool-btn s-tool-btn--compact"
                  aria-pressed={activeBlurMode === m.id}
                  title={m.hint}
                  onClick={() => onSelectBlurMode(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </>
        )}

        {showFillModes && (
          <>
            <span className="s-editor__divider" aria-hidden="true" />
            <div className="s-editor__cluster" role="group" aria-label={t('Remplissage de forme')}>
              {FILL_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="s-tool-btn s-tool-btn--compact"
                  aria-pressed={activeFillMode === m.id}
                  onClick={() => onSelectFillMode(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </>
        )}

        {showTextModes && (
          <>
            <span className="s-editor__divider" aria-hidden="true" />
            <div className="s-editor__cluster" role="group" aria-label={t('Style du texte')}>
              {TEXT_STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="s-tool-btn s-tool-btn--compact"
                  aria-pressed={activeTextStyle === s.id}
                  onClick={() => onSelectTextStyle(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </>
        )}

        {showMagModes && (
          <>
            <span className="s-editor__divider" aria-hidden="true" />
            <div className="s-editor__cluster" role="group" aria-label={t('Grossissement loupe')}>
              {([2, 3] as const).map((factor) => (
                <button
                  key={factor}
                  type="button"
                  className="s-tool-btn s-tool-btn--compact"
                  aria-pressed={activeMagZoom === factor}
                  onClick={() => onSelectMagnifierZoom(factor)}
                >
                  ×{factor}
                </button>
              ))}
            </div>
          </>
        )}

        <span className="s-editor__divider" aria-hidden="true" />

        <button
          type="button"
          className="s-tool-btn s-tool-btn--compact"
          disabled={ocrBusy !== null}
          title={t('Détection automatique par motifs via OCR local (clés API, tokens, e-mails, IP, IBAN). Peut manquer certains secrets : vérifiez toujours visuellement avant de partager et couvrez ce qui reste avec Masquer (B), puis Noir plein.')}
          onClick={onAutoMaskSecrets}
        >
          <ShieldAlert size={15} strokeWidth={2} aria-hidden="true" />
          <span>{ocrBusy === 'secrets' ? t('Analyse…') : t('Auto-secrets')}</span>
        </button>

        <button
          type="button"
          className="s-tool-btn s-tool-btn--compact"
          disabled={ocrBusy !== null}
          title={t('Extrait 100 % localement tout le texte visible sur cette image et le copie dans le presse-papiers')}
          onClick={onExtractOcr}
        >
          <ScanText size={15} strokeWidth={2} aria-hidden="true" />
          <span>{ocrBusy === 'ocr' ? t('OCR…') : t('OCR Texte')}</span>
        </button>

        <button
          ref={frameTriggerRef}
          type="button"
          className="s-tool-btn s-tool-btn--compact"
          aria-pressed={beautify.enabled || beautifyBarOpen}
          aria-expanded={beautifyBarOpen}
          aria-haspopup="dialog"
          title={t("Cadre : fond dégradé, marges, coins arrondis et ombre (sans déplacer l'image)")}
          onClick={onToggleBeautifyBar}
        >
          <Sparkles size={15} strokeWidth={2} aria-hidden="true" />
          <span>{beautify.enabled ? t('Cadre actif') : t('Cadre')}</span>
        </button>

        <span className="s-editor__divider" aria-hidden="true" />

        <div className="s-zoom-controls" role="group" aria-label={t("Zoom de l'image")}>
          <button
            type="button"
            className="s-tool-btn s-tool-btn--compact"
            title={t('Dézoomer (- ou Ctrl+Molette sur le point visé)')}
            aria-label={t('Dézoomer')}
            onClick={() => onZoomStep(-1)}
          >
            <ZoomOut size={15} strokeWidth={2} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="s-tool-btn s-tool-btn--compact s-zoom-readout"
            title={t('Basculer entre 100 % et ajusté à la fenêtre (0) · Espace+Glisser pour déplacer')}
            onClick={onToggleZoomFit}
          >
            {zoom === null ? t('Ajuster') : `${Math.round(zoom * 100)} %`}
          </button>
          <button
            type="button"
            className="s-tool-btn s-tool-btn--compact"
            title={t('Zoomer (+ ou Ctrl+Molette sur le point visé)')}
            aria-label={t('Zoomer')}
            onClick={() => onZoomStep(1)}
          >
            <ZoomIn size={15} strokeWidth={2} aria-hidden="true" />
          </button>
          {zoom !== null && (
            <button
              type="button"
              className="s-tool-btn s-tool-btn--compact"
              title={t('Ajuster à la fenêtre (0)')}
              aria-label={t('Ajuster à la fenêtre')}
              onClick={onResetZoomFit}
            >
              <Maximize2 size={14} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {beautifyBarOpen && (
        <BeautifyBar
          beautify={beautify}
          triggerRef={frameTriggerRef}
          onChange={onChangeBeautify}
          onClose={onCloseBeautifyBar}
        />
      )}
    </div>
  );
}
