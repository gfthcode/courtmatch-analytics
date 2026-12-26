import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { useLanguage } from '../i18n';
import { teams,teamName } from '../lib/nba-teams';
import { catalogue } from '../lib/season';
import { useSettings } from '../state';
import type { ReactNode } from 'react';
import './season.css';

export function usePage(){
 const en=useLanguage().language==='en';
 const [params,replace]=useSearchParams();
 const change=(patch:Record<string,string|number|undefined>)=>{
   const next=new URLSearchParams(params);
   for(const [k,v] of Object.entries(patch))if(v===undefined||v==='')next.delete(k);else next.set(k,String(v));
   replace(next,{replace:true});
 };
 return {en,t:(eng:string,zh:string)=>en?eng:zh,params,change,team:(ab:string)=>teamName(ab,en)};
}
export function Source<T>({load,id,children}:{id:string;load:()=>Promise<T>;children:(value:T,checked:string)=>ReactNode}){
 const {t}=usePage();const {forceDemo,simulateError}=useSettings();
 const paused=forceDemo||import.meta.env.VITE_DATA_MODE==='demo';
 const q=useQuery({queryKey:['season',id],enabled:!paused&&!simulateError,queryFn:async()=>({value:await load(),stamp:(await catalogue()).checkedAt}),retry:1,staleTime:Infinity});
 if(paused)return <p className="sl-box">{t('Exit demo mode to view verified season data.','退出演示模式后可查看核验过的赛季数据。')}</p>;
 if(q.isError||simulateError)return <section role="alert" className="sl-box">{t('Data unavailable or version mismatch.','数据不可用或版本不匹配。')} <button onClick={()=>window.location.reload()}>{t('Reload','重新加载')}</button></section>;
 if(!q.data)return <div className="sl-box" role="status">{t('Loading season data…','正在读取赛季数据…')}</div>;
 return <div className="sl">{children(q.data.value,q.data.stamp.slice(0,10))}</div>;
}
export function Head({title,note,links}:{title:string;note:string;links?:[string,string][]}){
 return <header className="sl-head"><span className="eyebrow">COURTMATCH &nbsp; / &nbsp; NBA</span><h1>{title}</h1><p>{note}</p>{links&&<nav className="sl-tabs">{links.map(([to,s])=><Link key={to} to={to}>{s} ↗</Link>)}</nav>}</header>
}
export const num=(n?:number|null,d=1)=>n==null||!Number.isFinite(n)?'—':n.toFixed(d);
export function Club({value,onChange,all=false,label,codes=Object.keys(teams)}:{value:string;onChange:(s:string)=>void;all?:boolean;label?:string;codes?:string[]}){
 const {t,team}=usePage();
 return <label>{label||t('Team','球队')}<select value={value} onChange={e=>onChange(e.target.value)}>{all&&<option value="">{t('All teams','全部球队')}</option>}{codes.map(c=><option key={c} value={c}>{team(c)}</option>)}</select></label>
}
export function Grid({labels,children}:{labels:ReactNode[];children:ReactNode}){
 return <div className="sl-table" tabIndex={0}><table><thead><tr>{labels.map((s,i)=><th scope="col" key={i}>{s}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
}
export function Metrics({items}:{items:[string,ReactNode][]}){
 return <div className="sl-metrics">{items.map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
}
