import { useSyncExternalStore } from 'react';
import type { ContractLogEvent, SavedRank } from '../utils/reputationEstimate';

/**
 * Player reputation kept on this device: ranks the player enters, and the contract
 * notifications the desktop app reads from Game.log. The route planners read the same
 * values through their own keys, kept in step by `saveRank`.
 */

const STORAGE_KEY = 'itemfab:reputation:v1';
const CHANGE_EVENT = 'itemfab:reputation-changed';
const MAX_EVENTS = 20_000;

export interface ReputationStoreState {
  saved: Record<string, SavedRank>;
  events: ContractLogEvent[];
  scannedAt: string | null;
}

const EMPTY: ReputationStoreState = { saved: {}, events: [], scannedAt: null };
let cache: { raw: string | null; state: ReputationStoreState } | null = null;

function parse(raw: string | null): ReputationStoreState {
  if (!raw) return EMPTY;
  try {
    const value = JSON.parse(raw) as Partial<ReputationStoreState>;
    const saved: Record<string, SavedRank> = {};
    for (const [key, entry] of Object.entries(value.saved ?? {})) {
      if (entry && typeof entry.value === 'number' && Number.isFinite(entry.value) && typeof entry.at === 'string') saved[key] = { value: entry.value, at: entry.at };
    }
    const events = Array.isArray(value.events) ? value.events.filter((event): event is ContractLogEvent =>
      Boolean(event) && (event.kind === 'accepted' || event.kind === 'complete') && typeof event.title === 'string'
      && (event.at === null || typeof event.at === 'string')) : [];
    return { saved, events, scannedAt: typeof value.scannedAt === 'string' ? value.scannedAt : null };
  } catch {
    return EMPTY;
  }
}

export function readReputationStore(): ReputationStoreState {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return cache?.state ?? EMPTY;
  }
  if (cache && cache.raw === raw) return cache.state;
  const state = parse(raw);
  cache = { raw, state };
  return state;
}

function write(state: ReputationStoreState) {
  const raw = JSON.stringify(state);
  try {
    localStorage.setItem(STORAGE_KEY, raw);
    cache = { raw, state };
  } catch {
    // Keep the last known disk value for change detection, alongside the in-memory edits.
    cache = { raw: cache?.raw ?? null, state };
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === STORAGE_KEY) listener(); };
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useReputationStore(): ReputationStoreState {
  return useSyncExternalStore(subscribe, readReputationStore, () => EMPTY);
}

/** Planner keys hold `{ current, target, … }` per research track and build. */
export function plannerKey(buildNumber: string, intelTrackId: string) {
  return `itemfab:mission-route:${buildNumber}:${intelTrackId}`;
}

export function saveRank(trackKey: string, value: number | null, planner?: { buildNumber: string; intelTrackId: string | null }) {
  const state = readReputationStore();
  const saved = { ...state.saved };
  if (value === null) delete saved[trackKey];
  else saved[trackKey] = { value, at: new Date().toISOString() };
  write({ ...state, saved });
  if (planner?.intelTrackId) {
    try {
      const key = plannerKey(planner.buildNumber, planner.intelTrackId);
      const previous = JSON.parse(localStorage.getItem(key) ?? 'null') as Record<string, unknown> | null;
      if (value === null) {
        // Only numeric ranks are imported. Keep the planner's own text input and route settings.
        if (typeof previous?.current !== 'number') return;
        delete previous.current;
        localStorage.setItem(key, JSON.stringify(previous));
      } else {
        localStorage.setItem(key, JSON.stringify({ ...previous, current: value }));
      }
    } catch { /* The planner keeps its own value. */ }
  }
}

function eventKey(event: ContractLogEvent) {
  return `${event.at ?? ''}|${event.kind}|${event.title}`;
}

/** Adds log events once each (time, kind, title), oldest dropped past the cap. Returns how many were new. */
export function rememberContractEvents(events: ContractLogEvent[], scannedAt?: string): number {
  const state = readReputationStore();
  const known = new Set(state.events.map(eventKey));
  const fresh = events.filter((event) => event.title.trim() && !known.has(eventKey(event)) && known.add(eventKey(event)));
  if (!fresh.length && !scannedAt) return 0;
  const merged = [...state.events, ...fresh].sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')).slice(-MAX_EVENTS);
  write({ ...state, events: merged, scannedAt: scannedAt ?? state.scannedAt });
  return fresh.length;
}

/** Ranks saved before this store existed, in the planners' keys, become dated entries once. */
export function importPlannerRanks(buildNumber: string, tracks: Array<{ key: string; intelTrackId: string | null }>) {
  const state = readReputationStore();
  const saved = { ...state.saved };
  let changed = false;
  for (const track of tracks) {
    if (!track.intelTrackId || saved[track.key]) continue;
    try {
      const stored = JSON.parse(localStorage.getItem(plannerKey(buildNumber, track.intelTrackId)) ?? 'null') as { current?: unknown } | null;
      if (stored && typeof stored.current === 'number' && Number.isFinite(stored.current) && stored.current > 0) {
        saved[track.key] = { value: stored.current, at: new Date().toISOString() };
        changed = true;
      }
    } catch { /* Ignore unreadable planner state. */ }
  }
  if (changed) write({ ...state, saved });
}
