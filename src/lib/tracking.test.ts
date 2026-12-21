import { getRankings } from './api';
import { rankOrder, seasonRankings } from './season-rankings';
import { describe, expect, it } from 'vitest';
import {
  columnRanks, distribution, featuredMatchups, format, opponents, orderRows, roster,
  readStints, teamStints, untrackedEvents, summarize, threshold, trackingParams, type Directory, type Opponent, type TrackingFile,
} from './tracking';

const forward = [1,2,3,1007,14,2,0,1,3,10,3,9,5,8,900,90,3];
const reverse = [2,1,3,1274,39,2,4,1,15,23,3,6,6,11,960,102,4];
const old = [1,2,3,647,2,1,1,0,1,4,0,1,0,0,750,80,1];
const directory: Directory = {
  refs:[], photos:new Map([[1,124]]), codes:new Map([[11,'DEN'],[12,'NOP'],[13,'ORL']]), profiles:new Map(), status:'stale',
};
const file: TrackingFile = {
  ref:{season:'2026-27',type:'regular',file:'tracking-2027-regular.json.gz',sourceUpdatedAt:'2026-12-18T00:00:00Z',
    rosterUpdatedAt:'2026-12-18T00:00:00Z', sha256:'a'.repeat(64), playerCount:2, recordCount:2,sourceRecordCount:2, excludedZeroPossessions:0,
    splitPairCount:0,splitRowCount:0,byOffenseTeamRecordCount:2},
  stints:[], zeroPossessionEvents:[], players:[[1,'A',[[11,22],[13,4]]],[2,'B',[[12,28]]]],
  offense:new Map([[1,[forward]],[2,[reverse]]]), defense:new Map([[2,[forward]],[1,[reverse]]]),
};
const players = roster([file],directory);
function opponent(id: number, possessions:number, ppp:number|null):Opponent {
  return { ...summarize([forward]), ppp, possessions, player:{id,name:String(id),teams:['DEN']}, rows:[forward] };
}

describe('NBA matchup snapshots', () => {
  it('normalizes incoming player links without overriding explicit CourtMatch selections', () => {
    const p = trackingParams(new URLSearchParams('year=2027&season=regular&left=1&right=2&rightPlayer=3'));
    expect(Object.fromEntries(p)).toEqual({season:'2026-27',type:'regular',leftPlayer:'1',rightPlayer:'3'});
    expect(trackingParams(new URLSearchParams('year=2023-2026&season=playoffs')).get('season')).toBe('2023-26');
    expect(trackingParams(new URLSearchParams('year=2022')).get('season')).toBe('2022');
  });
  it('drills into both team stints without duplicating chart or ranking samples', () => {
    const parts = [[1,2,11,2,1007,14,2,0,1,3,10,3,9,5,8,890,90,3],[1,2,13,1,0,0,0,0,0,0,0,0,0,0,0,10,0,0]];
    const ref = {...file.ref,splitRowCount:2,splitPairCount:1,byOffenseTeamRecordCount:3};
    const parse = (data:number[][]) => readStints(data,ref,directory.codes,file.offense,file.players);
    const copy = {...file,ref,stints:parse(parts)};
    expect(teamStints([copy],1,false).map(x=>[x.team,x.row[3]])).toEqual([['DEN',1007],['ORL',0]]);
    expect(teamStints([copy],2,false)).toHaveLength(0);
    expect(teamStints([copy],2,true)).toHaveLength(2);
    expect(teamStints([copy],2,false,1)).toHaveLength(2);
    expect(opponents([copy],players,1,false)).toEqual(opponents([file],players,1,false));
    for (const index of [0,1,2,3,4,15]) {
      const updated = structuredClone(parts);
      updated[0][index]++;
      expect(()=>parse(updated)).toThrow();
    }
    expect(()=>parse([parts[0],parts[0]])).toThrow();
    expect(()=>parse([])).toThrow();
  });
  it('distinguishes fractional tracking possessions from scoring events', () => {
    const stats = summarize([forward]);
    expect(stats.ppp).toBeCloseTo(14/(10+0.44*8));
    expect(stats.per100).toBeCloseTo(1400/100.7);
    expect(format(stats.three,'three')).toBe('33.3%');
    expect(stats.minutes).toBe(1.5);
  });
  it('quarantines zero-possession events even when points were credited', () => {
    const event = [1,3,1,0,5,0,0,0,2,2,1,1,0,0,860,5,0];
    const sample = { ...file, zeroPossessionEvents:[event] };
    expect(untrackedEvents([sample],1,3)).toMatchObject([{season:'2026-27',points:5,fg:'2/2'}]);
    expect(untrackedEvents([sample],3,1)).toEqual([]);
    expect(untrackedEvents([sample],undefined,3)).toHaveLength(1);
    expect(opponents([sample],players,1,false)).toHaveLength(1);
    expect(() => summarize([forward,event])).toThrow(/zero-possession/);
  });
  it('associates a photo only with its verified player', () => {
    expect(players.find(p=>p.id===1)?.espnId).toBe(124);
    expect(players.find(p=>p.id===2)?.espnId).toBeUndefined();
  });
  it('pools integers before computing percentages and rates', () => {
    const stats = summarize([forward,old]);
    expect(stats).toMatchObject({possessions:165.4,points:16,fgm:4,fga:14,turnovers:1});
    expect(format(stats.fg,'fg')).toBe('28.6%');
    expect(stats.ppp).toBeCloseTo(16/(14+0.44*8+1));
  });
  it('keeps empty attempts missing without dropping the tracked sample', () => {
    const stats = summarize([[1,2,1,5,...Array(10).fill(0),10,0,0]]);
    expect(stats).toMatchObject({ppp:null,fg:null,three:null,per100:0,possessions:0.5});
    expect(format(stats.fg,'fg')).toBe('—');
  });
  it('retains traded players, and separates offense from defense by NBA ID', () => {
    expect(players[0].teams).toEqual(['DEN','ORL']);
    expect(opponents([file],players,1,false)[0]).toMatchObject({points:14,player:{id:2}});
    expect(opponents([file],players,1,true)[0]).toMatchObject({points:39,player:{id:2}});
    expect(opponents([file],players,3,false)).toEqual([]);
    expect(() => roster([file],{...directory,codes:new Map()})).toThrow(/team ID/);
  });
  it('keeps one featured direction and a restorable link per pair', () => {
    const picks = featuredMatchups(file,directory);
    expect(picks).toHaveLength(1);
    expect(picks[0].href).toContain('leftPlayer=2&rightPlayer=1');
  });
  it('chooses sensible automatic thresholds and respects an explicit minimum', () => {
    expect(threshold(64.5,null,false)).toEqual({minimum:17,quartiles:[0,17,33,49,64.5]});
    expect(threshold(0.4,null,false).minimum).toBe(0.4);
    expect(threshold(64.5,null,true).minimum).toBe(0);
    expect(threshold(64.5,'70',false).minimum).toBe(70);
    expect(threshold(64.5,'0',false).minimum).toBe(0);
  });
  it('gives ties equal color and rank, omits missing values even in ascending order', () => {
    const ranks=columnRanks([1,3,3,null]);
    expect(ranks.get(3)).toEqual({rank:1,count:3,intensity:1});
    expect(ranks.get(1)).toEqual({rank:3,count:3,intensity:-1});
    expect(columnRanks([1,1]).get(1)?.intensity).toBe(0);
    const rows=[opponent(1,5,null),opponent(2,25,1),opponent(3,36,1),opponent(4,40,2)];
    expect(orderRows(rows,'ppp',true).map(r=>[r.player.id,r.rank])).toEqual([[3,1],[2,1],[4,3],[1,null]]);
  });
  it('picks high-volume extremes and never invents a pick for an empty quadrant', () => {
    const rows=[opponent(1,1,1),opponent(2,100,3),opponent(3,99,0),opponent(4,500,null)];
    const chart=distribution(rows,'ppp');
    expect(chart.dots).toHaveLength(3);
    expect(chart.high?.player.id).toBe(2);
    expect(chart.low?.player.id).toBe(3);
    expect(distribution([rows[0]],'ppp').high).toBeUndefined();
  });
});

describe('ranking snapshots', () => {
  it('uses season membership, NBA identities and only positive directional samples', () => {
    const {dataset,status}=seasonRankings(file,undefined,directory);
    expect(dataset.seasons[0]).toBe('2026-27');
    expect(status.lastUpdated).toBe(file.ref.sourceUpdatedAt);
    const [a]=getRankings(dataset,{season:'2026-27',team:'13'});
    expect(a.player.id).toBe('1');
    expect(a.player.espnId).toBe(124);
    expect(a.offensePossessions).toBe(100.7);
    expect(a.defensePossessions).toBe(127.4);
    expect(a.offense).toBeCloseTo(1400/100.7);
    expect(rankOrder('defense')).toBe('asc');
    expect(rankOrder('offense')).toBe('desc');
  });
  it('preserves exact thresholds on fractional matchup totals',()=>{
    const rows = Array.from({length:10},()=>[1,2,1,1,0,0,0,0,0,0,0,0,0,0]);
    const {dataset}=seasonRankings({...file,offense:new Map([[1,rows]])},undefined,directory);
    expect(getRankings(dataset,{season:'2026-27',minPossessions:1})[0].possessions).toBe(1);
  });
  it('compares the prior season only when both samples qualify',()=>{
    const prior={...file,ref:{...file.ref,season:'2025-26'},offense:new Map([[1,[old]]])};
    const {dataset}=seasonRankings(file,prior,directory);
    const filter={season:'2026-27',metric:'improvement'};
    expect(getRankings(dataset,{...filter,minPossessions:75})).toHaveLength(0);
    const rows=getRankings(dataset,{...filter,minPossessions:50});
    expect(rows).toHaveLength(1);
    expect(rows[0].improvement).toBeCloseTo(1400/100.7-200/64.7);
    expect(()=>seasonRankings(file,file,directory)).toThrow();
    expect(()=>seasonRankings(file,{...prior,ref:{...prior.ref,type:'playoffs'}},directory)).toThrow();
  });
});
