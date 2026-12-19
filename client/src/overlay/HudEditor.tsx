import { lazy, Suspense, useLayoutEffect, useState } from 'react';
import 'primereact/resources/primereact.min.css';
import 'primeicons/primeicons.css';
import { PrimeReactProvider, primeConfig } from '../ui/prime/config';
import '../ui/prime/theme.css';
import '../ui/workspace.css';
import { AppButton, AppCheckbox, AppSelect, AppToggleGroup } from '../components/ui/controls';
import { StarDeckIcon, StarDeckLabel } from './StarDeckIcon';
import iconNotice from './stardeck/LICENSE.md?raw';
import { CloseIcon } from '../ui/icons';
import { I18nScope, useI18n, type Lang } from '../i18n/I18nContext';
import { DEFAULT_MAP, DEFAULT_OPTIONS, interactionKeys } from './preferences';
import { HudContent } from './HudContent';
import StarMapSettings from './StarMapSettings';
import type { HudCustomization } from './types';
import type { PlannerAction, PlannerData } from './planner/protocol';
import './HudEditor.css';

const PlannerPanel = lazy(async () => ({ default: (await import('./planner/PlannerPanel')).PlannerPanel }));
type Tab = 'quest' | 'map' | 'planner';
type Props = {
  planner?: PlannerData | null;
  send?: (action: PlannerAction) => void;
  lang: Lang;
  value: HudCustomization;
  shortcut: string;
  returnToApp?: boolean;
  onChange: (value: HudCustomization) => void;
  onClose: () => void;
};

export function HudEditor({ lang, ...props }: Props) {
  // The controls live in their own webview. Dropdowns are portaled to body.
  useLayoutEffect(() => { document.documentElement.dataset.theme = 'dark'; }, []);
  return <PrimeReactProvider value={primeConfig}>
    <I18nScope lang={lang}>
      <EditorPanel {...props} />
    </I18nScope>
  </PrimeReactProvider>;
}

function EditorPanel({ planner, send, value, shortcut, returnToApp, onChange, onClose }: Omit<Props, 'lang'>) {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('quest');
  const loading = <p role="status">{t('Loading planner…', 'Chargement du planificateur…', 'Planer wird geladen…')}</p>;
  const { options, map, mirror } = value;
  const close = t('Close', 'Fermer', 'Schließen');
  function reset() {
    onChange({
      options: { ...DEFAULT_OPTIONS, opacity: options.opacity },
      map: { ...DEFAULT_MAP, pinned: null },
      mirror: true,
    });
  }

  return <main className="hud-editor" aria-label="ItemFab HUD">
    <header>
      <div className="hud-editor-bar">
        <h1><StarDeckIcon name="customize" size={18} /> ItemFab HUD</h1>
        <span className="hud-editor-key">{close} <kbd>{shortcut || t('Esc', 'Échap', 'Esc')}</kbd></span>
        <AppButton variant="ghost" ariaLabel={close} onClick={onClose} sx={{ width: 32, height: 32, p: 0 }}>
          <CloseIcon sx={{ fontSize: 14 }} />
        </AppButton>
      </div>
      <AppToggleGroup<Tab> value={tab} onValueChange={next => {
        if (next === tab) return;
        if (tab === 'planner') send?.({ type: 'unsubscribe' });
        if (next === 'planner') send?.({ type: 'subscribe' });
        setTab(next);
      }}
        ariaLabel={t('HUD content', 'Contenu du HUD', 'HUD-Inhalt')}
        options={[
          { value: 'quest', label: <StarDeckLabel icon="objective">{t('Quest', 'Quête', 'Auftrag')}</StarDeckLabel> },
          { value: 'map', label: <StarDeckLabel icon="map">Star Map</StarDeckLabel> },
          { value: 'planner', label: <StarDeckLabel icon="cargo">{t('Planner', 'Planificateur', 'Planer')}</StarDeckLabel> },
        ]} />
    </header>
    <div key={tab} className="hud-editor-body">
      {tab === 'planner' ? <>
        {returnToApp && <p className="hud-editor-sync">{t('Edits are saved in your ItemFab planner.',
          'Les modifications sont enregistrées dans ton planificateur ItemFab.',
          'Änderungen werden in deinem ItemFab-Planer gespeichert.')}</p>}
        <Suspense fallback={loading}>
          {planner && send ? <PlannerPanel data={planner} send={send} /> : loading}
        </Suspense>
      </> : tab === 'quest' ? <>
        <HudContent options={options} onChange={next => onChange({ ...value, options: next })} />
        <div className="hud-editor-behavior">
          {/^Win/.test(navigator.platform) && <AppSelect<number>
            label={t('Hold for interaction in game', 'Touche Interaction maintenue en jeu', 'Interaktion im Spiel halten')}
            value={options.interactionKey} options={interactionKeys}
            onValueChange={interactionKey => interactionKey !== null && onChange({ ...value, options: { ...options, interactionKey } })} />}
          <AppCheckbox checked={mirror} onCheckedChange={next => onChange({ ...value, mirror: next })}
            label={t('Show the HUD while positioning it in ItemFab',
              'Afficher le HUD pendant le placement dans ItemFab',
              'HUD beim Positionieren in ItemFab anzeigen')} />
        </div>
        <details className="hud-editor-credits sc-own-marker">
          <summary>{t('StarDeck icons', 'Icônes StarDeck', 'StarDeck-Symbole')} © Cloud Imperium Games</summary>
          <p lang="en">{iconNotice}</p>
        </details>
      </> : <StarMapSettings map={map}
        onChange={next => onChange({ ...value, map: next.mode === 'off' ? { ...next, pinned: null } : next })} />}
    </div>
    <footer>
      {tab === 'planner' ? <AppButton size="sm" variant="ghost" disabled={!planner} onClick={() => send?.({ type: 'open' })}>
        <StarDeckLabel icon="navigate">{t('Open in ItemFab', 'Ouvrir dans ItemFab', 'In ItemFab öffnen')}</StarDeckLabel>
      </AppButton> : <AppButton size="sm" variant="ghost" onClick={reset}>
        <StarDeckLabel icon="reset">{t('Reset content', 'Réinitialiser le contenu', 'Inhalt zurücksetzen')}</StarDeckLabel>
      </AppButton>}
      <AppButton variant="primary" onClick={onClose}>
        {returnToApp ? t('Back to ItemFab', 'Retour à ItemFab', 'Zurück zu ItemFab')
          : t('Back to game', 'Retour au jeu', 'Zurück zum Spiel')}
      </AppButton>
    </footer>
  </main>;
}
