const DESKTOP_OAUTH_STATE_PREFIX = 'auth/desktop/oauth-state/';
const DESKTOP_EXCHANGE_PREFIX = 'auth/desktop/exchange/';
const DESKTOP_OAUTH_STATE_MAX_AGE_MS = 5 * 60 * 1000;
const DESKTOP_EXCHANGE_MAX_AGE_MS = 2 * 60 * 1000;
const DESKTOP_CLEANUP_PREFIXES = [
  DESKTOP_OAUTH_STATE_PREFIX,
  DESKTOP_EXCHANGE_PREFIX,
  'auth/web/citizenid-state/',
  'auth/web/revoked-sessions/',
];
// Unauthenticated login starts trigger cleanup, so its cost must stay constant:
// at most one run per isolate per interval, one bounded page per prefix.
// ponytail: per-isolate throttle and first-page sweep; an R2 lifecycle rule on
// auth/desktop/ and auth/web/ is the durable fix if expired objects pile up.
const CLEANUP_INTERVAL_MS = 60 * 1000;
const CLEANUP_PAGE_SIZE = 25;
let lastCleanupAt = 0;

const textEncoder = new TextEncoder();
const hmacKeyCache = new Map();

function encodeBase64Url(input) {
  const bytes = input instanceof Uint8Array ? input : textEncoder.encode(String(input));
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function importHmacKey(secret) {
  const cacheKey = String(secret);
  if (!hmacKeyCache.has(cacheKey)) {
    hmacKeyCache.set(
      cacheKey,
      crypto.subtle.importKey(
        'raw',
        textEncoder.encode(cacheKey),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign', 'verify'],
      ),
    );
  }

  return hmacKeyCache.get(cacheKey);
}

async function signValue(value, secret) {
  const key = await importHmacKey(secret);
  const signature = await crypto.subtle.sign('HMAC', key, textEncoder.encode(value));
  return encodeBase64Url(new Uint8Array(signature));
}

async function hashValue(value) {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(String(value)));
  return encodeBase64Url(new Uint8Array(digest));
}

function generateSecret(bytesLength = 32) {
  const bytes = new Uint8Array(bytesLength);
  crypto.getRandomValues(bytes);
  return encodeBase64Url(bytes);
}

function getSessionSecret(env) {
  const secret = String(env?.AUTH_SESSION_SECRET ?? '').trim();
  if (!secret) {
    throw new Error('AUTH_SESSION_SECRET is required for desktop auth.');
  }
  return secret;
}

export function isValidDesktopCallbackUrl(value) {
  try {
    const url = new URL(String(value ?? ''));
    return (
      url.protocol === 'http:' &&
      url.hostname === '127.0.0.1' &&
      !url.username && !url.password && !url.hash &&
      Number(url.port) > 0 &&
      Number(url.port) <= 65535
    );
  } catch {
    return false;
  }
}

export function isDesktopOAuthRequest(url) {
  return url.searchParams.get('desktop') === '1' &&
    isValidDesktopCallbackUrl(url.searchParams.get('desktopCallback'));
}

async function buildStateSignature(nonce, env) {
  return signValue(`desktop-oauth-state:${nonce}`, getSessionSecret(env));
}

export async function cleanupExpiredDesktopAuthArtifacts(store, now = Date.now()) {
  if (!store?.listJsonPage || !store?.readJson || !store?.deleteObject || now - lastCleanupAt < CLEANUP_INTERVAL_MS) {
    return 0;
  }
  lastCleanupAt = now;

  let deleted = 0;
  for (const prefix of DESKTOP_CLEANUP_PREFIXES) {
    const { keys } = await store.listJsonPage(prefix, { limit: CLEANUP_PAGE_SIZE });
    for (const key of keys.slice(0, CLEANUP_PAGE_SIZE)) {
      const payload = await store.readJson(key);
      if (!payload || Number(payload.expiresAt) < now) {
        await store.deleteObject(key);
        deleted += 1;
      }
    }
  }

  return deleted;
}

export async function createDesktopOAuthState(store, env, {
  flow,
  callbackUrl,
  codeChallenge,
  session = null,
} = {}) {
  if (flow !== 'discord' && flow !== 'citizenid') {
    throw new Error('Unsupported desktop OAuth flow.');
  }
  if (!isValidDesktopCallbackUrl(callbackUrl)) {
    throw new Error('Invalid desktop callback URL.');
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(String(codeChallenge ?? ''))) {
    throw new Error('Desktop authentication requires an updated app with PKCE support.');
  }

  await cleanupExpiredDesktopAuthArtifacts(store);
  const nonce = generateSecret(24);
  const signature = await buildStateSignature(nonce, env);
  const now = Date.now();
  await store.writeJson(`${DESKTOP_OAUTH_STATE_PREFIX}${nonce}.json`, {
    flow,
    callbackUrl,
    codeChallenge,
    session,
    createdAt: new Date(now).toISOString(),
    expiresAt: now + DESKTOP_OAUTH_STATE_MAX_AGE_MS,
  });

  return `desktop.${nonce}.${signature}`;
}

export async function consumeDesktopOAuthState(store, env, state, expectedFlow) {
  const parts = String(state ?? '').split('.');
  if (parts.length !== 3 || parts[0] !== 'desktop') {
    return null;
  }

  const [, nonce, signature] = parts;
  if (!/^[A-Za-z0-9_-]{32}$/.test(nonce) || !/^[A-Za-z0-9_-]{43}$/.test(signature) || signature !== await buildStateSignature(nonce, env)) {
    return null;
  }

  const key = `${DESKTOP_OAUTH_STATE_PREFIX}${nonce}.json`;
  if (!store?.consumeJson) throw new Error('Atomic auth storage is required.');
  return store.consumeJson(key, (payload) =>
    payload.flow === expectedFlow && isValidDesktopCallbackUrl(payload.callbackUrl) &&
    /^[A-Za-z0-9_-]{43}$/.test(payload.codeChallenge ?? '') &&
    Number.isFinite(payload.expiresAt) && payload.expiresAt > Date.now());
}

export function appendDesktopCallbackParams(callbackUrl, params) {
  const url = new URL(callbackUrl);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

export async function createDesktopExchangeCode(store, payload) {
  await cleanupExpiredDesktopAuthArtifacts(store);
  const code = generateSecret(32);
  const codeHash = await hashValue(code);
  const now = Date.now();
  await store.writeJson(`${DESKTOP_EXCHANGE_PREFIX}${codeHash}.json`, {
    ...payload,
    createdAt: new Date(now).toISOString(),
    expiresAt: now + DESKTOP_EXCHANGE_MAX_AGE_MS,
  });
  return code;
}

export async function consumeDesktopExchangeCode(store, code, codeVerifier) {
  const normalizedCode = String(code ?? '').trim();
  if (!/^[A-Za-z0-9_-]{43}$/.test(normalizedCode) ||
      !/^[A-Za-z0-9._~-]{43,128}$/.test(String(codeVerifier ?? ''))) {
    return null;
  }

  const codeHash = await hashValue(normalizedCode);
  const challenge = await hashValue(codeVerifier);
  const key = `${DESKTOP_EXCHANGE_PREFIX}${codeHash}.json`;
  if (!store?.consumeJson) throw new Error('Atomic auth storage is required.');
  return store.consumeJson(key, (payload) => payload.codeChallenge === challenge &&
    Number.isFinite(payload.expiresAt) && payload.expiresAt > Date.now());
}
