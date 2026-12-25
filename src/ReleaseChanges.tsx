import { CHANGE_LABELS } from './changelog';
import type { Change } from './changelog';
import { UI_STRINGS } from './strings';

import './studio/studio.css';

/** The lines of one version, each with its kind in words and not only in colour. */
export default function ReleaseChanges({ changes }: { readonly changes: readonly Change[] }) {
  return (
    <ul className="s-changes">
      {changes.map((change) => (
        <li key={change.text} className="s-changes__item">
          <span className={change.type === 'new' ? 's-badge s-badge--accent' : 's-badge'}>
            {UI_STRINGS[CHANGE_LABELS[change.type]]}
          </span>
          <span>{change.text}</span>
        </li>
      ))}
    </ul>
  );
}
