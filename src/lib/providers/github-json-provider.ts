import { seasonCoverage, publishedManifest, releaseFile } from '../published';
import { z } from 'zod';
import { photoFields, photoIds } from '../player-photos';
import type { Dataset } from '../types';
import { getHeadToHeadMatchup, getPlayerById, getPlayerMatchups, searchPlayers } from '../api';
import type { BasketballDataProvider, DataStatus } from './contracts';
import { dailyGameLogSchema, matchupSchema, playerSchema, playerStatsSchema, playtypeSchema, teamPlaytypeSchema, teamSchema, teamStatsSchema } from './schemas';

const manifestSchema=z.object({...photoFields,seasonPreview:seasonCoverage.optional(),provider:z.literal('github-json'),status:z.enum(['live','recently-updated','stale','demo']),league:z.literal('NBA'),lastUpdated:z.string(),version:z.string(),coverage:z.string(),players:z.string(),teams:z.string(),matchups:z.string(),playerStats:z.string().optional(),playerStatsSource:z.string().optional(),playerStatsSeason:z.string().optional(),playerStatsRecordCount:z.number().nonnegative().optional(),seasonDataVersion:z.string().optional(),playerStatsSourceUpdatedAt:z.string().optional(),playerStatsSeasonSourceUpdatedAt:z.string().optional(),daily:z.string().optional(),dailyRecordCount:z.number().nonnegative().optional(),dailySourceUpdatedAt:z.string().optional(),positionMappingRate:z.number().nonnegative().max(100).optional(),positionUnknownCount:z.number().nonnegative().optional(),refreshMode:z.string().optional(),dataQualityCheckedAt:z.string().optional(),nbaStatsDataThrough:z.string().optional(),nbaStatsDataAgeDays:z.number().nullable().optional(),staleReasons:z.array(z.string()).optional(),sourceAgeDays:z.record(z.string(),z.number().nullable()).optional(),playtypes:z.string().optional(),playerPlaytypesSourceUpdatedAt:z.string().optional(),teamPlaytypes:z.string().optional(),teamPlaytypeRecordCount:z.number().nonnegative().optional(),teamPlaytypesSourceUpdatedAt:z.string().optional(),teamStats:z.string().optional(),teamStatsSource:z.string().optional(),teamStatsSeason:z.string().optional(),teamStatsRecordCount:z.number().nonnegative().optional(),teamStatsSourceUpdatedAt:z.string().optional(),teamStatsSeasonSourceUpdatedAt:z.string().optional(),playerCount:z.number().nonnegative(),matchupRecordCount:z.number().nonnegative(),playtypeRecordCount:z.number().nonnegative().optional(),isDemo:z.boolean()});
async function json(url:string,signal:AbortSignal){const response=await fetch(url,{headers:{Accept:'application/json'},signal,cache:'no-cache'});if(!response.ok)throw new Error(`数据请求失败 (${response.status})`);return response.json();}
export class GithubJsonProvider implements BasketballDataProvider {
  private manifest?:z.infer<typeof manifestSchema>;private dataset?:Dataset;
  constructor(private readonly baseUrl:string,private readonly light=false){}
  private url(file:string){return `${this.baseUrl.replace(/\/$/,'')}/${file.replace(/^\//,'')}`;}
  private async loadManifest(){
    if (!this.manifest) this.manifest=manifestSchema.parse(await publishedManifest(this.baseUrl.replace(/\/$/,'')));
    return this.manifest;
  }
  private async load(){if(this.dataset)return;const manifest=await this.loadManifest();const controller=new AbortController();const timeout=window.setTimeout(()=>controller.abort(),20000);try{
    const get=(filename:string)=>manifest.seasonPreview
      ? releaseFile(filename.slice(0,-5),this.baseUrl.replace(/\/$/,''))
      : json(this.url(filename),controller.signal);
    const [players,teams,matchups,playerStats,daily,archive,teamPlaytypes,teamStats,current]=await Promise.all([
      get(manifest.players).then(value=>z.array(playerSchema).parse(value)),get(manifest.teams).then(value=>z.array(teamSchema).parse(value)),
      this.light?Promise.resolve([]):get(manifest.matchups).then(value=>z.array(matchupSchema).parse(value)),
      manifest.playerStats?get(manifest.playerStats).then(value=>z.array(playerStatsSchema).parse(value)):Promise.resolve([]),
      manifest.daily&&!this.light?get(manifest.daily).then(value=>z.array(dailyGameLogSchema).parse(value)):Promise.resolve([]),
      manifest.playtypes?get(manifest.playtypes).then(value=>z.array(playtypeSchema).parse(value)):Promise.resolve([]),
      manifest.teamPlaytypes?get(manifest.teamPlaytypes).then(value=>z.array(teamPlaytypeSchema).parse(value)):Promise.resolve([]),
      manifest.teamStats?get(manifest.teamStats).then(value=>z.array(teamStatsSchema).parse(value)):Promise.resolve([]),
      manifest.seasonPreview?get('season-styles.json').then(value=>z.object({rows:z.array(playtypeSchema),teamUpdated:z.iso.datetime({offset:true})}).parse(value)):Promise.resolve(null),
    ]);
    const playtypes=archive.concat(current?.rows??[]);
    const state=manifest.status==='recently-updated'?'stale':manifest.status;const images = photoIds(manifest);this.dataset={players:players.map(p=>({...p,espnId:images.get(Number(p.id))})),teams,matchups,playerStats,daily,playtypes,teamPlaytypes,teamStats,manifest:{provider:manifest.provider,boxesThrough:manifest.seasonPreview?.through,advancedThrough:manifest.seasonPreview?.advancedThrough,finalCount:manifest.seasonPreview?.counts.finals,status:state,league:'NBA',season:[...new Set(matchups.map(row=>row.season))].sort().reverse()[0]??'',lastUpdated:manifest.lastUpdated,version:manifest.version,playerCount:manifest.playerCount,matchupRecordCount:manifest.matchupRecordCount,playtypeRecordCount:manifest.playtypeRecordCount??playtypes.length,dailyRecordCount:manifest.dailyRecordCount??daily.length,playerStatsSourceUpdatedAt:manifest.playerStatsSourceUpdatedAt,playerStatsSource:manifest.playerStatsSource,playerStatsSeason:manifest.playerStatsSeason,playerStatsRecordCount:manifest.playerStatsRecordCount,playerStatsSeasonSourceUpdatedAt:manifest.playerStatsSeasonSourceUpdatedAt,dailySourceUpdatedAt:manifest.dailySourceUpdatedAt,positionMappingRate:manifest.positionMappingRate,positionUnknownCount:manifest.positionUnknownCount,refreshMode:manifest.refreshMode,dataQualityCheckedAt:manifest.dataQualityCheckedAt,staleReasons:manifest.staleReasons,sourceAgeDays:manifest.sourceAgeDays,playerPlaytypesSourceUpdatedAt:manifest.playerPlaytypesSourceUpdatedAt,teamPlaytypeRecordCount:manifest.teamPlaytypeRecordCount??teamPlaytypes.length,teamPlaytypesSourceUpdatedAt:manifest.teamPlaytypesSourceUpdatedAt,adjustedStylesUpdatedAt:current?.teamUpdated,teamStatsRecordCount:manifest.teamStatsRecordCount??teamStats.length,teamStatsSourceUpdatedAt:manifest.teamStatsSourceUpdatedAt,teamStatsSource:manifest.teamStatsSource,teamStatsSeason:manifest.teamStatsSeason,teamStatsSeasonSourceUpdatedAt:manifest.teamStatsSeasonSourceUpdatedAt,teamCount:teams.length,isDemo:manifest.isDemo,source:`GitHub JSON · ${this.baseUrl}`},source:`GitHub JSON · ${this.baseUrl}`,updatedAt:manifest.lastUpdated,mode:manifest.isDemo?'demo':'live',seasons:[...new Set(matchups.map(row=>row.season))].sort().reverse()};}finally{window.clearTimeout(timeout);}}
  async getDataset(){
    await this.load();
    // Preserve the source coverage date separately from the file publication time.
    if (this.manifest) {
      this.dataset!.manifest.nbaStatsDataThrough = this.manifest.nbaStatsDataThrough;
      this.dataset!.manifest.nbaStatsDataAgeDays = this.manifest.nbaStatsDataAgeDays;
    }
    return this.dataset!;
  }
  async getDataStatus():Promise<DataStatus>{const m=await this.loadManifest();return {provider:'github-json',state:m.status,lastUpdated:m.lastUpdated,version:m.version,coverage:m.coverage,isDemo:m.isDemo};}
  async getPlayers(){return (await this.getDataset()).players;}
  async getTeams(){return (await this.getDataset()).teams;}
  async getMatchups(){return (await this.getDataset()).matchups;}
  async getPlayerById(id:string){return getPlayerById(await this.getDataset(),id);}
  async searchPlayers(query:string){return searchPlayers(await this.getDataset(),query);}
  async getPlayerStats(){return (await this.getDataset()).playerStats;}
  async getPlayerMatchups(playerId:string,filters={}){return getPlayerMatchups(await this.getDataset(),playerId,filters);}
  async getHeadToHead(playerA:string,playerB:string,filters={}){return getHeadToHeadMatchup(await this.getDataset(),playerA,playerB,filters);}
  async getPlayerPlayTypes(){return (await this.getDataset()).playtypes;}
  async getTeamStats(){return (await this.getDataset()).teamStats;}
  async getTeamPlayTypes(teamId:string,filters:Partial<import('../types').Filters>={}){return (await this.getDataset()).teamPlaytypes.filter(row=>row.teamId===teamId&&(!filters.season||row.season===filters.season)&&(!filters.type||row.seasonType===filters.type));}
  async getDataManifest(){return (await this.getDataset()).manifest;}
}
