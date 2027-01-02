/*
 * An on/off setting drawn as a switch.
 *
 * It replaces a button whose label was the current state: « Activé » on a
 * button reads as an action as much as a fact. Here the word sits beside the
 * track, as Windows settings do, and only the track looks pressable.
 */
import { useState } from 'react';

import { t } from '../i18n/translate';

interface SwitchProps {
  readonly checked: boolean;
  /** What is being switched. Read aloud; the state comes from aria-checked. */
  readonly label: string;
  readonly onToggle: () => void;
}

export default function Switch({ checked, label, onToggle }: SwitchProps) {
  // The halo answers a gesture. Without this, every setting already on would
  // flash each time the page opens.
  const [touched, setTouched] = useState(false);

  return (
    <button
      type="button"
      role="switch"
      className={touched ? 'c-switch is-touched' : 'c-switch'}
      aria-checked={checked}
      aria-label={label}
      onClick={() => {
        setTouched(true);
        onToggle();
      }}
    >
      {/* Both words share one cell, so the widest sets the width: a shorter word
          would rewrap the description and move the switch as it is clicked. */}
      <span className="c-switch__state" aria-hidden="true">
        <span>{t('Activé')}</span>
        <span>{t('Désactivé')}</span>
      </span>
      <span className="c-switch__track" aria-hidden="true">
        <span className="c-switch__knob" />
      </span>
    </button>
  );
}
