import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const dataDir = resolve(process.argv[2] ?? 'data');
const read = async (name) => JSON.parse(await readFile(resolve(dataDir, name), 'utf8'));
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const schedule = await read('nba-schedule-2026-27.json');
const payload = await read('game-details-2026-27.json');
assert(payload.season === '2026-27', 'game details season must be 2026-27');
assert(['NBA Stats API LeagueGameLog', 'NBA Stats API and PBPStats game logs'].includes(payload.source), 'unexpected score source');
assert(Number.isFinite(Date.parse(payload.updatedAt)), 'game details update timestamp is invalid');
assert(payload.games && typeof payload.games === 'object' && !Array.isArray(payload.games), 'games must be keyed by schedule ID');
assert(schedule.season === payload.season && schedule.competition === 'NBA regular season', 'wrong calendar');
assert(schedule.scheduledGames === 1230 && schedule.games.length === 1230 && schedule.cupGamesPending === 0, 'incomplete season');
const scheduled = new Map(schedule.games.map((game) => [String(game.id), game]));
const nbaTeams = new Set((await read('teams.json')).map(t => t.abbreviation));
assert(scheduled.size === 1230 && nbaTeams.size === 30, 'duplicate schedule IDs or missing team directory');
const appearances = new Map();
const busy = new Set();
const revised = new Set();
const localTime = (zone) => new Intl.DateTimeFormat('en-CA', {
  timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23',
});
const east = localTime('America/New_York');
const beijing = localTime('Asia/Shanghai');
function timestamp(zone, when) {
  const p = Object.fromEntries(zone.formatToParts(when).map(part => [part.type,part.value]));
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
}
let previous = 0;
for (const g of schedule.games) {
  const when = Date.parse(g.startET);
  assert(Number.isInteger(g.id) && g.id >= 1 && g.id <= 1230 && g.away !== g.home, 'bad schedule identity');
  assert(g.venueType === 'neutral' || g.venueType === 'home', 'invalid venue');
  assert(Number.isFinite(when) && when >= previous && timestamp(east,when) === g.startET.slice(0,16)
    && g.dateET === g.startET.slice(0,10) && timestamp(beijing,when) === g.dateBeijing+'T'+g.timeBeijing, 'inconsistent tipoff '+g.id);
  previous = when;
  if (g.id > 1200 || g.id === 336 || g.id === 339) {
    assert(/^\d+$/.test(g.espnEventId) && !revised.has(g.espnEventId), 'missing or duplicate revision reference');
    revised.add(g.espnEventId);
  }
  for (const team of [g.home,g.away]) {
    const key = team+'-'+g.dateET;
    assert(nbaTeams.has(team) && !busy.has(key), 'unknown or double-booked team '+key);
    busy.add(key);
    appearances.set(team,(appearances.get(team) ?? 0)+1);
  }
}
assert(appearances.size===30 && [...appearances.values()].every(n => n===82), 'expected 82 games per team');
const gameIds = new Set();
for (const [scheduleId, game] of Object.entries(payload.games)) {
  const official = scheduled.get(scheduleId);
  assert(official, `score references unknown schedule game ${scheduleId}`);
  assert(game.scheduleId === official.id, `schedule ID mismatch ${scheduleId}`);
  assert(game.status === 'final', `game ${scheduleId} is not final`);
  assert(!game.source || ['NBA Stats API LeagueGameLog', 'PBPStats get-game-stats API'].includes(game.source), `unexpected game source for ${scheduleId}`);
  assert(game.gameId === '00226'+scheduleId.padStart(5,'0'), `incorrect NBA game ID for ${scheduleId}`);
  assert(!gameIds.has(game.gameId), `duplicate NBA game ID ${game.gameId}`);
  gameIds.add(game.gameId);
  for (const score of ['awayScore', 'homeScore']) assert(Number.isInteger(game[score]) && game[score] >= 0, `game ${scheduleId} has invalid score`);
  assert(game.awayScore !== game.homeScore, `game ${scheduleId} has tied final score`);
  assert(Array.isArray(game.players) && game.players.length > 0, `game ${scheduleId} has no player box score`);
  const players = new Set();
  const totals = new Map([[official.home,0],[official.away,0]]);
  for (const player of game.players) {
    assert(typeof player.playerId === 'string' && /^[1-9]\d*$/.test(player.playerId), `game ${scheduleId} has player without ID`);
    assert(typeof player.name === 'string' && player.name, `game ${scheduleId} has player without name`);
    assert([official.away, official.home].includes(player.team), `unknown team ${player.team} in game ${scheduleId}`);
    assert(!players.has(player.playerId), `duplicate player ${player.playerId} in game ${scheduleId}`);
    players.add(player.playerId);
    for (const stat of ['points', 'rebounds', 'assists', 'steals', 'blocks', 'turnovers', 'fgm', 'fga', 'fg3m', 'fg3a', 'ftm', 'fta']) {
      assert(Number.isSafeInteger(player[stat]) && player[stat] >= 0, `invalid ${stat} for ${player.name}`);
    }
    assert(player.plusMinus == null || Number.isFinite(player.plusMinus), `invalid plus/minus for ${player.name}`);
    assert(player.fgm <= player.fga && player.fg3m <= player.fg3a && player.ftm <= player.fta &&
      player.fg3m <= player.fgm && player.fg3a <= player.fga && player.fgm - player.fg3m <= player.fga - player.fg3a, `impossible shooting line for ${player.name}`);
    assert(player.points === 2 * player.fgm + player.fg3m + player.ftm, 'player scoring mismatch '+player.playerId);
    totals.set(player.team, totals.get(player.team)+player.points);
  }
  assert(totals.get(official.home) === game.homeScore && totals.get(official.away) === game.awayScore, 'team score mismatch '+scheduleId);
  assert(Number.isFinite(Date.parse(game.updatedAt)), `game ${scheduleId} update timestamp is invalid`);
}
assert(payload.gamesUpdated >= 410 && payload.gamesUpdated === Object.keys(payload.games).length, 'gamesUpdated count mismatch');
console.log(`Validated ${payload.gamesUpdated} final scores and player box scores.`);
