import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { validatePeriod, validateMatchupSeasons, validatePortraits } from './validate-matchup-seasons.mjs';

const fields = ['offense','defense','games','possTenths','points','assists','turnovers','blocks',
  'fgm','fga','fg3m','fg3a','ftm','fta','timeTenths','teamPoints','shootingFouls'];
const ref = { season:'2026-27',type:'regular',sourceUpdatedAt:'2026-12-18T00:00:00Z',playerCount:2,recordCount:1,excludedZeroPossessions:0,splitPairCount:0,splitRowCount:0,byOffenseTeamRecordCount:1 };
const teams = new Set(['11','12']);
const row = [1,2,3,1007,14,2,0,1,3,10,3,9,5,8,900,90,3];
const doc = {version:1, fields, ...ref, rows:[row], zeroPossessionEvents:[], offenseTeamSplits:[], players:[[1,'A',[[11,4]]],[2,'B',[[12,9]]]]};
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

test('separates raw zero-possession scoring events from the matching sample', () => {
  const extra = [2,1,1,0,3,0,0,0,1,1,1,1,0,0,20,3,0];
  const withEvents = {...doc,zeroPossessionEvents:[extra]};
  const refWithEvents = {...ref,excludedZeroPossessions:1,byOffenseTeamRecordCount:2};
  validatePeriod(withEvents,refWithEvents,teams);
  assert.throws(()=>validatePeriod(withEvents,ref,teams),/zero-possession/);
  for (const [index,val] of [[1,3],[3,1],[4,4],[10,2],[14,0]]) {
    const changed = structuredClone(withEvents);
    changed.zeroPossessionEvents[0][index] = val;
    assert.throws(()=>validatePeriod(changed,refWithEvents,teams));
  }
  assert.throws(()=>validatePeriod({...doc,zeroPossessionEvents:[[1,2,...extra.slice(2)]]},refWithEvents,teams),/Repeated/);
});

test('team stints reconcile every statistic and never count a matchup twice', () => {
  const data={...doc,players:[[1,'A',[[11,4],[13,2]]],doc.players[1]],offenseTeamSplits:[
    [1,2,11,2,1007,14,2,0,1,3,10,3,9,5,8,890,90,3],
    [1,2,13,1,0,0,0,0,0,0,0,0,0,0,0,10,0,0],
  ]};
  const counts={...ref,splitPairCount:1,splitRowCount:2,byOffenseTeamRecordCount:2};
  const ids=new Set([...teams,'13']);
  validatePeriod(data,counts,ids);
  for (let i=0;i<18;i++) {
    const changed=structuredClone(data);
    changed.offenseTeamSplits[0][i]++;
    assert.throws(()=>validatePeriod(changed,counts,ids));
  }
  for (const k of ['splitPairCount','splitRowCount','byOffenseTeamRecordCount']) {
    assert.throws(()=>validatePeriod(data,{...counts,[k]:0},ids));
  }
  const duplicate=structuredClone(data);
  duplicate.offenseTeamSplits[1][2]=11;
  assert.throws(()=>validatePeriod(duplicate,counts,ids), /Duplicate team split/);
  assert.throws(()=>validatePeriod({...data,offenseTeamSplits:undefined},counts,ids));
});

const path=fileURLToPath(new URL('../data/',import.meta.url));
const manifest=JSON.parse(await readFile(path+'manifest.json','utf8'));
test('photo IDs require an existing NBA identity, a one-to-one map and traceable sources', () => {
  const sample = {...manifest,matchupPortraitIds:[[1,10],[2,20]],matchupPortraitRecordCount:2};
  const ids = new Set([1,2]);
  validatePortraits(sample,ids);
  for (const patch of [
    {matchupPortraitIds:[[1,10],[1,20]]},{matchupPortraitIds:[[1,10],[2,10]]},
    {matchupPortraitIds:[[1,10],[3,20]]},{matchupPortraitIds:[[1,10],[2,-1]]},
    {matchupPortraitRecordCount:0},{matchupPortraitSources:[]},
    {matchupPortraitSources:sample.matchupPortraitSources.map(r=>({...r,updatedAt:'2999-01-01T00:00:00Z'}))},
  ]) assert.throws(()=>validatePortraits({...sample,...patch},ids));
});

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
