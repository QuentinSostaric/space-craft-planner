import { getGameDataBucket, resolveRuntimeStorageScope } from './runtimeBuckets.js';

export const TTL_IMMUTABLE = 60 * 60 * 24 * 365;
export const TTL_MUTABLE = 60;

export const CACHE_CONTROL_IMMUTABLE =
  'public, max-age=31536000, s-maxage=31536000, immutable';
export const CACHE_CONTROL_MUTABLE =
  'public, max-age=60, s-maxage=300, stale-while-revalidate=300';

function buildCacheControl(ttl) {
  return ttl >= TTL_IMMUTABLE ? CACHE_CONTROL_IMMUTABLE : CACHE_CONTROL_MUTABLE;
}

function buildCacheKey(scope, key) {
  return new Request(`https://game-data-cache.internal/${scope}/${key}`);
}

async function putCachedJson(scope, key, text, ttl) {
  await caches.default.put(
    buildCacheKey(scope, key),
    new Response(text, {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': buildCacheControl(ttl),
      },
    }),
  );
}

export async function getJson(env, key, ttl = TTL_MUTABLE, request = null) {
  const scope = resolveRuntimeStorageScope(env, request);
  // Preview data can be republished for the same build while images are reviewed.
  const cacheable = scope === 'prod' && ttl >= TTL_IMMUTABLE;
  if (cacheable) {
    const cached = await caches.default.match(buildCacheKey(scope, key));
    if (cached) {
      return cached.json();
    }
  }

  const bucket = getGameDataBucket(env, request);
  if (!bucket?.get) {
    throw new Error('GAME_DATA bucket binding is not configured for this runtime.');
  }

  const object = await bucket.get(key);
  if (!object) {
    return null;
  }

  const text = await object.text();
  if (cacheable) {
    await putCachedJson(scope, key, text, ttl);
  }
  return JSON.parse(text);
}

export function getIndexKey(namespace) {
  return `indexes/${namespace}.json`;
}

export function getAliasChunkKey(namespace, channel, chunkName) {
  return `aliases/${namespace}/${channel}/${chunkName}.json`;
}

export function getDatasetChunkKey(datasetId, chunkName) {
  return `datasets/${datasetId}/${chunkName}.json`;
}

export function getBlueprintDetailKey(datasetId, blueprintId) {
  return `datasets/${datasetId}/blueprints/${encodeURIComponent(blueprintId)}.json`;
}

export function getBlueprintCatalogKey(datasetId) {
  return `datasets/${datasetId}/blueprint-catalog.json`;
}

export function getBlueprintCatalogAliasKey(namespace, channel) {
  return `aliases/${namespace}/${channel}/blueprint-catalog.json`;
}

export function getFactionContractsKey(datasetId, factionId) {
  return `datasets/${datasetId}/mission-rewards/factions/${encodeURIComponent(factionId)}.json`;
}

export function getFactionContractsAliasKey(namespace, channel, factionId) {
  return `aliases/${namespace}/${channel}/mission-rewards/factions/${encodeURIComponent(factionId)}.json`;
}
