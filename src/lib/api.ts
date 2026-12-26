import type { Dataset, Filters, MatchupMetrics, MatchupRecord, Player, PlayerStats, PlayTypeRecord, Ranking, SampleQuality, TeamPlayTypeRecord, TeamStats } from './types';

export type DataFilters = Partial<Filters>;
const normalize = (value: string) => value.toLocaleLowerCase().normalize('NFKD').replace(/[\s·.'’-]/g, '');
export function getSampleQuality(possessions: number): SampleQuality { return possessions < 25 ? 'low' : possessions < 75 ? 'medium' : 'high'; }
export function num(value: number | null | undefined, decimals = 1): string { return value == null || !Number.isFinite(value) ? '—' : new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value); }
export function percentage(value: number | null | undefined, decimals = 1): string { return value == null || !Number.isFinite(value) ? '—' : `${num(value, decimals)}%`; }
export const fmt = num;
export const formatNumber = num;
export const formatPercentage = percentage;
export const getPlayers = (data: Dataset): Player[] => data.eligibleIds ? data.players.filter(p=>data.eligibleIds!.has(p.id)) : data.players;
export const getTeams = (data: Dataset) => data.teams;
export const getPlayerById = (data: Dataset, id: string): Player | undefined => data.players.find((player) => player.id === id);
export const getPlayerStats=(data:Dataset,playerId:string,filters:DataFilters={}):PlayerStats[]=>data.playerStats.filter(row=>row.playerId===playerId&&(!filters.season||row.season===filters.season)&&(!filters.type||row.seasonType===filters.type));
export const getPlayerPlayTypes=(data:Dataset,playerId:string,filters:DataFilters={}):PlayTypeRecord[]=>data.playtypes.filter(row=>row.playerId===playerId&&(!filters.season||row.season===filters.season)&&(!filters.type||row.seasonType===filters.type));
export const getTeamStats=(data:Dataset,teamId:string,filters:DataFilters={}):TeamStats[]=>data.teamStats.filter(row=>row.teamId===teamId&&(!filters.season||row.season===filters.season)&&(!filters.type||row.seasonType===filters.type));
export const getTeamPlayTypes=(data:Dataset,teamId:string,filters:DataFilters={}):TeamPlayTypeRecord[]=>data.teamPlaytypes.filter(row=>row.teamId===teamId&&(!filters.season||row.season===filters.season)&&(!filters.type||row.seasonType===filters.type));

export function searchPlayers(data: Dataset, query: string, team?: string): Player[] {
  const value = normalize(query);
  return getPlayers(data).filter((player) => (!team || player.teamId === team || player.teamIds?.includes(team)) && (!value || [player.id, player.name, player.chineseName, player.shortName, player.teamName, player.teamAbbreviation, data.teams.find((item) => item.id === player.teamId)?.chineseName ?? '', ...player.aliases].some((entry) => normalize(entry).includes(value))));
}

/** Efficiency is a scoring-event ratio; pointsPer100 uses the recorded possession count. */
type ScoringInputs = Pick<MatchupRecord, 'points' | 'matchupPossessions' | 'fieldGoalAttempts' | 'fieldGoalsMade'
  | 'threePointAttempts' | 'threePointMade' | 'freeThrowAttempts' | 'turnovers'>;
export function calculateMatchupMetrics(record: ScoringInputs, leagueAverage: number | null = null): MatchupMetrics {
  const denominator = record.fieldGoalAttempts + 0.44 * record.freeThrowAttempts + record.turnovers;
  const pointsPer100 = record.matchupPossessions > 0 ? record.points / record.matchupPossessions * 100 : null;
  return {
    efficiency: denominator > 0 ? record.points / denominator : null,
    pointsPer100,
    fieldGoalPercentage: record.fieldGoalAttempts > 0 ? record.fieldGoalsMade / record.fieldGoalAttempts * 100 : null,
    threePointPercentage: record.threePointAttempts > 0 ? record.threePointMade / record.threePointAttempts * 100 : null,
    turnoverRate: record.matchupPossessions > 0 ? record.turnovers / record.matchupPossessions * 100 : null,
    leagueAverage,
    differenceFromLeagueAverage: pointsPer100 !== null && leagueAverage !== null && leagueAverage > 0 ? (pointsPer100 / leagueAverage - 1) * 100 : null,
    sampleQuality: getSampleQuality(record.matchupPossessions),
  };
}

export function aggregateRecords(records: MatchupRecord[]): MatchupRecord | null {
  if (!records.length) return null;
  const sum = (field: 'matchupPossessions' | 'points' | 'fieldGoalAttempts' | 'fieldGoalsMade' | 'threePointAttempts' | 'threePointMade' | 'freeThrowAttempts' | 'freeThrowsMade' | 'turnovers') => records.reduce((total, record) => total + record[field], 0);
  return {
    ...records[0], id: `aggregate:${records.length}:${records[0].id}`,
    matchupPossessions: sum('matchupPossessions'), points: sum('points'), fieldGoalAttempts: sum('fieldGoalAttempts'), fieldGoalsMade: sum('fieldGoalsMade'), threePointAttempts: sum('threePointAttempts'), threePointMade: sum('threePointMade'), freeThrowAttempts: sum('freeThrowAttempts'), freeThrowsMade: sum('freeThrowsMade'), turnovers: sum('turnovers'),
    assists: records.every((record) => record.assists !== undefined) ? records.reduce((total, record) => total + record.assists!, 0) : undefined,
    rebounds: records.every((record) => record.rebounds !== undefined) ? records.reduce((total, record) => total + record.rebounds!, 0) : undefined,
    updatedAt: records.reduce((latest, record) => record.updatedAt > latest ? record.updatedAt : latest, records[0].updatedAt),
  };
}

function inPeriod(record: MatchupRecord, filters: DataFilters): boolean {
  return (!filters.season || record.season === filters.season) && (!filters.type || record.seasonType === filters.type);
}
function meetsSample(record: MatchupRecord, filters: DataFilters): boolean {
  return record.matchupPossessions >= (filters.minPossessions ?? 0) && (!filters.quality || getSampleQuality(record.matchupPossessions) === filters.quality);
}

export function getMatchups(data: Dataset, filters: DataFilters = {}): MatchupRecord[] {
  const players = new Map(data.players.map((player) => [player.id, player]));
  const searchedIds = new Set(searchPlayers(data, filters.search ?? '').map((player) => player.id));
  return data.matchups.filter((record) => {
    if (!inPeriod(record, filters) || !meetsSample(record, filters)) return false;
    const primaryId = filters.perspective === 'defense' ? record.defensivePlayerId : record.offensivePlayerId;
    const oppositeId = filters.perspective === 'defense' ? record.offensivePlayerId : record.defensivePlayerId;
    const primary = players.get(primaryId), opponent = players.get(oppositeId);
    return (!filters.player || primaryId === filters.player) && (!filters.team || primary?.teamId === filters.team) && (!filters.opponentTeam || opponent?.teamId === filters.opponentTeam) && (!filters.position || opponent?.position === filters.position) && (!filters.search || searchedIds.has(oppositeId));
  });
}

export const getPlayerMatchups = (data: Dataset, id: string, filters: DataFilters = {}) => getMatchups(data, { ...filters, player: id });
export function getHeadToHeadMatchup(data: Dataset, a: string, b: string, filters: DataFilters = {}): { a: MatchupRecord[]; b: MatchupRecord[] } {
  const period = data.matchups.filter((record) => inPeriod(record, filters) && meetsSample(record, filters));
  return {
    a: period.filter((record) => record.offensivePlayerId === a && record.defensivePlayerId === b),
    b: period.filter((record) => record.offensivePlayerId === b && record.defensivePlayerId === a),
  };
}

/** Weighted coverage average. Not an official league-wide average when coverage is partial. */
export function leagueAverage(data: Dataset, filters: DataFilters = {}): number | null {
  const totals = aggregateRecords(data.matchups.filter((record) => inPeriod(record, filters)));
  return totals ? calculateMatchupMetrics(totals).pointsPer100 : null;
}

export function getRankings(data: Dataset, filters: DataFilters = {}): Ranking[] {
  const metric = filters.metric ?? (filters.perspective === 'defense' ? 'defense' : 'offense');
  const defensiveSample = metric === 'defense' || metric === 'edge';
  const candidates = searchPlayers(data, filters.search ?? '', filters.team).filter((player) => !filters.position || player.position === filters.position);
  const accumulators = new Map(candidates.map((player) => [player.id, {
    offensePossessions: 0, offensePoints: 0, defensePossessions: 0, defensePoints: 0,
    previousPossessions: 0, previousPoints: 0, weightedRateSquares: 0,
  }]));
  let leaguePossessions = 0;
  let leaguePoints = 0;
  const seasons = [...data.seasons].sort();
  const seasonIndex = seasons.indexOf(filters.season ?? '');
  const previousSeason = seasons[seasonIndex - 1];

  // Accumulate all player and league totals in one pass instead of filtering the
  // full matchup dataset once per player (500 x 145k records on the live set).
  for (const record of data.matchups) {
    const inCurrentPeriod = inPeriod(record, filters);
    if (inCurrentPeriod) {
      leaguePossessions += record.matchupPossessions;
      leaguePoints += record.points;
      const offense = accumulators.get(record.offensivePlayerId);
      if (offense) {
        offense.offensePossessions += record.matchupPossessions;
        offense.offensePoints += record.points;
        if (record.matchupPossessions > 0) {
          const rate = record.points / record.matchupPossessions * 100;
          offense.weightedRateSquares += record.matchupPossessions * rate ** 2;
        }
      }
      const defense = accumulators.get(record.defensivePlayerId);
      if (defense) {
        defense.defensePossessions += record.matchupPossessions;
        defense.defensePoints += record.points;
      }
    }
    if (previousSeason && record.season === previousSeason && (!filters.type || record.seasonType === filters.type)) {
      const previous = accumulators.get(record.offensivePlayerId);
      if (previous) {
        previous.previousPossessions += record.matchupPossessions;
        previous.previousPoints += record.points;
      }
    }
  }
  // Tracking reports tenths. Remove accumulation noise at sample thresholds.
  const clean = (n:number) => Math.round(n * 1e8) / 1e8;
  const average = leaguePossessions > 0 ? leaguePoints / clean(leaguePossessions) * 100 : null;
  const rankings: Ranking[] = candidates.map((player) => {
    const totals = accumulators.get(player.id)!;
    const offensePossessions = clean(totals.offensePossessions);
    const defensePossessions = clean(totals.defensePossessions);
    const previousPossessions = clean(totals.previousPossessions);
    const offense = offensePossessions > 0 ? totals.offensePoints / offensePossessions * 100 : null;
    const defense = defensePossessions > 0 ? totals.defensePoints / defensePossessions * 100 : null;
    const previousRate = offensePossessions >= (filters.minPossessions ?? 0) && previousPossessions > 0 && previousPossessions >= (filters.minPossessions ?? 0) ? totals.previousPoints / previousPossessions * 100 : null;
    const variance = offense === null ? null : Math.max(0, totals.weightedRateSquares / offensePossessions - offense ** 2);
    // The displayed sample, minimum and quality must describe the ranked metric.
    // A large offensive sample cannot qualify a player's tiny defensive sample.
    const possessions = metric === 'possessions' ? clean(offensePossessions + defensePossessions) : defensiveSample ? defensePossessions : offensePossessions;
    return { player, possessions, offensePossessions, defensePossessions, offense, defense,
      edge: average !== null && defense !== null ? average - defense : null,
      improvement: offense !== null && previousRate !== null ? offense - previousRate : null,
      stability: variance === null ? null : Math.sqrt(variance),
      quality: getSampleQuality(possessions), rank: 0, positionRank: 0 };
  }).filter((ranking) => (!['improvement','decline'].includes(metric) || ranking.improvement !== null) && ranking.possessions > 0 && ranking.possessions >= (filters.minPossessions ?? 0) && (!filters.quality || ranking.quality === filters.quality));
  const field: 'offense' | 'defense' | 'possessions' | 'edge' | 'improvement' | 'stability' = metric === 'decline' ? 'improvement' : ['defense', 'possessions', 'edge', 'improvement', 'stability'].includes(metric) ? metric as 'defense' | 'possessions' | 'edge' | 'improvement' | 'stability' : 'offense';
  const ascending = filters.order ? filters.order === 'asc' : ['defense', 'decline', 'stability'].includes(metric);
  rankings.sort((a, b) => {
    const left = a[field], right = b[field];
    if (left === null) return right === null ? a.player.name.localeCompare(b.player.name) : 1;
    if (right === null) return -1;
    return (ascending ? left - right : right - left) || a.player.name.localeCompare(b.player.name);
  });
  const positions = new Map<string, number>();
  return rankings.map((ranking, index) => {
    const positionRank = (positions.get(ranking.player.position) ?? 0) + 1;
    positions.set(ranking.player.position, positionRank);
    return { ...ranking, rank: index + 1, positionRank };
  });
}
