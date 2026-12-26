import { useEffect, useRef } from 'react';
import { compareNullable, teamFigures, views, type RankView } from '../lib/contract-analysis';
import type { Finance } from '../lib/season';
import { usePage } from './SeasonUI';

export function PayrollLeaders({data,threshold,repeat}:{data:Finance;threshold:number;repeat:boolean}) {
 const {t,change,params,team}=usePage();
 const titles:Record<RankView,string>={
  current:t('Current payroll','本季薪资'),next:t('Next season','下季薪资'),
  tax:repeat?t('Tax estimate · repeater','重复纳税测算'):t('Tax estimate','奢侈税测算'),
  share:t('Top three share','前三薪资占比'),last:t('Last listed year','末年列薪'),inactive:t('Off-roster','非在册薪资'),
 };
 const view=views.find(v=>v===params.get('rank'))??'current';
 const list=Object.keys(data.totals).map(team=>teamFigures(data,team,threshold,repeat))
   .filter(x=>!x.disputed&&x[view]!=null).sort((a,b)=>compareNullable(a[view],b[view],false)||a.club.localeCompare(b.club));
 const max=list[0]?.[view]??0;
 const switcher=useRef<HTMLDivElement>(null);
 const last=useRef(0);
 const activate=(index:number)=>{
   const button=switcher.current?.querySelectorAll('button')[index];
   if(!button)return;
   button.focus({preventScroll:true});
   change({rank:views[index]});
 };
 useEffect(()=>{
   const nav=switcher.current;
   const wheel=(e:WheelEvent)=>{
     if (e.ctrlKey||e.metaKey||Math.abs(e.deltaY)<3||!nav?.contains(document.activeElement))return;
     const next=views[views.indexOf(view)+(e.deltaY>0?1:-1)];
     if(!next)return;
     e.preventDefault();
     if(Date.now()-last.current>280){nav.querySelectorAll('button')[views.indexOf(next)].click();last.current=Date.now()}
   };
   nav?.addEventListener('wheel',wheel,{passive:false});
   return ()=>nav?.removeEventListener('wheel',wheel);
 },[view]);
 return <section className="sl-box">
  <h2>{t('Team salary rankings','球队薪资排名')}</h2>
  <div className="sl-tabs" ref={switcher} onKeyDown={event=>{
    if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();
    const focused=Array.from(event.currentTarget.querySelectorAll('button')).indexOf(event.target as HTMLButtonElement);
    activate(((focused<0?views.indexOf(view):focused)+(event.key==='ArrowRight'?1:-1)+views.length)%views.length);
  }}>{views.map(key=><button key={key} aria-pressed={view===key} onClick={()=>activate(views.indexOf(key))}>{titles[key]}</button>)}</div>
  <p>{t('Choose a metric, then use the wheel or arrow keys. Choose a team to filter its ledger.','选中指标后，可滚动鼠标或用左右键切换。点击球队筛选工资单。')}</p>
  {view==='tax'&&<p>{t('Estimates use reported payroll and the tax setting below. Actual tax bills can differ.','按公布的工资单和下方纳税模式估算，实际税单可能不同。')}</p>}
  {view==='last'&&<p>{t('Current active salaries without a listed future amount. Free agency is unconfirmed.','只统计在册且后五年均未列金额的本季薪资，不能据此认定球员将成为自由球员。')}</p>}
  {view==='share'&&<p>{t('Three largest active team charges divided by the full payroll.','在册球员中最高三笔本队承担金额，除以本队工资单总额。')}</p>}
  <div className="sl-pay-leaders">{list.map(row=>{
    const value=row[view]!;
    return <button key={row.club} aria-pressed={row.club===params.get('team')} onClick={()=>change({team:params.get('team')===row.club?'':row.club,payroll:''})}>
     <span>{1+list.findIndex(x=>x[view]===value)} · {team(row.club)}</span>
     <i aria-hidden="true"><b style={{width:(max?100*value/max:0)+'%'}}/></i>
     <strong>{view==='share'?value.toFixed(1)+'%':'$'+value.toLocaleString('en-US')}</strong>
    </button>
  })}</div>
  <p>{list.length} {t('teams with matching payrolls. Teams with conflicting amounts are excluded.','支球队参与排名。总额存在来源差异的球队不参与排名。')}</p>
 </section>
}
