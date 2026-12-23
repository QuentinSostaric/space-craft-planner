import { PostHogProvider } from '@posthog/react';
import posthog, { type PostHog } from 'posthog-js';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getApiUrl, isTauriRuntime } from '../services/apiBaseUrl';
import { LS_KEYS } from '../types';
import { sanitizeAnalyticsEvent } from './privacy';

type AnalyticsValue = string | number | boolean | null | undefined;
export type AnalyticsProperties = Record<string, AnalyticsValue>;

interface AnalyticsContextValue {
  enabled: boolean;
  trackEvent: (name: string, properties?: AnalyticsProperties) => void;
  trackPageView: (pageName: string, properties?: AnalyticsProperties) => void;
}

interface PostHogConfig {
  enabled: boolean;
  token: string;
  host: string;
}

declare const __APP_VERSION__: string;

const AnalyticsContext = createContext<AnalyticsContextValue>({
  enabled: false,
  trackEvent: () => {},
  trackPageView: () => {},
});

const DEFAULT_POSTHOG_HOST = 'https://eu.i.posthog.com';
const MAX_QUEUED_EVENTS = 50;

let client: PostHog | null = null;
let initializationPromise: Promise<PostHog | null> | null = null;
let analyticsAllowed = false;
let contextProperties: AnalyticsProperties = {};
let queuedEvents: Array<{ name: string; properties?: AnalyticsProperties }> = [];

export type AnalyticsConsent = 'granted' | 'denied' | null;

const ANALYTICS_CONSENT_EVENT = 'sc-craft-analytics-consent-changed';
let inMemoryConsent: AnalyticsConsent = null;

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    try {
      return window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  }
}

export function readAnalyticsConsent(): AnalyticsConsent {
  const value = inMemoryConsent ?? readStorage(LS_KEYS.ANALYTICS_CONSENT);
  return value === 'granted' || value === 'denied' ? value : null;
}

export function setAnalyticsConsent(consent: Exclude<AnalyticsConsent, null>): void {
  const key = LS_KEYS.ANALYTICS_CONSENT;
  try {
    window.localStorage.setItem(key, consent);
    inMemoryConsent = null;
  } catch {
    // A full store can still return the old grant. Honour the new choice
    // immediately and remove a stale grant on disk if storage permits it.
    inMemoryConsent = consent;
    if (consent === 'denied') {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Storage access itself may be blocked.
      }
    }
    try {
      window.sessionStorage.setItem(key, consent);
    } catch {
      // The in-memory choice still applies for this page.
    }
  }
  window.dispatchEvent(new Event(ANALYTICS_CONSENT_EVENT));
}

function getBuildConfig(): PostHogConfig | null {
  const token = (import.meta.env.VITE_POSTHOG_TOKEN ?? '').trim();
  const enabled = (import.meta.env.VITE_POSTHOG_ENABLED ?? '').trim();
  const host = (import.meta.env.VITE_POSTHOG_HOST ?? '').trim() || DEFAULT_POSTHOG_HOST;

  if (!token || enabled !== 'true') {
    return null;
  }

  return { enabled: true, token, host };
}

async function getRuntimeConfig(): Promise<PostHogConfig | null> {
  try {
    const response = await fetch('/api/public-config', { cache: 'no-store' });
    if (!response.ok) {
      return null;
    }

    const payload = await response.json() as {
      posthog?: { enabled?: unknown; token?: unknown; host?: unknown };
    };
    const token = typeof payload.posthog?.token === 'string' ? payload.posthog.token.trim() : '';
    const host = typeof payload.posthog?.host === 'string' && payload.posthog.host.trim()
      ? payload.posthog.host.trim()
      : DEFAULT_POSTHOG_HOST;

    if (payload.posthog?.enabled !== true || !token) {
      return null;
    }

    return { enabled: true, token, host };
  } catch {
    return null;
  }
}

async function loadConfig(): Promise<PostHogConfig | null> {
  return getBuildConfig() ?? await getRuntimeConfig();
}

function getAppVersion(): string {
  return typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'unknown';
}

// Route ingestion through our first-party /ingest proxy so tracker blockers
// don't drop the events. In Tauri the relative path has no host, so resolve it
// against the hosted API origin instead.
function getProxiedApiHost(): string {
  return isTauriRuntime() ? getApiUrl('/ingest') : `${window.location.origin}/ingest`;
}

// PostHog can't infer the app URL once api_host points at the proxy, so derive
// the UI host (eu.posthog.com) from the configured ingestion host (eu.i.posthog.com).
function getUiHost(ingestionHost: string): string {
  return ingestionHost.replace('.i.posthog.com', '.posthog.com');
}

function getPlatform(): string {
  if (!isTauriRuntime()) {
    return 'web';
  }

  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('windows')) return 'windows';
  if (ua.includes('linux') || ua.includes('x11')) return 'linux';
  if (ua.includes('macintosh') || ua.includes('mac os x')) return 'macos';
  return 'unknown';
}

function sanitizeProperties(properties: AnalyticsProperties | undefined): AnalyticsProperties {
  if (!properties) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(properties).filter(([, value]) => (
      value == null
      || typeof value === 'string'
      || typeof value === 'number'
      || typeof value === 'boolean'
    )),
  );
}

function getCommonProperties(): AnalyticsProperties {
  return {
    runtime: isTauriRuntime() ? 'tauri' : 'web',
    platform: getPlatform(),
    app_version: getAppVersion(),
    environment: import.meta.env.MODE,
    language: document.documentElement.lang || undefined,
    ...contextProperties,
  };
}

function capture(name: string, properties?: AnalyticsProperties): void {
  if (!analyticsAllowed || !client) {
    return;
  }

  try {
    client.capture(name, {
      ...getCommonProperties(),
      ...sanitizeProperties(properties),
    });
  } catch {
    // Analytics must never affect app behavior.
  }
}

function initializeClient(): Promise<PostHog | null> {
  if (!analyticsAllowed) return Promise.resolve(null);
  if (client) return Promise.resolve(client);
  if (initializationPromise) return initializationPromise;

  // StrictMode can run the effect twice while the configuration is in flight.
  initializationPromise = createClient().catch(() => null).finally(() => {
    queuedEvents = [];
    initializationPromise = null;
  });
  return initializationPromise;
}

async function createClient(): Promise<PostHog | null> {
  const config = await loadConfig();
  if (!analyticsAllowed || !config?.enabled) {
    return null;
  }

  posthog.init(config.token, {
    api_host: getProxiedApiHost(),
    ui_host: getUiHost(config.host),
    defaults: '2026-01-30',
    capture_pageview: 'history_change',
    disable_capture_url_hashes: true,
    save_referrer: false,
    save_campaign_params: false,
    persistence: 'localStorage',
    person_profiles: 'identified_only',
    disable_session_recording: true,
    capture_exceptions: false,
    disable_external_dependency_loading: true,
    before_send: (event) => analyticsAllowed && event
      ? sanitizeAnalyticsEvent(event, config.token)
      : null,
    mask_all_text: true,
    mask_all_element_attributes: true,
    capture_pageleave: true,
    autocapture: false,
    // Disable extras that pull recognisably-named scripts/requests
    // (dead-clicks-autocapture.js, heatmaps, web-perf) which tracker
    // block lists flag even through a first-party proxy.
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_performance: false,
  });
  client = posthog;
  queuedEvents.splice(0).forEach((event) => capture(event.name, event.properties));
  return client;
}

export function setAnalyticsContext(properties: AnalyticsProperties): void {
  contextProperties = {
    ...contextProperties,
    ...sanitizeProperties(properties),
  };
}

// Bind the current PostHog identity to a stable user id and attach person
// properties used for feature-flag targeting. No-ops when analytics is
// disabled. Reloads flags so any identity-targeted flags resolve immediately.
export function identifyUser(distinctId: string, properties?: AnalyticsProperties): void {
  if (!analyticsAllowed || !client || !distinctId) {
    return;
  }

  try {
    client.identify(distinctId, sanitizeProperties(properties));
    client.reloadFeatureFlags();
  } catch {
    // Analytics must never affect app behavior.
  }
}

// Drop the identified person (logout) and fall back to an anonymous id.
export function resetIdentity(): void {
  if (!analyticsAllowed || !client) {
    return;
  }

  try {
    client.reset();
    client.reloadFeatureFlags();
  } catch {
    // Analytics must never affect app behavior.
  }
}

export function trackEvent(name: string, properties?: AnalyticsProperties): void {
  if (!analyticsAllowed) {
    return;
  }
  if (client) {
    capture(name, properties);
    return;
  }

  if (initializationPromise && queuedEvents.length < MAX_QUEUED_EVENTS) {
    queuedEvents.push({ name, properties });
  }
}

export function trackPageView(pageName: string, properties?: AnalyticsProperties): void {
  trackEvent('page_viewed', {
    page: pageName,
    path: window.location.pathname,
    ...properties,
  });
}

export function useAnalytics(): AnalyticsContextValue {
  return useContext(AnalyticsContext);
}

export function AnalyticsProvider({ children }: { children: ReactNode }) {
  const [consent, setConsent] = useState<AnalyticsConsent>(readAnalyticsConsent);
  const [analyticsClient, setAnalyticsClient] = useState<PostHog | null>(null);
  const enabled = consent === 'granted' && Boolean(analyticsClient);
  const value = useMemo<AnalyticsContextValue>(() => ({
    enabled,
    trackEvent,
    trackPageView,
  }), [enabled]);

  useEffect(() => {
    const syncConsent = () => {
      // Apply the change before any other event can fire during React's update.
      const next = readAnalyticsConsent();
      analyticsAllowed = next === 'granted';
      if (!analyticsAllowed) queuedEvents = [];
      setConsent(next);
    };
    const syncStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== LS_KEYS.ANALYTICS_CONSENT) return;
      inMemoryConsent = null;
      syncConsent();
    };
    window.addEventListener(ANALYTICS_CONSENT_EVENT, syncConsent);
    window.addEventListener('storage', syncStorage);
    return () => {
      window.removeEventListener(ANALYTICS_CONSENT_EVENT, syncConsent);
      window.removeEventListener('storage', syncStorage);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (consent !== 'granted') {
      analyticsAllowed = false;
      queuedEvents = [];
      try {
        client?.opt_out_capturing();
        client?.reset();
      } catch {
        // Consent changes must never affect app behaviour.
      }
      setAnalyticsClient(null);
      return () => { cancelled = true; };
    }

    analyticsAllowed = true;
    try {
      client?.opt_in_capturing();
    } catch {
      // A fresh client is initialized below when required.
    }
    void initializeClient().then((nextClient) => {
      if (!cancelled) {
        setAnalyticsClient(nextClient);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [consent]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    trackEvent('app_opened');

    const handleError = (event: ErrorEvent) => {
      trackEvent('frontend_error', {
        error_source: 'window_error',
        error_type: event.error instanceof Error ? event.error.name : 'Error',
        error_line: event.lineno,
        error_column: event.colno,
      });
    };

    const handleRejection = (event: PromiseRejectionEvent) => {
      trackEvent('frontend_error', {
        error_source: 'unhandled_rejection',
        error_type: event.reason instanceof Error ? event.reason.name : 'PromiseRejection',
      });
    };

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleRejection);
    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, [enabled]);

  // Passing a client leaves SDK initialization to us and keeps the app mounted
  // across consent changes so that unsaved work survives.
  return (
    <PostHogProvider client={posthog}>
      <AnalyticsContext.Provider value={value}>
        {children}
      </AnalyticsContext.Provider>
    </PostHogProvider>
  );
}
