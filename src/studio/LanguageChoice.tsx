import { useState } from 'react';
import { Monitor } from 'lucide-react';

import type { LanguagePreference } from '../i18n/language';
import { t } from '../i18n/translate';
import { saveLanguage, type StudioPrefsSnapshot } from './api';

interface LanguageChoiceProps {
  readonly prefs: StudioPrefsSnapshot | null;
  readonly notify: (tone: 'success' | 'danger', text: string) => void;
}

// Each language under its own name: somebody lost in the other one finds theirs.
const CHOICES: readonly { readonly id: LanguagePreference; readonly label: string }[] = [
  { id: 'system', label: t('Système') },
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'English' },
];

export default function LanguageChoice({ prefs, notify }: LanguageChoiceProps) {
  const [saving, setSaving] = useState(false);

  const choose = async (next: LanguagePreference) => {
    if (next === prefs?.language) return;
    setSaving(true);
    try {
      await saveLanguage(next);
      // Many labels are read once, when their module is loaded.
      window.location.reload();
    } catch (error: unknown) {
      setSaving(false);
      notify('danger', error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="s-setting-row">
      <div className="s-setting-row__info">
        <span className="s-setting-row__label">{t("Langue de l'interface")}</span>
        <span className="s-setting-row__desc">
          {t("L'application se recharge aussitôt dans la langue choisie. « Système » suit celle de votre ordinateur.")}
        </span>
      </div>
      <div className="s-segmented" role="group" aria-label={t('Choix de la langue')}>
        {CHOICES.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className="s-segmented__btn"
            lang={id === 'system' ? undefined : id}
            aria-pressed={prefs?.language === id}
            disabled={saving || !prefs}
            onClick={() => void choose(id)}
          >
            {id === 'system' && <Monitor size={14} strokeWidth={2} aria-hidden="true" />}
            <span>{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
