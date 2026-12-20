import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const layout = ['offense','defense','games','possTenths','points','assists','turnovers','blocks',
  'fgm','fga','fg3m','fg3a','ftm','fta','timeTenths','teamPoints','shootingFouls'];
const periods = new Map();
for (const year of [2027, 2026, 2025, 2024]) {
  for (const kind of year === 2027 ? ['regular'] : ['regular', 'playoffs']) {
    periods.set('tracking-' + year + '-' + kind + '.json.gz', [String(year - 1) + '-' + String(year).slice(2), kind]);
  }
}
const validStamp = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value)
  && Date.parse(value) <= Date.now() && new Date(value).toISOString().replace('.000Z', 'Z') === value;
const positive = value => Number.isSafeInteger(value) && value > 0;
const count = value => Number.isSafeInteger(value) && value >= 0;

function validateTeamSplits(doc, ref) {
  const data = doc.offenseTeamSplits;
  assert.ok(Array.isArray(data) && count(ref.splitPairCount) && count(ref.splitRowCount)
    && data.length === ref.splitRowCount, 'Invalid team split counts');
  const memberships = new Map(doc.players.map(([pid,,teams])=>[pid,new Map(teams)]));
  const groups = new Map();
  for (const row of data) {
    assert.ok(Array.isArray(row) && row.length === layout.length + 1 && row.every(count), 'Invalid team split');
    const [off, def, team, gp, , pts, , , , fgm, fga, m3, a3, ftm, fta, time, teamPts] = row;
    assert.ok(gp && time && (memberships.get(off)?.get(team) ?? 0) >= gp, 'Unknown team stint or invalid games');
    assert.ok(fgm <= fga && m3 <= a3 && m3 <= fgm && a3 <= fga && fgm - m3 <= fga - a3 && ftm <= fta
      && pts === 2*fgm + m3 + ftm && pts <= teamPts, 'Invalid scoring in team split');
    const key = off + '/' + def;
    if (!groups.has(key)) groups.set(key, new Map());
    const group = groups.get(key);
    assert.ok(!group.has(team), 'Duplicate team split');
    group.set(team, row);
  }
  assert.equal(groups.size, ref.splitPairCount, 'Split pair count mismatch');
  assert.equal(ref.byOffenseTeamRecordCount, doc.rows.length + doc.zeroPossessionEvents.length + data.length - groups.size,
    'Expanded record count mismatch');
  for (const row of doc.rows) {
    const key = row[0] + '/' + row[1];
    const group = groups.get(key);
    if (!group) continue;
    assert.ok(group.size >= 2, 'A split must contain multiple teams');
    for (let i = 2; i < layout.length; ++i) {
      let sum = 0;
      for (const part of group.values()) sum += part[i+1];
      assert.equal(sum, row[i], 'Team splits disagree with ' + layout[i] + ' for ' + key);
    }
    groups.delete(key);
  }
  assert.equal(groups.size, 0, 'Split without a corresponding positive season sample');
}

export function validatePeriod(doc, ref, teamIds) {
  assert.equal(doc.version, 1);
  assert.deepEqual(doc.fields, layout, 'Unexpected matchup metric order');
  assert.equal(doc.season, ref.season);
  assert.equal(doc.type, ref.type);
  assert.equal(doc.sourceUpdatedAt, ref.sourceUpdatedAt);
  assert.ok(Array.isArray(doc.players) && doc.players.length === ref.playerCount, 'Tracking player count mismatch');
  assert.ok(Array.isArray(doc.rows) && doc.rows.length === ref.recordCount, 'Tracking record count mismatch');
  const players = new Set();
  for (const player of doc.players) {
    assert.ok(Array.isArray(player) && player.length === 3, 'Invalid player entry');
    const [id, name, teams] = player;
    assert.ok(positive(id) && !players.has(id) && typeof name === 'string' && name.trim(), 'Invalid or duplicate NBA player');
    players.add(id);
    assert.ok(Array.isArray(teams) && teams.length > 0, 'Missing team membership');
    const seen = new Set();
    for (const membership of teams) {
      assert.ok(Array.isArray(membership) && membership.length === 2, 'Invalid membership tuple');
      const [team, games] = membership;
      assert.ok(positive(team) && teamIds.has(String(team)) && !seen.has(team) && positive(games), 'Unknown or repeated team');
      seen.add(team);
    }
  }
  const used = new Set(), pairs = new Set();
  assert.ok(Array.isArray(doc.zeroPossessionEvents) && doc.zeroPossessionEvents.length === ref.excludedZeroPossessions,
    'Missing zero-possession events or incorrect count');
  for (const [rows, audit] of [[doc.rows, false], [doc.zeroPossessionEvents, true]]) {
    let prevOff = 0, prevDef = 0;
    for (const row of rows) {
      assert.ok(Array.isArray(row) && row.length === layout.length && row.every(count), 'Invalid tracking metric');
      const [off, def, gp, poss, pts, , , , fgm, fga, m3, a3, ftm, fta, time, teamPoints] = row;
      assert.ok(players.has(off) && players.has(def) && off !== def, 'Invalid offense/defense ID pair');
      assert.ok(off > prevOff || (off === prevOff && def > prevDef), 'Duplicate or unsorted matchup');
      prevOff = off;
      prevDef = def;
      const pair = off + '/' + def;
      assert.ok(!pairs.has(pair), 'Repeated player pair across event groups');
      pairs.add(pair);
      if (!audit) {
        used.add(off);
        used.add(def);
      }
      assert.ok(gp && time && (audit ? poss === 0 : poss > 0), 'Incorrect tracked exposure');
      assert.ok(fgm <= fga && m3 <= a3 && m3 <= fgm && a3 <= fga && fgm - m3 <= fga - a3 && ftm <= fta, 'Impossible shot totals');
      assert.ok(pts === 2 * fgm + m3 + ftm && pts <= teamPoints, 'Invalid scoring identity');
    }
  }
  assert.equal(used.size, players.size, 'Unreferenced tracking player');
  validateTeamSplits(doc,ref);
  return players;
}

export function validatePortraits(manifest, playerIds) {
  const ids = manifest.matchupPortraitIds;
  assert.ok(Array.isArray(ids) && positive(ids.length) && ids.length === manifest.matchupPortraitRecordCount, 'Portrait ID count mismatch');
  const remote = new Set();
  let previous = 0;
  for (const row of ids) {
    assert.ok(Array.isArray(row) && row.length === 2 && row.every(positive), 'Invalid portrait ID');
    const [nba, espn] = row;
    assert.ok(nba > previous && playerIds.has(nba) && !remote.has(espn), 'Unknown or conflicting portrait identity');
    previous = nba;
    remote.add(espn);
  }
  const sources = manifest.matchupPortraitSources;
  assert.ok(Array.isArray(sources) && sources.length === 4, 'Missing portrait sources');
  sources.forEach((ref, i) => {
    assert.ok(ref.year === 2024+i && validStamp(ref.updatedAt), 'Invalid portrait source');
    assert.match(ref.digest, /^sha256:[a-f0-9]{64}$/);
  });
}

export async function validateMatchupSeasons(path, manifest, teamIds) {
  const directory = await realpath(path);
  const remaining = new Map(periods);
  assert.equal(manifest.league, 'NBA');
  assert.equal(manifest.matchupSeasonsSource, 'NBA Stats via SportsDataverse');
  assert.ok(Array.isArray(manifest.matchupSeasons) && manifest.matchupSeasons.length === periods.size, 'Missing matchup season');
  let countAll = 0;
  const identities = new Set();
  for (const ref of manifest.matchupSeasons) {
    assert.ok(remaining.has(ref.file), 'Unknown, duplicate or unsafe matchup filename');
    assert.deepEqual(remaining.get(ref.file), [ref.season, ref.type]);
    remaining.delete(ref.file);
    assert.ok(validStamp(ref.sourceUpdatedAt) && validStamp(ref.rosterUpdatedAt), 'Invalid tracking timestamps');
    for (const digest of [ref.sourceDigest, ref.rosterDigest]) assert.match(digest, /^sha256:[a-f0-9]{64}$/);
    assert.ok(positive(ref.playerCount) && positive(ref.recordCount) && count(ref.excludedZeroPossessions)
      && ref.recordCount + ref.excludedZeroPossessions === ref.sourceRecordCount, 'Tracking source count mismatch');
    const filename = await realpath(resolve(directory, ref.file));
    assert.equal(dirname(filename), directory, 'Tracking file escaped data directory');
    const bytes = gunzipSync(await readFile(filename), { maxOutputLength: 32 * 1024 * 1024 });
    assert.equal(createHash('sha256').update(bytes).digest('hex'), ref.sha256, 'Tracking digest mismatch');
    const players = validatePeriod(JSON.parse(bytes.toString('utf8')), ref, teamIds);
    for (const id of players) identities.add(id);
    countAll += ref.recordCount;
  }
  validatePortraits(manifest, identities);
  assert.equal(countAll, manifest.matchupSeasonsRecordCount, 'Total tracking count mismatch');
  console.log('Validated ' + countAll + ' directional NBA matchups in ' + periods.size + ' separate season files.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const directory = resolve(process.argv[2] ?? 'data');
  const read = async name => JSON.parse(await readFile(resolve(directory, name), 'utf8'));
  const teams = await read('teams.json');
  const ids = new Set(teams.map(team => team.id));
  assert.equal(ids.size, 30);
  await validateMatchupSeasons(directory, await read('manifest.json'), ids);
}
