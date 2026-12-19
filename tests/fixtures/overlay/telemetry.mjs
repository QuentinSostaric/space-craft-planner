// Manual test fixture. Use a disposable desktop profile without saved secrets.
// Stop the real game and all other telemetry clients. From the repository root:
//   mkdir -p .tmp
//   echo ingame > .tmp/scene
//   node tests/fixtures/overlay/telemetry.mjs --serve
// Enable the HUD with local-overlay-demo, with persistence disabled. Foreground
// a synthetic window named StarCitizen.exe (e.g. an X11 xmessage test binary in
// a temporary LIVE/Bin64 directory with WM_CLASS StarCitizen.exe). To test the
// bundled catalog, use {"BuildNumber":"13468618"} in LIVE/build_manifest.id.
// In a second terminal, echo a name from 'scenes' below into .tmp/scene.
// Try ingame → menu → loading → foot → pause → ingame. Only menu and pause
// should display the compact pause notice. Loading must clear all data.
// With the same game client visible, Alt+Tab to ItemFab. Close the dialog,
// toggle off/on, unplug a selected monitor, and verify automatic fallback.
// frozen and hang test the stale deadline. auth-error must stop retries.
// Ctrl+C stops the server. It never dials a service, reads stored secrets or logs requests.
import { createServer } from 'node:http2';
import { readFileSync } from 'node:fs';

const method = '/sc.game.telemetry.v1.GameTelemetryService/TelemetryStream';
const sceneFile = new URL('../../../.tmp/scene', import.meta.url);
const scenes = new Set([
  'ingame', 'debug', 'long-list', 'menu', 'loading', 'pause', 'actorless', 'idle', 'foot', 'daymar',
  'resources', 'unknown', 'empty', 'pending', 'frozen', 'hang', 'disconnect', 'auth-error',
]);

function scene() {
  try {
    const name = readFileSync(sceneFile, 'utf8').trim();
    return scenes.has(name) ? name : 'menu';
  } catch (error) {
    return error.code === 'ENOENT' ? 'ingame' : 'menu';
  }
}

// Encode the two protobuf field types needed for this fixture independently
// from the Rust reader. The five-byte gRPC prefix declares no compression.
const pack = (...fields) => Buffer.concat(fields);
function varint(value) {
  let n = BigInt(value);
  const bytes = [];
  while (n >= 128n) {
    bytes.push(Number(n & 127n) + 128);
    n >>= 7n;
  }
  return Buffer.from([...bytes, Number(n)]);
}

const number = (id, value) => pack(varint(8 * id), varint(value));
function field(id, value) {
  const data = Buffer.from(value);
  return pack(varint(8 * id + 2), varint(data.length), data);
}

function grpc(data) {
  const prefix = Buffer.alloc(5);
  prefix.writeUInt32BE(data.length, 1);
  return pack(prefix, data);
}

const place = (id, name) => pack(field(1, id), field(2, name));
const daymar = place('Stanton2b', 'Daymar');
const orison = place('Stanton2_Orison', 'Orison');
const system = place('Stanton', 'Stanton');
const planet = place('Stanton2', 'Crusader');
const vehicle = field(3, field(2, field(13, pack(number(1, 4), field(4, daymar)))));

function packet(name, sequence, revision, full, expires) {
  const header = field(1, pack(number(1, sequence), number(2, Date.now())));
  const state = name === 'menu' ? 1 : name === 'loading' ? 2 : 3;
  const game = field(9, pack(number(1, state), number(2, Number(name === 'pause')),
    name === 'debug' ? field(5, Buffer.alloc(0)) : Buffer.alloc(0)));
  if (state !== 3 || name === 'actorless') return pack(header, game);

  const location = name === 'debug' ? place('Stanton2c', 'Yela') : name === 'daymar' ? daymar : orison;
  const fields = [field(6, pack(field(1, system), field(1, planet), field(1, location)))];
  if (!['idle', 'resources'].includes(name)) {
    const tracking = [number(1, revision)];
    if (full && name !== 'pending') {
      const long = name === 'long-list';
      const id = long ? 'f948a910-a37f-40ff-ba4e-6d70fe5c959b'
        : name === 'unknown' ? 'unknown' : name === 'empty' ? '' : '5e4608e6-cf31-4f36-a82a-9e8540934e0b';
      tracking.push(field(2, pack(
        field(1, id), field(2, long ? 'XL Purchase Order: Ship Mined Ore' : 'Need Resource for Research'),
        field(3, long ? 'Shubin Interstellar' : 'Rayari Incorporated'),
        field(4, field(1, long ? 'Deliver ore' : name === 'debug' ? 'Livrer de la carinite sur Daymar' : 'Collect Carinite')), number(5, 1), number(6, 4), number(7, expires),
      )));
    }
    fields.push(field(7, pack(...tracking)));
  }
  const actor = field(6, field(2, pack(...fields)));
  return ['daymar', 'idle', 'foot'].includes(name) ? pack(header, actor, game) : pack(header, vehicle, actor, game);
}

function respond(stream, headers) {
  stream.on('error', () => stream.close());
  stream.resume();
  const response = { ':status': 200, 'content-type': 'application/grpc' };
  if (headers[':path'] !== method || headers[':method'] !== 'POST' || headers.authorization !== 'Bearer local-overlay-demo') {
    stream.respond({ ...response, 'grpc-status': '16' }, { endStream: true });
    return;
  }
  let code = '0';
  stream.respond(response, { waitForTrailers: true });
  stream.on('wantTrailers', () => {
    if (!stream.destroyed) stream.sendTrailers({ 'grpc-status': code });
  });
  let previous, expires;
  let sequence = 0;
  let revision = 0;
  const timer = setInterval(() => {
    if (stream.closed || stream.destroyed || stream.writableEnded || stream.writableNeedDrain) return;
    const name = scene();
    const changed = previous !== name;
    if (changed) {
      previous = name;
      revision++;
      expires = Date.now() + 1_200_000;
    }
    if (name === 'hang') return;
    if (name === 'disconnect' || name === 'auth-error') {
      code = name === 'auth-error' ? '16' : '0';
      clearInterval(timer);
      stream.end();
      return;
    }
    if (!sequence || name !== 'frozen') sequence++;
    stream.write(grpc(packet(name, sequence, revision, changed, expires)));
  }, 50);
  stream.on('close', () => clearInterval(timer));
}

if (import.meta.main && process.argv.length === 3 && process.argv[2] === '--serve') {
  const server = createServer({ settings: { maxConcurrentStreams: 1 } });
  server.on('stream', respond);
  server.on('error', () => {
    console.error('Cannot open the fixture port. Stop the test if another service is present.');
    process.exitCode = 1;
  });
  server.listen(2942, '127.0.0.1', () => {
    console.log('Synthetic frames on 127.0.0.1:2942 for 10 minutes. Never enter real game credentials.');
    setTimeout(() => process.exit(0), 600_000).unref();
  });
} else if (import.meta.main) {
  console.log('No port opened. Use --serve only with an isolated test profile and a synthetic foreground window.');
}
