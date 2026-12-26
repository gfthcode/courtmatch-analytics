import { Link, useLocation } from 'react-router-dom';
import { payload, type Newswire } from '../lib/season';
import { Club,Grid,Head,Source,usePage } from './SeasonUI';

const places:Record<string,string>={
 USA:'美国',Latvia:'拉脱维亚',Nicaragua:'尼加拉瓜',Guinea:'几内亚',Russia:'俄罗斯',Lithuania:'立陶宛','South Sudan':'南苏丹','Democratic Republic of Congo':'刚果（金）',Estonia:'爱沙尼亚',Nigeria:'尼日利亚',Italy:'意大利',Cameroon:'喀麦隆',Congo:'刚果（布）',Bahamas:'巴哈马',Mexico:'墨西哥',Senegal:'塞内加尔',Greece:'希腊',Israel:'以色列',Australia:'澳大利亚',Portugal:'葡萄牙',Serbia:'塞尔维亚',France:'法国','Bosnia & Herzegovina':'波黑',Netherlands:'荷兰','Czech Republic':'捷克',Canada:'加拿大',England:'英格兰',Georgia:'格鲁吉亚','Dominican Republic':'多米尼加共和国',Finland:'芬兰',Türkiye:'土耳其','New Zealand':'新西兰',Japan:'日本',Switzerland:'瑞士',Sweden:'瑞典',Jamaica:'牙买加',Ukraine:'乌克兰',Slovenia:'斯洛文尼亚',Germany:'德国',Croatia:'克罗地亚',Belgium:'比利时',Brazil:'巴西',Austria:'奥地利',Spain:'西班牙'};
const body:Record<string,string>={Abdomen:'腹部',Elbow:'肘部',Shoulder:'肩部','Lower Leg':'小腿',Ankle:'脚踝',Nose:'鼻部',Hip:'髋部',Hand:'手部',Personal:'个人原因',Foot:'足部',Quadriceps:'股四头肌',Back:'背部',Achilles:'跟腱',Thumb:'拇指',Calf:'小腿',Finger:'手指',Groin:'腹股沟',Knee:'膝盖',Wrist:'手腕',Pectoral:'胸部',Leg:'腿部',Concussion:'脑震荡',Toe:'脚趾',Oblique:'腹斜肌',Hamstring:'腿筋',Illness:'疾病',Teeth:'牙齿',Heel:'脚跟'};
const actions:Record<string,string>={Signed:'签约',Waived:'裁员','Re-signed':'续约',Acquired:'交易引进',Traded:'交易送出',Claimed:'认领',Converted:'合同转换',Assigned:'下放'};
export function LeagueWire(){return <Source id="wire" load={()=>payload('season-wire')}>{(data,time)=><Feed data={data} time={time}/>}</Source>}
function Feed({data,time}:{data:Newswire;time:string}){
 const {params,change,t,team,en}=usePage();
 const path=useLocation().pathname.replace(/\/$/,'');
 const med=path==='/injury',moves=path==='/transactions',bio=!med&&!moves;
 const ab=params.get('team')||'',q=params.get('q')||'',filter=params.get('filter')||'';
 const matches=(tm:string,name:string)=>(!ab||ab===tm)&&name.toLowerCase().includes(q.toLowerCase());
 const stamp=(date:string)=>new Date(date).toLocaleString(en?'en-GB':'zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'medium',timeStyle:'short'});
 const nba=med&&params.get('feed')!=='espn';
 const archived=nba&&params.get('edition')==='previous';
 const report=archived?data.previous:data;
 const dates=[...new Set([...report.official,...report.pending].map(p=>p.date))].sort();
 const day=nba&&dates.includes(params.get('day')||'')?params.get('day')||'':'';
 const reason=nba?params.get('reason')||'':'';
 const reasons:Record<string,string>={injury:t('Injury or illness','伤病或疾病'),'two-way':t('G League · two-way','发展联盟 · 双向合同'),assignment:t('G League · assignment','发展联盟 · 下放'),personal:t('Personal reasons','个人原因'),away:t('Not with team','未随队')};
 const tag=med&&!nba?params.get('tag')||'':'';
 const projections:Record<string,string>={OUT:t('Out','缺阵'),GTD:t('Game-time decision','赛前决定'),OFS:t('Out for season','赛季报销')};
 const submitted=report.official.filter(p=>!day||p.date===day);
 const official=submitted.filter(p=>(!filter||p.status===filter)&&(!reason||p.reason===reason));
 const pending=report.pending.filter(p=>(!day||day===p.date)&&(!ab||ab===p.team));
 const waiting=nba&&pending.length>0&&!submitted.some(p=>!ab||ab===p.team);
 const list=official.filter(p=>matches(p.team,p.name));
 const statuses:Record<string,string>={Available:'可以出战',Questionable:'出战成疑',Probable:'大概率出战',Doubtful:'不太可能出战',Out:'缺阵','Day-To-Day':'每日观察'};
 const label=(k:string)=>med?t(k,statuses[k]||'未确认'):t(k,actions[k]??'其他');
 const options=nba?[...new Set(report.official.map(p=>p.status))]:med?['Out','Day-To-Day']:Object.keys(actions);
 const people=data.bio.filter(p=>matches(p.team,p.name));
 const counts=new Map<string,number>();
 for(const p of people)counts.set(p.birth||'-',(counts.get(p.birth||'-')??0)+1);
 const place=(s?:string|null)=>!s||s==='-'?t('Unknown','未核实'):t(s,places[s]||'未核实');
 const featured=bio?people.filter(p=>!filter||(p.birth||'-')===filter):[];
 const estimates=data.injuries.filter(p=>(!tag||p.fantasy===tag)&&(!filter||p.status===filter));
 const bars=new Map<string,number>();
 for(const entry of (nba?official:estimates))bars.set(entry.team,(bars.get(entry.team)||0)+1);
 const maximum=Math.max(1,...bars.values());
 const injuries=estimates.filter(p=>matches(p.team,p.name)).sort((a,b)=>b.date.localeCompare(a.date));
 const trades=data.moves.filter(p=>matches(p.team,p.players)&&(!filter||p.action===filter));
 const source=med?'https://www.espn.com/nba/injuries':moves?'https://www.espn.com/nba/transactions':'https://www.espn.com/nba/teams';
 return <>
 <Head title={med?t('Injury report','伤病报告'):moves?t('Transactions','交易与签约'):t('Player birthplaces','球员出生地分布')}
 note={nba?t('NBA official report · Only submitted player designations are shown. A missing name does not confirm availability.','NBA 官方报告 · 仅展示已提交的出场状态。名单未列出不代表确认出场。'):med?t('ESPN · Estimated return dates are third-party projections. For official game designations see the NBA report.','ESPN · 预计复出为第三方预测，实际出场状态以 NBA 官方报告为准。'):moves?t('ESPN · Selected 2026 signings, moves and waivers. Open the source for full trade terms.','ESPN · 2026 年签约、交易和裁员摘要。交易涉及的全部筹码和合同细节请查看原始记录。'):t('ESPN team rosters · Birth country or region only. Nationality and national team are not inferred.','ESPN 球队名册 · 按出生国家或地区统计，国籍和代表队均未推断。')}
 links={[[ '/news',t('News','新闻')],['/injury',t('Injuries','伤病')],['/transactions',t('Transactions','交易')],['/country',t('Birthplaces','出生地')]]}/>
 {med&&<div className="sl-tabs"><button aria-pressed={nba} onClick={()=>change({feed:'',filter:'',day:'',tag:'',reason:''})}>{t('NBA official status','NBA 官方状态')}</button><button aria-pressed={!nba} onClick={()=>change({feed:'espn',edition:'',filter:'',day:'',tag:'',reason:''})}>{t('ESPN return estimates','ESPN 预计复出')}</button></div>}
 {nba&&<div className="sl-tabs">
  <button aria-pressed={!archived} onClick={()=>change({edition:'',day:'',filter:'',reason:''})}>{t('Latest snapshot','最新快照')}</button>
  <button aria-pressed={archived} onClick={()=>change({edition:'previous',day:'',filter:'',reason:''})}>{t('Previous snapshot','上期快照')}</button>
  <span>{archived?t('Archive · ','历史记录 · '):''}{stamp(report.officialAt)} {t('Beijing','北京时间')}</span>
 </div>}
 <div className="sl-bar"><Club all value={ab} onChange={team=>change({team,filter:''})}/>
 <label>{t('Player','球员')}<input type="search" value={q} onChange={e=>change({q:e.target.value})}/></label>
 {!bio&&<label>{t('Category','分类')}<select value={filter} onChange={e=>change({filter:e.target.value})}><option value="">{t('All','全部')}</option>{options.map(k=><option key={k} value={k}>{label(k)}</option>)}</select></label>}
 {nba&&<label>{t('Reason','原因')}<select value={reason} onChange={e=>change({reason:e.target.value})}><option value="">{t('All','全部')}</option>{[...new Set(report.official.map(p=>p.reason))].map(k=><option key={k} value={k}>{reasons[k]}</option>)}</select></label>}
 {nba&&<label>{t('Game date · ET','美东比赛日')}<select value={day} onChange={e=>change({day:e.target.value})}><option value="">{t('All dates','所有日期')}</option>{dates.map(k=><option key={k}>{k}</option>)}</select></label>}
 {med&&!nba&&<label>{t('ESPN designation','预测标签')}<select value={tag} onChange={e=>change({tag:e.target.value})}><option value="">{t('All','全部')}</option>{Object.entries(projections).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}
 <button onClick={()=>change({q:'',team:'',filter:'',day:'',tag:'',reason:''})}>{t('Reset','重置')}</button></div>
 {nba&&pending.length>0&&<details className="sl-box" open={pending.length<=3}>
  <summary>{t('Awaiting a team report','球队待提交报告')} · {pending.length} {t('teams','支球队')} · {[...new Set(pending.map(p=>p.date))].join(' / ')} {t('ET','美东')}</summary>
  {pending.map(p=>team(p.team)).join(' / ')}
 </details>}
 {waiting&&<p className="sl-box" role="status">{t('All selected teams are awaiting reports. Availability is unknown.','所选球队均待提交报告，暂无法确认球员出场状态。')}</p>}
 {med&&!waiting&&<section className="sl-box">
  <h2>{t('Reports by team','各队报告条数')} · {t('Out in selection','当前筛选中缺阵')} {(nba?list:injuries).filter(p=>p.status==='Out').length} · {nba?t('Questionable','出战成疑'):t('Day-to-day','每日观察')} {(nba?list:injuries).filter(p=>p.status===(nba?'Questionable':'Day-To-Day')).length}</h2>
  <p>{t('Bars include all teams matching the selected dates and categories. Choose a team to see its reports.','图表按所选日期和分类统计全部球队，包含缺阵以外的出场状态。点击球队查看明细。')}</p>
  <div className="sl-pay-leaders sl-wire-teams">{[...bars].sort((a,b)=>b[1]-a[1]).map(([k,count])=><button key={k} aria-pressed={ab===k} onClick={()=>{change({team:ab===k?'':k,q:''});requestAnimationFrame(()=>document.getElementById('wire-results')?.scrollIntoView({block:'start'}))}}><span>{team(k)}</span><i aria-hidden="true"><b style={{width:100*count/maximum+'%'}}/></i><strong>{count}</strong></button>)}</div>
 </section>}
 <div className="sl-links" id="wire-results" style={{scrollMarginTop:110}}>{med&&ab&&<button onClick={()=>change({team:''})}>{team(ab)} ×</button>}{waiting?t('Pending · snapshot','待提交 · 快照'):<>{nba?list.length:med?injuries.length:moves?trades.length:featured.length} {t('results · snapshot','条结果 · 快照')}</>} {bio?time:stamp(nba?report.officialAt:med?data.injuryAt:data.movesAt)+t(' Beijing',' 北京时间')}<a href={nba?report.officialUrl:source} target="_blank" rel="noreferrer">{nba?t('NBA report','NBA 报告'):'ESPN'} ↗</a></div>
 {waiting?null:nba?<Grid labels={[t('Player','球员'),t('Team','球队'),t('Status','状态'),t('Reason','原因'),t('Game date · ET','美东比赛日')]}>{list.map(p=><tr key={p.date+p.team+p.name}><td>{p.name}</td><td>{team(p.team)}</td><td className={p.status==='Out'?'sl-hot':''}>{label(p.status)}</td><td>{reasons[p.reason]}</td><td>{p.date}</td></tr>)}</Grid>:med?<Grid labels={[t('Player','球员'),t('Team','球队'),t('Status','状态'),t('ESPN designation','预测标签'),t('Reason','原因'),t('Est. return','预计复出'),t('Reported · Beijing','报告时间 · 北京')]}>
 {injuries.map((p,i)=><tr key={i}><td>{p.name}</td><td>{team(p.team)}</td><td className={p.status==='Out'?'sl-hot':''}>{label(p.status)}</td><td>{projections[p.fantasy]||'—'}</td><td>{t(p.area,body[p.area])||'—'}</td><td>{p.estimate||'—'}</td><td>{stamp(p.date)}</td></tr>)}</Grid>:moves?<Grid labels={[t('Date','日期'),t('Team','球队'),t('Event','事项'),t('Player / asset','相关球员或资产')]}>
 {trades.map((p,i)=><tr key={i}><td>{p.date}</td><td>{team(p.team)}</td><td>{label(p.action)}</td><td style={{whiteSpace:'normal',minWidth:170}}>{p.players||t('Draft or cash consideration','选秀或现金筹码')}</td></tr>)}</Grid>:<div className="sl-pair">
 <section><h2>{t('Filter by birthplace','点击地区筛选')}</h2>{[...counts].sort((a,b)=>b[1]-a[1]).map(([k,n])=><button key={k} aria-pressed={filter===k} style={{display:'flex',width:'100%',marginBottom:5,justifyContent:'space-between',backgroundImage:'linear-gradient(to right, color-mix(in srgb,var(--accent) 20%,transparent) '+100*n/people.length+'%,transparent 0)'}} onClick={()=>change({filter:k===filter?'':k})}>{place(k)}<b>{n}</b></button>)}</section>
 <section><h2>{filter?place(filter):t('All players','全部球员')} · {featured.length}</h2><Grid labels={[t('Player','球员'),t('Team','球队'),t('Birthplace','出生地')]}>{featured.map(p=><tr key={p.id}><td>{p.nba?<Link to={'/players/'+p.nba}>{p.name} ↗</Link>:p.name}</td><td>{team(p.team)}</td><td>{place(p.birth)}</td></tr>)}</Grid></section></div>}
 </>;
}
