import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, copyFile, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./validate-game-details.mjs', import.meta.url));
const data = fileURLToPath(new URL('../data/', import.meta.url));
const schedule = 'nba-schedule-2026-27.json';
const results = 'game-details-2026-27.json';
const run = dir => execFileSync(process.execPath,[script,dir],{encoding:'utf8',stdio:'pipe'});

test('the published regular season, dates, game IDs and box scores reconcile', () => {
  assert.match(run(data),/Validated [0-9]+ final scores/);
});

for (const [example, file, change, message] of [
  ['missing calendar entry', schedule, s => s.games.pop(), /incomplete season/],
  ['invalid Beijing time', schedule, s => s.games[0].timeBeijing='25:30', /inconsistent tipoff/],
  ['invalid opponent', schedule, s => s.games[0].home=s.games[0].away, /bad schedule identity/],
  ['untraceable Cup addition', schedule, s => delete s.games.find(g => g.id===1201).espnEventId, /revision reference/],
  ['wrong game ID', results, d => d.games['1'].gameId='0022600003', /incorrect NBA game ID/],
  ['inconsistent team score', results, d => d.games['1'].awayScore+=100, /team score mismatch/],
  ['inconsistent player points', results, d => d.games['1'].players[0].points++, /player scoring mismatch/],
  ['another game’s report', results, d => d.games['396'].sourceUrl=d.games['397'].sourceUrl, /mismatched official report URL/],
  ['lost report fingerprint', results, d => delete d.games['396'].sourceSHA256, /report hash/],
  ['missing official plus/minus', results, d => d.games['396'].players[0].plusMinus=null, /invalid plus\/minus/],
  ['unbalanced plus/minus', results, d => d.games['206'].players[0].plusMinus--, /team plus\/minus mismatch/],
  ['invalid game clock', results, d => d.games['396'].players[0].minutes='12:61', /invalid report minutes/],
  ['inconsistent overtime minutes', results, d => d.games['396'].players[0].minutes='0:00', /team minutes mismatch/],
  ['fractional made shots', results, d => d.games['1'].players[0].fgm=1.5, /invalid fgm/],
]) test('rejects '+example, async t => {
  const dir = await mkdtemp(join(tmpdir(),'courtmatch-results-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  for (const path of [schedule,results,'teams.json']) await copyFile(join(data,path),join(dir,path));
  const target = join(dir,file);
  const value = JSON.parse(await readFile(target,'utf8'));
  change(value);
  await writeFile(target,JSON.stringify(value));
  assert.throws(() => run(dir), error => message.test(String(error.stderr)));
});
