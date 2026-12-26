import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { results, combineSeason, season, archiveLogs } from './lib/season';
import { useTrackingData } from './lib/use-tracking';
import { SEASONS, trackingParams } from './lib/tracking';
import { useLocation, useSearchParams } from 'react-router-dom';
import { loadDataset, type LoadedDataset } from './lib/provider';
import { DEMO_DATA } from './lib/data';
import { parseFilters, filtersToSearch } from './lib/filters';
import type { Filters } from './lib/types';
import type { DataStatus } from './lib/providers/contracts';
import { Button } from './components/ui/button';
import { useLanguage } from './i18n';

export const readSetting=(key:string,fallback:string)=>{try{return localStorage.getItem(key)??fallback;}catch{return fallback;}};
export function saveSetting(key:string,value:string){try{localStorage.setItem(key,value);}catch{/* Restricted storage keeps this session functional. */}}
type Settings={theme:string;setTheme:(v:string)=>void;forceDemo:boolean;setForceDemo:(v:boolean)=>void;simulateError:boolean;setSimulateError:(v:boolean)=>void};
const SettingsContext=createContext<Settings|null>(null);
const DataContext=createContext<LoadedDataset|null>(null);
export function SettingsProvider({children}:{children:ReactNode}){
 const [theme,setThemeState]=useState(readSetting('cm-theme','system'));
 const [forceDemo,setForceDemo]=useState(readSetting('cm-demo','false')==='true');
 const [simulateError,setSimulateError]=useState(false);
 const setTheme=(v:string)=>{saveSetting('cm-theme',v);setThemeState(v);};
 return <SettingsContext.Provider value={{theme,setTheme,forceDemo,setForceDemo:(v)=>{saveSetting('cm-demo',String(v));setForceDemo(v);},simulateError,setSimulateError}}>{children}</SettingsContext.Provider>;
}
export function useSettings(){const value=useContext(SettingsContext);if(!value)throw new Error('Settings context missing');return value;}
export function SnapshotProvider({value,children}:{value:LoadedDataset;children:ReactNode}){
 return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
export function useData(){const value=useContext(DataContext);if(!value)throw new Error('Dataset context missing');return value.dataset;}
export function useDataStatus():DataStatus{const value=useContext(DataContext);if(!value)throw new Error('Dataset context missing');return value.status;}
export function DataGate({children,embedded=false,provideFeedback=false}:{children:ReactNode;embedded?:boolean;provideFeedback?:boolean}){
 const {forceDemo,setForceDemo,simulateError,setSimulateError}=useSettings(); const {language}=useLanguage();
 const {pathname,search}=useLocation();
 const params=trackingParams(new URLSearchParams(search));
 const requested=params.get('season')??season;
 const period=SEASONS.slice(0,4).includes(requested)?requested:season;
 const stage=params.get('type')==='playoffs'?'playoffs':'regular';
 const light=embedded || params.get('view')!=='classic';
 const original=useQuery({queryKey:['dataset',forceDemo,simulateError,light],queryFn:async()=>{if(simulateError)throw new Error('Simulated failure');return forceDemo?{dataset:DEMO_DATA,status:{provider:'mock' as const,state:'demo' as const,lastUpdated:DEMO_DATA.updatedAt,version:'demo-2026.09.22',coverage:'NBA · 3 archived demo seasons · 34 players',isDemo:true,message:'已在设置中选择内置演示数据。'}}:loadDataset(light);},retry:1,staleTime:300000});
 const preview=original.data?.dataset.manifest.provider==='github-json'&&!original.data.status.isDemo;
 const useStats=preview && !(period===season&&stage==='playoffs');
 const tracking=useTrackingData(period,stage,useStats);
 const schedule=useQuery({queryKey:['season-results'],queryFn:results,enabled:preview,staleTime:Infinity,retry:1});
 const needArchive=!!(preview && light && !embedded && period==='2025-26' && /^\/(daily|players\/)/.test(pathname));
 const archive=useQuery({queryKey:['daily-archive'],queryFn:archiveLogs,enabled:needArchive,staleTime:Infinity,retry:1});
 const scoped=useMemo(()=>needArchive&&archive.data&&original.data
   ? {...original.data,dataset:{...original.data.dataset,daily:archive.data}}:original.data,[needArchive,archive.data,original.data]);
 const active=tracking.files?.[0];
 const ready=useMemo(()=>scoped&&preview&&schedule.data&&(!useStats||active)?combineSeason(scoped,active,tracking.directory,schedule.data,period,stage):scoped,[scoped,preview,schedule.data,useStats,active,tracking.directory,period,stage]);
 const query={data:ready!,isPending:original.isPending||(needArchive&&archive.isPending)||(preview&&schedule.isPending)||(useStats&&tracking.pending),
  isError:original.isError||(needArchive&&archive.isError)||(preview&&schedule.isError)||(useStats&&(tracking.failed||tracking.unavailable)),
  refetch:()=>{void original.refetch();if(preview)void schedule.refetch();if(needArchive)void archive.refetch();if(tracking.failed||tracking.unavailable&&useStats)window.location.reload()}};

 if(embedded && provideFeedback && query.isPending)return <div role="status" className="scout-launcher">{language==='en'?'Loading Agent…':'正在加载助手…'}</div>;
 if(embedded && provideFeedback && query.isError)return <button className="scout-launcher" onClick={()=>void query.refetch()}>{language==='en'?'Retry Agent':'重新加载助手'}</button>;
 if(query.isPending)return embedded?null:<div className="loading-state" role="status" aria-label={language==='en'?'Loading data':'正在加载数据'}><div className="skeleton wide"/><div className="skeleton"/><div className="skeleton chart"/><span>{language==='en'?'Preparing matchup data…':'正在整理对位数据…'}</span><a className="duel-loading-link" href={import.meta.env.BASE_URL + (language === 'en' ? 'duel/en/' : 'duel/')}>{language === 'en' ? 'Open a lightweight matchup while the catalogue loads ↗' : '先看轻量对位示例，无需加载完整数据 ↗'}</a></div>;
 if(query.isError)return embedded?null:<section className="empty error" role="alert"><p className="eyebrow">DATA CONNECTION</p><h1>{language==='en'?'Data is temporarily unavailable':'暂时无法读取数据'}</h1><p>{language==='en'?'The connection failed or the data format is invalid. Retry, or switch to the built-in demo dataset.':'连接失败或数据格式不符合要求。你可以重试，或明确切换到内置演示数据继续探索。'}</p><div className="actions"><Button onClick={()=>{setSimulateError(false);void query.refetch();}}>{language==='en'?'Retry':'重试'}</Button><Button onClick={()=>{setSimulateError(false);setForceDemo(true);}}>{language==='en'?'Use demo data':'使用演示数据'}</Button></div></section>;
 const {dataset,status}=query.data;
 const {manifest}=dataset;
 const en=language==='en';
 const boxes=preview && /^\/(players?|daily)\/?$/.test(pathname) && stage==='regular' &&
   period===manifest.playerStatsSeason && !!manifest.boxesThrough && manifest.playerStatsRecordCount!=null && manifest.finalCount!=null;
 const badge=status.state==='live'?(language==='en'?'Live data':'实时数据'):status.state==='recently-updated'?(language==='en'?'Recently updated':'最近更新'):status.state==='stale'?(language==='en'?'Data quality warning':'数据质量警告'):(language==='en'?'Demo data':'演示数据');return <DataContext.Provider value={query.data}>{!embedded&&<div className="data-strip"><span className="mode-tag">{badge}</span><span className="data-source"><span>{status.isDemo?(language==='en'?'Product demo only; not official NBA tracking data.':'仅用于产品演示，不代表官方 NBA 追踪数据。'):(language==='en'?'NBA · PBPStats · ESPN':'NBA、PBPStats 与 ESPN')}</span></span>{boxes ? <>
   <span>{en?'Box scores':'技术统计'} · {period} / {manifest.playerStatsRecordCount} {en?'players':'位球员'} / {manifest.finalCount} {en?'final games':'场完赛'}</span>
   <span>{en?'Games through':'比赛截至'} {manifest.boxesThrough} {en?'(ET)':'（美东）'}</span>
   {manifest.advancedThrough && !pathname.startsWith('/daily') && <span>{en?'Possessions through':'回合截至'} {manifest.advancedThrough} {en?'(ET)':'（美东）'}</span>}
 </> : <><span>{language==='en'?'Published via GitHub JSON':'发布层：GitHub JSON'}</span><span>{active?(language==='en'?'Tracking · ':'直接对位 · '):(language==='en'?'Base catalogue · ':'基础目录 · ')}{dataset.manifest.season} / {active?.ref.playerCount??dataset.players.length} {language==='en'?'players':'位球员'} / {(active?.ref.recordCount??dataset.matchups.length).toLocaleString()} {language==='en'?'matchup records':'条对位记录'}</span><span>{language==='en'?'Updated':'更新'} {active?.ref.sourceUpdatedAt.slice(0,10)??status.lastUpdated.slice(0,10)} · {active?.ref.sha256.slice(0,8)??status.version}</span></>}{status.message&&<span title={status.message}>{language==='en'?'Fallback status':'备用状态'}</span>}</div>}{children}</DataContext.Provider>;
}
export function useFilters(){const [params,setParams]=useSearchParams();const loaded=useContext(DataContext);const firstPlayerId=loaded?.dataset.players[0]?.id;const seasons=loaded?.dataset.seasons;const scope=loaded?.dataset.manifest.season;const filters=useMemo(()=>parseFilters(params,scope&&seasons?.includes(scope)?[scope,...seasons]:seasons,firstPlayerId),[params,seasons,scope,firstPlayerId]);const update=useCallback((patch:Partial<Filters>,resetPage=true)=>{const next={...filters,...patch,...(resetPage&&!('page' in patch)?{page:1}:{})};const encoded=filtersToSearch(next);for(const k of ['opponent','a','b','leftPlayer','rightPlayer','teamA','teamB','view']){const v=params.get(k);if(v)encoded.set(k,v);}setParams(encoded,{replace:true});},[filters,params,setParams]);return {filters,update,params,setParams};}
