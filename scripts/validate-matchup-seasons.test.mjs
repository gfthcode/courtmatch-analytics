import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { validatePeriod, validateMatchupSeasons } from './validate-matchup-seasons.mjs';

const fields = ['offense','defense','games','possTenths','points','assists','turnovers','blocks',
  'fgm','fga','fg3m','fg3a','ftm','fta','timeTenths','teamPoints','shootingFouls'];
const ref = { season:'2026-27',type:'regular',sourceUpdatedAt:'2026-12-18T00:00:00Z',playerCount:2,recordCount:1 };
const teams = new Set(['11','12']);
const row = [1,2,3,1007,14,2,0,1,3,10,3,9,5,8,900,90,3];
const doc = {version:1, fields, ...ref, rows:[row], players:[[1,'A',[[11,4]]],[2,'B',[[12,9]]]]};
test('validates NBA tracking pairs including fractional possessions', () => validatePeriod(doc,ref,teams));
for (const [name,mutate] of [
  ['wrong schema', x=>x.fields.reverse()],
  ['unknown team', x=>x.players[0][2][0][0]=999],
  ['duplicate membership', x=>x.players[1][2].push([12,2])],
  ['missing roster', x=>x.players[0][2]=[]],
  ['duplicate player', x=>x.players[1][0]=1],
  ['self matchup', x=>x.rows[0][1]=1],
  ['unmapped opponent', x=>x.rows[0][1]=5],
  ['zero sample', x=>x.rows[0][3]=0],
  ['impossible points', x=>x.rows[0][4]=13],
  ['impossible makes', x=>x.rows[0][9]=2],
  ['out of range 3PA', x=>x.rows[0][11]=11],
  ['wrong count', x=>x.rows.pop()],
  ['wrong season', x=>x.season='2024-25'],
  ['negative minutes', x=>x.rows[0][14]=-1],
  ['fractional assists', x=>x.rows[0][5]=2.5],
]) test('rejects '+name, () => {
  const changed=structuredClone(doc);
  mutate(changed);
  assert.throws(()=>validatePeriod(changed,ref,teams));
});
test('rejects duplicate directional pairs even if counts match', () =>
  assert.throws(()=>validatePeriod({...doc,rows:[row,row]},{...ref,recordCount:2},teams),/Duplicate/));

const path=fileURLToPath(new URL('../data/',import.meta.url));
const manifest=JSON.parse(await readFile(path+'manifest.json','utf8'));
for (const [name,mutate,pattern] of [
  ['missing period', m=>m.matchupSeasons.pop(), /Missing matchup/],
  ['parent traversal', m=>m.matchupSeasons[0].file='../tracking-2027-regular.json.gz', /unsafe/],
  ['wrong digest', m=>m.matchupSeasons[0].sha256='0'.repeat(64), /digest mismatch/],
  ['future source', m=>m.matchupSeasons[0].sourceUpdatedAt='2999-10-12T00:00:00Z', /timestamp/],
  ['future roster', m=>m.matchupSeasons[0].rosterUpdatedAt='2999-10-12T00:00:00Z', /timestamp/],
  ['unaccounted rows', m=>m.matchupSeasons[0].sourceRecordCount++, /count mismatch/],
]) test('manifest rejects '+name,async () => {
  const changed=structuredClone(manifest);
  mutate(changed);
  await assert.rejects(validateMatchupSeasons(path,changed,teams),pattern);
});
