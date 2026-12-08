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
const scheduled = new Map(schedule.games.map((game) => [String(game.id), game]));
const gameIds = new Set();
for (const [scheduleId, game] of Object.entries(payload.games)) {
  const official = scheduled.get(scheduleId);
  assert(official, `score references unknown schedule game ${scheduleId}`);
  assert(game.scheduleId === official.id, `schedule ID mismatch ${scheduleId}`);
  assert(game.status === 'final', `game ${scheduleId} is not final`);
  assert(!game.source || ['NBA Stats API LeagueGameLog', 'PBPStats get-game-stats API'].includes(game.source), `unexpected game source for ${scheduleId}`);
  assert(typeof game.gameId === 'string' && game.gameId, `game ${scheduleId} has no NBA game ID`);
  assert(!gameIds.has(game.gameId), `duplicate NBA game ID ${game.gameId}`);
  gameIds.add(game.gameId);
  for (const score of ['awayScore', 'homeScore']) assert(Number.isInteger(game[score]) && game[score] >= 0, `game ${scheduleId} has invalid score`);
  assert(game.awayScore !== game.homeScore, `game ${scheduleId} has tied final score`);
  assert(Array.isArray(game.players) && game.players.length > 0, `game ${scheduleId} has no player box score`);
  const players = new Set();
  for (const player of game.players) {
    assert(typeof player.playerId === 'string' && player.playerId, `game ${scheduleId} has player without ID`);
    assert(typeof player.name === 'string' && player.name, `game ${scheduleId} has player without name`);
    assert([official.away, official.home].includes(player.team), `unknown team ${player.team} in game ${scheduleId}`);
    assert(!players.has(player.playerId), `duplicate player ${player.playerId} in game ${scheduleId}`);
    players.add(player.playerId);
    for (const stat of ['points', 'rebounds', 'assists', 'steals', 'blocks', 'turnovers', 'fgm', 'fga', 'fg3m', 'fg3a', 'ftm', 'fta']) {
      assert(Number.isFinite(player[stat]) && player[stat] >= 0, `invalid ${stat} for ${player.name}`);
    }
    assert(player.plusMinus == null || Number.isFinite(player.plusMinus), `invalid plus/minus for ${player.name}`);
    assert(player.fgm <= player.fga && player.fg3m <= player.fg3a && player.ftm <= player.fta, `impossible shooting line for ${player.name}`);
  }
  assert(Number.isFinite(Date.parse(game.updatedAt)), `game ${scheduleId} update timestamp is invalid`);
}
assert(payload.gamesUpdated === Object.keys(payload.games).length, 'gamesUpdated count mismatch');
console.log(`Validated ${payload.gamesUpdated} final scores and player box scores.`);
