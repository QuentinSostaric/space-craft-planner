import { createContext, useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';
import { fetchServerFlags } from '../services/featureFlagsService';

// Blocker-proof feature-flag values resolved on the server for the current
// user. Empty until loaded / for anonymous users, in which case consumers fall
// back to the PostHog client SDK and static defaults (see `useFlag`).
type Flags = Record<string, boolean>;
const EMPTY_FLAGS: Flags = {};
export const ServerFlagsContext = createContext<Flags>(EMPTY_FLAGS);

export function ServerFlagsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [resolved, setResolved] = useState<{ userId: string; flags: Flags } | null>(null);

  // Re-fetch whenever the identity changes (login/logout): server targeting is
  // keyed on the user id.
  useEffect(() => {
    setResolved(null);
    if (!userId) return;
    let cancelled = false;
    void fetchServerFlags().then((flags) => {
      if (!cancelled) setResolved({ userId, flags });
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Effects run after commit. Filter at render time as well as cancelling old requests.
  const flags = resolved && resolved.userId === userId ? resolved.flags : EMPTY_FLAGS;
  return <ServerFlagsContext.Provider value={flags}>{children}</ServerFlagsContext.Provider>;
}
