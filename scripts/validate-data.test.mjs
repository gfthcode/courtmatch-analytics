import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const validator = resolve(root, 'scripts/validate-data.mjs');
const sourceData = resolve(root, 'data');

async function validateFixture(mutator) {
  const directory = await mkdtemp(join(tmpdir(), 'courtmatch-data-'));
  await cp(sourceData, directory, { recursive: true });
  try {
    await mutator(directory);
    return spawnSync(process.execPath, [validator, directory], { encoding: 'utf8' });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function writeManifest(directory, patch) {
  const path = join(directory, 'manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  Object.assign(manifest, patch);
  await writeFile(path, `${JSON.stringify(manifest)}\n`);
}

test('accepts an explicitly marked demo catalogue regardless of current published mode', async () => {
  const result = await validateFixture((directory) => writeManifest(directory, { status: 'demo', isDemo: true }));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Validated safe demo manifest/);
});

test('rejects contradictory demo and live flags', async () => {
  const result = await validateFixture((directory) => writeManifest(directory, { status: 'live', isDemo: true }));
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /CourtMatch data validation failed/);
});

test('rejects a live catalogue without its required payloads', async () => {
  const result = await validateFixture(async (directory) => {
    await writeManifest(directory, { status: 'live', isDemo: false });
    await Promise.all(['players.json', 'teams.json', 'matchups.json', 'playtypes.json'].map((name) => rm(join(directory, name), { force: true })));
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /CourtMatch data validation failed/);
});

test('rejects a published catalogue with an incomplete official team ID map', async () => {
  const result = await validateFixture(async (directory) => {
    const path = join(directory, 'mappings', 'team-id-map.json');
    const map = JSON.parse(await readFile(path, 'utf8'));
    delete map['1610612745'];
    await writeFile(path, `${JSON.stringify(map)}\n`);
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /team ID map missing canonical NBA ID 1610612745/);
});

test('rejects a published catalogue with a player ID mapped to a different NBA player', async () => {
  const result = await validateFixture(async (directory) => {
    const path = join(directory, 'mappings', 'player-id-map.json');
    const map = JSON.parse(await readFile(path, 'utf8'));
    map['1641708'] = '201142';
    await writeFile(path, `${JSON.stringify(map)}\n`);
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /player ID map missing canonical NBA ID 1641708/);
});

test('rejects a manifest count that differs from the referenced JSON array', async () => {
  const result = await validateFixture((directory) => writeManifest(directory, { playerCount: 499 }));
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /player count mismatch/);
});

test('rejects stale reasons that contradict a non-stale status', async () => {
  const result = await validateFixture((directory) => writeManifest(directory, { staleReasons: [] }));
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /no freshness warnings must be live/);
});

test('rejects path traversal in manifest-controlled dataset filenames', async () => {
  const result = await validateFixture((directory) => writeManifest(directory, { players: '../players.json' }));
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /unsafe JSON filename/);
});

test('rejects source-age metadata that does not match its timestamp', async () => {
  const result = await validateFixture(async (directory) => {
    const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
    manifest.sourceAgeDays['球员打法快照'] = 0;
    await writeFile(join(directory, 'manifest.json'), `${JSON.stringify(manifest)}\n`);
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /source age does not match/);
});

test('rejects a dataset reference with no source timestamp', async () => {
  const result = await validateFixture(async (directory) => {
    const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
    delete manifest.matchupSourceUpdatedAt;
    await writeFile(join(directory, 'manifest.json'), `${JSON.stringify(manifest)}\n`);
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /manifest missing matchupSourceUpdatedAt/);
});

test('rejects duplicate play-type composite keys even when the manifest count is updated', async () => {
  const result = await validateFixture(async (directory) => {
    const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
    const path = join(directory, manifest.playtypes);
    const rows = JSON.parse(await readFile(path, 'utf8'));
    rows.push({ ...rows[0] });
    await writeFile(path, `${JSON.stringify(rows)}\n`);
    manifest.playtypeRecordCount = rows.length;
    await writeFile(join(directory, 'manifest.json'), `${JSON.stringify(manifest)}\n`);
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /duplicate player play type/);
});

test('rejects shooting makes greater than attempts', async () => {
  const result = await validateFixture(async (directory) => {
    const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
    const path = join(directory, manifest.daily);
    const rows = JSON.parse(await readFile(path, 'utf8'));
    rows[0].fieldGoalsMade = rows[0].fieldGoalsAttempted + 1;
    await writeFile(path, `${JSON.stringify(rows)}\n`);
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /impossible shooting totals/);
});

test('rejects true-shooting percentage outside the plausible bound', async () => {
  const result = await validateFixture(async (directory) => {
    const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
    const path = join(directory, manifest.playerStats);
    const rows = JSON.parse(await readFile(path, 'utf8'));
    rows[0].trueShootingPercentage = 2;
    await writeFile(path, `${JSON.stringify(rows)}\n`);
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /outside the mathematically possible range/);
});
