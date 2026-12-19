import { createContext, useContext, useEffect, useEffectEvent, type ReactNode } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { usePlannerPrefs } from '../../overlay/planner/local';
import type { PlannerPin } from '../../overlay/planner/protocol';
import { StarDeckIcon } from '../../overlay/StarDeckIcon';
import { isTauriRuntime } from '../../services/apiBaseUrl';
import { AppButton } from '../ui/controls';

type Prefs = ReturnType<typeof usePlannerPrefs>;
const PinContext = createContext<Prefs | null>(null);

// Subscribe once for the whole queue, including long resource and task lists.
export function PlannerPinScope({ children }: { children: ReactNode }) {
  const prefs = usePlannerPrefs();
  return <PinContext.Provider value={prefs}>{children}</PinContext.Provider>;
}

type PinProps = PlannerPin & { name: string };
export function PlannerPinButton(props: PinProps) {
  const prefs = useContext(PinContext);
  if (!isTauriRuntime()) return null;
  return prefs ? <PinControl {...props} prefs={prefs} /> : <StandalonePin {...props} />;
}

function StandalonePin(props: PinProps) {
  const prefs = usePlannerPrefs();
  return <PinControl {...props} prefs={prefs} />;
}

function PinControl({ kind, id, name, prefs: [{ pin }, setPrefs] }: PinProps & { prefs: Prefs }) {
  const { t } = useI18n();
  const active = pin?.kind === kind && pin.id === id;
  const label = active ? t('Unpin from HUD', 'Détacher du HUD', 'Vom HUD lösen')
    : t('Pin to HUD', 'Épingler au HUD', 'Im HUD anheften');
  return <AppButton className="planner-hud-pin" variant="ghost" size="sm" title={label}
    ariaLabel={label + ' · ' + name} ariaPressed={active} onClick={(event) => {
      event.stopPropagation();
      setPrefs((previous) => active ? { ...previous, pin: null } : { ...previous, visible: true, pin: { kind, id } });
    }}>
    <StarDeckIcon name="objective" size={17} />
  </AppButton>;
}

// Read the pin on entry or an explicit handoff. Changing it while browsing
// should not switch tabs, interrupt an edit or clear the user's search.
export function usePlannerOpen(onOpen: (pin: PlannerPin) => void, scroll = false) {
  const [{ pin }] = usePlannerPrefs();
  const desktopPin = isTauriRuntime() ? pin : null;
  const reopen = useEffectEvent(() => {
    if (desktopPin) onOpen(desktopPin);
  });
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let frame = 0;
    const reveal = () => {
      if (!scroll) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        document.querySelector('.planner-hud-pin[aria-pressed="true"]')?.scrollIntoView?.({ block: 'center' });
      });
    };
    const open = () => { reopen(); reveal(); };
    if (window.location.hash === '#planner-production') reveal();
    window.addEventListener('itemfab:planner-open', open);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('itemfab:planner-open', open);
    };
  }, [scroll]);
  return desktopPin;
}
