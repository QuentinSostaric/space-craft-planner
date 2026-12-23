import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createMarketplaceCraftRequest,
  saveMarketplacePublication,
  setMarketplaceBlock,
  type MarketplaceCraftDraft,
  type MarketplacePublication,
} from '../services/marketplaceService';
import {
  addAccountOrganization,
  claimAccountOrganization,
  copyLiveAccountDataToPtu,
  createOrganizationCraftRequest,
  deleteCurrentAccount,
  deleteOwnedOrganization,
  fetchAuthSession,
  fetchCurrentAccount,
  getCitizenIdLoginUrl,
  getCitizenIdRsiLinkUrl,
  fetchOrganizationSharedBlueprints,
  fetchOrganizationSharedResources,
  getDiscordLoginUrl,
  logoutAuthSession,
  removeAccountOrganization,
  respondToOrganizationCraftRequestsBulk,
  saveAccountInventoryResources,
  saveAccountOnboardingState,
  saveCurrentAccountState,
  saveOrganizationBlueprintShares,
  saveOrganizationResourceShares,
  setAccountOrganizationBlueprintSharing,
  unlinkRsiAccount,
  verifyAndLinkRsiAccount,
  type AccountCraftRequest,
  type AccountCraftRequestResourcesOption,
  type AccountDatasetScope,
  type AccountInventoryResourceEntry,
  type AccountStateSnapshot,
  type AuthSessionResponse,
  type AuthenticatedUser,
  type CraftRequestDecision,
  type CraftRequestBulkDecisionResult,
  type OrganizationSharedBlueprintPayload,
  type OrganizationSharedResourcePayload,
  type StoredAccount,
  AuthApiError,
} from '../services/authService';
import {
  applyOptimisticAccountMutations,
  buildMutationLockKey,
  buildMutationStorageKey,
  coalescePersistedMutations,
  getMutationBroadcastChannelName,
  readPersistedAccountMutations,
  resolveClientStorageScope,
  writePersistedAccountMutations,
  type AccountSyncStatus,
  type AccountInventoryResourcesMutation,
  type CraftRequestCreateMutation,
  type CraftRequestDecisionMutation,
  type OptimisticAccountState,
  type OrganizationBlueprintSharesMutation,
  type OrganizationClaimMutation,
  type OrganizationMembershipMutation,
  type OrganizationResourceSharesMutation,
  type OrganizationSharingMutation,
  type PersistedAccountMutation,
} from './accountMutations';
import { clearDesktopAuthSession, isTauriRuntime, startDesktopOAuth } from '../services/apiBaseUrl';

interface AuthState {
  enabled: boolean;
  loading: boolean;
  user: AuthenticatedUser | null;
  provider: 'discord' | null;
  citizenIdLoginEnabled: boolean;
  citizenIdRsiLinkEnabled: boolean;
  citizenIdBrandEnvironment: 'production' | 'unstable';
  account: StoredAccount | null;
  optimisticState: OptimisticAccountState;
  pendingMutationCount: number;
  syncStatus: AccountSyncStatus;
  syncError: string | null;
  clearSyncError: () => void;
  authError: string | null;
  clearAuthError: () => void;
  accountDatasetScope: AccountDatasetScope;
  setAccountDatasetScope: (datasetScope: AccountDatasetScope) => void;
  copyLiveDataToPtu: () => Promise<void>;
  refreshSession: () => Promise<void>;
  updateMarketplace: (publication: MarketplacePublication) => Promise<void>;
  requestMarketplaceCraft: (draft: MarketplaceCraftDraft) => Promise<AccountCraftRequest>;
  blockMarketplaceMember: (handle: string, blocked: boolean) => Promise<void>;
  flushPendingMutations: () => Promise<void>;
  loginWithDiscord: (returnTo?: string) => void;
  loginWithCitizenId: (returnTo?: string) => void;
  logout: () => Promise<void>;
  syncAccountState: (snapshot: AccountStateSnapshot, options?: { flushAfterMs?: number }) => Promise<void>;
  queueAccountStateUpdate: (
    updater: (snapshot: AccountStateSnapshot, account: StoredAccount) => AccountStateSnapshot,
    options?: { flushAfterMs?: number },
  ) => void;
  deleteAccount: () => Promise<void>;
  linkRsiAccount: (handle: string, code: string) => Promise<void>;
  linkRsiAccountWithCitizenId: (returnTo?: string) => void;
  unlinkRsiAccount: () => Promise<void>;
  updateOnboardingState: (payload: { completed?: boolean; dismissed?: boolean }) => Promise<void>;
  updateInventoryResources: (
    inventoryResources: AccountInventoryResourceEntry[],
    options?: { flushAfterMs?: number },
  ) => Promise<void>;
  queueInventoryResourcesUpdate: (
    updater: (
      inventoryResources: AccountInventoryResourceEntry[],
      account: StoredAccount,
    ) => AccountInventoryResourceEntry[],
    options?: { flushAfterMs?: number },
  ) => void;
  updateOrganizationBlueprintShares: (
    organizationBlueprintShares: Record<string, string[]>,
    options?: { flushAfterMs?: number },
  ) => Promise<void>;
  queueOrganizationBlueprintSharesUpdate: (
    updater: (
      shares: Record<string, string[]>,
      account: StoredAccount,
    ) => Record<string, string[]>,
    options?: { flushAfterMs?: number },
  ) => void;
  updateOrganizationResourceShares: (
    organizationResourceShares: Record<string, string[]>,
    options?: { flushAfterMs?: number },
  ) => Promise<void>;
  queueOrganizationResourceSharesUpdate: (
    updater: (
      shares: Record<string, string[]>,
      account: StoredAccount,
    ) => Record<string, string[]>,
    options?: { flushAfterMs?: number },
  ) => void;
  addOrganization: (sid: string) => Promise<void>;
  removeOrganization: (sid: string) => Promise<void>;
  claimOrganization: (sid: string) => Promise<void>;
  deleteOrganization: (sid: string) => Promise<void>;
  setOrganizationBlueprintSharing: (sid: string, enabled: boolean) => Promise<void>;
  loadOrganizationSharedBlueprints: (sid: string) => Promise<OrganizationSharedBlueprintPayload>;
  loadOrganizationSharedResources: (sid: string) => Promise<OrganizationSharedResourcePayload>;
  requestOrganizationCraft: (
    sid: string,
    payload: {
      blueprintId: string;
      blueprintName?: string;
      ownerHandle: string;
      comment?: string | null;
      resourcesOption?: AccountCraftRequestResourcesOption;
    },
  ) => Promise<AccountCraftRequest>;
  respondToCraftRequest: (
    requestId: string,
    decision: CraftRequestDecision,
  ) => Promise<CraftRequestDecision>;
}

const AuthContext = createContext<AuthState | null>(null);

const DEFAULT_CLICK_FLUSH_MS = 550;
const RETRY_DELAY_INITIAL_MS = 2_000;
const RETRY_DELAY_MAX_MS = 30_000;
const FLUSH_LOCK_TTL_MS = 15_000;

function getCurrentReturnTo(): string {
  return `${window.location.pathname}${window.location.search}`;
}

function createMutationId(prefix: string): string {
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${randomPart}`;
}

function cloneAccountSnapshot(account: StoredAccount): AccountStateSnapshot {
  return {
    favoriteBlueprintIds: [...account.favoriteBlueprintIds],
    inventoryBlueprintIds: [...account.inventoryBlueprintIds],
    planner: {
      goals: [...account.planner.goals],
      todoItems: [...account.planner.todoItems],
      resourceRequirements: { ...account.planner.resourceRequirements },
      resourceProgress: { ...account.planner.resourceProgress },
    },
  };
}

function cloneInventoryResources(
  inventoryResources: AccountInventoryResourceEntry[],
): AccountInventoryResourceEntry[] {
  return inventoryResources.map((resourceEntry) => ({ ...resourceEntry }));
}

function cloneOrganizationBlueprintShares(
  shares: Record<string, string[]>,
): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(shares).map(([sid, blueprintIds]) => [sid, [...blueprintIds]]),
  );
}

function cloneOrganizationResourceShares(
  shares: Record<string, string[]>,
): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(shares).map(([sid, resourceEntryIds]) => [sid, [...resourceEntryIds]]),
  );
}

function normalizeText(value: unknown): string {
  return String(value ?? '').trim();
}

function normalizeOrganizationSid(value: unknown): string {
  const input = normalizeText(value);
  if (!input) {
    return '';
  }
  const urlMatch = input.match(/(?:^|\/)orgs\/([^/?#]+)/i);
  return (urlMatch?.[1] ?? input).trim().toUpperCase();
}

function isTransientSyncError(error: unknown): boolean {
  if (!(error instanceof AuthApiError)) {
    return true;
  }

  return error.status >= 500 || error.status === 429;
}

function extractSyncErrorMessage(error: unknown, fallbackMessage: string): string {
  return error instanceof Error && error.message ? error.message : fallbackMessage;
}

function acquireFlushLock(lockKey: string, ownerId: string): boolean {
  try {
    const now = Date.now();
    const rawLock = window.localStorage.getItem(lockKey);
    if (rawLock) {
      const parsed = JSON.parse(rawLock) as { ownerId?: string; expiresAt?: number };
      if (
        parsed.ownerId &&
        parsed.ownerId !== ownerId &&
        Number.isFinite(parsed.expiresAt) &&
        Number(parsed.expiresAt) > now
      ) {
        return false;
      }
    }

    window.localStorage.setItem(
      lockKey,
      JSON.stringify({
        ownerId,
        expiresAt: now + FLUSH_LOCK_TTL_MS,
      }),
    );
    return true;
  } catch {
    return true;
  }
}

function releaseFlushLock(lockKey: string, ownerId: string): void {
  try {
    const rawLock = window.localStorage.getItem(lockKey);
    if (!rawLock) {
      return;
    }
    const parsed = JSON.parse(rawLock) as { ownerId?: string };
    if (!parsed.ownerId || parsed.ownerId === ownerId) {
      window.localStorage.removeItem(lockKey);
    }
  } catch {
    // Ignore release failures.
  }
}

function clearMutationStorage(storageKey: string | null, lockKey: string | null): void {
  try {
    if (storageKey) {
      window.localStorage.removeItem(storageKey);
    }
    if (lockKey) {
      window.localStorage.removeItem(lockKey);
    }
  } catch {
    // In-memory auth state is still cleared when browser storage is unavailable.
  }
}

function isAccountDatasetScopeReady(
  account: StoredAccount | null,
  datasetScope: AccountDatasetScope,
): account is StoredAccount {
  return Boolean(account && (account.datasetScope ?? 'live') === datasetScope);
}

function buildScopedMutationStorageKey(
  accountId: string,
  storageScope: 'prod' | 'dev',
  datasetScope: AccountDatasetScope,
): string {
  return `${buildMutationStorageKey(accountId, storageScope)}:${datasetScope}`;
}

function buildScopedMutationLockKey(
  accountId: string,
  storageScope: 'prod' | 'dev',
  datasetScope: AccountDatasetScope,
): string {
  return `${buildMutationLockKey(accountId, storageScope)}:${datasetScope}`;
}

function resolveCraftDecisions(
  mutations: CraftRequestDecisionMutation[],
  results: CraftRequestBulkDecisionResult[],
) {
  const byRequest = new Map(results.map(entry => [entry.requestId, entry]));
  const completed = new Set<string>();
  let error: string | null = null;
  for (const mutation of mutations) {
    const entry = byRequest.get(mutation.payload.requestId);
    // Missing acknowledgements and transient failures remain in the queue.
    if (!entry) continue;
    if (!entry.ok) {
      const status = entry.errorStatus;
      if (status == null || status >= 500 || status === 429) continue;
      error = entry.error || 'Craft request decision failed.';
    }
    completed.add(mutation.id);
  }
  return { completed, error, retry: completed.size < mutations.length };
}

type QueuedCommand = Exclude<Extract<PersistedAccountMutation, { scope: 'command' }>, CraftRequestDecisionMutation>;

async function sendAccountCommand(
  mutation: QueuedCommand,
  scope: AccountDatasetScope,
  account: StoredAccount,
): Promise<StoredAccount> {
  const { kind, payload } = mutation;
  switch (kind) {
    case 'craft-request-create': {
      const { organizationSid, blueprintId, blueprintName, ownerHandle, comment, resourcesOption } = payload;
      const result = await createOrganizationCraftRequest(organizationSid, {
        blueprintId, blueprintName, ownerHandle, comment, resourcesOption,
      }, scope);
      return result.account;
    }
    case 'organization-membership':
      return payload.action === 'add'
        ? addAccountOrganization(payload.sid, scope)
        : removeAccountOrganization(payload.sid, scope);
    case 'organization-sharing':
      return setAccountOrganizationBlueprintSharing(payload.sid, payload.enabled, scope);
    case 'organization-claim':
      return claimAccountOrganization(payload.sid, scope);
    case 'organization-refresh':
      // Legacy queues can still contain this retired action.
      return account;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSessionResponse>({
    enabled: false,
    provider: null,
    user: null,
  });
  const [serverAccount, setServerAccount] = useState<StoredAccount | null>(null);
  const [pendingMutations, setPendingMutations] = useState<PersistedAccountMutation[]>([]);
  const [syncStatus, setSyncStatus] = useState<AccountSyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [lastFlushAt, setLastFlushAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [accountDatasetScope, setAccountDatasetScope] = useState<AccountDatasetScope>('live');

  const storageScope = useMemo(() => resolveClientStorageScope(window.location.origin), []);
  const broadcastChannelName = useMemo(() => getMutationBroadcastChannelName(), []);
  const mutationOwnerIdRef = useRef(createMutationId('tab'));
  const flushTimerRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const retryDelayRef = useRef(RETRY_DELAY_INITIAL_MS);
  const flushInFlightRef = useRef(false);
  const logoutInProgressRef = useRef(false);
  const pendingMutationsRef = useRef<PersistedAccountMutation[]>([]);
  const serverAccountRef = useRef<StoredAccount | null>(null);
  const syncStatusRef = useRef<AccountSyncStatus>('idle');
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const sessionRefreshIdRef = useRef(0);
  const accountRefreshIdRef = useRef(0);

  // Loading an overdue queue too early consumes its timer before the matching
  // account is available. Bind both keys only when the selected scope is ready.
  const readyAccountId = isAccountDatasetScopeReady(serverAccount, accountDatasetScope)
    ? serverAccount.accountId : null;
  const mutationStorageKey = readyAccountId
    ? buildScopedMutationStorageKey(readyAccountId, storageScope, accountDatasetScope) : null;
  const mutationLockKey = readyAccountId
    ? buildScopedMutationLockKey(readyAccountId, storageScope, accountDatasetScope) : null;
  const activeMutationStorageKeyRef = useRef(mutationStorageKey);
  activeMutationStorageKeyRef.current = mutationStorageKey;

  const account = useMemo(() => {
    const optimisticAccount = applyOptimisticAccountMutations(serverAccount, pendingMutations);
    return isAccountDatasetScopeReady(optimisticAccount, accountDatasetScope)
      ? optimisticAccount
      : null;
  }, [accountDatasetScope, pendingMutations, serverAccount]);

  const optimisticState = useMemo<OptimisticAccountState>(
    () => ({
      account,
      pendingMutations,
      syncStatus,
      lastFlushAt,
      lastError: syncError,
    }),
    [account, lastFlushAt, pendingMutations, syncError, syncStatus],
  );

  useEffect(() => {
    pendingMutationsRef.current = pendingMutations;
  }, [pendingMutations]);

  useEffect(() => {
    serverAccountRef.current = serverAccount;
  }, [serverAccount]);

  useEffect(() => {
    syncStatusRef.current = syncStatus;
  }, [syncStatus]);

  const clearSyncError = useCallback(() => {
    setSyncError(null);
    setSyncStatus(pendingMutationsRef.current.length > 0 ? 'pending' : 'idle');
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const updatePersistedMutations = useCallback(
    (
      nextMutations: PersistedAccountMutation[],
      options: {
        shouldBroadcast?: boolean;
      } = {},
    ) => {
      pendingMutationsRef.current = nextMutations;
      setPendingMutations(nextMutations);

      if (mutationStorageKey) {
        writePersistedAccountMutations(mutationStorageKey, nextMutations);
      }

      if (nextMutations.length > 0) {
        if (syncStatusRef.current !== 'syncing') {
          setSyncStatus('pending');
        }
      } else if (!syncError) {
        setSyncStatus('idle');
      }

      if (options.shouldBroadcast !== false) {
        broadcastChannelRef.current?.postMessage({
          type: 'queue-updated',
          accountId: serverAccountRef.current?.accountId ?? null,
        });
      }
    },
    [mutationStorageKey, syncError],
  );

  const flushPendingMutationsRef = useRef<() => Promise<void>>(async () => {});
  const scheduleFlushRef = useRef<
    (mutations?: PersistedAccountMutation[], delayMs?: number) => void
  >(() => {});

  const refreshSession = useCallback(async () => {
    const refreshId = ++sessionRefreshIdRef.current;
    accountRefreshIdRef.current += 1;
    setLoading(true);
    try {
      const nextSession = await fetchAuthSession();
      if (refreshId !== sessionRefreshIdRef.current) {
        return;
      }

      setSession(nextSession);
      // The account fetch may take much longer than the session check.
      // Never pair the previous player's data with the new identity.
      if (!nextSession.user || (serverAccountRef.current
        && serverAccountRef.current.providerUserId !== nextSession.user.id)) {
        accountRefreshIdRef.current += 1;
        serverAccountRef.current = null;
        activeMutationStorageKeyRef.current = null;
        pendingMutationsRef.current = [];
        setServerAccount(null);
        setPendingMutations([]);
        setSyncStatus('idle');
        setSyncError(null);
      }
      if (nextSession.user) {
        try {
          const nextAccount = await fetchCurrentAccount(accountDatasetScope);
          if (refreshId !== sessionRefreshIdRef.current) {
            return;
          }
          setServerAccount(nextAccount.providerUserId === nextSession.user.id ? nextAccount : null);
        } catch {
          if (refreshId === sessionRefreshIdRef.current) {
            setServerAccount(null);
          }
        }
      }
    } catch {
      if (refreshId !== sessionRefreshIdRef.current) {
        return;
      }

      // Authentication checks fail closed: never leave a previous user's
      // private account visible after the session can no longer be verified.
      setSession((current) => ({ ...current, user: null }));
      setServerAccount(null);
      setPendingMutations([]);
      setSyncStatus('idle');
      // Network/CORS failure — in the desktop app, always show the login button
      // since the server-side env vars are always configured in production.
      if (isTauriRuntime()) {
        setSession({ enabled: true, provider: 'discord', user: null });
      }
    } finally {
      if (refreshId === sessionRefreshIdRef.current) {
        setLoading(false);
      }
    }
  }, [accountDatasetScope]);

  const refreshAccountSilently = useCallback(async () => {
    if (!session.user) {
      accountRefreshIdRef.current += 1;
      setServerAccount(null);
      return;
    }

    const refreshId = ++accountRefreshIdRef.current;
    try {
      const nextAccount = await fetchCurrentAccount(accountDatasetScope);
      if (refreshId === accountRefreshIdRef.current && nextAccount.providerUserId === session.user.id) {
        setServerAccount(nextAccount);
      }
    } catch {
      // Keep the optimistic account on silent refresh failures.
    }
  }, [accountDatasetScope, session.user]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (!session.user) {
      return undefined;
    }

    const refreshIfVisible = () => {
      if (document.visibilityState === 'hidden') {
        return;
      }

      void refreshAccountSilently();
    };

    const intervalId = window.setInterval(refreshIfVisible, 15_000);
    window.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshIfVisible);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [refreshAccountSilently, session.user]);

  useEffect(() => {
    if (flushTimerRef.current != null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    if (retryTimerRef.current != null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    if (!mutationStorageKey || !serverAccount?.accountId) {
      pendingMutationsRef.current = [];
      setPendingMutations([]);
      return;
    }

    const storedMutations = readPersistedAccountMutations(mutationStorageKey).filter(
      (mutation) => mutation.accountId === serverAccount.accountId,
    );
    pendingMutationsRef.current = storedMutations;
    setPendingMutations(storedMutations);
    setSyncStatus(storedMutations.length > 0 ? 'pending' : 'idle');
    retryDelayRef.current = RETRY_DELAY_INITIAL_MS;

    return undefined;
  }, [mutationStorageKey, serverAccount?.accountId]);

  useEffect(() => {
    if (!mutationStorageKey || !serverAccount?.accountId) {
      return undefined;
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== mutationStorageKey) {
        return;
      }

      const nextMutations = readPersistedAccountMutations(mutationStorageKey).filter(
        (mutation) => mutation.accountId === serverAccount.accountId,
      );
      pendingMutationsRef.current = nextMutations;
      setPendingMutations(nextMutations);
      if (nextMutations.length > 0 && syncStatusRef.current !== 'syncing') {
        setSyncStatus('pending');
      }
    };

    window.addEventListener('storage', handleStorage);

    try {
      const nextChannel = new BroadcastChannel(broadcastChannelName);
      nextChannel.onmessage = (event) => {
        if (event.data?.accountId !== serverAccount.accountId) {
          return;
        }

        const nextMutations = readPersistedAccountMutations(mutationStorageKey).filter(
          (mutation) => mutation.accountId === serverAccount.accountId,
        );
        pendingMutationsRef.current = nextMutations;
        setPendingMutations(nextMutations);
        if (event.data?.type === 'server-account-updated') {
          void refreshAccountSilently();
        } else if (nextMutations.length > 0 && syncStatusRef.current !== 'syncing') {
          setSyncStatus('pending');
        }
      };
      broadcastChannelRef.current = nextChannel;

      return () => {
        window.removeEventListener('storage', handleStorage);
        nextChannel.close();
        if (broadcastChannelRef.current === nextChannel) {
          broadcastChannelRef.current = null;
        }
      };
    } catch {
      return () => {
        window.removeEventListener('storage', handleStorage);
      };
    }
  }, [broadcastChannelName, mutationStorageKey, refreshAccountSilently, serverAccount?.accountId]);

  const scheduleRetry = useCallback(() => {
    if (flushTimerRef.current != null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    if (retryTimerRef.current != null) {
      window.clearTimeout(retryTimerRef.current);
    }
    retryTimerRef.current = window.setTimeout(() => {
      retryTimerRef.current = null;
      void flushPendingMutationsRef.current();
    }, retryDelayRef.current);
    retryDelayRef.current = Math.min(retryDelayRef.current * 2, RETRY_DELAY_MAX_MS);
  }, []);

  const flushPendingMutations = useCallback(async () => {
    if (flushInFlightRef.current) {
      return;
    }

    const currentAccount = serverAccountRef.current;
    if (!isAccountDatasetScopeReady(currentAccount, accountDatasetScope) || !mutationStorageKey || !mutationLockKey) {
      return;
    }

    // Storage is a persistence layer. The live queue also contains edits that
    // could not be persisted (for example when a browser's quota is exhausted).
    const latestMutations = pendingMutationsRef.current.filter(
      (mutation) => mutation.accountId === currentAccount.accountId,
    );
    if (latestMutations.length === 0) {
      updatePersistedMutations([], { shouldBroadcast: false });
      setSyncStatus(syncError ? 'error' : 'idle');
      return;
    }

    if (!acquireFlushLock(mutationLockKey, mutationOwnerIdRef.current)) {
      scheduleFlushRef.current(latestMutations, 1_200);
      return;
    }

    if (retryTimerRef.current != null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    flushInFlightRef.current = true;
    setSyncStatus('syncing');

    let workingAccount = currentAccount;
    let workingMutations = latestMutations;
    let hadSyncError = false;
    let latestSyncErrorMessage = syncError;

    const isCurrentFlush = () =>
      activeMutationStorageKeyRef.current === mutationStorageKey &&
      serverAccountRef.current?.accountId === currentAccount.accountId;

    const markProgress = (nextAccount: StoredAccount, nextMutations: PersistedAccountMutation[]) => {
      // Only acknowledge IDs from this batch. A newer coalesced snapshot or a
      // new command may have been queued while the network request was pending.
      const remainingIds = new Set(nextMutations.map((mutation) => mutation.id));
      const completedIds = new Set(
        latestMutations.filter((mutation) => !remainingIds.has(mutation.id)).map((mutation) => mutation.id),
      );
      if (!isCurrentFlush()) {
        const storedMutations = readPersistedAccountMutations(mutationStorageKey);
        writePersistedAccountMutations(
          mutationStorageKey,
          storedMutations.filter((mutation) => !completedIds.has(mutation.id)),
        );
        return false;
      }
      workingAccount = nextAccount;
      accountRefreshIdRef.current += 1;
      serverAccountRef.current = nextAccount;
      setServerAccount(nextAccount);
      updatePersistedMutations(
        pendingMutationsRef.current.filter((mutation) => !completedIds.has(mutation.id)),
      );
      setLastFlushAt(Date.now());
      return true;
    };

    const handleMutationFailure = (
      failedMutations: PersistedAccountMutation[],
      error: unknown,
      fallbackMessage: string,
    ): boolean => {
      if (!isCurrentFlush()) {
        return true;
      }
      const nextMessage = extractSyncErrorMessage(error, fallbackMessage);
      latestSyncErrorMessage = nextMessage;
      setSyncError(nextMessage);
      hadSyncError = true;

      if (isTransientSyncError(error)) {
        setSyncStatus('error');
        scheduleRetry();
        return true;
      }

      const failedIds = new Set(failedMutations.map((mutation) => mutation.id));
      const nextMutations = workingMutations.filter(
        (mutation) => !failedIds.has(mutation.id),
      );
      updatePersistedMutations(
        pendingMutationsRef.current.filter((mutation) => !failedIds.has(mutation.id)),
      );
      workingMutations = nextMutations;
      return false;
    };

    try {
      const snapshotMutation =
        [...workingMutations]
          .reverse()
          .find((mutation): mutation is PersistedAccountMutation & { kind: 'account-snapshot' } =>
            mutation.kind === 'account-snapshot',
          ) ?? null;

      if (snapshotMutation) {
        try {
          const nextAccount = await saveCurrentAccountState(snapshotMutation.payload, accountDatasetScope);
          const nextMutations = workingMutations.filter(
            (mutation) => mutation.id !== snapshotMutation.id,
          );
          workingMutations = nextMutations;
          if (!markProgress(nextAccount, nextMutations)) return;
        } catch (error) {
          if (
            handleMutationFailure(
              [snapshotMutation],
              error,
              'Account state synchronization failed.',
            )
          ) {
            return;
          }
        }
      }

      const inventoryResourcesMutation =
        [...workingMutations]
          .reverse()
          .find(
            (
              mutation,
            ): mutation is AccountInventoryResourcesMutation =>
              mutation.kind === 'account-inventory-resources',
          ) ?? null;

      if (inventoryResourcesMutation) {
        try {
          const nextAccount = await saveAccountInventoryResources(
            inventoryResourcesMutation.payload.inventoryResources,
            accountDatasetScope,
          );
          const nextMutations = workingMutations.filter(
            (mutation) => mutation.id !== inventoryResourcesMutation.id,
          );
          workingMutations = nextMutations;
          if (!markProgress(nextAccount, nextMutations)) return;
        } catch (error) {
          if (
            handleMutationFailure(
              [inventoryResourcesMutation],
              error,
              'Resource inventory synchronization failed.',
            )
          ) {
            return;
          }
        }
      }

      const commandMutations = workingMutations.filter((mutation) => mutation.scope === 'command');
      const craftRequestDecisionMutations = commandMutations.filter(
        (mutation): mutation is CraftRequestDecisionMutation =>
          mutation.kind === 'craft-request-decision',
      );

      if (craftRequestDecisionMutations.length > 0) {
        try {
          const result = await respondToOrganizationCraftRequestsBulk(
            craftRequestDecisionMutations.map((mutation) => mutation.payload),
            accountDatasetScope,
          );
          const { completed, error, retry } = resolveCraftDecisions(craftRequestDecisionMutations, result.results);
          workingMutations = workingMutations.filter(mutation => !completed.has(mutation.id));
          if (!markProgress(result.account, workingMutations)) return;
          if (error) {
            latestSyncErrorMessage = error;
            setSyncError(error);
            hadSyncError = true;
          }
          if (retry) {
            setSyncStatus('error');
            scheduleRetry();
            return;
          }
        } catch (error) {
          if (
            handleMutationFailure(
              craftRequestDecisionMutations,
              error,
              'Craft request decisions could not be synchronized.',
            )
          ) {
            return;
          }
        }
      }

      // Membership, sharing and craft commands depend on the preceding account state.
      const sequentialCommands = commandMutations.filter(
        (mutation): mutation is QueuedCommand => mutation.kind !== 'craft-request-decision',
      );
      for (const mutation of sequentialCommands) {
        try {
          const nextAccount = await sendAccountCommand(mutation, accountDatasetScope, workingAccount);
          workingMutations = workingMutations.filter(entry => entry.id !== mutation.id);
          if (!markProgress(nextAccount, workingMutations)) return;
        } catch (error) {
          if (
            handleMutationFailure(
              [mutation],
              error,
              'A queued account action could not be synchronized.',
            )
          ) {
            return;
          }
        }
      }

      const sharesMutation =
        [...workingMutations]
          .reverse()
          .find(
            (
              mutation,
            ): mutation is OrganizationBlueprintSharesMutation =>
              mutation.kind === 'organization-blueprint-shares',
          ) ?? null;

      if (sharesMutation) {
        try {
          const nextAccount = await saveOrganizationBlueprintShares(
            sharesMutation.payload.organizationBlueprintShares,
            accountDatasetScope,
          );
          const nextMutations = workingMutations.filter(
            (mutation) => mutation.id !== sharesMutation.id,
          );
          workingMutations = nextMutations;
          if (!markProgress(nextAccount, nextMutations)) return;
        } catch (error) {
          if (
            handleMutationFailure(
              [sharesMutation],
              error,
              'Blueprint share synchronization failed.',
            )
          ) {
            return;
          }
        }
      }

      const resourceSharesMutation =
        [...workingMutations]
          .reverse()
          .find(
            (
              mutation,
            ): mutation is OrganizationResourceSharesMutation =>
              mutation.kind === 'organization-resource-shares',
          ) ?? null;

      if (resourceSharesMutation) {
        try {
          const nextAccount = await saveOrganizationResourceShares(
            resourceSharesMutation.payload.organizationResourceShares,
            accountDatasetScope,
          );
          const nextMutations = workingMutations.filter(
            (mutation) => mutation.id !== resourceSharesMutation.id,
          );
          workingMutations = nextMutations;
          if (!markProgress(nextAccount, nextMutations)) return;
        } catch (error) {
          if (
            handleMutationFailure(
              [resourceSharesMutation],
              error,
              'Resource share synchronization failed.',
            )
          ) {
            return;
          }
        }
      }
    } finally {
      flushInFlightRef.current = false;
      releaseFlushLock(mutationLockKey, mutationOwnerIdRef.current);
      if (!isCurrentFlush()) {
        scheduleFlushRef.current();
      }
    }

    if (pendingMutationsRef.current.length > 0) {
      if (hadSyncError) {
        setSyncStatus('error');
      } else {
        setSyncStatus('pending');
      }
      scheduleFlushRef.current();
      return;
    }

    retryDelayRef.current = RETRY_DELAY_INITIAL_MS;
    updatePersistedMutations([], { shouldBroadcast: true });
    if (hadSyncError && latestSyncErrorMessage) {
      setSyncStatus('error');
    } else {
      setSyncStatus('idle');
      setSyncError(null);
    }
    broadcastChannelRef.current?.postMessage({
      type: 'server-account-updated',
      accountId: workingAccount.accountId,
    });
  }, [accountDatasetScope, mutationLockKey, mutationStorageKey, scheduleRetry, syncError, updatePersistedMutations]);

  flushPendingMutationsRef.current = flushPendingMutations;

  const scheduleFlush = useCallback(
    (mutations: PersistedAccountMutation[] = pendingMutationsRef.current, delayMs?: number) => {
      if (flushTimerRef.current != null) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }

      // Publishing remaining mutations after a partial failure also triggers
      // this scheduler. Their original due date must not bypass the retry delay.
      if (retryTimerRef.current != null || !serverAccountRef.current || mutations.length === 0) {
        return;
      }

      const computedDelay =
        delayMs ??
        Math.max(
          0,
          Math.min(
            ...mutations.map((mutation) =>
              mutation.createdAt + mutation.flushAfterMs - Date.now(),
            ),
          ),
        );

      flushTimerRef.current = window.setTimeout(() => {
        flushTimerRef.current = null;
        void flushPendingMutationsRef.current();
      }, computedDelay);
    },
    [],
  );

  scheduleFlushRef.current = scheduleFlush;

  useEffect(() => {
    if (pendingMutations.length > 0) {
      scheduleFlush(pendingMutations);
    }
  }, [pendingMutations, scheduleFlush]);

  useEffect(() => {
    const flushSoon = () => {
      if (pendingMutationsRef.current.length === 0) {
        return;
      }
      void flushPendingMutationsRef.current();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushSoon();
      }
    };

    window.addEventListener('online', flushSoon);
    window.addEventListener('pagehide', flushSoon);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('online', flushSoon);
      window.removeEventListener('pagehide', flushSoon);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (flushTimerRef.current != null) {
        window.clearTimeout(flushTimerRef.current);
      }
      if (retryTimerRef.current != null) {
        window.clearTimeout(retryTimerRef.current);
      }
      broadcastChannelRef.current?.close();
    };
  }, []);

  const enqueueMutation = useCallback(
    (mutation: PersistedAccountMutation) => {
      if (logoutInProgressRef.current) {
        throw new Error('Sign-out is in progress. Wait until it finishes before changing account data.');
      }
      setSyncError(null);
      const nextMutations = coalescePersistedMutations(
        pendingMutationsRef.current,
        mutation,
      );
      updatePersistedMutations(nextMutations);
      scheduleFlushRef.current(nextMutations);
    },
    [updatePersistedMutations],
  );

  const queueAccountStateUpdate = useCallback<
    AuthState['queueAccountStateUpdate']
  >((updater, options) => {
    const currentAccount = applyOptimisticAccountMutations(
      serverAccountRef.current,
      pendingMutationsRef.current,
    );
    if (!isAccountDatasetScopeReady(currentAccount, accountDatasetScope)) {
      return;
    }

    const nextSnapshot = updater(cloneAccountSnapshot(currentAccount), currentAccount);
    const mutation = {
      id: createMutationId('acctsnap'),
      kind: 'account-snapshot',
      scope: 'snapshot',
      createdAt: Date.now(),
      accountId: currentAccount.accountId,
      flushAfterMs: options?.flushAfterMs ?? DEFAULT_CLICK_FLUSH_MS,
      payload: nextSnapshot,
    } satisfies PersistedAccountMutation;
    enqueueMutation(mutation);
  }, [accountDatasetScope, enqueueMutation]);

  const queueInventoryResourcesUpdate = useCallback<
    AuthState['queueInventoryResourcesUpdate']
  >((updater, options) => {
    const currentAccount = applyOptimisticAccountMutations(
      serverAccountRef.current,
      pendingMutationsRef.current,
    );
    if (!isAccountDatasetScopeReady(currentAccount, accountDatasetScope)) {
      return;
    }

    const nextInventoryResources = updater(
      cloneInventoryResources(currentAccount.inventoryResources ?? []),
      currentAccount,
    );
    const mutation = {
      id: createMutationId('acctres'),
      kind: 'account-inventory-resources',
      scope: 'snapshot',
      createdAt: Date.now(),
      accountId: currentAccount.accountId,
      flushAfterMs: options?.flushAfterMs ?? DEFAULT_CLICK_FLUSH_MS,
      payload: {
        inventoryResources: nextInventoryResources,
      },
    } satisfies AccountInventoryResourcesMutation;
    enqueueMutation(mutation);
  }, [accountDatasetScope, enqueueMutation]);

  const queueOrganizationBlueprintSharesUpdate = useCallback<
    AuthState['queueOrganizationBlueprintSharesUpdate']
  >((updater, options) => {
    const currentAccount = applyOptimisticAccountMutations(
      serverAccountRef.current,
      pendingMutationsRef.current,
    );
    if (!isAccountDatasetScopeReady(currentAccount, accountDatasetScope)) {
      return;
    }

    const nextShares = updater(
      cloneOrganizationBlueprintShares(currentAccount.organizationBlueprintShares ?? {}),
      currentAccount,
    );
    const mutation = {
      id: createMutationId('acctshares'),
      kind: 'organization-blueprint-shares',
      scope: 'map',
      createdAt: Date.now(),
      accountId: currentAccount.accountId,
      flushAfterMs: options?.flushAfterMs ?? DEFAULT_CLICK_FLUSH_MS,
      payload: {
        organizationBlueprintShares: nextShares,
      },
    } satisfies OrganizationBlueprintSharesMutation;
    enqueueMutation(mutation);
  }, [accountDatasetScope, enqueueMutation]);

  const queueOrganizationResourceSharesUpdate = useCallback<
    AuthState['queueOrganizationResourceSharesUpdate']
  >((updater, options) => {
    const currentAccount = applyOptimisticAccountMutations(
      serverAccountRef.current,
      pendingMutationsRef.current,
    );
    if (!isAccountDatasetScopeReady(currentAccount, accountDatasetScope)) {
      return;
    }

    const nextShares = updater(
      cloneOrganizationResourceShares(currentAccount.organizationResourceShares ?? {}),
      currentAccount,
    );
    const mutation = {
      id: createMutationId('acctresshares'),
      kind: 'organization-resource-shares',
      scope: 'map',
      createdAt: Date.now(),
      accountId: currentAccount.accountId,
      flushAfterMs: options?.flushAfterMs ?? DEFAULT_CLICK_FLUSH_MS,
      payload: {
        organizationResourceShares: nextShares,
      },
    } satisfies OrganizationResourceSharesMutation;
    enqueueMutation(mutation);
  }, [accountDatasetScope, enqueueMutation]);

  const loginWithDiscord = useCallback((returnTo?: string) => {
    if (isTauriRuntime()) {
      setAuthError(null);
      void startDesktopOAuth('discord')
        .then(() => refreshSession())
        .catch((error) => {
          setAuthError(error instanceof Error ? error.message : 'Discord authentication failed.');
        });
      return;
    }

    // Tauri needs an absolute return URL; web login must stay relative so the
    // server accepts the requested page instead of falling back to "/".
    const effectiveReturnTo = isTauriRuntime()
      ? `${window.location.origin}${returnTo ?? '/'}`
      : (returnTo ?? getCurrentReturnTo());
    window.location.assign(getDiscordLoginUrl(effectiveReturnTo));
  }, [refreshSession]);

  const loginWithCitizenId = useCallback((returnTo?: string) => {
    if (isTauriRuntime()) {
      setAuthError(null);
      void startDesktopOAuth('citizenid')
        .then(() => refreshSession())
        .catch((error) => {
          setAuthError(error instanceof Error ? error.message : 'Citizen iD authentication failed.');
        });
      return;
    }

    // Tauri needs an absolute return URL; web login must stay relative so the
    // server accepts the requested page instead of falling back to "/".
    const effectiveReturnTo = isTauriRuntime()
      ? `${window.location.origin}${returnTo ?? '/'}`
      : (returnTo ?? getCurrentReturnTo());
    window.location.assign(getCitizenIdLoginUrl(effectiveReturnTo));
  }, [refreshSession]);

  const logout = useCallback(async () => {
    if (logoutInProgressRef.current) {
      throw new Error('Sign-out is already in progress.');
    }
    // Close the queue before the final flush: accepting another edit while
    // revoking the session would leave no authenticated session to save it.
    logoutInProgressRef.current = true;
    try {
      await flushPendingMutationsRef.current();
      if (pendingMutationsRef.current.length > 0) {
        throw new Error('Account changes are still pending. Sync them before signing out.');
      }
      sessionRefreshIdRef.current += 1;
      accountRefreshIdRef.current += 1;
      await logoutAuthSession();
      try {
        await clearDesktopAuthSession();
      } finally {
        activeMutationStorageKeyRef.current = null;
        clearMutationStorage(mutationStorageKey, mutationLockKey);
        pendingMutationsRef.current = [];
        serverAccountRef.current = null;
        setPendingMutations([]);
        setServerAccount(null);
        await refreshSession();
      }
    } finally {
      logoutInProgressRef.current = false;
    }
  }, [mutationLockKey, mutationStorageKey, refreshSession]);

  const copyLiveDataToPtu = useCallback<AuthState['copyLiveDataToPtu']>(async () => {
    await flushPendingMutationsRef.current();
    if (pendingMutationsRef.current.length > 0) {
      throw new Error('Account changes are still pending. Sync them before copying LIVE data to PTU.');
    }
    const nextAccount = await copyLiveAccountDataToPtu();
    const nextMutationStorageKey = buildScopedMutationStorageKey(
      nextAccount.accountId,
      storageScope,
      'ptu',
    );
    const nextMutationLockKey = buildScopedMutationLockKey(
      nextAccount.accountId,
      storageScope,
      'ptu',
    );
    writePersistedAccountMutations(nextMutationStorageKey, []);
    try {
      window.localStorage.removeItem(nextMutationLockKey);
    } catch {
      // Ignore storage failures; the API copy has already completed.
    }
    pendingMutationsRef.current = [];
    setPendingMutations([]);
    setAccountDatasetScope('ptu');
    setServerAccount(nextAccount);
    setSyncError(null);
    setSyncStatus('idle');
    broadcastChannelRef.current?.postMessage({
      type: 'server-account-updated',
      accountId: nextAccount.accountId,
    });
  }, [storageScope]);

  const syncAccountState = useCallback<AuthState['syncAccountState']>(
    async (snapshot, options) => {
      queueAccountStateUpdate(() => snapshot, options);
    },
    [queueAccountStateUpdate],
  );

  const updateInventoryResources = useCallback<AuthState['updateInventoryResources']>(
    async (inventoryResources, options) => {
      queueInventoryResourcesUpdate(() => inventoryResources, options);
    },
    [queueInventoryResourcesUpdate],
  );

  const deleteAccount = useCallback(async () => {
    const accountId = serverAccountRef.current?.accountId;
    await deleteCurrentAccount();
    activeMutationStorageKeyRef.current = null;
    serverAccountRef.current = null;
    clearMutationStorage(mutationStorageKey, mutationLockKey);
    if (accountId) {
      for (const datasetScope of ['live', 'ptu'] as const) {
        clearMutationStorage(
          buildScopedMutationStorageKey(accountId, storageScope, datasetScope),
          buildScopedMutationLockKey(accountId, storageScope, datasetScope),
        );
      }
    }
    pendingMutationsRef.current = [];
    setPendingMutations([]);
    setServerAccount(null);
    await refreshSession();
  }, [mutationLockKey, mutationStorageKey, refreshSession, storageScope]);

  // These endpoints return an entire account, even for a single-field edit.
  // A response can arrive after a channel change or another successful save.
  const runAccountUpdate = useCallback(async (
    request: () => Promise<StoredAccount>,
    merge?: (current: StoredAccount, response: StoredAccount) => StoredAccount,
  ) => {
    const original = serverAccountRef.current;
    if (!original || !mutationStorageKey || activeMutationStorageKeyRef.current !== mutationStorageKey
      || logoutInProgressRef.current) {
      throw new Error('The active account changed. Please try again.');
    }
    const response = await request();
    const current = serverAccountRef.current;
    if (activeMutationStorageKeyRef.current !== mutationStorageKey || logoutInProgressRef.current
      || current?.accountId !== original.accountId || response.accountId !== original.accountId
      || !isAccountDatasetScopeReady(response, accountDatasetScope)) return;
    if (current !== original && !merge) {
      await refreshAccountSilently();
      return;
    }
    accountRefreshIdRef.current += 1;
    const nextAccount = merge ? merge(current, response) : response;
    serverAccountRef.current = nextAccount;
    setServerAccount(nextAccount);
  }, [accountDatasetScope, mutationStorageKey, refreshAccountSilently]);

  const linkRsiAccount = useCallback((handle: string, code: string) =>
    runAccountUpdate(() => verifyAndLinkRsiAccount(handle, code, accountDatasetScope)),
  [accountDatasetScope, runAccountUpdate]);

  const linkRsiAccountWithCitizenId = useCallback((returnTo?: string) => {
    if (isTauriRuntime()) {
      setAuthError(null);
      void startDesktopOAuth('citizenid')
        .then(() => refreshSession())
        .catch((error) => {
          setAuthError(error instanceof Error ? error.message : 'Citizen iD authentication failed.');
        });
      return;
    }

    const effectiveReturnTo = isTauriRuntime()
      ? `${window.location.origin}/`
      : (returnTo ?? getCurrentReturnTo());
    window.location.assign(getCitizenIdRsiLinkUrl(effectiveReturnTo));
  }, [refreshSession]);

  const unlinkRsiAccountBinding = useCallback(() =>
    runAccountUpdate(() => unlinkRsiAccount(accountDatasetScope)),
  [accountDatasetScope, runAccountUpdate]);

  const updateOnboardingState = useCallback<AuthState['updateOnboardingState']>((payload) =>
    runAccountUpdate(() => saveAccountOnboardingState(payload, accountDatasetScope), (current, response) => ({
      ...current,
      onboardingCompletedAt: response.onboardingCompletedAt,
      onboardingDismissedAt: response.onboardingDismissedAt,
    })),
  [accountDatasetScope, runAccountUpdate]);

  const updateOrganizationBlueprintShares = useCallback<
    AuthState['updateOrganizationBlueprintShares']
  >(async (organizationBlueprintShares, options) => {
    queueOrganizationBlueprintSharesUpdate(() => organizationBlueprintShares, options);
  }, [queueOrganizationBlueprintSharesUpdate]);

  const updateOrganizationResourceShares = useCallback<
    AuthState['updateOrganizationResourceShares']
  >(async (organizationResourceShares, options) => {
    queueOrganizationResourceSharesUpdate(() => organizationResourceShares, options);
  }, [queueOrganizationResourceSharesUpdate]);

  const addOrganization = useCallback(async (sid: string) => {
    const currentAccount = applyOptimisticAccountMutations(
      serverAccountRef.current,
      pendingMutationsRef.current,
    );
    if (!isAccountDatasetScopeReady(currentAccount, accountDatasetScope)) {
      throw new Error('Authentication required.');
    }

    const normalizedSid = normalizeOrganizationSid(sid);
    if (!normalizedSid) {
      throw new Error('Organization SID is required.');
    }

    const mutation = {
      id: createMutationId('orgadd'),
      kind: 'organization-membership',
      scope: 'command',
      createdAt: Date.now(),
      accountId: currentAccount.accountId,
      dedupeKey: `organization-membership:${normalizedSid}`,
      flushAfterMs: DEFAULT_CLICK_FLUSH_MS,
      payload: {
        sid: normalizedSid,
        action: 'add',
      },
    } satisfies OrganizationMembershipMutation;
    enqueueMutation(mutation);
  }, [accountDatasetScope, enqueueMutation]);

  const removeOrganization = useCallback(async (sid: string) => {
    const currentAccount = applyOptimisticAccountMutations(
      serverAccountRef.current,
      pendingMutationsRef.current,
    );
    if (!isAccountDatasetScopeReady(currentAccount, accountDatasetScope)) {
      throw new Error('Authentication required.');
    }

    const normalizedSid = normalizeOrganizationSid(sid);
    if (!normalizedSid) {
      throw new Error('Organization SID is required.');
    }

    const mutation = {
      id: createMutationId('orgremove'),
      kind: 'organization-membership',
      scope: 'command',
      createdAt: Date.now(),
      accountId: currentAccount.accountId,
      dedupeKey: `organization-membership:${normalizedSid}`,
      flushAfterMs: DEFAULT_CLICK_FLUSH_MS,
      payload: {
        sid: normalizedSid,
        action: 'remove',
      },
    } satisfies OrganizationMembershipMutation;
    enqueueMutation(mutation);
  }, [accountDatasetScope, enqueueMutation]);

  const claimOrganizationBinding = useCallback(async (sid: string) => {
    const currentAccount = applyOptimisticAccountMutations(
      serverAccountRef.current,
      pendingMutationsRef.current,
    );
    if (!isAccountDatasetScopeReady(currentAccount, accountDatasetScope)) {
      throw new Error('Authentication required.');
    }

    const normalizedSid = normalizeOrganizationSid(sid);
    if (!normalizedSid) {
      throw new Error('Organization SID is required.');
    }

    const mutation = {
      id: createMutationId('orgclaim'),
      kind: 'organization-claim',
      scope: 'command',
      createdAt: Date.now(),
      accountId: currentAccount.accountId,
      dedupeKey: `organization-claim:${normalizedSid}`,
      flushAfterMs: DEFAULT_CLICK_FLUSH_MS,
      payload: {
        sid: normalizedSid,
      },
    } satisfies OrganizationClaimMutation;
    enqueueMutation(mutation);
  }, [accountDatasetScope, enqueueMutation]);

  const deleteOrganizationBinding = useCallback((sid: string) =>
    runAccountUpdate(() => deleteOwnedOrganization(sid, accountDatasetScope)),
  [accountDatasetScope, runAccountUpdate]);

  const setOrganizationBlueprintSharingBinding = useCallback(
    async (sid: string, enabled: boolean) => {
      const currentAccount = applyOptimisticAccountMutations(
        serverAccountRef.current,
        pendingMutationsRef.current,
      );
      if (!isAccountDatasetScopeReady(currentAccount, accountDatasetScope)) {
        throw new Error('Authentication required.');
      }

      const normalizedSid = normalizeOrganizationSid(sid);
      if (!normalizedSid) {
        throw new Error('Organization SID is required.');
      }

      const mutation = {
        id: createMutationId('orgshare'),
        kind: 'organization-sharing',
        scope: 'command',
        createdAt: Date.now(),
        accountId: currentAccount.accountId,
        dedupeKey: `organization-sharing:${normalizedSid}`,
        flushAfterMs: DEFAULT_CLICK_FLUSH_MS,
        payload: {
          sid: normalizedSid,
          enabled,
        },
      } satisfies OrganizationSharingMutation;
      enqueueMutation(mutation);
    },
    [accountDatasetScope, enqueueMutation],
  );

  const loadOrganizationSharedBlueprintsBinding = useCallback(async (sid: string) => {
    return fetchOrganizationSharedBlueprints(sid, accountDatasetScope);
  }, [accountDatasetScope]);

  const loadOrganizationSharedResourcesBinding = useCallback(async (sid: string) => {
    return fetchOrganizationSharedResources(sid, accountDatasetScope);
  }, [accountDatasetScope]);

  const requestOrganizationCraftBinding = useCallback<
    AuthState['requestOrganizationCraft']
  >(async (sid, payload) => {
    const currentAccount = applyOptimisticAccountMutations(
      serverAccountRef.current,
      pendingMutationsRef.current,
    );
    if (!isAccountDatasetScopeReady(currentAccount, accountDatasetScope)) {
      throw new Error('Authentication required.');
    }

    if (!currentAccount.rsi?.handle) {
      throw new Error('Link an RSI account before sending craft requests.');
    }

    const normalizedSid = normalizeOrganizationSid(sid);
    const normalizedBlueprintId = normalizeText(payload.blueprintId);
    const normalizedOwnerHandle = normalizeText(payload.ownerHandle);
    if (!normalizedSid || !normalizedBlueprintId || !normalizedOwnerHandle) {
      throw new Error('Organization, blueprint and owner are required.');
    }

    const duplicatePendingRequest = currentAccount.outgoingCraftRequests.some(
      (request) =>
        request.status === 'pending' &&
        request.organizationSid === normalizedSid &&
        request.blueprintId === normalizedBlueprintId &&
        normalizeText(request.ownerRsiHandle).toLowerCase() ===
          normalizedOwnerHandle.toLowerCase(),
    );
    if (duplicatePendingRequest) {
      throw new Error('A craft request is already pending for this blueprint and owner.');
    }

    const createdAt = new Date().toISOString();
    const storageScopeForRequest = resolveClientStorageScope(window.location.origin);
    const mutation = {
      id: createMutationId('craftcreate'),
      kind: 'craft-request-create',
      scope: 'command',
      createdAt: Date.now(),
      accountId: currentAccount.accountId,
      dedupeKey: `craft-request-create:${normalizedSid}:${normalizedBlueprintId}:${normalizedOwnerHandle.toLowerCase()}`,
      flushAfterMs: DEFAULT_CLICK_FLUSH_MS,
      payload: {
        organizationSid: normalizedSid,
        blueprintId: normalizedBlueprintId,
        blueprintName: payload.blueprintName,
        ownerHandle: normalizedOwnerHandle,
        comment: payload.comment ?? null,
        resourcesOption: payload.resourcesOption ?? 'unspecified',
        appBaseUrl: window.location.origin,
        storageScope: storageScopeForRequest,
        tempRequestId: createMutationId('craftreq'),
        createdAtIso: createdAt,
      },
    } satisfies CraftRequestCreateMutation;

    enqueueMutation(mutation);

    return {
      id: mutation.payload.tempRequestId,
      appBaseUrl: mutation.payload.appBaseUrl,
      storageScope: mutation.payload.storageScope,
      datasetScope: accountDatasetScope,
      organizationSid: normalizedSid,
      organizationName:
        currentAccount.organizations.find((organization) => organization.sid === normalizedSid)
          ?.name ?? normalizedSid,
      blueprintId: normalizedBlueprintId,
      blueprintName: payload.blueprintName ?? normalizedBlueprintId,
      requesterAccountId: currentAccount.accountId,
      requesterDisplayName: currentAccount.profile.displayName,
      requesterAvatarUrl: currentAccount.profile.avatarUrl,
      requesterRsiHandle: currentAccount.rsi.handle,
      ownerAccountId: `pending:${normalizedSid}:${normalizedOwnerHandle}`,
      ownerDisplayName: normalizedOwnerHandle,
      ownerAvatarUrl: null,
      ownerRsiHandle: normalizedOwnerHandle,
      comment: payload.comment ?? null,
      resourcesOption: payload.resourcesOption ?? 'unspecified',
      ownerDiscordChannelId: null,
      ownerDiscordMessageId: null,
      contactInitiatedAt: null,
      status: 'pending',
      createdAt,
      updatedAt: createdAt,
      respondedAt: null,
    };
  }, [accountDatasetScope, enqueueMutation]);

  const respondToCraftRequestBinding = useCallback<
    AuthState['respondToCraftRequest']
  >(async (requestId, decision) => {
    const currentAccount = applyOptimisticAccountMutations(
      serverAccountRef.current,
      pendingMutationsRef.current,
    );
    if (!isAccountDatasetScopeReady(currentAccount, accountDatasetScope)) {
      throw new Error('Authentication required.');
    }

    const request = [
      ...currentAccount.incomingCraftRequests,
      ...currentAccount.outgoingCraftRequests,
    ].find((entry) => entry.id === requestId);
    if (!request) {
      throw new Error('Craft request not found.');
    }

    const mutation = {
      id: createMutationId('craftdecision'),
      kind: 'craft-request-decision',
      scope: 'command',
      createdAt: Date.now(),
      accountId: currentAccount.accountId,
      dedupeKey: `craft-request-decision:${requestId}`,
      flushAfterMs: DEFAULT_CLICK_FLUSH_MS,
      payload: {
        requestId,
        decision,
      },
    } satisfies CraftRequestDecisionMutation;
    enqueueMutation(mutation);
    return decision;
  }, [accountDatasetScope, enqueueMutation]);

  // Community actions are deliberate online operations, never replayed from an
  // offline queue. Apply their account response only to the originating scope.
  const runMarketplaceAction = useCallback(async <T extends { account: StoredAccount }>(
    action: () => Promise<T>,
    applyResponse: (current: StoredAccount, response: T) => StoredAccount,
  ): Promise<T> => {
    const key = activeMutationStorageKeyRef.current;
    if (!key || logoutInProgressRef.current) throw new Error('Sign in before using the marketplace.');
    await flushPendingMutationsRef.current();
    if (pendingMutationsRef.current.length) throw new Error('Sync pending account changes before continuing.');
    if (activeMutationStorageKeyRef.current !== key || logoutInProgressRef.current) {
      throw new Error('The active account changed. Please try again.');
    }
    accountRefreshIdRef.current += 1;
    const response = await action();
    if (activeMutationStorageKeyRef.current === key && !logoutInProgressRef.current) {
      accountRefreshIdRef.current += 1;
      const current = serverAccountRef.current;
      if (!current || current.accountId !== response.account.accountId) return response;
      const next = applyResponse(current, response);
      serverAccountRef.current = next;
      setServerAccount(next);
      broadcastChannelRef.current?.postMessage({ type: 'server-account-updated', accountId: response.account.accountId });
    }
    return response;
  }, []);

  const updateMarketplace = useCallback<AuthState['updateMarketplace']>(async (publication) => {
    await runMarketplaceAction(() => saveMarketplacePublication(accountDatasetScope, publication),
      (current, response) => ({ ...current, marketplace: response.account.marketplace }));
  }, [accountDatasetScope, runMarketplaceAction]);

  const requestMarketplaceCraft = useCallback<AuthState['requestMarketplaceCraft']>(async (draft) => {
    const response = await runMarketplaceAction(() => createMarketplaceCraftRequest(accountDatasetScope, draft),
      (current, result) => ({ ...current, outgoingCraftRequests: current.outgoingCraftRequests.some(request => request.id === result.request.id)
        ? current.outgoingCraftRequests : [result.request, ...current.outgoingCraftRequests] }));
    return response.request;
  }, [accountDatasetScope, runMarketplaceAction]);

  const blockMarketplaceMember = useCallback<AuthState['blockMarketplaceMember']>(async (handle, blocked) => {
    await runMarketplaceAction(() => setMarketplaceBlock(accountDatasetScope, handle, blocked),
      (current, response) => ({ ...current, marketplace: response.account.marketplace }));
  }, [accountDatasetScope, runMarketplaceAction]);

  const value = useMemo<AuthState>(
    () => ({
      enabled: session.enabled,
      loading,
      user: session.user,
      provider: session.provider,
      citizenIdLoginEnabled: Boolean(session.citizenIdLoginEnabled),
      citizenIdRsiLinkEnabled: Boolean(session.citizenIdRsiLinkEnabled),
      citizenIdBrandEnvironment: session.citizenIdBrandEnvironment === 'unstable' ? 'unstable' : 'production',
      account,
      optimisticState,
      pendingMutationCount: pendingMutations.length,
      syncStatus,
      syncError,
      clearSyncError,
      authError,
      clearAuthError,
      accountDatasetScope,
      setAccountDatasetScope,
      copyLiveDataToPtu,
      refreshSession,
      updateMarketplace,
      requestMarketplaceCraft,
      blockMarketplaceMember,
      flushPendingMutations,
      loginWithDiscord,
      loginWithCitizenId,
      logout,
      syncAccountState,
      queueAccountStateUpdate,
      updateInventoryResources,
      queueInventoryResourcesUpdate,
      deleteAccount,
      linkRsiAccount,
      linkRsiAccountWithCitizenId,
      unlinkRsiAccount: unlinkRsiAccountBinding,
      updateOnboardingState,
      updateOrganizationBlueprintShares,
      queueOrganizationBlueprintSharesUpdate,
      updateOrganizationResourceShares,
      queueOrganizationResourceSharesUpdate,
      addOrganization,
      removeOrganization,
      claimOrganization: claimOrganizationBinding,
      deleteOrganization: deleteOrganizationBinding,
      setOrganizationBlueprintSharing: setOrganizationBlueprintSharingBinding,
      loadOrganizationSharedBlueprints: loadOrganizationSharedBlueprintsBinding,
      loadOrganizationSharedResources: loadOrganizationSharedResourcesBinding,
      requestOrganizationCraft: requestOrganizationCraftBinding,
      respondToCraftRequest: respondToCraftRequestBinding,
    }),
    [
      account,
      accountDatasetScope,
      addOrganization,
      authError,
      claimOrganizationBinding,
      clearAuthError,
      clearSyncError,
      copyLiveDataToPtu,
      deleteAccount,
      deleteOrganizationBinding,
      flushPendingMutations,
      linkRsiAccount,
      linkRsiAccountWithCitizenId,
      loadOrganizationSharedBlueprintsBinding,
      loading,
      loginWithDiscord,
      loginWithCitizenId,
      logout,
      optimisticState,
      pendingMutations.length,
      queueAccountStateUpdate,
      queueInventoryResourcesUpdate,
      queueOrganizationBlueprintSharesUpdate,
      queueOrganizationResourceSharesUpdate,
      refreshSession,
      updateMarketplace,
      requestMarketplaceCraft,
      blockMarketplaceMember,
      removeOrganization,
      requestOrganizationCraftBinding,
      respondToCraftRequestBinding,
      session.enabled,
      session.provider,
      session.citizenIdBrandEnvironment,
      session.citizenIdLoginEnabled,
      session.citizenIdRsiLinkEnabled,
      session.user,
      setOrganizationBlueprintSharingBinding,
      syncAccountState,
      syncError,
      syncStatus,
      unlinkRsiAccountBinding,
      updateOnboardingState,
      updateInventoryResources,
      updateOrganizationBlueprintShares,
      updateOrganizationResourceShares,
      loadOrganizationSharedResourcesBinding,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}
