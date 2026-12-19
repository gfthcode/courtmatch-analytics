import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeDuel } from './duels.mjs';

const a = { season:'2025-26', seasonType:'regular', offensivePlayerId:'1', defensivePlayerId:'2', points:4, matchupPossessions:10.5, fieldGoalsMade:2, fieldGoalAttempts:7 };
const b = { ...a, offensivePlayerId:'2', defensivePlayerId:'1', points:0, fieldGoalsMade:0 };

test('duels weight by sample and isolate season, period and direction', () => {
  const rows = [a, b, { ...a, season:'2023-24' }, { ...a, seasonType:'playoffs' }, { ...a, points:2, fieldGoalsMade:1, fieldGoalAttempts:3, matchupPossessions:19.5 }];
  assert.deepEqual(summarizeDuel(rows,'1','2'), { points:6, possessions:30, made:3, attempts:10, rate:20, fg:30 });
  assert.equal(summarizeDuel(rows,'2','1').rate, 0);
});
test('a missing or invalid sample never becomes a published zero', () => {
  assert.throws(() => summarizeDuel([b], '1', '2'), /Missing/);
  for (const change of [{ points: NaN }, { matchupPossessions:0 }, { fieldGoalsMade:8 }, { fieldGoalAttempts:0 }]) {
    assert.throws(() => summarizeDuel([{ ...a, ...change }], '1', '2'), /Invalid/);
  }
});
