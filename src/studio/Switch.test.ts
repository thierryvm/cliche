import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import Switch from './Switch';

const draw = (checked: boolean) =>
  renderToStaticMarkup(
    createElement(Switch, { checked, label: 'Launch at startup', onToggle: () => undefined }),
  );

describe('Switch', () => {
  it('announces a switch, its name and its state', () => {
    expect(draw(true)).toContain('role="switch"');
    expect(draw(true)).toContain('aria-label="Launch at startup"');
    expect(draw(true)).toContain('aria-checked="true"');
    expect(draw(false)).toContain('aria-checked="false"');
  });

  it('does not flash a setting that was already on', () => {
    expect(draw(true)).not.toContain('is-touched');
  });
});
