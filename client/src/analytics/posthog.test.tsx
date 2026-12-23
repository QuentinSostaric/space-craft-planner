import { StrictMode, useState, type ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import posthog from 'posthog-js';
import { LS_KEYS } from '../types';

let analytics: typeof import('./posthog');

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  analytics = await import('./posthog');
});

vi.mock('posthog-js', () => ({
  default: {
    init: vi.fn(),
    capture: vi.fn(),
    opt_out_capturing: vi.fn(),
    opt_in_capturing: vi.fn(),
    reset: vi.fn(),
  },
}));
vi.mock('@posthog/react', () => ({
  PostHogProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../services/apiBaseUrl', () => ({
  getApiUrl: (path: string) => path,
  isTauriRuntime: () => false,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('gates analytics on consent and filters automatic events and person attribution before ingestion', async () => {
  const { AnalyticsProvider, setAnalyticsConsent, trackEvent } = analytics;
  vi.stubEnv('VITE_POSTHOG_ENABLED', 'true');
  vi.stubEnv('VITE_POSTHOG_TOKEN', 'public-project-key');
  render(<AnalyticsProvider><div>App</div></AnalyticsProvider>);
  expect(posthog.init).not.toHaveBeenCalled();

  act(() => setAnalyticsConsent('granted'));
  await waitFor(() => expect(posthog.init).toHaveBeenCalledOnce());
  const options = vi.mocked(posthog.init).mock.calls[0][1]!;
  expect(options).toMatchObject({
    capture_exceptions: false,
    disable_session_recording: true,
    disable_external_dependency_loading: true,
    save_referrer: false,
    save_campaign_params: false,
    disable_capture_url_hashes: true,
  });
  const beforeSend = options.before_send;
  if (typeof beforeSend !== 'function') throw new Error('Missing analytics privacy filter');
  expect(beforeSend({
    uuid: 'event-id',
    event: '$identify',
    properties: {
      distinct_id: 'account-id',
      token: 'private-event-token',
      $current_url: 'https://itemfab.space/account?code=private#private',
      error_message: 'API token=private /home/private-user/Game.log',
    },
    $set: { is_admin: false, password: 'private' },
    $set_once: { $initial_current_url: 'https://itemfab.space/?code=private' },
  })).toEqual({
    uuid: 'event-id',
    event: '$identify',
    properties: {
      distinct_id: 'account-id',
      token: 'public-project-key',
      $current_url: 'https://itemfab.space/account',
    },
    $set: { is_admin: false },
    $set_once: { $initial_current_url: 'https://itemfab.space/' },
  });

  act(() => setAnalyticsConsent('denied'));
  expect(posthog.opt_out_capturing).toHaveBeenCalled();
  vi.mocked(posthog.capture).mockClear();
  trackEvent('test_event');
  expect(posthog.capture).not.toHaveBeenCalled();
  expect(beforeSend({ uuid: 'id', event: 'test_event', properties: {} })).toBeNull();
});

function AnalyticsStatus() {
  const { enabled } = analytics.useAnalytics();
  const [draft, setDraft] = useState('');
  return <><input aria-label="Draft" value={draft} onChange={e => setDraft(e.target.value)} /><span>{enabled ? 'Analytics ready' : 'Analytics off'}</span></>;
}

it('preserves app state when consent is granted and revoked', async () => {
  vi.stubEnv('VITE_POSTHOG_ENABLED', 'true');
  vi.stubEnv('VITE_POSTHOG_TOKEN', 'public-project-key');
  const { AnalyticsProvider, setAnalyticsConsent } = analytics;
  render(<AnalyticsProvider><AnalyticsStatus /></AnalyticsProvider>);
  fireEvent.change(screen.getByRole('textbox', { name: 'Draft' }), { target: { value: 'Unsaved craft' } });

  act(() => setAnalyticsConsent('granted'));
  await screen.findByText('Analytics ready');
  expect(screen.getByRole('textbox', { name: 'Draft' })).toHaveValue('Unsaved craft');
  act(() => setAnalyticsConsent('denied'));
  expect(screen.getByText('Analytics off')).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Draft' })).toHaveValue('Unsaved craft');
});

it('shares pending initialization across StrictMode effects', async () => {
  localStorage.setItem(LS_KEYS.ANALYTICS_CONSENT, 'granted');
  vi.stubEnv('VITE_POSTHOG_ENABLED', '');
  vi.stubEnv('VITE_POSTHOG_TOKEN', '');
  let resolveConfig!: (value: Response) => void;
  const fetchMock = vi.fn(() => new Promise<Response>(resolve => { resolveConfig = resolve; }));
  vi.stubGlobal('fetch', fetchMock);
  const { AnalyticsProvider } = analytics;
  render(<StrictMode><AnalyticsProvider><AnalyticsStatus /></AnalyticsProvider></StrictMode>);

  await act(async () => resolveConfig(new Response(JSON.stringify({ posthog: { enabled: true, token: 'public-project-key' } }))));

  await screen.findByText('Analytics ready');
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(posthog.init).toHaveBeenCalledOnce();
  expect(vi.mocked(posthog.capture).mock.calls.filter(([name]) => name === 'app_opened')).toHaveLength(1);
});

it('does not initialize or flush pending events after consent is withdrawn', async () => {
  localStorage.setItem(LS_KEYS.ANALYTICS_CONSENT, 'granted');
  vi.stubEnv('VITE_POSTHOG_ENABLED', '');
  vi.stubEnv('VITE_POSTHOG_TOKEN', '');
  let resolveConfig!: (value: Response) => void;
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => { resolveConfig = resolve; })));
  const { AnalyticsProvider, setAnalyticsConsent, trackEvent } = analytics;
  render(<AnalyticsProvider><AnalyticsStatus /></AnalyticsProvider>);
  trackEvent('planner_item_added');
  act(() => setAnalyticsConsent('denied'));
  await act(async () => resolveConfig(new Response(JSON.stringify({ posthog: { enabled: true, token: 'public-project-key' } }))));
  expect(posthog.init).not.toHaveBeenCalled();
  expect(posthog.capture).not.toHaveBeenCalled();
  expect(screen.getByText('Analytics off')).toBeVisible();
});

it.each([503, 200])('keeps the app usable when runtime analytics config is unavailable or disabled (%s)', async status => {
  vi.stubEnv('VITE_POSTHOG_ENABLED', '');
  vi.stubEnv('VITE_POSTHOG_TOKEN', '');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ posthog: { enabled: false } }), { status })));
  const { AnalyticsProvider, setAnalyticsConsent } = analytics;
  render(<AnalyticsProvider><AnalyticsStatus /></AnalyticsProvider>);
  fireEvent.change(screen.getByRole('textbox', { name: 'Draft' }), { target: { value: 'Keep me' } });
  await act(async () => setAnalyticsConsent('granted'));
  expect(posthog.init).not.toHaveBeenCalled();
  expect(screen.getByText('Analytics off')).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Draft' })).toHaveValue('Keep me');
});

it('retries initialization after a config network failure and renewed consent', async () => {
  vi.stubEnv('VITE_POSTHOG_ENABLED', '');
  vi.stubEnv('VITE_POSTHOG_TOKEN', '');
  const fetch = vi.fn().mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(new Response(JSON.stringify({ posthog: { enabled: true, token: 'public-test-key' } })));
  vi.stubGlobal('fetch', fetch);
  const { AnalyticsProvider, setAnalyticsConsent } = analytics;
  render(<AnalyticsProvider><AnalyticsStatus /></AnalyticsProvider>);
  await act(async () => setAnalyticsConsent('granted'));
  expect(posthog.init).not.toHaveBeenCalled();
  act(() => setAnalyticsConsent('denied'));
  act(() => setAnalyticsConsent('granted'));
  await screen.findByText('Analytics ready');
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(posthog.init).toHaveBeenCalledOnce();
});

it('caps queued events while configuration is pending and flushes them once', async () => {
  localStorage.setItem(LS_KEYS.ANALYTICS_CONSENT, 'granted');
  vi.stubEnv('VITE_POSTHOG_ENABLED', '');
  vi.stubEnv('VITE_POSTHOG_TOKEN', '');
  let resolveConfig!: (value: Response) => void;
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => { resolveConfig = resolve; })));
  const { AnalyticsProvider, trackEvent } = analytics;
  render(<AnalyticsProvider><AnalyticsStatus /></AnalyticsProvider>);
  for (let index = 0; index < 100; index++) trackEvent('queued_test', { index });
  await act(async () => resolveConfig(new Response(JSON.stringify({ posthog: { enabled: true, token: 'public-test-key' } }))));
  await screen.findByText('Analytics ready');
  const calls = vi.mocked(posthog.capture).mock.calls.filter(([name]) => name === 'queued_test');
  expect(calls).toHaveLength(50);
  expect(calls.map(([, properties]) => properties?.index)).toEqual(Array.from({ length: 50 }, (_, index) => index));
});

it('reacts to consent revoked in another tab and stops capturing immediately', async () => {
  vi.stubEnv('VITE_POSTHOG_ENABLED', 'true');
  vi.stubEnv('VITE_POSTHOG_TOKEN', 'public-test-key');
  const { AnalyticsProvider, setAnalyticsConsent, trackEvent } = analytics;
  render(<AnalyticsProvider><AnalyticsStatus /></AnalyticsProvider>);
  act(() => setAnalyticsConsent('granted'));
  await screen.findByText('Analytics ready');
  vi.mocked(posthog.capture).mockClear();
  act(() => {
    localStorage.setItem(LS_KEYS.ANALYTICS_CONSENT, 'denied');
    window.dispatchEvent(new StorageEvent('storage', { key: LS_KEYS.ANALYTICS_CONSENT, newValue: 'denied' }));
    trackEvent('before_react_commit');
  });
  trackEvent('private_after_revocation');
  expect(posthog.opt_out_capturing).toHaveBeenCalled();
  expect(posthog.capture).not.toHaveBeenCalled();
  expect(screen.getByText('Analytics off')).toBeVisible();
});

it('discards queued events after a failed SDK start and can initialize on renewed consent', async () => {
  vi.stubEnv('VITE_POSTHOG_ENABLED', 'true');
  vi.stubEnv('VITE_POSTHOG_TOKEN', 'public-test-key');
  vi.mocked(posthog.init).mockImplementationOnce(() => { throw new Error('SDK unavailable'); });
  const { AnalyticsProvider, setAnalyticsConsent, trackEvent } = analytics;
  render(<AnalyticsProvider><AnalyticsStatus /></AnalyticsProvider>);

  act(() => setAnalyticsConsent('granted'));
  trackEvent('before_failure');
  await act(async () => {});
  expect(screen.getByText('Analytics off')).toBeVisible();
  expect(posthog.capture).not.toHaveBeenCalled();

  act(() => setAnalyticsConsent('denied'));
  act(() => setAnalyticsConsent('granted'));
  await screen.findByText('Analytics ready');
  expect(posthog.init).toHaveBeenCalledTimes(2);
  expect(vi.mocked(posthog.capture).mock.calls.map(([name]) => name)).toEqual(['app_opened']);
});

it('honours revocation even when the previous grant is readable but storage writes fail', async () => {
  vi.stubEnv('VITE_POSTHOG_ENABLED', 'true');
  vi.stubEnv('VITE_POSTHOG_TOKEN', 'public-test-key');
  localStorage.setItem(LS_KEYS.ANALYTICS_CONSENT, 'granted');
  const { AnalyticsProvider, readAnalyticsConsent, setAnalyticsConsent, trackEvent } = analytics;
  render(<AnalyticsProvider><AnalyticsStatus /></AnalyticsProvider>);
  await screen.findByText('Analytics ready');

  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Storage full', 'QuotaExceededError');
  });
  try {
    vi.mocked(posthog.capture).mockClear();
    act(() => {
      setAnalyticsConsent('denied');
      trackEvent('before_react_commit');
    });
    expect(readAnalyticsConsent()).toBe('denied');
    expect(screen.getByText('Analytics off')).toBeVisible();
    trackEvent('private_after_revocation');
    expect(posthog.capture).not.toHaveBeenCalled();
  } finally {
    write.mockRestore();
  }
});
