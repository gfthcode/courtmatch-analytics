import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {checkStyleSources,checkPossessions,checkTeamSample,checkWire,checkPayroll,checkEvents,checkSources,checkLeaders,validateSeason} from './validate-season-preview.mjs';
const root=resolve(import.meta.dirname,'../data');
const json=async name=>JSON.parse(await readFile(resolve(root,name+'.json'),'utf8'));
const manifest=await json('manifest');
const {games}=await json('game-details-2026-27');
const box=Object.values(games).find(b=>b.hasPlays&&b.hasShots&&b.hasRotations);
const g=(await json('nba-schedule-2026-27')).games.find(g=>g.id===box.scheduleId);
const clubs=[g.away,g.home],sample=await json('events/'+g.id);
test('every active ID is backed by a verified appearance and every referenced payload matches',async()=>{
 const ids=await validateSeason(root,manifest);
 assert.equal(ids.size,manifest.playerStatsRecordCount);
});
test('rejects missing and mixed versions before processing player stats',async()=>{
 for(const digest of ['0'.repeat(64),undefined]){
   const m=structuredClone(manifest);
   m.seasonPreview.files['player-stats']=digest;
   await assert.rejects(validateSeason(root,m),/digest|mixed snapshot/);
 }
});
test('a verified shot chart does not require a fabricated scoring timeline',()=>{
 checkEvents({...sample,plays:[]},{...box,hasPlays:false},clubs);
});
for(const [reason,mutate] of [
 ['borrowed event file',e=>e.gameId='wrong'],
 ['reversed clock',e=>e.plays[1][1]='12:00'],
 ['unknown scorer',e=>e.plays[0][4]='unknown'],
 ['incorrect period tally',e=>e.plays.pop()],
 ['unmatched shot attempt',e=>e.shots.pop()],
 ['invalid court coordinate',e=>e.shots[0][3]=-30],
 ['six-player rotation',e=>e.rotations[0].ids.push('other')],
 ['inconsistent minutes',e=>e.rotations[0].sec+=60],
 ['inconsistent margin',e=>e.rotations[0].margin+=1]
]){
 test('rejects '+reason,()=>{const ev=structuredClone(sample);mutate(ev);assert.throws(()=>checkEvents(ev,box,clubs))});
}

test('all catalogue inputs are tied to a digest and a fixed filename', async()=>{
 const m=structuredClone(manifest);
 m.daily='old-daily.json';
 await assert.rejects(validateSeason(root,m), /unexpected filename daily/);
 for(const key of ['teams','daily','matchups','playtypes','team-playtypes','season-units']){
   const changed=structuredClone(manifest);
   delete changed.seasonPreview.files[key];
   await assert.rejects(validateSeason(root,changed), /unexpected file inventory/);
 }
});
test('rejects stale inventory, redirected sources and check time regressions',()=>{
 const key='lineups_2027.parquet';
 for(const mutate of [
   cat=>delete cat.sources[key],
   cat=>cat.sources[key].updatedAt='2099-01-01T12:15Z',
   cat=>cat.sources[key].url='https://example.org/'+key,
   cat=>cat.sources[key].sha256='unknown',
   cat=>cat.checkedAt='2026-02-31T12:00:00Z',
   cat=>cat.checkedAt='2025-12-01T00:00:00Z'
 ]){
   const cat=structuredClone(manifest.seasonPreview);
   mutate(cat);
   assert.throws(()=>checkSources(cat));
 }
});
test('a leaderboard must not be mixed with the season rotation pool',()=>{
 const ids=['1','2','3','4','5'];
 const leader={ids,team:'DAL',off:101,defense:102,minutes:81,poss:151,gp:4,net:-1};
 const clubs={leaders:[leader],lineups:[],invalid:{DAL:'invalid_five'},names:Object.fromEntries(ids.map(id=>[id,'name']))};
 const roster=new Map(ids.map(id=>[id,['DAL']]));
 checkLeaders(clubs,roster);
 for(const mutate of [
   c=>c.lineups.push({team:'DAL'}),
   c=>c.leaders.push({...leader,ids:ids.slice().reverse()}),
   c=>c.leaders[0].ids.push('6'),
   c=>c.leaders[0].ids[0]='200',
   c=>c.leaders[0].poss=0,
   c=>c.leaders[0].net=5
 ]){
   const changed=structuredClone(clubs);mutate(changed);
   assert.throws(()=>checkLeaders(changed,roster));
 }
});

const teamIds=new Map((await json('teams')).map(t=>[t.abbreviation,t.id]));
const calendar=await json('nba-schedule-2026-27');
test('a game ahead of possession coverage cannot inflate player per-100 totals',async()=>{
 const curry=(await json('player-stats')).find(p=>p.playerId==='201939'&&p.season==='2026-27');
 const covered=calendar.games.filter(g=>g.dateET<=manifest.seasonPreview.advancedThrough)
   .flatMap(g=>games[g.id].players.filter(p=>p.playerId===curry.playerId));
 checkPossessions(curry,covered);
 assert(curry.ratedGames<curry.gamesPlayed);
 const mismatched={...curry,ratedTotals:[curry.pointsTotal,...curry.ratedTotals.slice(1)]};
 assert.throws(()=>checkPossessions(mismatched,covered),/numerator/);
 assert.throws(()=>checkPossessions({...curry,ratedGames:curry.gamesPlayed},covered));
 assert.throws(()=>checkPossessions({...curry,possessions:0},covered));
 assert.throws(()=>checkPossessions({...curry,possessions:undefined},covered));
});
test('official team attempts are separate from player attempts',async()=>{
 const event=await json('events/14'), teams=['DEN','GSW'];
 checkEvents(event,games['14'],teams);
 for(const mutate of [e=>e.teamShots.push(e.teamShots[0]),e=>e.teamShots[0].playerId='201939',
   e=>e.teamShots[0].team='TOR',e=>e.teamShots[0].seconds=10,e=>e.playSource='ESPN']){
   const candidate=structuredClone(event);
   mutate(candidate);assert.throws(()=>checkEvents(candidate,games['14'],teams));
 }
});
test('rated units exclude incomplete games and reconcile every five with official dates and both sets of possessions',async()=>{
 const {samples}=await json('season-units');
 const ab=Object.keys(samples).find(ab=>samples[ab].excluded.length);
 const s=samples[ab], verified=new Map();
 const played=calendar.games.filter(g=>games[g.id]&&[g.home,g.away].includes(ab));
 for(const g of played){
   const e=await json('events/'+g.id);
   if(e.lineupSource==='PBPStats')verified.set(g.id,e.rotations);
 }
 checkTeamSample(s,ab,played,verified);
 for(const mutate of [
   a=>a.included.push(a.excluded[0].id),a=>a.excluded.pop(),
   a=>a.units[0].op++,a=>a.units[0].dp++,a=>a.units[0].sec+=.1,
   a=>a.units[0].pts+=2,a=>a.units[0].opp++,a=>a.units[0].ids.pop(),
   a=>a.units[1]=a.units[0],
 ]){
   const changed=structuredClone(s);mutate(changed);
   assert.throws(()=>checkTeamSample(changed,ab,played,verified));
 }
});
const salaries=await json('season-contracts');
const wire=await json('season-wire');
test('payroll reconciliation checks both teams and contract holders',()=>{
 checkPayroll(salaries,teamIds);
 const shared=salaries.contracts.find(p=>p.shared);
 assert.ok(shared);
 assert.equal(salaries.contracts.filter(p=>p.id===shared.id).length,2);
 for(const mutate of [
  p=>p.contracts.pop(),
  p=>p.contracts.push(p.contracts[0]),
  p=>p.contracts.find(x=>x.shared).shared=false,
  p=>p.contracts.find(x=>x.inactive).inactive=false,
  p=>p.playerTotals[shared.id][0]++,
  p=>p.guarantees.DAL--,
  p=>p.exceptions.DAL=p.totals.DAL,
  p=>delete p.sourceHashes['br-DAL.html'],
  p=>p.contracts[0].options[0]='auto'
 ]){
   const edited=structuredClone(salaries);mutate(edited);
   assert.throws(()=>checkPayroll(edited,teamIds));
 }
});
test('only calendar teams, authentic report links, dated forecasts and explicit pending teams',()=>{
 const check=w=>checkWire(w,teamIds,calendar,manifest.seasonPreview.checkedAt);
 check(wire);
 for(const mutate of [
  w=>w.officialUrl=w.officialUrl.replace('ak-static.cms.nba.com','example.com'),
  w=>w.officialAt='2025-03-05T14:15:00Z',
  w=>w.pending.pop(),
  w=>w.pending=[],
  w=>w.previous.pending.pop(),
  w=>w.previous.reportHash=w.reportHash,
  w=>w.official[0].reason='other',
  w=>w.previous.official[0].reason=undefined,
  w=>w.pending.push(w.official[0]),
  w=>w.official[0].date='2027-09-01',
  w=>w.official[0].status='OUT',
  w=>w.official.push(w.official[0]),
  w=>w.injuries[0].date='2099-01-01T00:00:00Z',
  w=>w.injuries[0].fantasy='Unknown',
  w=>w.injuries[0].estimate='2026-02-30',
  w=>w.moves[0].date='2099-01-25',
  w=>w.bio[0].id=w.bio[0].name
 ]){
   const edited=structuredClone(wire);mutate(edited);assert.throws(()=>check(edited));
 }
});
test('an on/off file reconciles team scoring, defensive possessions, players and time',async()=>{
 const ev=await json('events/90');
 const game=calendar.games.find(x=>x.id===90);
 const run=data=>checkEvents(data,games['90'],[game.away,game.home]);
 assert.equal(ev.lineupSource,'PBPStats');
 run(ev);
 for(const mutate of [
  e=>delete e.dayHash,
  e=>e.rotations[0].pts++,
  e=>e.rotations[0].dp++,
  e=>e.rotations[0].sec+=3,
  e=>e.rotations[0].ids[0]='unknown',
  e=>e.lineupSource='NBA'
 ]){
  const edited=structuredClone(ev);mutate(edited);assert.throws(()=>run(edited));
 }
});

test('official book rotations require the correct final and same PDF edition',async()=>{
 const game=calendar.games.find(g=>g.id===9);
 const e=await json('events/9');
 const run=b=>checkEvents(e,b,[game.away,game.home]);
 assert.equal(e.lineupSource,'NBA report');
 run(games['9']);
 for(const change of [{sourceSHA256:null},{boxFile:'unrelated.parquet'},{source:'other'},{playReportSHA256:'a'.repeat(64)}]){
  assert.throws(()=>run({...games['9'],...change}));
 }
});
test('incomplete shooter coordinates are never used as the game shot chart',async()=>{
 const e=await json('events/118');
 const game=calendar.games.find(g=>g.id===118);
 const run=data=>checkEvents(data,games['118'],[game.away,game.home]);
 run(e);
 assert.equal(e.shotSource,'NBA.com');
 assert.equal(e.shots.length,191);
 assert.equal(e.teamShots.length,2);
 assert.equal(e.shots.filter(s=>s[2]==='1642907').length,13);
 for(const overrides of [{shotUrl:'https://www.nba.com/game/other'},{shotSHA256:'bad'},{shotSource:'NBA'},{teamShots:undefined},{teamAttemptCount:1}]){
   assert.throws(()=>run({...e,...overrides}));
 }
 assert.throws(()=>run({...e,shots:[[1,0,'1643409',25,2,0,2]]}));
});

test('team and player play types retain the dates of their own sources',async()=>{
 const styles=await json('season-styles');
 const cat=manifest.seasonPreview;
 checkStyleSources(styles,cat);
 assert.throws(()=>checkStyleSources({...styles,teamUpdated:'2020-09-01T00:00:00Z'},cat),/team play type source/);
 const rows=styles.rows.filter(r=>r.playType!=='Cut');
 assert.throws(()=>checkStyleSources({...styles,rows},cat),/incomplete play type/);
 styles.rows[0].updatedAt=styles.teamUpdated;
 assert.throws(()=>checkStyleSources(styles,cat),/player play type source/);
});
