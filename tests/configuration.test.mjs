import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

test('configuration checks action pins on both unnamed and named workflow steps', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'itemfab-config-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const path of [
    'scripts/validateConfiguration.mjs',
    'package.json',
    'package-lock.json',
    'wrangler.toml',
    'workers/discord-bot/wrangler.toml',
    'src-tauri/Cargo.lock',
    '.gitignore',
    '.github/dependabot.yml',
    '.github/workflows/desktop-release.yml',
    '.github/workflows/secrets-scan.yml',
  ]) {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(new URL(`../${path}`, import.meta.url), target);
  }

  function check(unnamed, named) {
    writeFileSync(join(root, '.github/workflows/ci.yml'), `on: push
permissions:
  contents: read
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@${unnamed} # version comment
      - name: Set up Node
        uses: actions/setup-node@${named}
      - uses: ./.github/actions/local
      # - uses: actions/checkout@main
`);
    return spawnSync(process.execPath, ['scripts/validateConfiguration.mjs'], { cwd: root, encoding: 'utf8' });
  }

  const sha = 'a'.repeat(40);
  const pinned = check(sha, sha);
  assert.equal(pinned.status, 0, pinned.stderr);
  for (const result of [check('v7', sha), check(sha, 'main')]) {
    assert.equal(result.status, 1);
    assert.match(result.stderr, /ci\.yml contains a non-immutable action reference/);
  }
});
