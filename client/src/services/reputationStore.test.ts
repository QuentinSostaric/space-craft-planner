import { afterEach, expect, it, vi } from 'vitest';
import { importPlannerRanks, plannerKey, readReputationStore, saveRank } from './reputationStore';

const track = { key: 'faction-standing', intelTrackId: 'faction:standing' };
const planner = { buildNumber: '123', intelTrackId: track.intelTrackId };
const key = plannerKey(planner.buildNumber, track.intelTrackId);
const settings = { target: '100', mode: 'time', duration: '8', overrides: { patrol: 12 } };

it.each(['entered', 'imported'])('does not reimport a deleted %s rank or reset the route settings', (source) => {
  localStorage.setItem(key, JSON.stringify(settings));
  if (source === 'entered') {
    saveRank(track.key, 25, planner);
  } else {
    localStorage.setItem(key, JSON.stringify({ ...settings, current: 25 }));
    importPlannerRanks(planner.buildNumber, [track]);
  }
  expect(readReputationStore().saved[track.key].value).toBe(25);

  saveRank(track.key, null, planner);
  importPlannerRanks(planner.buildNumber, [track]);
  expect(readReputationStore().saved[track.key]).toBeUndefined();
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(settings);
});

it('keeps points edited separately in the planner when removing the entered rank', () => {
  saveRank(track.key, 25, planner);
  const edited = { ...settings, current: '45' };
  localStorage.setItem(key, JSON.stringify(edited));

  saveRank(track.key, null, planner);
  importPlannerRanks(planner.buildNumber, [track]);
  expect(readReputationStore().saved[track.key]).toBeUndefined();
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(edited);
});

afterEach(() => vi.restoreAllMocks());

it('keeps unsaved changes in memory while storage is full until a later write succeeds', () => {
  saveRank(track.key, 25, planner);
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Storage full', 'QuotaExceededError');
  });

  saveRank(track.key, 30, planner);
  const unsaved = readReputationStore();
  expect(unsaved.saved[track.key].value).toBe(30);
  expect(readReputationStore()).toBe(unsaved);

  write.mockRestore();
  saveRank('other-track', 3);
  const persisted = JSON.parse(localStorage.getItem('itemfab:reputation:v1')!);
  expect(persisted.saved[track.key].value).toBe(30);
  expect(persisted.saved['other-track'].value).toBe(3);
});

it('preserves the last known state if storage access is denied and accepts subsequent external changes', () => {
  saveRank(track.key, 25, planner);
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('Access denied', 'SecurityError');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Access denied', 'SecurityError');
  });

  saveRank('other-track', 3);
  expect(readReputationStore().saved).toMatchObject({ [track.key]: { value: 25 }, 'other-track': { value: 3 } });

  vi.restoreAllMocks();
  localStorage.setItem('itemfab:reputation:v1', JSON.stringify({ saved: { external: { value: 9, at: '2026-01-01' } } }));
  expect(readReputationStore().saved).toEqual({ external: { value: 9, at: '2026-01-01' } });
});
