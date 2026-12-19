import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequest } from '../functions/_middleware.js';
import { getJson, TTL_IMMUTABLE, CACHE_CONTROL_IMMUTABLE } from '../functions/_shared/r2Store.js';

test('republishing images for a preview build refreshes the same detail URL', async () => {
  const request = new Request('https://review.itemfab.pages.dev/api/game-data/public/by-id/live/blueprints/test');
  let image = 'before';
  const env = { GAME_DATA_DEV: { get: async () => Response.json({ image }) } };
  const next = async () => Response.json(await getJson(env, 'datasets/live/blueprints/test.json', TTL_IMMUTABLE, request), {
    headers: { 'Cache-Control': CACHE_CONTROL_IMMUTABLE },
  });
  const first = await onRequest({ request, env, next });
  assert.equal(first.headers.get('Cache-Control'), 'no-store');
  assert.equal((await first.json()).image, 'before');
  image = 'after';
  assert.equal((await (await onRequest({ request, env, next })).json()).image, 'after');
});

test('production keeps immutable headers for versioned game data', async () => {
  const request = new Request('https://itemfab.space/api/game-data/public/by-id/live/blueprints/test');
  const next = async () => Response.json({}, { headers: { 'Cache-Control': CACHE_CONTROL_IMMUTABLE } });
  const response = await onRequest({ request, env: {}, next });
  assert.equal(response.headers.get('Cache-Control'), CACHE_CONTROL_IMMUTABLE);
});
