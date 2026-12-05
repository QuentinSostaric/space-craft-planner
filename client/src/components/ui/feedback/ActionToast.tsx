import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

/**
 * Short confirmation shown after a user action (favourite, inventory, planner,
 * comparison). An action that removes something offers an undo for a few
 * seconds instead of asking for confirmation first.
 */
export interface ActionToastInput {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Milliseconds before the toast hides itself. Defaults to 4 s, 6 s with an action. */
  duration?: number;
}

interface ActiveToast extends ActionToastInput {
  id: number;
  duration: number;
}

interface ActionToastApi {
  notify: (toast: ActionToastInput) => void;
  dismiss: () => void;
}

const noop: ActionToastApi = { notify: () => undefined, dismiss: () => undefined };
const ActionToastContext = createContext<ActionToastApi>(noop);

export function useActionToast(): ActionToastApi {
  return useContext(ActionToastContext);
}

export function ActionToastProvider({ children, closeLabel }: { children: ReactNode; closeLabel: string }) {
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const counter = useRef(0);

  const dismiss = useCallback(() => setToast(null), []);
  const notify = useCallback((input: ActionToastInput) => {
    counter.current += 1;
    setToast({ ...input, id: counter.current, duration: input.duration ?? (input.onAction ? 6000 : 4000) });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast((current) => (current?.id === toast.id ? null : current)), toast.duration);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const api = useMemo(() => ({ notify, dismiss }), [notify, dismiss]);

  return (
    <ActionToastContext.Provider value={api}>
      {children}
      <div className="action-toast-region" role="status" aria-live="polite">
        {toast && (
          <div key={toast.id} className="action-toast">
            <svg className="action-toast-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="action-toast-message">{toast.message}</span>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                className="action-toast-action"
                onClick={() => {
                  toast.onAction?.();
                  setToast(null);
                }}
              >
                {toast.actionLabel}
              </button>
            )}
            <button type="button" className="action-toast-close" aria-label={closeLabel} onClick={dismiss}>
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
            <span className="action-toast-timer" style={{ animationDuration: `${toast.duration}ms` }} aria-hidden="true" />
          </div>
        )}
      </div>
    </ActionToastContext.Provider>
  );
}
