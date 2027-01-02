/** « Faire connaître Cliché »: copies a short message with the address of the site. */

import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';

import { language } from '../../i18n/language';
import { t } from '../../i18n/translate';

/** Nothing is added to the address: nobody can tell where a visitor comes from. */
const SITE = language() === 'en' ? 'https://clichestudio.dev/en/' : 'https://clichestudio.dev/';

export default function SpreadTheWord() {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (state !== 'copied') return;
    const timer = window.setTimeout(() => setState('idle'), 4000);
    return () => window.clearTimeout(timer);
  }, [state]);

  const message = t('J’utilise Cliché Studio pour mes captures d’écran : il les annote, masque les secrets et colle tout d’un coup. Libre, gratuit, et tout reste sur l’ordinateur. {site}', { site: SITE });

  return (
    <section className="s-spread" aria-label={t('Faire connaître Cliché')}>
      <span>{t('Cliché vous rend service ? Parlez-en autour de vous.')}</span>
      <button
        type="button"
        className="s-btn-compact"
        title={message}
        onClick={() => {
          navigator.clipboard.writeText(message).then(
            () => setState('copied'),
            () => setState('failed'),
          );
        }}
      >
        {state === 'copied' ? (
          <Check size={14} strokeWidth={2} aria-hidden="true" />
        ) : (
          <Copy size={14} strokeWidth={2} aria-hidden="true" />
        )}
        <span aria-live="polite">
          {state === 'copied' ? t('Message copié') : t('Copier un message avec le lien')}
        </span>
      </button>
      {state === 'failed' && <span role="alert">{t('Copie impossible : l’adresse est {site}', { site: SITE })}</span>}
    </section>
  );
}
