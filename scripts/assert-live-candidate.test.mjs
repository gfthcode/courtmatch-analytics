import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = resolve(fileURLToPath(new URL('./assert-live-candidate.mjs', import.meta.url)));
const validManifest = {
  version: 'fixture', status: 'live', isDemo: false, refreshMode: 'live', staleReasons: [],
  positionMappingRate: 100, positionUnknownCount: 0, playerStatsSeason: '2026-27',
  teamStatsSeason: '2026-27', sourceAgeDays: { matchup: 1 }, playerStatsRecordCount: 30,
  teamStatsRecordCount: 30, seasonDataSources: { '2026-27': { updatedAt: new Date().toISOString(), playerRows: 30, teamRows: 30 } },
};
async function run(patch = {}) {
  const root = await mkdtemp(join(tmpdir(), 'courtmatch-live-'));
  try {
    await writeFile(join(root, 'manifest.json'), JSON.stringify({ ...validManifest, ...patch }));
    return spawnSync(process.execPath, [script, root], { encoding: 'utf8' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
test('allows an explicitly certified complete Live candidate', async () => {
  const result = await run();
  assert.equal(result.status, 0, result.stderr);
});
test('rejects a candidate carrying stale reasons even when status says live', async () => {
  const result = await run({ staleReasons: ['source is old'] });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /staleReasons must be an empty array/);
});
test('rejects verified cache or incomplete positions as Live', async () => {
  const result = await run({ refreshMode: 'verified-cache', positionMappingRate: 95 });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /status, isDemo, and refreshMode/);
});
