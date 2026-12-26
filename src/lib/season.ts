import { z } from 'zod';
import { dailyGameLogSchema } from './providers/schemas';
import { publishedManifest, readReleaseFile, releaseFile } from './published';
import type { DailyGameLog, Dataset, Player, PlayerStats, TeamStats, PlayTypeRecord } from './types';
import type { LoadedDataset } from './provider';
import { teamName } from './nba-teams';
import { seasonRankings } from './season-rankings';
import type { Directory, TrackingFile } from './tracking';

export const season = '2026-27';
export type Fixture={id:number; dateET:string; startET:string; dateBeijing:string; timeBeijing:string; home:string; away:string};
export type Box={playerId:string;name:string;team:string;minutes:string;starter?:boolean;points:number;rebounds:number;assists:number;steals:number;blocks:number;turnovers:number;fgm:number;fga:number;fg3m:number;fg3a:number;ftm:number;fta:number;plusMinus:number|null;offensiveRebounds?:number;defensiveRebounds?:number;fouls?:number};
export type Final={scheduleId:number;gameId:string;updatedAt:string;awayScore:number;homeScore:number;players:Box[];periods:[number[],number[]];espnEventId:string;sourceUrl?:string;playReportUrl?:string;timelineHash?:string;hasShots?:boolean};
export type Game=Fixture & Final;
export type Shift={team:string;ids:string[];sec:number;margin:number};
export type Events={shotUrl?:string;teamShots?:{period:number;seconds:number;team:string;feet:number}[];gameId:string;playSource:string;shotSource:string;lineupSource:string;rotations:(Shift&Partial<Unit>)[];day?:string;dayHash?:string;plays:[number,string,number,number,string|null][]; shots:[number,number,string,number,number,number,number][]};
export type HistoryRow={season:string;team:string;gp:number;w:number;off:number;defense:number};
export type Unit={team:string;ids:string[];sec:number;op:number;dp:number;pts:number;opp:number};
export type Payroll={shared:boolean;inactive:boolean;id:string;name:string;team:string;years:(number|null)[];options:(string|null)[];guaranteed:number|null};
type OfficialReport={officialAt:string;officialUrl:string;pending:{team:string;date:string}[];official:{date:string;team:string;name:string;status:string;reason:string}[]};
export type Newswire=OfficialReport & {previous:OfficialReport;injuryAt:string;movesAt:string;bio:{id:string;name:string;team:string;birth:string|null;nba?:string}[];
 injuries:{date:string;team:string;name:string;status:string;fantasy:string;area:string;estimate?:string}[];
 moves:{date:string;team:string;action:string;players:string}[]};
export type RatedUnit={ids:string[];team:string;minutes:number;gp:number;poss:number;off:number;defense:number;net:number};
export type RatedTeams={through:string;leaders:RatedUnit[];names:Record<string,string>;samples:Record<string,{included:number[];excluded:{id:number;date:string;opponent:string}[];units:Unit[]}>};
export type TeamLab={through:string;codes:Record<string,string>;history:HistoryRow[];teamStats:TeamStats[]};
export type Finance={contracts:Payroll[];exceptions:Record<string,(number|null)[]>;playerTotals:Record<string,(number|null)[]>;totals:Record<string,(number|null)[]>;inactive:Record<string,Pick<Payroll,'name'|'years'>[]>};
export type Adjusted={teamId:string;playType:string;share:number|null;attack:number|null;defense:number|null};
type Payloads={daily:DailyGameLog[];'season-styles':{rows:PlayTypeRecord[];teams:Adjusted[];teamUpdated:string};'players':Player[];'nba-schedule-2026-27':{games:Fixture[]};'game-details-2026-27':{games:Record<string,Final>;gamesUpdated:number};'season-wire':Newswire;'season-contracts':Finance;'season-teams':TeamLab;'season-units':RatedTeams;'player-stats':PlayerStats[];'team-stats':TeamStats[]};
type Catalogue={through:string;advancedThrough:string;totalsThrough:string;checkedAt:string;files:Record<keyof Payloads,string>};
export async function catalogue(){
  const manifest=await publishedManifest();
  if(manifest.isDemo || !manifest.seasonPreview)throw Error('No verified season');
  return manifest.seasonPreview as Catalogue;
}
export function payload<K extends keyof Payloads>(file:K){
  return releaseFile(file) as Promise<Payloads[K]>;
}
export async function archiveLogs(){
  const rows=z.array(dailyGameLogSchema).parse(await payload('daily'));
  if(!rows.length || rows.some(row=>row.season!=='2025-26'))throw Error('Unexpected archive season');
  return rows;
}
export async function timeline(g:Game):Promise<Events>{
  if(!g.timelineHash||!Number.isInteger(g.id))throw Error('No timeline');
  const ev=await readReleaseFile('events/'+g.id,g.timelineHash);
  if(ev.gameId!==g.gameId)throw Error('Wrong game');
  return ev;
}
export async function results():Promise<Game[]>{
  const [s,b]=await Promise.all([payload('nba-schedule-2026-27'),payload('game-details-2026-27')]);
  const games=s.games.filter(g=>b.games[g.id]).map(g=>({...g,...b.games[g.id]}));
  if(games.length!==b.gamesUpdated || games.some(g=>g.scheduleId!==g.id))throw Error('Incomplete results');
  return games.sort((a,b)=>Date.parse(b.startET)-Date.parse(a.startET));
}

export const ratio=(n:number,d:number)=>d>0?n/d:null;
export const minutes=(v:string)=>{const [m,s=0]=v.split(':').map(Number);return v?m+s/60:NaN};
export function gameLogs(games:Game[],teams:Dataset['teams']):DailyGameLog[]{
  const ids=new Map(teams.map(t=>[t.abbreviation,t.id]));
  return games.flatMap(g=>g.players.map(p=>{
    const home=p.team===g.home;
    return {id:season+'-regular-'+g.gameId+'-'+p.playerId,gameId:g.gameId,scheduleId:g.id,season,seasonType:'regular' as const,playerId:p.playerId,date:g.dateET,teamId:ids.get(p.team)!,teamAbbreviation:p.team,
      opponent:home?g.away:g.home,matchup:g.away+' @ '+g.home,result:home===(g.homeScore>g.awayScore)?'W':'L',starter:p.starter,minutes:minutes(p.minutes),
      points:p.points,rebounds:p.rebounds,offensiveRebounds:p.offensiveRebounds,defensiveRebounds:p.defensiveRebounds,assists:p.assists,steals:p.steals,blocks:p.blocks,turnovers:p.turnovers,personalFouls:p.fouls,
      fieldGoalsMade:p.fgm,fieldGoalsAttempted:p.fga,fieldGoalPercentage:ratio(p.fgm,p.fga),threePointersMade:p.fg3m,threePointersAttempted:p.fg3a,threePointPercentage:ratio(p.fg3m,p.fg3a),
      freeThrowsMade:p.ftm,freeThrowsAttempted:p.fta,freeThrowPercentage:ratio(p.ftm,p.fta),plusMinus:p.plusMinus,updatedAt:g.updatedAt};
  }));
}
export function combineSeason(base:LoadedDataset,file:TrackingFile|undefined,directory:Directory|undefined,games:Game[],period:string,stage:"regular"|"playoffs"):LoadedDataset{
  const old=base.dataset;
  const tracked=file&&directory?seasonRankings(file,undefined,directory).dataset:undefined;
  const current=period===season;
  const byId=new Map(old.players.map(p=>[p.id,p]));
  for(const p of tracked?.players??[]) byId.set(p.id,p);
  const eligible=new Set(tracked?.players.map(p=>p.id));
  const logged=new Set<string>();
  function add(id:string,name:string,team:string){
    const p=byId.get(id);
    const tid=old.teams.find(t=>t.abbreviation===team)?.id;
    if(!name||!tid)return;
    const ids=eligible.has(id)&&!current?p?.teamIds:[];
    eligible.add(id);
    const player:Player={shortName:name,chineseName:name,aliases:[],height:'',weight:0,jerseyNumber:'',headshotUrl:'',position:'Unknown',league:'NBA',...p,id,name,teamName:teamName(team,true),teamAbbreviation:team,teamId:tid,teamIds:[...new Set([tid,...ids??[]])]};
    byId.set(id,player);
  }
  if(current&&stage==='regular')for(const g of games)for(const p of g.players){
    if(!logged.has(p.playerId)){add(p.playerId,p.name,p.team);logged.add(p.playerId)}
    const player=byId.get(p.playerId),tid=old.teams.find(t=>t.abbreviation===p.team)?.id;
    if(player&&tid&&!player.teamIds?.includes(tid))player.teamIds=[...(player.teamIds??[]),tid];
  }
  for(const row of old.playerStats)if(row.season===period&&row.seasonType===stage&&row.teamAbbreviation&&!logged.has(row.playerId))add(row.playerId,row.playerName||byId.get(row.playerId)?.name||'',row.teamAbbreviation);
  const logs=gameLogs(games,old.teams);
  const matchups=tracked?[...tracked.matchups,...old.matchups.filter(m=>m.season!==file!.ref.season||m.seasonType!==file!.ref.type)]:old.matchups;
  const players=Array.from(byId.values());
  const daily=[...logs,...(old.daily??[]).filter(x=>x.season!==season)];
  return {...base,dataset:{...old,eligibleIds:eligible,players,teams:old.teams.map(t=>({...t,name:teamName(t.abbreviation,true),chineseName:teamName(t.abbreviation,false)})),matchups,daily,seasons:[season,'2025-26','2024-25','2023-24'],
    manifest:{...old.manifest,selectedSeason:period,selectedType:stage,trackingDate:file?.ref.sourceUpdatedAt,season:period,playerCount:players.length,matchupRecordCount:matchups.length,dailyRecordCount:daily.length,dailySourceUpdatedAt:games[0]?.updatedAt??old.manifest.dailySourceUpdatedAt}}};
}

export function percentiles(values:(number|null)[]){
  const sorted=values.filter((n):n is number=>n!==null&&Number.isFinite(n)).sort((a,b)=>a-b);
  const ranks=new Map<number,number>();
  if(sorted.length<2||sorted[0]===sorted.at(-1))return ranks;
  for(let i=0;i<sorted.length;i++)if(!ranks.has(sorted[i]))ranks.set(sorted[i],Math.round(100*i/(sorted.length-1)));
  return ranks;
}
export function summarizeUnits(units:Unit[]){
  const sum=(k:'sec'|'op'|'dp'|'pts'|'opp')=>units.reduce((n,u)=>n+u[k],0);
  const off=ratio(100*sum('pts'),sum('op')),def=ratio(100*sum('opp'),sum('dp'));
  return {min:sum('sec')/60,op:sum('op'),dp:sum('dp'),off,def,net:off===null||def===null?null:off-def};
}
export function standings(games:Game[],team:string){
  const played=games.filter(g=>[g.away,g.home].includes(team)).sort((a,b)=>b.dateET.localeCompare(a.dateET));
  const won=(g:Game)=>(g.home===team)===(g.homeScore>g.awayScore);
  const record=(s:Game[])=>{const wins=s.filter(won).length;return wins+'–'+(s.length-wins)};
  const stop=played.findIndex(g=>won(g)!==won(played[0]));
  const w=played.filter(won).length;
  return {team,w,l:played.length-w,pct:ratio(w,played.length),home:record(played.filter(g=>g.home===team)),away:record(played.filter(g=>g.away===team)),last:record(played.slice(0,10)),streak:played.length?(stop===-1?played.length:stop)*(won(played[0])?1:-1):0};
}
export function bestScoringSpans(plays:Events['plays']){
  const spans:[number,number,number][]=[[0,0,0],[0,0,0]];
  let start=0,side=-1,total=0,previous=0;
  for(const [i,[,,a,h]] of plays.entries()){
    const next=a>(plays[i-1]?.[2]??0)?0:1;
    if(side!==next){start=i;total=0;side=next}
    total+=a+h-previous;
    previous=a+h;
    if(total>spans[side][2])spans[side]=[start,i,total];
  }
  return spans;
}
export function runs(plays:Events['plays']){
  let leader=0,changes=0,prev=[0,0],side=-1,n=0;
  const best=[0,0], lead=[0,0];
  for(const [, ,a,h] of plays){
    const s=a>prev[0]?0:1;
    n=(side===s?n:0)+a+h-prev[0]-prev[1];side=s;best[s]=Math.max(best[s],n);
    lead[0]=Math.max(lead[0],a-h);lead[1]=Math.max(lead[1],h-a);
    if(a!==h){if(leader&&Math.sign(a-h)!==leader)changes++;leader=Math.sign(a-h)}
    prev=[a,h];
  }
  return {best,changes,lead};
}

// A scenario, never an assertion about a team's final taxable payroll.
export function taxScenario(over:number,repeater:boolean){
  if(!Number.isFinite(over)||over<0||over>1e10)return null;
  let tax=0;
  for(let i=0;over>0;i++,over-=6064000){
    const rate=[1,1.25,3.5,4.75][i]??(4.75+0.5*(i-3));
    tax+=Math.min(over,6064000)*(rate+(repeater?2:0));
  }
  return Math.round(tax);
}
