import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';

import { Glyph, ICON } from '../design/Glyph';
import { UI_STRINGS } from '../strings';
import {
  getStudioPrefs,
  onBatchLeftOut,
  pinTrayItem,
  renameTrayItem,
  setUnsavedCapture,
} from './api';
import type { TrayItem } from './api';
import {
  ANNOTATION_COLORS,
  DEFAULT_BEAUTIFY,
  STROKE_WEIGHTS,
  commitHistory,
  computeBeautifiedDimensions,
  createHistory,
  patchAnnotation,
  redoHistory,
  undoHistory,
} from './annotations';
import type {
  Annotation,
  BeautifyOptions,
  BlurMode,
  CropBox,
  EditorHistory,
  MagnifierZoom,
  ShapeFillMode,
  StylePatch,
  TextStyleMode,
  ToolKind,
} from './annotations';
import { leaveThrough, registerLeaveGuard } from './leave-guard';
import { computeAnchoredScroll, nextStepZoom, nextWheelZoom, type ZoomAnchor } from './zoom';
import EditorDock from './editor/EditorDock';
import EditorOverlays from './editor/EditorOverlays';
import EditorTopBar from './editor/EditorTopBar';
import { TOOLS, resolveToolShortcuts, uid } from './editor/constants';
import UnsavedNote from './editor/UnsavedNote';
import {
  BATCH_LEFT_OUT,
  DEFAULT_BLUR_MODE,
  PIN_NEEDS_SAVE,
  hasUnsavedWork,
  withPendingText,
} from './editor/mask-safety';
import type { EditorPanState, PendingTextState, PickedColorState } from './editor/types';
import { useEditorExport } from './editor/useEditorExport';
import { useEditorKeyboard } from './editor/useEditorKeyboard';
import { useEditorOcr } from './editor/useEditorOcr';
import { useEditorPointer } from './editor/useEditorPointer';

import './studio.css';
import { t } from '../i18n/translate';

/** In a plain browser tab, nothing answers on the other side. */
const ignore = () => {};

interface AnnotationEditorProps {
  readonly item: TrayItem;
  readonly onSaved: (updated: TrayItem, message: string) => void;
  readonly onClose: () => void;
}

export default function AnnotationEditor({ item, onSaved, onClose }: AnnotationEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [tool, setTool] = useState<ToolKind>('arrow');
  const [color, setColor] = useState<string>(ANNOTATION_COLORS[0].value);
  const [strokeWidth, setStrokeWidth] = useState<number>(STROKE_WEIGHTS[1].width);
  const [blurMode, setBlurMode] = useState<BlurMode>(DEFAULT_BLUR_MODE);
  const [fillMode, setFillMode] = useState<ShapeFillMode>('outline');
  const [textStyle, setTextStyle] = useState<TextStyleMode>('pill');
  const [magnifierZoom, setMagnifierZoom] = useState<MagnifierZoom>(2);

  const [beautify, setBeautify] = useState<BeautifyOptions>(DEFAULT_BEAUTIFY);
  const [beautifyBarOpen, setBeautifyBarOpen] = useState(false);

  const [itemLabel, setItemLabel] = useState<string>(item.label);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState<string>(item.label);
  const [pickedColor, setPickedColor] = useState<PickedColorState | null>(null);

  useEffect(() => {
    setItemLabel(item.label);
    setTitleDraft(item.label);
  }, [item.id, item.label]);

  const [zoom, setZoom] = useState<number | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [hoverCursor, setHoverCursor] = useState<string | null>(null);
  const pendingZoomAnchorRef = useRef<ZoomAnchor | null>(null);
  const pendingZoomRef = useRef<number | null>(null);
  const panRef = useRef<EditorPanState | null>(null);

  const [history, setHistory] = useState<EditorHistory>(() => createHistory());
  const [draft, setDraft] = useState<Annotation | null>(null);
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [eraseHoverId, setEraseHoverId] = useState<string | undefined>(undefined);
  const [cropBox, setCropBox] = useState<CropBox | null>(null);
  const [pendingText, setPendingText] = useState<PendingTextState | null>(null);
  const [editorShortcuts, setEditorShortcuts] = useState<Readonly<Record<string, string>>>({});

  useEffect(() => {
    let alive = true;
    getStudioPrefs().then(
      (p) => {
        if (alive && p.editorShortcuts) setEditorShortcuts(p.editorShortcuts);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  const resolvedTools = useMemo(
    () => resolveToolShortcuts(TOOLS, editorShortcuts),
    [editorShortcuts],
  );

  const selectedAnnotation = useMemo(
    () => (selectedId ? history.present.find((a) => a.id === selectedId) : undefined),
    [history.present, selectedId],
  );

  const activePadding = beautify.enabled ? beautify.padding : 0;

  const annotationsToSave = useMemo(
    () =>
      withPendingText(history.present, pendingText, { id: uid(), color, strokeWidth, textStyle }),
    [history.present, pendingText, color, strokeWidth, textStyle],
  );

  const { ocrBusy, handleAutoMaskSecrets, handleExtractOcr } = useEditorOcr({
    itemId: item.id,
    annotations: history.present,
    color,
    strokeWidth,
    setHistory,
    setStatusBanner,
    setLoadError,
  });

  const { bitmap, saving, handleSave, handlePrint } = useEditorExport({
    item,
    canvasRef,
    workCanvasRef,
    annotations: history.present,
    annotationsToSave,
    locked: ocrBusy === 'secrets',
    draft,
    selectedId,
    cropBox,
    beautify,
    tool,
    eraseHoverId,
    onSaved,
    onError: setLoadError,
  });

  const effectiveDims = useMemo(() => {
    if (!bitmap) return null;
    return computeBeautifiedDimensions(bitmap.width, bitmap.height, beautify);
  }, [bitmap, beautify]);

  const getCurrentEffectiveZoom = useCallback((): number => {
    if (pendingZoomRef.current !== null) return pendingZoomRef.current;
    if (zoom !== null) return zoom;
    const canvas = canvasRef.current;
    if (canvas && effectiveDims && effectiveDims.width > 0) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0) return rect.width / effectiveDims.width;
    }
    return 1;
  }, [zoom, effectiveDims]);

  const zoomAroundClientPoint = useCallback(
    (nextZoomValue: number, clientX: number, clientY: number) => {
      if (pendingText) return;
      const currentEffective = getCurrentEffectiveZoom();
      if (Math.abs(nextZoomValue - currentEffective) < 0.0005) {
        pendingZoomAnchorRef.current = null;
        return;
      }
      const stage = stageRef.current;
      const canvas = canvasRef.current;
      if (stage && canvas && effectiveDims && effectiveDims.width > 0 && effectiveDims.height > 0) {
        const stageRect = stage.getBoundingClientRect();
        const canvasRect = canvas.getBoundingClientRect();
        if (canvasRect.width > 0 && canvasRect.height > 0) {
          const imgX = ((clientX - canvasRect.left) / canvasRect.width) * effectiveDims.width;
          const imgY = ((clientY - canvasRect.top) / canvasRect.height) * effectiveDims.height;
          pendingZoomAnchorRef.current = {
            imgX,
            imgY,
            pointerInStageX: clientX - stageRect.left,
            pointerInStageY: clientY - stageRect.top,
          };
        }
      }
      pendingZoomRef.current = nextZoomValue;
      setZoom(nextZoomValue);
    },
    [effectiveDims, getCurrentEffectiveZoom, pendingText],
  );

  const zoomByStepCentered = useCallback(
    (direction: 1 | -1) => {
      const current = getCurrentEffectiveZoom();
      const next = nextStepZoom(current, direction);
      const stage = stageRef.current;
      if (stage) {
        const rect = stage.getBoundingClientRect();
        zoomAroundClientPoint(next, rect.left + rect.width / 2, rect.top + rect.height / 2);
      } else {
        pendingZoomRef.current = next;
        setZoom(next);
      }
    },
    [getCurrentEffectiveZoom, zoomAroundClientPoint],
  );

  useLayoutEffect(() => {
    pendingZoomRef.current = zoom;
    const anchor = pendingZoomAnchorRef.current;
    pendingZoomAnchorRef.current = null;
    if (!anchor || zoom === null) return;

    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas || !effectiveDims) return;

    const stageRect = stage.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const canvasOffsetLeftInScroll = canvasRect.left - stageRect.left + stage.scrollLeft;
    const canvasOffsetTopInScroll = canvasRect.top - stageRect.top + stage.scrollTop;

    const { scrollLeft, scrollTop } = computeAnchoredScroll({
      anchor,
      bitmapWidth: effectiveDims.width,
      bitmapHeight: effectiveDims.height,
      canvasOffsetLeftInScroll,
      canvasOffsetTopInScroll,
      newCanvasWidth: canvasRect.width,
      newCanvasHeight: canvasRect.height,
    });

    stage.scrollLeft = scrollLeft;
    stage.scrollTop = scrollTop;
  }, [zoom, effectiveDims]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onNativeWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      if (event.deltaY === 0) return;
      event.preventDefault();
      const current = getCurrentEffectiveZoom();
      const next = nextWheelZoom(current, event.deltaY);
      zoomAroundClientPoint(next, event.clientX, event.clientY);
    };
    stage.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onNativeWheel);
  }, [getCurrentEffectiveZoom, zoomAroundClientPoint]);

  const applyStyleToSelected = useCallback(
    (patch: StylePatch) => {
      if (!selectedId) return;
      setHistory((prev) => {
        const idx = prev.present.findIndex((a) => a.id === selectedId);
        if (idx === -1) return prev;
        const next = prev.present.map((a) => (a.id === selectedId ? patchAnnotation(a, patch) : a));
        return commitHistory(prev, next);
      });
    },
    [selectedId],
  );

  const handleSelectColor = (nextColor: string) => {
    setColor(nextColor);
    applyStyleToSelected({ color: nextColor });
  };
  const handleSelectWidth = (nextWidth: number) => {
    setStrokeWidth(nextWidth);
    applyStyleToSelected({ width: nextWidth });
  };
  const handleSelectBlurMode = (nextMode: BlurMode) => {
    setBlurMode(nextMode);
    applyStyleToSelected({ blurMode: nextMode });
  };
  const handleSelectFillMode = (nextMode: ShapeFillMode) => {
    setFillMode(nextMode);
    applyStyleToSelected({ fillMode: nextMode });
  };
  const handleSelectTextStyle = (nextStyle: TextStyleMode) => {
    setTextStyle(nextStyle);
    applyStyleToSelected({ textStyle: nextStyle });
  };
  const handleSelectMagnifierZoom = (nextZoom: MagnifierZoom) => {
    setMagnifierZoom(nextZoom);
    applyStyleToSelected({ zoomFactor: nextZoom });
  };

  const pointer = useEditorPointer({
    bitmap,
    effectiveDims,
    activePadding,
    beautify,
    canvasRef,
    workCanvasRef,
    stageRef,
    panRef,
    tool,
    color,
    strokeWidth,
    blurMode,
    fillMode,
    textStyle,
    magnifierZoom,
    spacePressed,
    history,
    draft,
    selectedId,
    selectedAnnotation,
    eraseHoverId,
    cropBox,
    pendingText,
    setHistory,
    setDraft,
    setSelectedId,
    setEraseHoverId,
    setCropBox,
    setPendingText,
    setPickedColor,
    setHoverCursor,
    setIsPanning,
  });

  // What the person was doing when the editor asked about unsaved work.
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const unsaved = hasUnsavedWork({
    annotations: history.present,
    cropBox,
    framed: beautify.enabled,
    pendingText,
  });

  useEffect(() => {
    if (!unsaved) {
      setPendingLeave(null);
      return;
    }
    return registerLeaveGuard((leave) => {
      setPendingLeave(() => leave);
      return true;
    });
  }, [unsaved]);

  // The batch shortcut and the tray menu work while this editor is open, and they
  // copy files: without this, the capture left without the masks on screen.
  useEffect(() => {
    if (!unsaved) return;
    setUnsavedCapture(item.id).catch(ignore);
    const unlisten = onBatchLeftOut(() => setStatusBanner(BATCH_LEFT_OUT));
    return () => {
      setUnsavedCapture(null).catch(ignore);
      unlisten.then((stop) => stop(), ignore);
    };
  }, [item.id, unsaved]);

  const requestClose = useCallback(() => leaveThrough(onClose), [onClose]);
  // Escape answers the question with « not now », rather than asking it again.
  const handleEscape = useCallback(() => {
    if (pendingLeave !== null) setPendingLeave(null);
    else requestClose();
  }, [pendingLeave, requestClose]);

  useEditorKeyboard({
    pendingText,
    beautifyBarOpen,
    cropBox,
    selectedId,
    resolvedTools,
    panRef,
    setHistory,
    setZoom,
    setSpacePressed,
    setIsPanning,
    setBeautifyBarOpen,
    setCropBox,
    setSelectedId,
    setTool,
    onZoomStep: zoomByStepCentered,
    onSave: handleSave,
    onPrint: handlePrint,
    onClose: handleEscape,
  });

  const commitTitleRename = useCallback(async () => {
    const trimmed = titleDraft.trim();
    setEditingTitle(false);
    if (trimmed === '' || trimmed === itemLabel) {
      setTitleDraft(itemLabel);
      return;
    }
    try {
      const updated = await renameTrayItem(item.id, trimmed);
      setItemLabel(updated.label);
      setTitleDraft(updated.label);
    } catch (error: unknown) {
      setTitleDraft(itemLabel);
      setLoadError(error instanceof Error ? error.message : String(error));
    }
  }, [item.id, itemLabel, titleDraft]);

  const activeColor = selectedAnnotation ? selectedAnnotation.color : color;
  const activeWidth = selectedAnnotation ? selectedAnnotation.width : strokeWidth;
  const activeBlurMode =
    selectedAnnotation?.kind === 'blur' ? (selectedAnnotation.mode ?? 'mosaic') : blurMode;
  const activeFillMode =
    selectedAnnotation?.kind === 'rect' || selectedAnnotation?.kind === 'ellipse'
      ? (selectedAnnotation.fillMode ?? 'outline')
      : fillMode;
  const activeTextStyle =
    selectedAnnotation?.kind === 'text' ? (selectedAnnotation.styleMode ?? 'pill') : textStyle;
  const activeMagZoom =
    selectedAnnotation?.kind === 'magnifier' ? selectedAnnotation.zoomFactor : magnifierZoom;

  const showBlurModes = tool === 'blur' || selectedAnnotation?.kind === 'blur';
  const showFillModes =
    tool === 'rect' ||
    tool === 'ellipse' ||
    selectedAnnotation?.kind === 'rect' ||
    selectedAnnotation?.kind === 'ellipse';
  const showTextModes = tool === 'text' || selectedAnnotation?.kind === 'text';
  const showMagModes = tool === 'magnifier' || selectedAnnotation?.kind === 'magnifier';

  const resolvedCanvasCursor = isPanning
    ? 'grabbing'
    : spacePressed
      ? 'grab'
      : hoverCursor
        ? hoverCursor
        : tool === 'select'
          ? 'default'
          : tool === 'text'
            ? 'text'
            : 'crosshair';

  const dimsLabel = effectiveDims
    ? `${effectiveDims.width}×${effectiveDims.height}`
    : `${item.width}×${item.height}`;

  return (
    <section className="s-editor" aria-label={t("Éditeur d'annotations")}>
      <EditorTopBar
        itemLabel={itemLabel}
        editingTitle={editingTitle}
        titleDraft={titleDraft}
        dimsLabel={dimsLabel}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        canDeleteSelected={selectedId !== undefined}
        canClearAll={history.present.length > 0 || cropBox !== null}
        canSave={!saving && bitmap !== null && ocrBusy !== 'secrets'}
        saving={saving}
        onClose={requestClose}
        onStartEditTitle={() => {
          setTitleDraft(itemLabel);
          setEditingTitle(true);
        }}
        onChangeTitleDraft={setTitleDraft}
        onCommitTitleRename={() => {
          void commitTitleRename();
        }}
        onCancelEditTitle={() => {
          setEditingTitle(false);
          setTitleDraft(itemLabel);
        }}
        onUndo={() => setHistory((prev) => undoHistory(prev))}
        onRedo={() => setHistory((prev) => redoHistory(prev))}
        onDeleteSelected={() => {
          if (!selectedId) return;
          setHistory((prev) =>
            commitHistory(
              prev,
              prev.present.filter((ann) => ann.id !== selectedId),
            ),
          );
          setSelectedId(undefined);
        }}
        onClearAll={() => {
          setHistory((prev) => commitHistory(prev, []));
          setCropBox(null);
          setSelectedId(undefined);
        }}
        onPin={() => {
          // The pinned window shows the saved file: without the masks drawn here.
          if (unsaved) {
            setStatusBanner(PIN_NEEDS_SAVE);
            return;
          }
          void pinTrayItem(item.id).catch((err: unknown) => {
            setLoadError(err instanceof Error ? err.message : String(err));
          });
        }}
        onPrint={() => {
          void handlePrint();
        }}
        onDuplicate={() => {
          void handleSave(true, true);
        }}
        onSaveAndCopy={() => {
          void handleSave(false, true);
        }}
      />

      <EditorDock
        tools={resolvedTools}
        activeTool={tool}
        activeColor={activeColor}
        activeWidth={activeWidth}
        activeBlurMode={activeBlurMode}
        activeFillMode={activeFillMode}
        activeTextStyle={activeTextStyle}
        activeMagZoom={activeMagZoom}
        showBlurModes={showBlurModes}
        showFillModes={showFillModes}
        showTextModes={showTextModes}
        showMagModes={showMagModes}
        ocrBusy={ocrBusy}
        beautify={beautify}
        beautifyBarOpen={beautifyBarOpen}
        zoom={zoom}
        onSelectTool={setTool}
        onSelectColor={handleSelectColor}
        onSelectWidth={handleSelectWidth}
        onSelectBlurMode={handleSelectBlurMode}
        onSelectFillMode={handleSelectFillMode}
        onSelectTextStyle={handleSelectTextStyle}
        onSelectMagnifierZoom={handleSelectMagnifierZoom}
        onAutoMaskSecrets={() => {
          void handleAutoMaskSecrets();
        }}
        onExtractOcr={() => {
          void handleExtractOcr();
        }}
        onToggleBeautifyBar={() => {
          if (!beautify.enabled) {
            setBeautify((prev) => ({ ...prev, enabled: true }));
            setBeautifyBarOpen(true);
          } else {
            setBeautifyBarOpen((prev) => !prev);
          }
        }}
        onCloseBeautifyBar={() => setBeautifyBarOpen(false)}
        onChangeBeautify={setBeautify}
        onZoomStep={zoomByStepCentered}
        onToggleZoomFit={() => setZoom((prev) => (prev === null ? 1 : null))}
        onResetZoomFit={() => setZoom(null)}
      />

      {pendingLeave !== null && (
        <UnsavedNote
          busy={saving || ocrBusy === 'secrets'}
          onSave={() => {
            void handleSave(false, true).then((saved) => {
              if (saved) pendingLeave();
            });
          }}
          onDiscard={pendingLeave}
          onStay={() => setPendingLeave(null)}
        />
      )}

      {statusBanner !== null && (
        <div
          className="c-note"
          role="status"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}
        >
          <span>{statusBanner}</span>
          <button
            type="button"
            className="s-btn-compact s-btn-compact--icon"
            aria-label={UI_STRINGS.dismissMessage}
            onClick={() => setStatusBanner(null)}
          >
            <X size={13} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      )}

      {loadError !== null && (
        <div className="c-note c-note--danger" role="alert">
          <Glyph d={ICON.alert} />
          <span>
            <strong>{UI_STRINGS.failure}</strong> — {loadError}
          </span>
        </div>
      )}

      <div
        className={zoom !== null ? 's-editor__stage s-editor__stage--zoomed' : 's-editor__stage'}
        ref={stageRef}
        style={
          isPanning ? { cursor: 'grabbing' } : spacePressed ? { cursor: 'grab' } : undefined
        }
        onPointerDown={pointer.handleStagePointerDown}
        onPointerMove={pointer.handleStagePointerMove}
        onPointerUp={pointer.handleStagePointerUp}
        onPointerCancel={pointer.handleStagePointerUp}
      >
        {!bitmap && loadError === null && (
          <p className="c-hint">{t('Chargement de la capture haute définition…')}</p>
        )}

        <canvas
          ref={canvasRef}
          className="s-editor__canvas"
          style={{
            cursor: resolvedCanvasCursor,
            ...(zoom !== null && effectiveDims
              ? {
                  width: `${Math.round(effectiveDims.width * zoom)}px`,
                  height: `${Math.round(effectiveDims.height * zoom)}px`,
                  maxWidth: 'none',
                  maxHeight: 'none',
                }
              : {}),
          }}
          onPointerDown={pointer.handlePointerDown}
          onMouseDown={(event) => {
            // The browser would move the focus out of the note that just opened.
            if (tool === 'text') event.preventDefault();
          }}
          onPointerMove={pointer.handlePointerMove}
          onPointerUp={pointer.handlePointerUp}
          onDoubleClick={pointer.handleCanvasDoubleClick}
        />

        <EditorOverlays
          pendingText={pendingText}
          pickedColor={pickedColor}
          cropBox={cropBox}
          onChangePendingText={(value) =>
            setPendingText((prev) => (prev ? { ...prev, value } : null))
          }
          onCommitPendingText={pointer.commitTextPopover}
          onCancelPendingText={() => setPendingText(null)}
          onCopyPickedHex={() => {
            if (!pickedColor) return;
            if (navigator.clipboard?.writeText) {
              void navigator.clipboard.writeText(pickedColor.hex).catch(() => {});
            }
            setPickedColor((prev) => (prev ? { ...prev, copied: true } : null));
          }}
          onUsePickedColor={(hex) => {
            handleSelectColor(hex);
            setTool('arrow');
          }}
          onDismissPickedColor={() => setPickedColor(null)}
          onApplyCrop={() => {
            void handleSave(false, true);
          }}
          onCancelCrop={() => setCropBox(null)}
        />
      </div>
    </section>
  );
}
