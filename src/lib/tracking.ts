import { dataRoot as base, seasonCoverage, publishedManifest, releaseFile } from './published';
import { z } from 'zod';
import { photoFields, photoIds } from './player-photos';
import { calculateMatchupMetrics } from './api';
import { playerSchema, teamSchema } from './providers/schemas';
import type { Player, SeasonType } from './types';

export const SEASONS = ['2026-27', '2025-26', '2024-25', '2023-24', '2023-26'];
export const ROLLUP = '2023-26';
// Accept both CourtMatch URLs and the common year/season/left/right matchup links.
export function trackingParams(input: URLSearchParams) {
  const p = new URLSearchParams(input);
  const stage = p.get('season');
  if (stage === 'regular' || stage === 'playoffs') {
    if (!p.has('type')) p.set('type', stage);
    p.delete('season');
  }
  const year = p.get('year');
  if (year && !p.has('season')) {
    const alias = year === '2023-2026' ? ROLLUP : SEASONS.slice(0,4).find(s => Number(s.slice(0,4)) + 1 === Number(year));
    p.set('season', alias ?? year);
  }
  p.delete('year');
  for (const [alias, key] of [['left','leftPlayer'], ['right','rightPlayer'], ['playerId','player']]) {
    const value = p.get(alias);
    if (value && !p.has(key)) p.set(key, value);
    p.delete(alias);
  }
  return p;
}

export function threshold(peak: number, requested: string | null, locked: boolean) {
  const quartiles = [...new Set([0,.25,.5,.75,1].map(q => Math.min(peak,Math.ceil(q*peak))))];
  const auto = locked ? 0 : Math.min(peak, Math.ceil(peak * .25));
  const minimum = requested && /^\d+(?:\.\d)?$/.test(requested) && Number.isFinite(Number(requested)) ? Number(requested) : auto;
  return { minimum, quartiles };
}

const fields = ['offense','defense','games','possTenths','points','assists','turnovers','blocks',
  'fgm','fga','fg3m','fg3a','ftm','fta','timeTenths','teamPoints','shootingFouls'];
const refSchema = z.object({
  season: z.string(), type: z.enum(['regular', 'playoffs']),
  file: z.string().regex(/^tracking-202[4-7]-(regular|playoffs)\.json\.gz$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  sourceUpdatedAt: z.iso.datetime(), rosterUpdatedAt: z.iso.datetime(),
  playerCount: z.number().int().positive(), recordCount: z.number().int().positive(),
  sourceRecordCount: z.number().int().positive(), excludedZeroPossessions: z.number().int().nonnegative(),
  splitPairCount: z.number().int().nonnegative(), splitRowCount: z.number().int().nonnegative(),
  byOffenseTeamRecordCount: z.number().int().positive(),
});
const catalogue = z.object({
  ...photoFields,seasonPreview:seasonCoverage.optional(),
  provider: z.literal('github-json'), league: z.literal('NBA'), isDemo: z.literal(false),
  status: z.enum(['live', 'stale', 'recently-updated']), players: z.literal('players.json'),
  teams: z.literal('teams.json'), playerCount: z.number().int().positive(), teamCount: z.literal(30),
  matchupSeasons: z.array(refSchema).length(7), matchupSeasonsRecordCount: z.number().int().positive(),
  matchupSeasonsSource: z.literal('NBA Stats via SportsDataverse'),
});
export type SeasonRef = z.infer<typeof refSchema>;
type Entry = [number, string, [number, number][]];
export type TrackedPlayer = { id: number; name: string; teams: string[]; profile?: Player; espnId?: number };
type Raw = {
  rows: number[][]; zeroPossessionEvents: number[][]; offenseTeamSplits: number[][]; players: Entry[]; fields: string[]; version: number;
  season: string; type: SeasonType; sourceUpdatedAt: string;
};
export type TeamStint = { team: string; row: number[] };
export type TrackingFile = { ref: SeasonRef; stints: TeamStint[]; zeroPossessionEvents: number[][]; players: Entry[]; offense: Map<number, number[][]>; defense: Map<number, number[][]> };
export type Directory = Awaited<ReturnType<typeof fetchDirectory>>;


async function response(file: string, signal: AbortSignal) {
  const timer = new AbortController();
  const cancel = () => timer.abort();
  signal.addEventListener('abort',cancel,{once:true});
  if (signal.aborted) cancel();
  const deadline = setTimeout(cancel, 25000);
  try {
    const result = await fetch(base + '/' + file, { signal:timer.signal, cache: 'no-cache' });
    if (!result.ok) throw new Error('Failed to load ' + file + ' (' + result.status + ')');
    return await result.arrayBuffer();
  } finally {
    clearTimeout(deadline);
    signal.removeEventListener('abort',cancel);
  }
}
export async function fetchDirectory(signal: AbortSignal) {
  const raw=await publishedManifest();
  const manifest = catalogue.parse(raw);
  const json = async (key: string) => raw.seasonPreview ? releaseFile(key.slice(0,-5)) : JSON.parse(new TextDecoder().decode(await response(key,signal)));
  const refs = manifest.matchupSeasons;
  if (new Set(refs.map(ref => ref.file)).size !== 7 ||
    refs.reduce((n, ref) => n + ref.recordCount, 0) !== manifest.matchupSeasonsRecordCount ||
    refs.some(ref => Date.parse(ref.sourceUpdatedAt) > Date.now() || Date.parse(ref.rosterUpdatedAt) > Date.now() ||
      !SEASONS.slice(0, 4).includes(ref.season) ||
      ref.file !== 'tracking-' + (Number(ref.season.slice(0, 4)) + 1) + '-' + ref.type + '.json.gz' ||
      (ref.season === SEASONS[0] && ref.type === 'playoffs') ||
      ref.splitRowCount < 2 * ref.splitPairCount || ref.splitPairCount > ref.recordCount ||
      ref.sourceRecordCount + ref.splitRowCount - ref.splitPairCount !== ref.byOffenseTeamRecordCount ||
      ref.recordCount + ref.excludedZeroPossessions !== ref.sourceRecordCount)) throw new Error('Incomplete tracking catalogue');
  const [teams, players] = await Promise.all([json(manifest.teams).then(v => z.array(teamSchema).parse(v)),
    json(manifest.players).then(v => z.array(playerSchema).parse(v))]);
  const codes = new Map<number, string>(teams.map((t: {id: string; abbreviation: string}) => [Number(t.id), t.abbreviation]));
  const profiles = new Map<number, Player>(players.map((p: Player) => [Number(p.id), p]));
  if (codes.size !== manifest.teamCount || profiles.size !== manifest.playerCount ||
      teams.length !== codes.size || players.length !== profiles.size ||
      [...codes].some(([id,abbr]) => !Number.isSafeInteger(id) || id <= 0 || !/^[A-Z]{3}$/.test(abbr)) ||
      new Set(codes.values()).size !== codes.size ||
      [...profiles.keys()].some(id => !Number.isSafeInteger(id) || id <= 0)) throw new Error('NBA directory mismatch');
  return { refs, codes, profiles, ...(manifest.seasonPreview?{coverage:manifest.seasonPreview}:{}), photos:photoIds(manifest), status: manifest.status };
}

export async function fetchTracking(ref: SeasonRef, signal: AbortSignal, codes: ReadonlyMap<number,string>): Promise<TrackingFile> {
  let bytes = await response(ref.file + '?v=' + ref.sha256.slice(0, 12), signal);
  const magic = new Uint8Array(bytes, 0, 2);
  // Some static hosts apply Content-Encoding automatically, others return the gzip as-is.
  if (magic[0] === 31 && magic[1] === 139) {
    bytes = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
  if (hash !== ref.sha256) throw new Error('Matchup digest mismatch');
  const file: Raw = JSON.parse(new TextDecoder().decode(bytes));
  if (file.version !== 1 || file.season !== ref.season || file.type !== ref.type ||
    file.sourceUpdatedAt !== ref.sourceUpdatedAt || file.fields.join() !== fields.join() ||
    file.rows.length !== ref.recordCount || file.players.length !== ref.playerCount) throw new Error('Wrong tracking snapshot');
  const offense = new Map<number, number[][]>(), defense = new Map<number, number[][]>();
  for (const [id,,teams] of file.players) {
    if (!Number.isSafeInteger(id) || id <= 0 || offense.has(id)) throw new Error('Invalid tracking player');
    if (!teams.length || teams.some(([team]) => !codes.has(team))) throw new Error('Unknown tracking team');
    offense.set(id, []);
    defense.set(id, []);
  }
  let previous: number[] | undefined;
  for (const row of file.rows) {
    if (row.length !== fields.length || row[0] === row[1] || row[3] <= 0 || !offense.has(row[0]) || !defense.has(row[1]) ||
      (previous && (previous[0] > row[0] || (previous[0] === row[0] && previous[1] >= row[1])))) {
      throw new Error('Invalid tracking matchup');
    }
    previous = row;
    offense.get(row[0])!.push(row);
    defense.get(row[1])!.push(row);
  }
  const zero = file.zeroPossessionEvents;
  if (!Array.isArray(zero) || zero.length !== ref.excludedZeroPossessions) throw new Error('Invalid event directory');
  previous = undefined;
  for (const row of zero) {
    if (row.length !== fields.length || row[0] === row[1] || row[3] !== 0 ||
        !offense.has(row[0]) || !defense.has(row[1]) || offense.get(row[0])!.some(x => x[1] === row[1]) ||
        (previous && (previous[0] > row[0] || (previous[0] === row[0] && previous[1] >= row[1])))) {
      throw new Error('Unexpected zero-possession event');
    }
    previous = row;
  }
  const stints = readStints(file.offenseTeamSplits,ref,codes,offense,file.players);
  return { ref, players: file.players, offense, defense, zeroPossessionEvents: zero, stints };
}

// The canonical table always has one row per directional pair. Verify the optional
// drill-down against it before displaying either dataset.
export function readStints(parts: number[][], ref: SeasonRef, codes: ReadonlyMap<number,string>,
  offense: Map<number,number[][]>, players: Entry[]): TeamStint[] {
  if (!Array.isArray(parts) || parts.length !== ref.splitRowCount) throw new Error('Wrong team split count');
  const teams = new Map(players.map(([id,,memberships])=>[id,new Map(memberships)]));
  const groups = new Map<string,{ parent: number[]; sums: number[]; teams: Set<number> }>();
  const stints: TeamStint[] = [];
  for (const part of parts) {
    if (!Array.isArray(part) || part.length !== fields.length+1 || part.some(x=>!Number.isSafeInteger(x) || x<0)) {
      throw new Error('Invalid stint row');
    }
    const [off,def,id,...metrics] = part;
    const team = codes.get(id);
    if (!team || !metrics[0] || (teams.get(off)?.get(id) ?? 0) < metrics[0]) throw new Error('Wrong stint team');
    const key = off+'/'+def;
    let group = groups.get(key);
    if (!group) {
      const parent = offense.get(off)?.find(r=>r[1]===def);
      if (!parent) throw new Error('Missing tracking pair');
      group = {parent, sums:metrics.map(()=>0), teams:new Set()};
      groups.set(key,group);
    }
    if (group.teams.has(id)) throw new Error('Repeated team split');
    group.teams.add(id);
    for (let i=0; i<metrics.length; i++) group.sums[i]+=metrics[i];
    stints.push({team,row:[off,def,...metrics]});
  }
  if (groups.size!==ref.splitPairCount || [...groups.values()].some(g=>g.teams.size<2 ||
    g.sums.some((s,i)=>s!==g.parent[i+2]))) throw new Error('Team split totals mismatch');
  return stints;
}

export function teamStints(files: TrackingFile[], player: number, defense: boolean, other?: number) {
  return files.flatMap(({ref,stints}) => stints.filter(({row}) =>
    other !== undefined ? ((row[0]===player && row[1]===other) || (row[0]===other && row[1]===player)) :
      row[defense ? 1 : 0]===player
  ).map(({row,team})=>({row,team,season:ref.season,source:ref.rosterUpdatedAt})));
}

export function roster(files: TrackingFile[], directory: Directory) {
  const identities = new Map<number, { name: string; games: Map<string, number> }>();
  for (const file of files) {
    for (const [id, name, teams] of file.players) {
      const player = identities.get(id) ?? { name, games: new Map<string, number>() };
      for (const [team, games] of teams) {
        const code = directory.codes.get(team);
        if (!code) throw new Error('Missing NBA team ID');
        player.games.set(code, (player.games.get(code) ?? 0) + games);
      }
      identities.set(id, player);
    }
  }
  return [...identities].map(([id, { name, games }]) => ({
    id, name, teams: [...games].sort((a,b) => b[1] - a[1]).map(([code]) => code), profile: directory.profiles.get(id), espnId:directory.photos.get(id),
  })).sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

// Keep raw events with no exposure out of every efficiency denominator and ranking.
export function untrackedEvents(files: TrackingFile[], offense?: number, defense?: number) {
  return files.flatMap(file => file.zeroPossessionEvents
    .filter(row => (offense === undefined || row[0] === offense) && (defense === undefined || row[1] === defense))
    .map(row => ({season:file.ref.season, offense:row[0], defense:row[1], games:row[2], points:row[4],
      assists:row[5], turnovers:row[6], blocks:row[7], fg:row[8]+'/'+row[9], three:row[10]+'/'+row[11], ft:row[12]+'/'+row[13]})));
}

// Accumulate integer tenths and made/attempted shots first. Never average percentages or PPP.
export function summarize(rows: number[][]) {
  const totals = Array<number>(fields.length).fill(0);
  for (const row of rows) {
    if (!(row[3] > 0)) throw new Error('Cannot aggregate a zero-possession event');
    for (let i = 2; i < fields.length; i++) totals[i] += row[i];
  }
  const [, , games, tenths, points, assists, turnovers, blocks, fgm, fga, fg3m, fg3a, ftm, fta, time, teamPoints, fouls] = totals;
  const possessions = tenths / 10;
  const metrics = calculateMatchupMetrics({
    points, matchupPossessions: possessions, turnovers, fieldGoalsMade: fgm, fieldGoalAttempts: fga,
    threePointMade: fg3m, threePointAttempts: fg3a, freeThrowAttempts: fta,
  });
  return { games, possessions, points, assists, turnovers, blocks, fgm, fga, fg3m, fg3a, ftm, fta,
    minutes: time / 600, teamPoints, fouls, ppp: metrics.efficiency, per100: metrics.pointsPer100,
    fg: metrics.fieldGoalPercentage, three: metrics.threePointPercentage, quality: metrics.sampleQuality };
}
export type Stats = ReturnType<typeof summarize>;
export type Opponent = Stats & { player: TrackedPlayer; rows: number[][] };
export type Metric = Exclude<keyof Stats, 'quality'>;
export function opponents(files: TrackingFile[], players: TrackedPlayer[], id: number, defense: boolean): Opponent[] {
  const groups = new Map<number, number[][]>();
  for (const file of files) {
    for (const row of (defense ? file.defense : file.offense).get(id) ?? []) {
      const other = row[defense ? 0 : 1];
      if (!groups.has(other)) groups.set(other, []);
      groups.get(other)!.push(row);
    }
  }
  const byId = new Map(players.map(player => [player.id, player]));
  return [...groups].map(([other, rows]) => ({ player: byId.get(other)!, rows, ...summarize(rows) }))
    .sort((a,b) => b.possessions - a.possessions || a.player.name.localeCompare(b.player.name));
}

export function orderRows(rows: Opponent[], metric: Metric, ascending: boolean) {
  const sorted = [...rows].sort((a, b) => {
    const x = a[metric], y = b[metric];
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return (ascending ? x - y : y - x) || b.possessions - a.possessions || a.player.name.localeCompare(b.player.name);
  });
  let rank = 0;
  return sorted.map((row, i) => {
    if (!i || row[metric] !== sorted[i - 1][metric]) rank = i + 1;
    return { ...row, rank: row[metric] === null ? null : rank };
  });
}

// Compare a column independently of table order. Equal values share competition
// rank; missing attempts never become zero or change the population.
export function columnRanks(values: (number | null)[]) {
  const sorted = values.filter((v): v is number => v !== null && Number.isFinite(v)).sort((a,b) => b-a);
  const ranks = new Map<number, { rank: number; count: number; intensity: number }>();
  const count = sorted.length;
  const flat = sorted[0] === sorted[count - 1];
  sorted.forEach((value, i) => {
    if (!ranks.has(value)) ranks.set(value, {rank: i+1, count, intensity: flat ? 0 : 1 - 2*i/(count-1)});
  });
  return ranks;
}

export function distribution(rows: Opponent[], metric: 'ppp' | 'per100') {
  const dots = rows.filter(r => r[metric] !== null).map(r => ({ r, x: r.possessions, y: r[metric]! }));
  const xMax = Math.max(0, ...dots.map(d => d.x)), yMax = Math.max(0, ...dots.map(d => d.y));
  const xMin = Math.min(xMax, ...dots.map(d => d.x)), yMin = Math.min(yMax, ...dots.map(d => d.y));
  const xMean = dots.reduce((sum, d) => sum + d.x, 0) / (dots.length || 1);
  const yMean = dots.reduce((sum, d) => sum + d.y, 0) / (dots.length || 1);
  function corner(high: boolean) {
    const distance = (x: number, y: number) => ((xMax - x) / (xMax - xMin || 1)) ** 2 +
      (((high ? yMax : yMin) - y) / (yMax - yMin || 1)) ** 2;
    return dots.filter(d => d.x > xMean && (high ? d.y > yMean : d.y < yMean))
      .sort((a,b) => distance(a.x,a.y) - distance(b.x,b.y) || b.x - a.x || (high ? b.y - a.y : a.y - b.y)
        || a.r.player.name.localeCompare(b.r.player.name))[0]?.r;
  }
  return { dots, xMean, yMean, xMax, yMax, high: corner(true), low: corner(false) };
}

export function format(value: number | null, metric: Metric) {
  if (value === null) return '—';
  if (metric === 'fg' || metric === 'three') return value.toFixed(1) + '%';
  if (metric === 'ppp') return value.toFixed(2);
  return ['per100', 'possessions', 'minutes'].includes(metric) ? value.toFixed(1) : String(value);
}

/** Largest samples, one direction per pair. Baseline includes every tracked possession. */
export function featuredMatchups(file: TrackingFile, directory: Directory) {
  const players = new Map(roster([file],directory).map(p => [p.id,p]));
  const candidates: number[][] = [];
  let tenths = 0, points = 0;
  for (const rows of file.offense.values()) {
    for (const row of rows) {
      tenths += row[3];
      points += row[4];
      if (row[3] >= 750) candidates.push(row);
    }
  }
  candidates.sort((a,b) => b[3]-a[3] || a[0]-b[0] || a[1]-b[1]);
  const seen = new Set<string>();
  const picks = [];
  for (const row of candidates) {
    const id = [row[0],row[1]].sort((a,b)=>a-b).join('-');
    if (seen.has(id)) continue;
    seen.add(id);
    const offense = players.get(row[0])!, defense = players.get(row[1])!;
    const stats = summarize([row]);
    const average = tenths > 0 ? points * 1000 / tenths : 0;
    picks.push({
      id, offense, defense, possessions:stats.possessions, rate:stats.per100, quality:stats.quality,
      difference:average > 0 && stats.per100 !== null ? (stats.per100/average - 1) * 100 : null,
      href:'/matchups/player/?' + new URLSearchParams({season:file.ref.season,type:file.ref.type,
        leftPlayer:String(offense.id),rightPlayer:String(defense.id)}),
    });
    if (picks.length === 3) break;
  }
  return picks;
}
