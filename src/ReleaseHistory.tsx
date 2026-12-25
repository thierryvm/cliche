/* Every published version, newest first: the « Nouveautés » tab of the help. */

import { History } from 'lucide-react';

import ReleaseChanges from './ReleaseChanges';
import { formatReleaseDate, RELEASES } from './changelog';
import { UI_STRINGS } from './strings';

import './studio/studio.css';

export default function ReleaseHistory({ installed }: { readonly installed: string }) {
  return (
    <section className="s-panel" aria-labelledby="release-history-title">
      <div className="s-panel__title-row">
        <History size={18} strokeWidth={2} aria-hidden="true" />
        <h2 className="s-heading" id="release-history-title">
          {UI_STRINGS.releaseHistoryHeading}
        </h2>
      </div>

      <div className="s-releases">
        {RELEASES.map((release) => (
          <article key={release.version} className="s-guide-card">
            <div className="s-guide-card__head">
              <h3 className="s-guide-card__title">
                v{release.version} · {release.title}
              </h3>
              <span className="s-guide-card__tag">
                {release.version === installed && `${UI_STRINGS.releaseInstalled} · `}
                <time dateTime={release.date}>{formatReleaseDate(release.date)}</time>
              </span>
            </div>
            <ReleaseChanges changes={release.changes} />
          </article>
        ))}
      </div>
    </section>
  );
}
