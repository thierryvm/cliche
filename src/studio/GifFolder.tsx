import { useEffect, useState, type FormEvent } from 'react';
import { Check, FolderOpen, RotateCcw } from 'lucide-react';

import { pickGifFolder, setGifDir, type StudioPrefsSnapshot } from './api';
import { t } from '../i18n/translate';

interface GifFolderProps {
  readonly prefs: StudioPrefsSnapshot | null;
  readonly onChanged: (updated: StudioPrefsSnapshot) => void;
  readonly notify: (tone: 'success' | 'danger', text: string) => void;
}

/** A folder of their own for the GIFs and the videos. Without one they go with the captures. */
export default function GifFolder({ prefs, onChanged, notify }: GifFolderProps) {
  const saved = prefs?.gifSaveDir ?? '';
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);

  useEffect(() => setDraft(saved), [saved]);

  const change = async (ask: () => Promise<StudioPrefsSnapshot | null>) => {
    setSaving(true);
    try {
      const updated = await ask();
      if (!updated) return;
      onChanged(updated);
      setDraft(updated.gifSaveDir ?? '');
      notify(
        'success',
        !updated.gifSaveDir
          ? t('Vos GIF et vidéos iront avec vos captures')
          : updated.gifSaveDir === updated.effectiveSaveDir
            ? t('Vos GIF et vidéos iront dans ce dossier, le même que vos captures')
            : t('Vos GIF et vidéos iront dans ce dossier'),
      );
    } catch (error: unknown) {
      notify('danger', error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = draft.trim();
    void change(() => setGifDir(cleaned.length > 0 ? cleaned : null));
  };

  return (
    <>
      <div className="s-setting-row__info">
        <span className="s-setting-row__label">{t('Dossier des GIF et vidéos')}</span>
        <span className="s-setting-row__desc">
          {t('Laissez vide pour les garder avec vos captures. Ceux qui existent déjà ne sont pas déplacés.')}
        </span>
      </div>
      <form className="s-path-form" onSubmit={apply}>
        <input
          type="text"
          className="s-path-input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t('Avec vos captures')}
          aria-label={t('Chemin du dossier des GIF et vidéos')}
          spellCheck={false}
        />
        <button
          type="submit"
          className="s-btn-compact s-btn-compact--primary"
          disabled={saving || !prefs || draft.trim() === saved}
        >
          <Check size={15} strokeWidth={2} aria-hidden="true" />
          <span>{t('Appliquer')}</span>
        </button>
      </form>
      <div className="s-setting-row__actions">
        <button
          type="button"
          className="s-btn-compact"
          disabled={saving || !prefs}
          onClick={() => void change(pickGifFolder)}
        >
          <FolderOpen size={15} strokeWidth={2} aria-hidden="true" />
          <span>{t('Choisir leur dossier…')}</span>
        </button>
        {saved !== '' && (
          <button
            type="button"
            className="s-btn-compact"
            disabled={saving}
            onClick={() => void change(() => setGifDir(null))}
          >
            <RotateCcw size={15} strokeWidth={2} aria-hidden="true" />
            <span>{t('Avec mes captures')}</span>
          </button>
        )}
      </div>
    </>
  );
}
