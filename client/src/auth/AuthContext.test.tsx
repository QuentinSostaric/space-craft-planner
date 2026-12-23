import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';
import { I18nScope } from '../i18n/I18nContext';
import { CraftProvider, useCraft } from '../store/CraftContext';
import { applyOptimisticAccountMutations, buildMutationStorageKey, resolveClientStorageScope, type PersistedAccountMutation } from './accountMutations';
import * as authService from '../services/authService';
import * as marketplaceService from '../services/marketplaceService';
import type { AccountDatasetScope, StoredAccount } from '../services/authService';

vi.hoisted(() => vi.resetModules());
vi.mock('../hooks/gameDataApi', () => ({ fetchPublishedDatasetIndex: async () => ({ datasets: [] }) }));
vi.mock('../services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof import('../services/authService')>(),
  fetchAuthSession: vi.fn(),
  fetchCurrentAccount: vi.fn(),
  saveCurrentAccountState: vi.fn(),
  saveAccountOnboardingState: vi.fn(),
  respondToOrganizationCraftRequestsBulk: vi.fn(),
  addAccountOrganization: vi.fn(),
  claimAccountOrganization: vi.fn(),
  saveAccountInventoryResources: vi.fn(),
  logoutAuthSession: vi.fn(),
  deleteCurrentAccount: vi.fn(),
}));
vi.mock('../services/apiBaseUrl', () => ({
  isTauriRuntime: () => false,
  clearDesktopAuthSession: vi.fn(),
}));
vi.mock('../services/marketplaceService', async (importOriginal) => ({
  ...await importOriginal<typeof import('../services/marketplaceService')>(),
  saveMarketplacePublication: vi.fn(),
  createMarketplaceCraftRequest: vi.fn(),
  setMarketplaceBlock: vi.fn(),
}));

function accountFixture(datasetScope: AccountDatasetScope = 'live'): StoredAccount {
  return {
    accountId: 'discord_test', datasetScope, provider: 'discord', providerUserId: 'test',
    profile: { id: 'test', username: 'Citizen', displayName: 'Citizen', globalName: null, discriminator: null, avatarUrl: null },
    favoriteBlueprintIds: [], inventoryBlueprintIds: [], inventoryResources: [],
    planner: { goals: [], todoItems: [], resourceRequirements: {}, resourceProgress: {} },
    organizationBlueprintShares: {}, organizationResourceShares: {},
    sharedBlueprintIds: [], sharedResourceEntryIds: [], organizations: [],
    incomingCraftRequests: [], outgoingCraftRequests: [], rsi: null, isAdmin: false,
    lastRsiLinkAt: null, onboardingCompletedAt: null, onboardingDismissedAt: null,
    createdAt: null, updatedAt: null, lastLoginAt: null,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((complete, fail) => { resolve = complete; reject = fail; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(authService.fetchAuthSession).mockResolvedValue({ enabled: true, provider: 'discord', user: accountFixture().profile });
  vi.mocked(authService.fetchCurrentAccount).mockImplementation(async (scope) => accountFixture(scope));
  vi.mocked(authService.saveCurrentAccountState).mockImplementation(async (snapshot, scope) => ({ ...accountFixture(scope), ...snapshot }));
});
afterEach(() => vi.restoreAllMocks());

async function renderAccount() {
  const hook = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

describe('Account synchronization', () => {
  it('waits for membership to be saved before claiming an organization', async () => {
    const { result } = await renderAccount();
    const joining = deferred<StoredAccount>();
    vi.mocked(authService.addAccountOrganization).mockReturnValueOnce(joining.promise);
    vi.mocked(authService.claimAccountOrganization).mockResolvedValueOnce(accountFixture());
    await act(async () => {
      await result.current.addOrganization('group');
      await result.current.claimOrganization('group');
    });
    let flush!: Promise<void>;
    act(() => { flush = result.current.flushPendingMutations(); });
    expect(authService.addAccountOrganization).toHaveBeenCalledExactlyOnceWith('GROUP', 'live');
    expect(authService.claimAccountOrganization).not.toHaveBeenCalled();
    await act(async () => { joining.resolve(accountFixture()); await flush; });
    expect(authService.claimAccountOrganization).toHaveBeenCalledExactlyOnceWith('GROUP', 'live');
    expect(result.current.pendingMutationCount).toBe(0);
  });

  it('backs off after a partial bulk failure and retries only outstanding decisions', async () => {
    const { result } = await renderAccount();
    const bulk = vi.mocked(authService.respondToOrganizationCraftRequestsBulk);
    const account = accountFixture();
    const storageKey = buildMutationStorageKey(account.accountId, resolveClientStorageScope(window.location.origin)) + ':live';
    const pending = ['saved', 'busy', 'missing', 'invalid'].map((requestId): PersistedAccountMutation => ({
      id: requestId, accountId: account.accountId, kind: 'craft-request-decision', scope: 'command',
      createdAt: Date.now() - 10_000, flushAfterMs: 1, payload: { requestId, decision: 'accepted' },
    }));
    bulk.mockResolvedValueOnce({ account, results: [
      { requestId: 'saved', ok: true },
      { requestId: 'busy', ok: false, errorStatus: 429 },
      { requestId: 'invalid', ok: false, errorStatus: 400, error: 'Invalid request' },
    ] }).mockResolvedValueOnce({ account, results: [
      { requestId: 'busy', ok: false, errorStatus: 503 },
      { requestId: 'missing', ok: true },
    ] }).mockResolvedValueOnce({ account, results: [{ requestId: 'busy', ok: true }] });
    vi.useFakeTimers();
    try {
      localStorage.setItem(storageKey, JSON.stringify(pending));
      act(() => { window.dispatchEvent(new StorageEvent('storage', { key: storageKey })); });
      const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
      await advance(0);
      expect(bulk).toHaveBeenCalledOnce();
      expect(result.current.pendingMutationCount).toBe(2);
      await advance(1_999);
      expect(bulk).toHaveBeenCalledOnce();
      await advance(1);
      expect(bulk).toHaveBeenNthCalledWith(2, [pending[1].payload, pending[2].payload], 'live');
      await advance(3_999);
      expect(bulk).toHaveBeenCalledTimes(2);
      await advance(1);
      expect(bulk).toHaveBeenNthCalledWith(3, [pending[1].payload], 'live');
      expect(result.current.pendingMutationCount).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('hides the previous inventory while a different user’s account is loading', async () => {
    const { result } = await renderAccount();
    const incoming = deferred<StoredAccount>();
    const user = { ...accountFixture().profile, id: 'another' };
    vi.mocked(authService.fetchAuthSession).mockResolvedValueOnce({ enabled: true, provider: 'discord', user });
    vi.mocked(authService.fetchCurrentAccount).mockReturnValueOnce(incoming.promise);
    let refresh!: Promise<void>;
    act(() => { refresh = result.current.refreshSession(); });
    await waitFor(() => expect(result.current.user?.id).toBe('another'));
    expect(result.current.account).toBeNull();
    await act(async () => {
      incoming.resolve({ ...accountFixture(), accountId: 'discord_another', providerUserId: user.id, profile: user });
      await refresh;
    });
    expect(result.current.account?.accountId).toBe('discord_another');
  });

  it('resumes overdue PTU changes only once the PTU account is available', async () => {
    const { result } = await renderAccount();
    const storageKey = buildMutationStorageKey('discord_test', resolveClientStorageScope(window.location.origin));
    const pending: PersistedAccountMutation = {
      id: 'offline-ptu', kind: 'account-snapshot', scope: 'snapshot', accountId: 'discord_test',
      createdAt: Date.now() - 10_000, flushAfterMs: 1,
      payload: { favoriteBlueprintIds: ['ptu-only'], inventoryBlueprintIds: [], planner: accountFixture().planner },
    };
    localStorage.setItem(`${storageKey}:ptu`, JSON.stringify([pending]));
    const incoming = deferred<StoredAccount>();
    vi.mocked(authService.fetchCurrentAccount).mockReturnValueOnce(incoming.promise);
    act(() => result.current.setAccountDatasetScope('ptu'));
    await waitFor(() => expect(authService.fetchCurrentAccount).toHaveBeenLastCalledWith('ptu'));
    expect(authService.saveCurrentAccountState).not.toHaveBeenCalled();
    await act(async () => incoming.resolve(accountFixture('ptu')));
    await waitFor(() => expect(authService.saveCurrentAccountState).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ favoriteBlueprintIds: ['ptu-only'] }), 'ptu',
    ));
    expect(result.current.pendingMutationCount).toBe(0);
    expect(localStorage.getItem(`${storageKey}:ptu`)).toBeNull();
  });

  it('keeps the active PTU account when a LIVE onboarding request finishes late', async () => {
    const { result } = await renderAccount();
    const delayed = deferred<StoredAccount>();
    vi.mocked(authService.saveAccountOnboardingState).mockReturnValueOnce(delayed.promise);
    const save = result.current.updateOnboardingState({ completed: true });
    act(() => result.current.setAccountDatasetScope('ptu'));
    await waitFor(() => expect(result.current.account?.datasetScope).toBe('ptu'));
    await act(async () => {
      delayed.resolve({ ...accountFixture(), onboardingCompletedAt: '2026-12-01T10:00:00Z' });
      await save;
    });
    expect(result.current.account?.datasetScope).toBe('ptu');
  });

  it('preserves new inventory edits acknowledged while onboarding is pending', async () => {
    const { result } = await renderAccount();
    const delayed = deferred<StoredAccount>();
    vi.mocked(authService.saveAccountOnboardingState).mockReturnValueOnce(delayed.promise);
    const save = result.current.updateOnboardingState({ completed: true });
    act(() => result.current.queueAccountStateUpdate(
      snapshot => ({ ...snapshot, inventoryBlueprintIds: ['new-item'] }), { flushAfterMs: 60_000 },
    ));
    await act(() => result.current.flushPendingMutations());
    await act(async () => {
      delayed.resolve({ ...accountFixture(), onboardingCompletedAt: '2026-12-01T10:00:00Z' });
      await save;
    });
    expect(result.current.account?.inventoryBlueprintIds).toEqual(['new-item']);
    expect(result.current.account?.onboardingCompletedAt).toBe('2026-12-01T10:00:00Z');
  });

  it('keeps the collected amount and the method when the HUD queues both before React renders', async () => {
    const { result } = renderHook(() => ({ auth: useAuth(), craft: useCraft() }), {
      wrapper: ({ children }) => <AuthProvider><I18nScope lang="fr"><CraftProvider>
        {children}
      </CraftProvider></I18nScope></AuthProvider>,
    });
    await waitFor(() => expect(result.current.auth.account?.accountId).toBe('discord_test'));
    act(() => {
      result.current.craft.setResourceCollected('Iron', 2);
      result.current.craft.setResourceMethod('Iron', 'mining');
    });
    const expected = { collected: 2, method: 'mining' };
    expect(result.current.auth.account?.planner.resourceProgress.Iron).toEqual(expected);
    await act(() => result.current.auth.flushPendingMutations());
    expect(result.current.auth.account?.planner.resourceProgress.Iron).toEqual(expected);
  });

  it('does not publish a selection while inventory changes cannot be synchronized', async () => {
    vi.mocked(authService.saveCurrentAccountState).mockRejectedValueOnce(new Error('Offline'));
    const { result } = await renderAccount();
    act(() => result.current.queueAccountStateUpdate(snapshot => ({ ...snapshot, inventoryBlueprintIds: ['unsaved'] }), { flushAfterMs: 60_000 }));
    await act(async () => {
      await expect(result.current.updateMarketplace({ enabled: true, blueprintIds: ['unsaved'], resourceEntryIds: [] })).rejects.toThrow('Sync pending account changes');
    });
    expect(marketplaceService.saveMarketplacePublication).not.toHaveBeenCalled();
    expect(result.current.pendingMutationCount).toBe(1);
  });

  it('does not apply a delayed LIVE marketplace response to the active PTU account', async () => {
    const delayed = deferred<{ account: StoredAccount }>();
    vi.mocked(marketplaceService.saveMarketplacePublication).mockReturnValueOnce(delayed.promise);
    const { result } = await renderAccount();
    let save!: Promise<void>;
    act(() => { save = result.current.updateMarketplace({ enabled: true, blueprintIds: [], resourceEntryIds: [] }); });
    await waitFor(() => expect(marketplaceService.saveMarketplacePublication).toHaveBeenCalledWith('live', expect.objectContaining({ enabled: true })));
    act(() => result.current.setAccountDatasetScope('ptu'));
    await waitFor(() => expect(result.current.account?.datasetScope).toBe('ptu'));
    await act(async () => {
      delayed.resolve({ account: { ...accountFixture('live'), marketplace: { enabled: true, blueprintIds: ['live-private'], resourceEntryIds: [], blockedHandles: [] } } });
      await save;
    });
    expect(result.current.account?.datasetScope).toBe('ptu');
    expect(result.current.account?.marketplace?.enabled).not.toBe(true);
    expect(result.current.pendingMutationCount).toBe(0);
  });

  it('does not enqueue failed community requests for an automatic retry', async () => {
    vi.mocked(marketplaceService.createMarketplaceCraftRequest).mockRejectedValueOnce(new Error('Request already pending.'));
    const { result } = await renderAccount();
    await act(async () => {
      await expect(result.current.requestMarketplaceCraft({ blueprintId: 'rifle', ownerHandle: 'OtherCitizen' })).rejects.toThrow('already pending');
    });
    expect(result.current.pendingMutationCount).toBe(0);
    await act(async () => { await result.current.flushPendingMutations(); });
    expect(marketplaceService.createMarketplaceCraftRequest).toHaveBeenCalledTimes(1);
  });

  it('preserves an acknowledged inventory edit when an older marketplace response arrives', async () => {
    const delayed = deferred<{ account: StoredAccount }>();
    vi.mocked(marketplaceService.saveMarketplacePublication).mockReturnValueOnce(delayed.promise);
    const { result } = await renderAccount();
    let save!: Promise<void>;
    act(() => { save = result.current.updateMarketplace({ enabled: false, blueprintIds: [], resourceEntryIds: [] }); });
    await waitFor(() => expect(marketplaceService.saveMarketplacePublication).toHaveBeenCalled());
    act(() => result.current.queueAccountStateUpdate(snapshot => ({ ...snapshot, inventoryBlueprintIds: ['newer-owned'] }), { flushAfterMs: 60_000 }));
    await act(async () => { await result.current.flushPendingMutations(); });
    expect(result.current.pendingMutationCount).toBe(0);
    await act(async () => {
      delayed.resolve({ account: { ...accountFixture(), marketplace: { enabled: false, blueprintIds: [], resourceEntryIds: [], blockedHandles: [] } } });
      await save;
    });
    expect(result.current.account?.inventoryBlueprintIds).toEqual(['newer-owned']);
    expect(result.current.account?.marketplace?.enabled).toBe(false);
  });
  it('keeps a newer edit queued while an earlier snapshot finishes saving', async () => {
    const firstSave = deferred<StoredAccount>();
    vi.mocked(authService.saveCurrentAccountState).mockImplementationOnce(() => firstSave.promise);
    const { result } = await renderAccount();
    act(() => result.current.queueAccountStateUpdate((snapshot) => ({ ...snapshot, inventoryBlueprintIds: ['first'] }), { flushAfterMs: 60_000 }));
    let flush!: Promise<void>;
    act(() => { flush = result.current.flushPendingMutations(); });
    act(() => result.current.queueAccountStateUpdate((snapshot) => ({ ...snapshot, inventoryBlueprintIds: [...snapshot.inventoryBlueprintIds, 'second'] }), { flushAfterMs: 60_000 }));

    await act(async () => {
      firstSave.resolve({ ...accountFixture(), inventoryBlueprintIds: ['first'] });
      await flush;
    });

    expect(result.current.account?.inventoryBlueprintIds).toEqual(['first', 'second']);
    expect(result.current.pendingMutationCount).toBe(1);
    await act(async () => { await result.current.flushPendingMutations(); });
    expect(authService.saveCurrentAccountState).toHaveBeenLastCalledWith(expect.objectContaining({ inventoryBlueprintIds: ['first', 'second'] }), 'live');
    expect(result.current.pendingMutationCount).toBe(0);
  });

  it('saves from the in-memory queue when browser persistence is unavailable', async () => {
    const { result } = await renderAccount();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Quota exceeded', 'QuotaExceededError'); });
    act(() => result.current.queueAccountStateUpdate((snapshot) => ({ ...snapshot, favoriteBlueprintIds: ['favorite'] }), { flushAfterMs: 60_000 }));
    await act(async () => { await result.current.flushPendingMutations(); });
    expect(authService.saveCurrentAccountState).toHaveBeenLastCalledWith(expect.objectContaining({ favoriteBlueprintIds: ['favorite'] }), 'live');
    expect(result.current.account?.favoriteBlueprintIds).toEqual(['favorite']);
    expect(result.current.pendingMutationCount).toBe(0);
  });

  it('keeps unsaved changes and the active session when signing out fails to sync', async () => {
    vi.mocked(authService.saveCurrentAccountState).mockRejectedValueOnce(new Error('Offline'));
    const { result } = await renderAccount();
    act(() => result.current.queueAccountStateUpdate((snapshot) => ({ ...snapshot, favoriteBlueprintIds: ['unsaved'] }), { flushAfterMs: 60_000 }));
    await act(async () => {
      await expect(result.current.logout()).rejects.toThrow('Sync them before signing out');
    });
    expect(authService.logoutAuthSession).not.toHaveBeenCalled();
    expect(result.current.account?.favoriteBlueprintIds).toEqual(['unsaved']);
    expect(result.current.pendingMutationCount).toBe(1);
    expect(result.current.syncStatus).toBe('error');
  });

  it('rejects edits while a deferred sign-out request is revoking the session', async () => {
    const signOut = deferred<void>();
    vi.mocked(authService.logoutAuthSession).mockImplementationOnce(() => signOut.promise);
    const { result } = await renderAccount();
    let logout!: Promise<void>;
    await act(async () => { logout = result.current.logout(); });
    expect(authService.logoutAuthSession).toHaveBeenCalledOnce();
    act(() => {
      expect(() => result.current.queueAccountStateUpdate((snapshot) => ({ ...snapshot, favoriteBlueprintIds: ['too-late'] }))).toThrow('Sign-out is in progress');
    });
    expect(result.current.account?.favoriteBlueprintIds).toEqual([]);
    expect(result.current.pendingMutationCount).toBe(0);
    vi.mocked(authService.fetchAuthSession).mockResolvedValueOnce({ enabled: true, provider: 'discord', user: null });
    await act(async () => { signOut.resolve(); await logout; });
    expect(result.current.account).toBeNull();
    expect(authService.saveCurrentAccountState).not.toHaveBeenCalled();
  });

  it('unlocks account edits if the sign-out request fails', async () => {
    const signOut = deferred<void>();
    vi.mocked(authService.logoutAuthSession).mockImplementationOnce(() => signOut.promise);
    const { result } = await renderAccount();
    let logout!: Promise<void>;
    await act(async () => { logout = result.current.logout(); });
    await act(async () => {
      signOut.reject(new Error('Network unavailable'));
      await expect(logout).rejects.toThrow('Network unavailable');
    });
    act(() => result.current.queueAccountStateUpdate((snapshot) => ({ ...snapshot, favoriteBlueprintIds: ['after-failure'] }), { flushAfterMs: 60_000 }));
    expect(result.current.account?.favoriteBlueprintIds).toEqual(['after-failure']);
    expect(result.current.pendingMutationCount).toBe(1);
  });

  it('does not replace PTU data with the result of a delayed LIVE save', async () => {
    const liveSave = deferred<StoredAccount>();
    vi.mocked(authService.saveCurrentAccountState).mockImplementationOnce(() => liveSave.promise);
    const { result } = await renderAccount();
    act(() => result.current.queueAccountStateUpdate((snapshot) => ({ ...snapshot, inventoryBlueprintIds: ['live-only'] }), { flushAfterMs: 60_000 }));
    let flush!: Promise<void>;
    act(() => { flush = result.current.flushPendingMutations(); });
    act(() => result.current.setAccountDatasetScope('ptu'));
    await waitFor(() => expect(result.current.account?.datasetScope).toBe('ptu'));
    act(() => result.current.queueAccountStateUpdate((snapshot) => ({ ...snapshot, inventoryBlueprintIds: ['ptu-only'] }), { flushAfterMs: 60_000 }));
    await act(async () => {
      liveSave.resolve({ ...accountFixture(), inventoryBlueprintIds: ['live-only'] });
      await flush;
    });
    expect(result.current.account?.datasetScope).toBe('ptu');
    expect(result.current.account?.inventoryBlueprintIds).toEqual(['ptu-only']);
    expect(result.current.pendingMutationCount).toBe(1);
  });

  it('removes pending changes from both datasets when deleting the account', async () => {
    const { result } = await renderAccount();
    const storageKey = buildMutationStorageKey('discord_test', resolveClientStorageScope(window.location.origin));
    localStorage.setItem(`${storageKey}:live`, '[]');
    localStorage.setItem(`${storageKey}:ptu`, '[]');
    vi.mocked(authService.fetchAuthSession).mockResolvedValueOnce({ enabled: true, provider: 'discord', user: null });
    await act(async () => { await result.current.deleteAccount(); });
    expect(localStorage.getItem(`${storageKey}:live`)).toBeNull();
    expect(localStorage.getItem(`${storageKey}:ptu`)).toBeNull();
    expect(result.current.account).toBeNull();
  });
});

describe('Optimistic inventories', () => {
  const baseMutation = { accountId: 'discord_test', id: 'mutation', createdAt: 1, flushAfterMs: 0 };

  it('preserves the server-supported precision for resource batches below 0.001 SCU', () => {
    const mutation: PersistedAccountMutation = {
      ...baseMutation, kind: 'account-inventory-resources', scope: 'snapshot', payload: { inventoryResources: [
        { id: 'batch', resourceId: 'iron', resourceName: 'Iron', quantity: 0.000125, quantityUnit: 'scu', quality: 500, createdAt: null, updatedAt: null },
      ] },
    };
    expect(applyOptimisticAccountMutations(accountFixture(), [mutation])?.inventoryResources[0]?.quantity).toBe(0.000125);
  });

  it('removes blueprint shares immediately when their inventory entry is removed', () => {
    const account = { ...accountFixture(), inventoryBlueprintIds: ['owned', 'removed'], organizationBlueprintShares: { ORG: ['owned', 'removed'] }, sharedBlueprintIds: ['owned', 'removed'] };
    const mutation: PersistedAccountMutation = {
      ...baseMutation, kind: 'account-snapshot', scope: 'snapshot', payload: { favoriteBlueprintIds: [], inventoryBlueprintIds: ['owned'], planner: account.planner },
    };
    const next = applyOptimisticAccountMutations(account, [mutation]);
    expect(next?.organizationBlueprintShares).toEqual({ ORG: ['owned'] });
    expect(next?.sharedBlueprintIds).toEqual(['owned']);
  });
});
