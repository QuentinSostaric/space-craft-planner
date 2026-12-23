import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useScLogWatcher } from './useScLogWatcher';
vi.hoisted(() => vi.resetModules());
const mocks = vi.hoisted(() => ({
  invoke: vi.fn(), listeners: new Map<string, (event: { payload: unknown }) => void>(),
  queue: vi.fn(), save: vi.fn(), fetch: vi.fn(), dataset: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async (name, callback) => { mocks.listeners.set(name, callback); return () => mocks.listeners.delete(name); }) }));
vi.mock('../services/apiBaseUrl', () => ({ isTauriRuntime: () => true }));
vi.mock('../store/CraftContext', () => ({ useCraft: () => ({ blueprints: [{ id: 'ptu-id', name: 'Shared name' }], activeDataset: { channel: 'ptu' } }) }));
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user' }, queueAccountStateUpdate: mocks.queue, accountDatasetScope: 'ptu' }) }));
vi.mock('../services/authService', () => ({ fetchCurrentAccount: mocks.fetch, saveCurrentAccountState: mocks.save }));
vi.mock('../services/gameDataService', () => ({ fetchPublishedDataset: mocks.dataset }));
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.listeners.clear();
  mocks.invoke.mockImplementation(async (command) => command === 'get_watcher_status' ? { running: false, channelPath: null } : false);
  mocks.fetch.mockResolvedValue({ providerUserId: 'user', favoriteBlueprintIds: [], inventoryBlueprintIds: ['existing'], planner: {} });
  mocks.dataset.mockResolvedValue({ blueprints: [{ id: 'live-id', name: 'Shared name' }] });
  mocks.save.mockResolvedValue({});
});
it('stores LIVE detections in LIVE while browsing PTU', async () => {
  renderHook(() => useScLogWatcher());
  await act(async () => { mocks.listeners.get('sc-log-new-blueprints')!({ payload: ['Shared name'] }); });
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ inventoryBlueprintIds: ['existing', 'live-id'] }), 'live'));
  expect(mocks.queue).not.toHaveBeenCalled();
  expect(JSON.parse(localStorage.getItem('sc-log-blueprint-names-v1')!)).toEqual({ live: ['Shared name'] });
});
it('refuses to merge LIVE detections into a different session', async () => {
  mocks.fetch.mockResolvedValueOnce({ providerUserId: 'other', inventoryBlueprintIds: [], planner: {} });
  const { result } = renderHook(() => useScLogWatcher());
  await act(async () => { mocks.listeners.get('sc-log-new-blueprints')!({ payload: ['Shared name'] }); });
  await waitFor(() => expect(result.current.error).toContain('account'));
  expect(mocks.save).not.toHaveBeenCalled();
});
it('exposes native read errors and stops displaying a running watcher', async () => {
  const { result } = renderHook(() => useScLogWatcher());
  await act(async () => { await result.current.start('Z:/Custom/LIVE'); });
  expect(result.current.running).toBe(true);
  act(() => mocks.listeners.get('sc-log-error')!({ payload: 'Unable to read Game.log: Access denied' }));
  expect(result.current.running).toBe(false);
  expect(result.current.error).toContain('Access denied');
});

it('keeps auto-start off when browser storage is blocked', async () => {
  const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('Blocked', 'SecurityError');
  });
  try {
    const { result } = renderHook(() => useScLogWatcher());
    await waitFor(() => expect(result.current.autoStartEnabled).toBe(false));
  } finally {
    read.mockRestore();
  }
});

it('honors disabling auto-start for the current session when persistence fails', async () => {
  localStorage.setItem('sc-log-watcher-auto', 'true');
  const { result } = renderHook(() => useScLogWatcher());
  expect(result.current.autoStartEnabled).toBe(true);
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Blocked', 'SecurityError');
  });
  try {
    await act(async () => { result.current.setAutoStart(false); });
    expect(result.current.autoStartEnabled).toBe(false);
    expect(result.current.error).toContain('preference');
  } finally {
    write.mockRestore();
  }
});

it('reports a full local cache without dropping a detected blueprint from the account', async () => {
  const { result } = renderHook(() => useScLogWatcher());
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  try {
    await act(async () => { mocks.listeners.get('sc-log-new-blueprints')!({ payload: ['Shared name'] }); });
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
    expect(result.current.error).toContain('cache');
  } finally {
    write.mockRestore();
  }
});
