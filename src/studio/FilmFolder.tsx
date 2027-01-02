import { useEffect, useState, type FormEvent } from 'react';
import { Check, FolderOpen, RotateCcw } from 'lucide-react';

import { pickFilmFolder, setFilmDir, type StudioPrefsSnapshot } from './api';
import { t } from '../i18n/translate';

interface FilmFolderProps {
  /** The folder of the videos, or of the GIFs. */
  readonly video: boolean;
  readonly prefs: StudioPrefsSnapshot | null;
  readonly onChanged: (updated: StudioPrefsSnapshot) => void;
  readonly notify: (tone: 'success' | 'danger', text: string) => void;
}

function words(video: boolean) {
  return video
    ? {
        title: t('Dossier des vidéos'),
        path: t('Chemin du dossier des vidéos'),
        choose: t('Choisir un dossier pour les vidéos…'),
        withCaptures: t('Vos vidéos iront avec vos captures'),
        same: t('Vos vidéos iront dans ce dossier, le même que vos captures'),
        apart: t('Vos vidéos iront dans ce dossier'),
      }
    : {
        title: t('Dossier des GIF'),
        path: t('Chemin du dossier des GIF'),
        choose: t('Choisir un dossier pour les GIF…'),
        withCaptures: t('Vos GIF iront avec vos captures'),
        same: t('Vos GIF iront dans ce dossier, le même que vos captures'),
        apart: t('Vos GIF iront dans ce dossier'),
      };
}

/** A folder of their own for the GIFs, or for the videos. Without one they go with the captures. */
export default function FilmFolder({ video, prefs, onChanged, notify }: FilmFolderProps) {
  const say = words(video);
  const folderOf = (from: StudioPrefsSnapshot | null) =>
    (video ? from?.videoSaveDir : from?.gifSaveDir) ?? '';
  const saved = folderOf(prefs);
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);

  useEffect(() => setDraft(saved), [saved]);

  const change = async (ask: () => Promise<StudioPrefsSnapshot | null>) => {
    setSaving(true);
    try {
      const updated = await ask();
      if (!updated) return;
      onChanged(updated);
      const folder = folderOf(updated);
      setDraft(folder);
      notify(
        'success',
        folder === ''
          ? say.withCaptures
          : folder === updated.effectiveSaveDir
            ? say.same
            : say.apart,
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
    void change(() => setFilmDir(video, cleaned.length > 0 ? cleaned : null));
  };

  return (
    <>
      <div className="s-setting-row__info">
        <span className="s-setting-row__label">{say.title}</span>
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
          aria-label={say.path}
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
          onClick={() => void change(() => pickFilmFolder(video))}
        >
          <FolderOpen size={15} strokeWidth={2} aria-hidden="true" />
          <span>{say.choose}</span>
        </button>
        {saved !== '' && (
          <button
            type="button"
            className="s-btn-compact"
            disabled={saving}
            onClick={() => void change(() => setFilmDir(video, null))}
          >
            <RotateCcw size={15} strokeWidth={2} aria-hidden="true" />
            <span>{t('Avec mes captures')}</span>
          </button>
        )}
      </div>
    </>
  );
}
