/**
 * « Avant de partager une capture » - the help page's guide to masking and
 * sharing safely. Wording and search live in `sharing-guide.ts`; this file
 * draws them with the cards and notes the help page already uses.
 */

import {
  AlertTriangle,
  ClipboardList,
  FolderOpen,
  KeyRound,
  Layers,
  Save,
  ScanText,
  ShieldAlert,
  SquareDashed,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import {
  SHARING_GUIDE_LEAK,
  SHARING_GUIDE_TITLE,
  SHARING_GUIDE_WARNING,
  matchingSharingTips,
  typeset,
} from './sharing-guide';
import type { SharingTipId } from './sharing-guide';

const TIP_ICONS: Readonly<Record<SharingTipId, LucideIcon>> = {
  'auto-secrets-limits': ScanText,
  'solid-mask': SquareDashed,
  'save-the-mask': Save,
  'check-the-batch': Layers,
  'plain-files': FolderOpen,
  'clipboard-history': ClipboardList,
};

interface SharingGuideProps {
  /** Trimmed and lowercased; empty when nobody is searching. */
  readonly query: string;
}

export default function SharingGuide({ query }: SharingGuideProps) {
  const tips = matchingSharingTips(query);
  if (tips.length === 0) return null;

  return (
    <section className="s-panel" aria-label={SHARING_GUIDE_TITLE}>
      <div className="s-panel__title-row">
        <ShieldAlert size={18} strokeWidth={2} aria-hidden="true" />
        <h2 className="s-heading">{SHARING_GUIDE_TITLE}</h2>
      </div>

      <div className="c-note c-note--warning" role="note">
        <AlertTriangle className="c-btn__glyph" strokeWidth={2} aria-hidden="true" />
        <span>{typeset(SHARING_GUIDE_WARNING)}</span>
      </div>

      <div className="s-guide-grid">
        {tips.map((tip) => {
          const IconComp = TIP_ICONS[tip.id];
          return (
            <article key={tip.id} className="s-guide-card">
              <div className="s-guide-card__head">
                <div className="s-guide-card__head-left">
                  <IconComp size={17} strokeWidth={2} aria-hidden="true" />
                  <h3 className="s-guide-card__title">{typeset(tip.title)}</h3>
                </div>
                <span className="s-guide-card__tag">{tip.tag}</span>
              </div>
              <p className="s-guide-card__body">{typeset(tip.body)}</p>
              <p className="s-guide-card__example">
                <strong>{typeset(`${tip.actionLabel} :`)}</strong> {typeset(tip.action)}
              </p>
            </article>
          );
        })}
      </div>

      <div className="c-note" role="note">
        <KeyRound className="c-btn__glyph" strokeWidth={2} aria-hidden="true" />
        <span>{typeset(SHARING_GUIDE_LEAK)}</span>
      </div>
    </section>
  );
}
