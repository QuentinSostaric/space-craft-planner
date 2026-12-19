import { useEffect, useRef, useState } from 'react';
import { AppButton } from '../components/ui/controls';
import { useI18n } from '../i18n/I18nContext';
import { Box, FONT_MONO } from '../ui/system';

export const DEFAULT_SHORTCUT = 'F8';
export const DEFAULT_FOLD_SHORTCUT = 'F9';
const EDIT_KEY = 'itemfab:quest:shortcut';
const FOLD_KEY = 'itemfab:quest:foldShortcut';
const VERSION_KEY = 'itemfab:quest:shortcutVersion';

// Keep this in sync with overlay/hotkey.rs. An ordinary typing key needs a
// modifier, and the OS close-window shortcut must remain available.
export function validShortcut(value: unknown): value is string {
  return typeof value === 'string'
    && /^(?:Ctrl\+)?(?:Shift\+)?(?:Alt\+)?(?:F(?:[1-9]|1[0-2])|Insert|Home|End|PageUp|PageDown|Pause|ScrollLock|[A-Z0-9])$/.test(value)
    && !value.endsWith('Alt+F4')
    && (!/(?:^|\+)[A-Z0-9]$/.test(value) || value.includes('Ctrl+') || value.includes('Alt+'));
}

function readBinding(key: string) {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return validShortcut(value) ? value : null;
  } catch { return null; }
}

function readShortcuts() {
  let edit = readBinding(EDIT_KEY);
  let fold = readBinding(FOLD_KEY);
  // Only release the old defaults on the first launch after upgrading.
  // Choosing Ctrl+F8 or Ctrl+F9 again afterwards is intentional.
  try {
    if (localStorage.getItem(VERSION_KEY) === null) {
      if (edit === 'Ctrl+F8') edit = null;
      if (fold === 'Ctrl+F9') fold = null;
    }
  } catch { /* Storage is unavailable. Use the in-memory bindings. */ }
  // Prefer existing custom bindings even if they occupy a new default.
  const shortcut = edit ?? (fold === DEFAULT_SHORTCUT ? DEFAULT_FOLD_SHORTCUT : DEFAULT_SHORTCUT);
  const foldShortcut = fold && fold !== shortcut ? fold
    : shortcut === DEFAULT_FOLD_SHORTCUT ? DEFAULT_SHORTCUT : DEFAULT_FOLD_SHORTCUT;
  return { shortcut, foldShortcut };
}

export function useHudShortcuts() {
  const [shortcuts, setShortcuts] = useState(readShortcuts);
  useEffect(() => {
    try {
      localStorage.setItem(EDIT_KEY, JSON.stringify(shortcuts.shortcut));
      localStorage.setItem(FOLD_KEY, JSON.stringify(shortcuts.foldShortcut));
      localStorage.setItem(VERSION_KEY, '2');
    } catch { /* Keep both bindings for this session. */ }
  }, [shortcuts]);
  return [shortcuts, setShortcuts] as const;
}

function shortcutFromEvent(event: KeyboardEvent) {
  // WebKitGTK can report code=NumpadDivide for the dedicated Insert
  // key. The keypad location still distinguishes it from keypad Insert.
  if (event.metaKey || event.isComposing || event.getModifierState('AltGraph') || event.location === KeyboardEvent.DOM_KEY_LOCATION_NUMPAD) return null;
  // Respect letter layouts like AZERTY. The number row can produce punctuation.
  const key = /^Digit\d$/.test(event.code) ? event.code.slice(-1)
    : /^[a-z]$/.test(event.key) ? event.key.toUpperCase() : event.key;
  const shortcut = [event.ctrlKey && 'Ctrl', event.shiftKey && 'Shift', event.altKey && 'Alt', key].filter(Boolean).join('+');
  return validShortcut(shortcut) ? shortcut : null;
}

type Props = {
  value: string;
  unavailable: boolean;
  foldValue: string;
  foldUnavailable: boolean;
  onChange: (shortcut: string, foldShortcut: string) => void;
};

export function HudShortcut({ value, unavailable, foldValue, foldUnavailable, onChange }: Props) {
  const { t } = useI18n();
  const controls = useRef<HTMLElement>(null);
  const [recording, setRecording] = useState<'edit' | 'fold' | null>(null);
  const [invalid, setInvalid] = useState<'unsupported' | 'duplicate' | null>(null);

  useEffect(() => {
    if (!recording) return;
    const cancel = () => setRecording(null);
    function cancelOutside(event: PointerEvent) {
      if (!controls.current?.contains(event.target as Node)) cancel();
    }
    function capture(event: KeyboardEvent) {
      if (event.key === 'Tab') return cancel();
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') return cancel();
      if (event.repeat || ['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'].includes(event.key)) return;
      const shortcut = shortcutFromEvent(event);
      const edit = recording === 'edit';
      if (!shortcut || shortcut === (edit ? foldValue : value)) {
        setInvalid(shortcut ? 'duplicate' : 'unsupported');
        return;
      }
      if (edit) onChange(shortcut, foldValue);
      else onChange(value, shortcut);
      cancel();
    }
    // Intercept Escape before the dialog's listener, only during recording.
    window.addEventListener('keydown', capture, true);
    window.addEventListener('blur', cancel);
    window.addEventListener('pointerdown', cancelOutside);
    return () => {
      window.removeEventListener('keydown', capture, true);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('pointerdown', cancelOutside);
    };
  }, [recording, value, foldValue, onChange]);

  const rows = [
    { id: 'edit', key: value, unavailable, title: t('Mouse and editing', 'Souris et édition', 'Maus und Bearbeitung'),
      change: t('Change shortcut', 'Modifier la touche de la souris', 'Taste für die Maus ändern') },
    { id: 'fold', key: foldValue, unavailable: foldUnavailable,
      title: t('Fold / unfold HUD', 'Replier / déplier le HUD', 'HUD ein- und ausklappen'),
      change: t('Change fold shortcut', 'Modifier la touche de repli', 'Taste zum Einklappen ändern') },
  ] as const;
  const cancel = t('Cancel', 'Annuler', 'Abbrechen');
  const defaults = value === DEFAULT_SHORTCUT && foldValue === DEFAULT_FOLD_SHORTCUT;
  return <Box sx={{ display: 'grid', gap: 1.25, minWidth: 0 }}>
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
      <strong>{t('HUD shortcuts', 'Raccourcis du HUD', 'HUD-Tastenkürzel')}</strong>
      {!recording && !defaults && <AppButton size="sm" variant="ghost"
        onClick={() => onChange(DEFAULT_SHORTCUT, DEFAULT_FOLD_SHORTCUT)}>
        {t('Restore shortcuts', 'Rétablir les touches', 'Tasten zurücksetzen')}
      </AppButton>}
    </Box>
    <Box ref={controls} sx={{ display: 'grid', gap: 1 }}>
      {rows.map(row => {
        const active = recording === row.id;
        return <Box key={row.id} sx={{ display: 'grid', gap: 0.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', fontSize: 13 }}>
            <Box component="span" sx={{ mr: 'auto' }}>{row.title}</Box>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 1, flexWrap: 'wrap', ml: 'auto' }}>
              <Box component="kbd" sx={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 13, px: 1, py: 0.625,
                border: '1px solid', borderColor: 'ui.borderStrong', bgcolor: 'action.hover', borderRadius: 1 }}>
                {row.key.replaceAll('+', ' + ')}
              </Box>
              <AppButton size="sm" variant={active ? 'primary' : 'secondary'} ariaPressed={active}
                ariaLabel={active ? cancel : row.change} onClick={() => { setInvalid(null); setRecording(active ? null : row.id); }}>
                {active ? cancel : t('Change', 'Modifier', 'Ändern')}
              </AppButton>
            </Box>
          </Box>
          {!active && row.unavailable && <Box role="alert" sx={{ color: 'warning.main', fontSize: 12 }}>
            {t('This shortcut is unavailable. Choose a different one.',
              'Ce raccourci est indisponible. Choisis-en un autre.',
              'Dieses Tastenkürzel ist nicht verfügbar. Wähle ein anderes.')}
          </Box>}
        </Box>;
      })}
    </Box>
    {recording ? <Box aria-live="polite" sx={{ fontSize: 13, color: invalid ? 'warning.main' : 'text.secondary' }}>
      {invalid === 'unsupported' && <strong>{t('Unsupported shortcut. ', 'Raccourci non pris en charge. ', 'Ungültiges Tastenkürzel. ')}</strong>}
      {invalid === 'duplicate' && <strong>{t('The other HUD control already uses this shortcut. Choose another. ',
        'L’autre commande du HUD utilise déjà ce raccourci. Choisis-en un autre. ',
        'Die andere HUD-Funktion verwendet dieses Tastenkürzel bereits. Wähle ein anderes. ')}</strong>}
      {t('Press a key such as F8 or Insert. For a letter or number, hold Ctrl or Alt. Esc cancels.',
        'Appuie sur une touche comme F8 ou Inser. Pour une lettre ou un chiffre, maintiens Ctrl ou Alt. Échap annule la saisie.',
        'Drücke eine Taste wie F8 oder Einfg. Halte für Buchstaben oder Ziffern Strg oder Alt gedrückt. Esc bricht ab.')}
    </Box> : <Box sx={{ color: 'text.secondary', fontSize: 13 }}>
      {t('The first shortcut shows the cursor for editing. Press it again or press Esc to return to the game. The second folds the HUD without stopping tracking.',
        'Le premier raccourci affiche la souris pour modifier le HUD. Appuie à nouveau dessus ou sur Échap pour revenir au jeu. Le second replie le HUD sans arrêter le suivi.',
        'Das erste Tastenkürzel zeigt den Mauszeiger zum Bearbeiten an. Drücke es erneut oder drücke Esc, um zum Spiel zurückzukehren. Das zweite klappt das HUD ohne Unterbrechung der Verfolgung ein.')}
    </Box>}
  </Box>;
}
