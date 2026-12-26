import assert from 'node:assert/strict';
import test from 'node:test';
import {approvedChanges} from './data-release-paths.mjs';

const game = {scheduleId:118, gameId:'0022600118', status:'final', timelineHash:'c'.repeat(64)};
const allowed = ['data/manifest.json','data/events/118.json','data/game-details-2026-27.json'];
test('release selects only specific NBA records bound to known finals',()=>{
  assert.deepEqual(approvedChanges(allowed,{118:game}),[...allowed].sort());
  assert.deepEqual(approvedChanges([],{118:game}),[]);
  assert.throws(()=>approvedChanges(allowed.slice(1),{118:game}));
  assert.throws(()=>approvedChanges(allowed,{118:{...game,status:'scheduled'}}));
  assert.throws(()=>approvedChanges(allowed,{118:{...game,timelineHash:null}}));
  assert.throws(()=>approvedChanges(allowed,{'../118':game}));
});
test('archives, staging exports, unrelated features, news and data-shaped extras fail closed',()=>{
  for(const path of ['data/events/99.json','data/events/0118.json','data/events/118.json','data/events/*',
    'data/tracking-2026-regular.json.gz','data/news.json','data/.env','data/reports/extra.json',
    'data/reports/../manifest.json','data/processed/nba-player-stats.json','assets/chart.js','data/salaries.json']){
    assert.throws(()=>approvedChanges([...allowed,path],{118:game}));
  }
});
