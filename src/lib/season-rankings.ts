import { roster, SEASONS, type Directory, type TrackingFile } from './tracking';
import type { Player, MatchupRecord } from './types';
import type { LoadedDataset } from './provider';
import { teamName } from './nba-teams';

export const rankingSeasons = SEASONS.slice(0,4);
export const rankOrder = (metric:string) => ['defense','decline','stability'].includes(metric) ? 'asc' : 'desc';

export function seasonRankings(current:TrackingFile, previous:TrackingFile|undefined, directory:Directory): LoadedDataset {
  const {season,type,sourceUpdatedAt:updatedAt} = current.ref;
  if (previous && (previous.ref.type!==type || previous.ref.season!==rankingSeasons[rankingSeasons.indexOf(season)+1]))
    throw new Error('Invalid ranking comparison period');
  const teams = [...directory.codes].map(([id,code])=>({id:String(id), abbreviation:code,
    name:teamName(code,true),chineseName:teamName(code,false),logoUrl:''})).sort((a,b)=>a.name.localeCompare(b.name));
  const players:Player[] = roster([current],directory).map(({id,name,teams:codes,profile,espnId})=>{
    const primary=teams.find(t=>t.abbreviation===codes[0])!;
    return {height:'',weight:0,jerseyNumber:'',position:'Unknown',league:'NBA',...profile,
      id:String(id),name,shortName:profile?.shortName || name,chineseName:profile?.chineseName || name,
      aliases:[...profile?.aliases ?? [],...codes],teamId:primary.id,teamName:primary.name,
      teamAbbreviation:codes.join(' / '),teamIds:teams.filter(t=>codes.includes(t.abbreviation)).map(t=>t.id),
      headshotUrl:'',espnId};
  });
  const matchups:MatchupRecord[]=[];
  // The offense index contains each directional pair once. Stints and zero events stay separate.
  for (const file of previous?[current,previous]:[current]) {
    for (const rows of file.offense.values()) for (const r of rows) {
      matchups.push({id:file.ref.season+'-'+r[0]+'-'+r[1],season:file.ref.season,seasonType:type,
        league:'NBA',offensivePlayerId:String(r[0]),defensivePlayerId:String(r[1]),
        matchupPossessions:r[3]/10,points:r[4],assists:r[5],turnovers:r[6],
        fieldGoalsMade:r[8],fieldGoalAttempts:r[9],threePointMade:r[10],threePointAttempts:r[11],
        freeThrowsMade:r[12],freeThrowAttempts:r[13],updatedAt:file.ref.sourceUpdatedAt});
    }
  }
  const source='NBA Stats via SportsDataverse';
  const version=current.ref.sha256.slice(0,12);
  const state=directory.status==='live'?'live':'stale';
  return {dataset:{teams,players,matchups,seasons:rankingSeasons,playerStats:[],playtypes:[],teamPlaytypes:[],teamStats:[],
    source,updatedAt,mode:'live',manifest:{season,boxesThrough:directory.coverage?.season===season&&type==='regular'?directory.coverage.through:undefined,provider:'github-json',status:state,league:'NBA',isDemo:false,version,
      lastUpdated:updatedAt,playerCount:players.length,teamCount:teams.length,matchupRecordCount:current.ref.recordCount,playtypeRecordCount:0}},
    status:{provider:'github-json',state,version,isDemo:false,lastUpdated:updatedAt,coverage:source}};
}
