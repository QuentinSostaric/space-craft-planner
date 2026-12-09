import { useEffect, useSyncExternalStore } from 'react';

/** One segment of the workspace trail. The last segment is the current page and has no link. */
export interface Crumb {
  label: string;
  href?: string;
}

/** What a page registers: its segments, and an optional note shown at the right of the trail. */
export interface Trail {
  crumbs: Crumb[];
  note?: string;
}

let trail: Trail | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The trail a page registered, or null when the toolbar should show its section only. */
export function useBreadcrumbTrail(): Trail | null {
  return useSyncExternalStore(subscribe, () => trail, () => null);
}

/**
 * Registers the segments after "Item Fabricator" for the page being shown.
 * Labels match the page titles, so the trail and the heading never disagree.
 */
export function useBreadcrumb(crumbs: Crumb[] | null, note?: string) {
  const key = crumbs ? JSON.stringify({ crumbs, note }) : '';
  useEffect(() => {
    if (!key) return undefined;
    const registered = JSON.parse(key) as Trail;
    trail = registered;
    emit();
    return () => {
      if (trail === registered) {
        trail = null;
        emit();
      }
    };
  }, [key]);
}
