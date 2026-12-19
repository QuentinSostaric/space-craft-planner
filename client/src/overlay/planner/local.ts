import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore, type SetStateAction } from 'react';
import type { PlannerPrefs } from './protocol';

// The desktop planner and the HUD bridge live in the same main webview.
// Storage events alone do not reach the document that made the change.
const fallback = new Map<string, string>();
function read(key: string) {
  if (fallback.has(key)) return fallback.get(key)!;
  try { return localStorage.getItem(key); } catch { return null; }
}

function parse<T>(raw: string | null, initial: T): T {
  if (raw !== null) {
    try {
      const value = JSON.parse(raw);
      if (value && typeof value === 'object' && Array.isArray(value) === Array.isArray(initial)) return value;
    } catch { /* Discard malformed local data. */ }
  }
  return initial;
}

export function usePlannerLocal<T>(key: string, initial: T) {
  const initialRef = useRef(initial);
  const event = 'itemfab:changed:' + key;
  const subscribe = useCallback((listener: () => void) => {
    window.addEventListener(event, listener);
    window.addEventListener('storage', listener);
    return () => {
      window.removeEventListener(event, listener);
      window.removeEventListener('storage', listener);
    };
  }, [event]);
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const value = useMemo(() => parse(raw, initialRef.current), [raw]);
  const write = useCallback((action: SetStateAction<T>) => {
    const previous = read(key);
    const next = typeof action === 'function'
      ? (action as (value: T) => T)(parse(previous, initialRef.current)) : action;
    const json = JSON.stringify(next);
    if (json === previous) return;
    try {
      localStorage.setItem(key, json);
      fallback.delete(key);
    } catch { fallback.set(key, json); }
    window.dispatchEvent(new Event(event));
  }, [key, event]);
  useEffect(() => {
    if (read(key) === null && Array.isArray(initialRef.current)) write(initialRef.current);
  }, [key, write]);
  return [value, write] as const;
}

export function usePlannerPrefs() {
  return usePlannerLocal<PlannerPrefs>('itemfab:quest:planner', { pin: null, visible: true, showTask: true, sources: true });
}
