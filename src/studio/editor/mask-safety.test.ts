/** The ways a masked secret used to get out, one test each. */

import { describe, expect, it } from 'vitest';

import dock from './EditorDock.tsx?raw';
import ocr from './useEditorOcr.ts?raw';
import editor from '../AnnotationEditor.tsx?raw';
import type { Annotation } from '../annotations';
import { BLUR_MODES } from './constants';
import {
  DEFAULT_BLUR_MODE,
  eraserTarget,
  hasUnsavedWork,
  hiddenAreas,
  mayGrabSelected,
  withPendingText,
} from './mask-safety';

const MASK: Annotation = {
  id: 'mask',
  kind: 'blur',
  color: '#000000',
  width: 5,
  x: 100,
  y: 100,
  w: 200,
  h: 20,
  blockSize: 15,
  mode: 'solid',
};

const ARROW: Annotation = {
  id: 'arrow',
  kind: 'arrow',
  color: '#ef4444',
  width: 5,
  x0: 100,
  y0: 140,
  x1: 300,
  y1: 140,
};

const INK = { id: 'note', color: '#ef4444', strokeWidth: 5, textStyle: 'pill' } as const;
const PENDING = { imgPoint: { x: 10, y: 20 }, stageX: 0, stageY: 0, value: ' bonjour ' };
const NOTHING = { annotations: [], cropBox: null, framed: false, pendingText: null };

describe('the default mask', () => {
  it('is the only one that leaves nothing to read, for the tool and for Auto-secrets', () => {
    expect(DEFAULT_BLUR_MODE).toBe('solid');
    expect(ocr).toContain('mode: DEFAULT_BLUR_MODE');
  });

  it('says on the buttons which styles are not for a secret', () => {
    const hints = Object.fromEntries(BLUR_MODES.map((mode) => [mode.id, mode.hint]));
    expect(hints.solid).toContain('secret');
    expect(hints.mosaic).toContain('esthétique seulement');
    expect(hints.soft).toContain('esthétique seulement');
    expect(dock).toContain('title={m.hint}');
  });
});

describe('drawing a second mask', () => {
  it('never grabs the first one, which stays selected after being drawn', () => {
    expect(mayGrabSelected('blur')).toBe(false);
    expect(mayGrabSelected('select')).toBe(true);
    expect(mayGrabSelected('arrow')).toBe(true);
  });
});

describe('the eraser', () => {
  it('takes a drawing from nearby, but a mask only from inside', () => {
    expect(eraserTarget([ARROW], { x: 200, y: 128 })).toBe('arrow');
    expect(eraserTarget([MASK], { x: 200, y: 128 })).toBeUndefined();
    expect(eraserTarget([MASK], { x: 200, y: 110 })).toBe('mask');
  });

  it('erases the arrow and spares the mask when both are within reach', () => {
    expect(eraserTarget([ARROW, MASK], { x: 200, y: 125 })).toBe('arrow');
  });
});

describe('leaving the editor', () => {
  it('has nothing to ask when nothing was done', () => {
    expect(hasUnsavedWork(NOTHING)).toBe(false);
    expect(hasUnsavedWork({ ...NOTHING, pendingText: { ...PENDING, value: '  ' } })).toBe(false);
  });

  it('asks for a mask, a crop, a frame and a note still being typed', () => {
    expect(hasUnsavedWork({ ...NOTHING, annotations: [MASK] })).toBe(true);
    expect(hasUnsavedWork({ ...NOTHING, cropBox: { x: 0, y: 0, w: 40, h: 40 } })).toBe(true);
    expect(hasUnsavedWork({ ...NOTHING, framed: true })).toBe(true);
    expect(hasUnsavedWork({ ...NOTHING, pendingText: PENDING })).toBe(true);
  });
});

describe('the note still in its field', () => {
  it('goes into the saved image', () => {
    const [mask, note] = withPendingText([MASK], PENDING, INK);
    expect(mask).toBe(MASK);
    expect(note).toMatchObject({ kind: 'text', text: 'bonjour', x: 10, y: 20 });
  });

  it('changes nothing when it is empty or closed', () => {
    expect(withPendingText([MASK], null, INK)).toEqual([MASK]);
    expect(withPendingText([MASK], { ...PENDING, value: ' ' }, INK)).toEqual([MASK]);
  });

  it('replaces the note being edited, and removes it once emptied', () => {
    const [note] = withPendingText([], PENDING, INK);
    if (!note) throw new Error('no note');
    const editing = { ...PENDING, editingId: 'note', value: 'salut' };
    expect(withPendingText([note], editing, INK)[0]).toMatchObject({ id: 'note', text: 'salut' });
    expect(withPendingText([note], { ...editing, value: '' }, INK)).toEqual([]);
  });
});

describe('what a mask covers stays out of the copied text', () => {
  it('lists every mask, whatever its look, and nothing else', () => {
    const mosaic: Annotation = { ...MASK, id: 'mosaic', mode: 'mosaic' };
    expect(hiddenAreas([MASK, ARROW, mosaic])).toHaveLength(2);
  });

  it('puts the corners in order when the mask was drawn from right to left', () => {
    const backwards: Annotation = { ...MASK, x: 300, y: 120, w: -200, h: -20 };
    expect(hiddenAreas([backwards])).toEqual([{ x: 100, y: 100, w: 200, h: 20 }]);
  });

  it('sends them with the request', () => {
    expect(ocr).toContain('ocrTrayItem(itemId, true, hiddenAreas(annotations))');
  });

  it('keeps the capture out of the batch until its masks are saved', () => {
    expect(editor).toMatch(/if \(!unsaved\) return;\s*setUnsavedCapture\(item\.id\)/);
    expect(editor).toMatch(/return \(\) => \{\s*setUnsavedCapture\(null\)/);
  });

  it('does not pin the saved file while masks are waiting to be saved', () => {
    expect(editor).toMatch(/onPin=\{\(\) => \{[^}]*if \(unsaved\)/);
  });
});
