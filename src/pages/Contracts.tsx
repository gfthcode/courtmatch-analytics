import { compareNullable, groupKey as key, salaryRanks, teamFigures } from '../lib/contract-analysis';
import { PayrollLeaders } from './PayrollLeaders';
import { useLocation } from 'react-router-dom';
import { payload,taxScenario,type Finance,type Payroll } from '../lib/season';
import { CAP, SalaryVault } from './SalaryVault';
import { Club, Grid, Head, Metrics, Source, usePage } from './SeasonUI';
const money=(n?:number|null)=>n==null?'—':'$'+n.toLocaleString('en-US');
const years=Array.from({length:6},(_,i)=>(2026+i)+'–'+(27+i));

const cap=CAP['2026-27'];
export function Contracts(){return <><Source id="payroll" load={()=>payload('season-contracts')}>{(data,time)=><Ledger data={data} time={time}/>}</Source><SalaryVault/></>}
function Ledger({data,time}:{data:Finance;time:string}){
 const path=useLocation().pathname.replace(/\/$/,'');
 const {params,change,t,team}=usePage();
 const ab=Object.keys(data.totals).find(k=>k===params.get('team'))||'',q=params.get('q')||'';
 const compare=path==='/salary/compare',teams=path==='/salary/team-compare';
 const index=years.findIndex(y=>y===params.get('year'));
 const year=index<0?0:index, asc=params.get('sort')==='asc', byTeam=params.get('scope')==='team';
 const ranks=salaryRanks(data,year,byTeam);
 const list=data.contracts.filter(p=>(!ab||p.team===ab)&&p.name.toLowerCase().includes(q.trim().toLowerCase())&&(!params.has('ending')||p.years.slice(1).every(n=>n==null))&&(!params.has('active')||!p.inactive))
  .sort((a,b)=>compareNullable(a.years[year],b.years[year],asc)||a.name.localeCompare(b.name));
 const byKey=new Map(data.contracts.map(p=>[key(p),p]));
 const picks:Payroll[]=[];
 for(const id of (params.get('ids')||'').split(',')){
   const p=byKey.get(id);
   if(p&&!picks.some(row=>row.id===p.id))picks.push(p);
   if(picks.length===4)break;
 }
 const selected=picks.map(key);
 const activeTeams=Object.keys(data.totals).sort((a,b)=>Number(!!data.exceptions[a])-Number(!!data.exceptions[b])||data.totals[b][0]!-data.totals[a][0]!);
 const selectedTeam=ab||activeTeams[0];
 const otherTeams=activeTeams.filter(x=>x!==selectedTeam);
 const opponent=otherTeams.find(x=>x===params.get('other'))??(selectedTeam==='BOS'?otherTeams[0]:'BOS');
 const repeat=params.get('tax')==='repeat';
 const initial=data.exceptions[selectedTeam]?'':String(data.totals[selectedTeam][0]);
 const raw=params.get('payroll')??initial;
 const payroll=/^\d{1,11}$/.test(raw)&&Number(raw)<=1e10?Number(raw):null;
 const playerRows=(rows:Payroll[],editable=false,summary=false)=><Grid labels={[
   t('Player','球员'),t('Team','球队'),
   ...years.map((label,i)=><button className="sl-year" aria-pressed={i===year} key={label} onClick={()=>change({year:label,sort:year===i&&!asc?'asc':''})}>{label}{i===year?(asc?' ↑':' ↓'):''}</button>),
   t('Guaranteed left','剩余保障金额')
 ]}>
 {rows.map(p=>{
   const picked=selected.includes(key(p));
   const blocked=!picked&&(picks.length>=4||picks.some(x=>p.id===x.id));
   return <tr key={key(p)} className={picked?'is-selected':''}>
    <td className="sl-charge">{editable?<button className="sl-pick" aria-pressed={picked} disabled={blocked} onClick={()=>change({ids:(picked?selected.filter(id=>id!==key(p)):[...selected,key(p)]).join(',')})}>{picked?'✓ ':'＋ '}{p.name}</button>:p.name}
     {p.inactive&&<small>{t('Off roster','非在册')}</small>}
     {p.shared&&<small>{t('Split · all teams ','跨队分摊 · 各队合计 ')}{years[year]} · {money(data.playerTotals[p.id][year])}</small>}
    </td>
    <td>{team(p.team)}</td>
    {p.years.map((v,i)=><td key={i} className={summary&&v!=null&&v===Math.max(...rows.map(x=>x.years[i]??0))?'sl-hot':''}>
     {money(v)}
     {p.options[i]&&<small className="sl-rank">{p.options[i]==='team'?t('Team option','球队选项'):t('Player option','球员选项')}</small>}
     {i===year&&ranks.has(key(p))&&<small className="sl-rank">{byTeam?t('Team percentile ','队内百分位 '):t('League percentile ','联盟百分位 ')}{ranks.get(key(p))}</small>}
    </td>)}
    <td>{money(p.guaranteed)}</td>
   </tr>
 })}
 </Grid>;
 return <>
 <Head title={t('Salary vault','薪金仓库')} note={'2026–27 · Basketball Reference · '+time+t(' · USD. Published payroll and contractual salaries can differ from cap charges and cash paid.',' · 单位为美元。工资单和合同金额可能与工资帽占用、实际发放金额不同。')} links={[[ '/salary',t('Payroll','球队工资单')],['/salary/player',t('Contracts','多年合同')],['/salary/compare',t('Compare players','球员薪资对比')],['/salary/team-compare',t('Compare teams','球队薪资对比')]]}/>
 <Metrics items={[[t('Cap','工资帽'),money(cap.cap)],[t('Tax threshold','奢侈税线'),money(cap.tax)],[t('First apron','第一土豪线'),money(cap.apron1)],[t('Second apron','第二土豪线'),money(cap.apron2)]]}/>
 {path==='/salary'&&<PayrollLeaders data={data} threshold={cap.tax} repeat={repeat}/>}
 {path!=='/salary/player'&&!compare&&Object.entries(data.exceptions).map(([code,other])=>
   <p className="sl-box" key={code}>* {team(code)} · {t('Conflicting payrolls','工资单总额存在差异')} · <a href={'https://www.basketball-reference.com/contracts/'+code+'.html'}>{t('Team ledger','球队明细')} {money(data.totals[code][0])} ↗</a> · <a href="https://www.basketball-reference.com/contracts/">{t('League index','联盟总表')} {money(other[0])} ↗</a> · {t('Excluded from rankings and automatic tax estimates.','未参与排名和自动税额测算。')}</p>)}
 <div className="sl-bar"><Club value={teams?selectedTeam:ab} all={!teams} onChange={team=>change({team,payroll:''})}/>{!teams&&<><label>{t('Search player','搜索球员')}<input type="search" value={q} onChange={e=>change({q:e.target.value})}/></label><button aria-pressed={params.has('ending')} onClick={()=>change({ending:params.has('ending')?'':1})}>{t('Last listed year','仅本季列薪')}</button><button aria-pressed={params.has('active')} onClick={()=>change({active:params.has('active')?'':1})}>{t('Active only','仅在册')}</button></>}{teams&&<Club label={t('Opponent','对比球队')} value={opponent} codes={otherTeams} onChange={other=>change({other})}/>}</div>
 {compare?<><div className="sl-tabs">{picks.map(p=><button key={key(p)} onClick={()=>change({ids:selected.filter(x=>x!==key(p)).join(',')})}>{p.name} ×</button>)}<button onClick={()=>change({ids:''})}>{t('Reset','清空')}</button></div>{picks.length>=2?playerRows(picks,false,true):<p>{t('Select 2–4 different players. Each row is the amount owed by that team.','请在下表选择 2–4 名不同球员，可跨球队选择。每行仅比较对应球队承担的金额。')}</p>}</>:path!=='/salary/player'&&<>
 <Grid labels={[t('Team','球队'),...years,t('Top three share','前三薪资占比'),t('Above tax line','超税线金额'),t('Off-roster','非在册薪资')]}>
 {activeTeams.filter(c=>teams?[selectedTeam,opponent].includes(c):!ab||ab===c).map(c=>{
  const row=teamFigures(data,c,cap.tax,repeat);
  return <tr key={c}><td><button onClick={()=>change({team:c,payroll:'',other:teams?selectedTeam:undefined})}>{team(c)}{row.disputed?' *':''}</button></td>
   {data.totals[c].map((n,i)=><td key={i} className={data.exceptions[c]&&data.exceptions[c][i]!==n?'sl-issue':''}>{money(n)}</td>)}
   <td>{row.disputed||row.share==null?'—':row.share.toFixed(1)+'%'}</td>
   <td>{money(row.disputed?null:Math.max(0,row.current-cap.tax))}</td><td>{money(row.inactive)}</td></tr>
 })}</Grid>
 <section className="sl-box"><h2>{team(selectedTeam)} · {t('Tax scenario','奢侈税测算')}</h2>
 <div className="sl-bar"><label>{t('Assumed taxable payroll','假设计税工资')}<input style={{width:'165px'}} type="number" min={0} max={10000000000} value={payroll??''} onChange={e=>change({payroll:e.target.value||'blank'})}/></label><button aria-pressed={repeat} onClick={()=>change({tax:repeat?'':'repeat'})}>{t('Repeater','重复纳税')}</button>
 <strong>{t('Estimated tax','预计税额')} {money(payroll==null?null:taxScenario(Math.max(0,payroll-cap.tax),repeat))}</strong></div>
 <p>{t('Edit the payroll to model a different amount. A disputed payroll requires manual entry. $6.064M brackets, normal or repeater rates. Final taxable payroll, actual cash paid and available exceptions are unverified.','工资单金额可编辑，来源冲突时需手动填写。按每档 606.4 万美元、普通或重复纳税规则估算。最终计税工资、实发与球队可用特例尚未核实。')}</p>
 <details><summary>{t('Off-roster commitments and restrictions','非在册合同与限制条款')}</summary>
 {(data.inactive[selectedTeam]||[]).map((p,i)=><p key={i}>{p.name} {p.years.map(money).join(' · ')}</p>)}
 {data.inactive[selectedTeam].length===0&&<p>{t('No separate off-roster charges listed.','未列出非在册合同。')}</p>}
 <p>{t('Off-roster obligations are listed separately and must not be added again. Their precise cap treatment requires the transaction terms.','非在册合同已单列，不能重复加总。死钱的具体工资帽处理仍需核查交易条款。')}</p>
 <p>{t('Mid-level exceptions · non-taxpayer $15.044M, taxpayer $6.064M, room $9.366M. Apron rules can restrict matching incoming salary, combining contracts and use of exceptions.','中产特例 · 非纳税球队 1,504.4 万、纳税球队 606.4 万、空间中产 936.6 万美元。触及土豪线会影响交易配平、打包合同及特例使用。')}</p></details></section></>}
 {!teams&&<section id="salary-fields"><h2>{t('Contract schedule','合同明细')} · {list.length}</h2><p>{t('Dashes are unreported amounts. No future amount does not confirm free agency. Guarantees are for the remaining contract.','横线表示未列金额，不能据此断定成为自由球员。保障金额为合同剩余保障总额。')}</p>
 <div className="sl-bar"><label>{t('Sort year','排序赛季')}<select value={years[year]} onChange={e=>change({year:e.target.value,sort:''})}>{years.map(y=><option key={y}>{y}</option>)}</select></label>
 <button aria-pressed={byTeam} onClick={()=>change({scope:byTeam?'':'team'})}>{byTeam?t('Team percentiles','队内百分位'):t('League percentiles','联盟百分位')}</button></div>
 <p>{t('Click a season to sort. Percentiles use only listed active charges in that year. Split contracts show a separate combined amount below the name.','点击年份排序。百分位只统计所选赛季列有金额的在册合同。跨队球员在姓名下另列该季各队合计金额。')}</p>
 {list.length?playerRows(list,compare):<p role="status">{t('No matching charges.','没有符合条件的合同。')}</p>}</section>}
 <nav className="sl-links" id="salary-sources"><a href="https://www.basketball-reference.com/contracts/players.html">Basketball Reference ↗</a><a href="https://www.nba.com/news/2026-27-salary-cap">{t('NBA thresholds','NBA 官方工资线')} ↗</a><a href="https://legionreport.com/nba-luxury-tax-and-aprons/">{t('Tax assumptions','税率与测算假设')} ↗</a></nav>
 </>;
}
