import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AnalyticsIdentitySync } from './AnalyticsIdentitySync';

const state = vi.hoisted(() => ({
  enabled: false,
  user: { id: 'test-account' } as { id: string } | null,
  identifyUser: vi.fn(),
  resetIdentity: vi.fn(),
}));

vi.mock('./posthog', () => ({
  useAnalytics: () => ({ enabled: state.enabled }),
  identifyUser: state.identifyUser,
  resetIdentity: state.resetIdentity,
}));
vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: state.user, account: null, accountDatasetScope: 'live' }),
}));

it('identifies an existing session once analytics is ready and resynchronizes after renewed consent', () => {
  const { rerender } = render(<AnalyticsIdentitySync />);
  expect(state.identifyUser).not.toHaveBeenCalled();

  state.enabled = true;
  rerender(<AnalyticsIdentitySync />);
  expect(state.identifyUser).toHaveBeenCalledExactlyOnceWith('test-account', {
    is_admin: false, rsi_linked: false, has_org: false, org_count: 0,
    channel: 'live', onboarded: false,
  });
  rerender(<AnalyticsIdentitySync />);
  expect(state.identifyUser).toHaveBeenCalledTimes(1);

  state.enabled = false;
  rerender(<AnalyticsIdentitySync />);
  expect(state.identifyUser).toHaveBeenCalledTimes(1);
  state.enabled = true;
  rerender(<AnalyticsIdentitySync />);
  expect(state.identifyUser).toHaveBeenCalledTimes(2);

  state.user = null;
  rerender(<AnalyticsIdentitySync />);
  expect(state.resetIdentity).toHaveBeenCalledOnce();
});
