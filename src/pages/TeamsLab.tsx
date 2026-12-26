import { Link,useLocation } from 'react-router-dom';
import { teams } from '../lib/nba-teams';
import { payload,results,standings,summarizeUnits,type Game,type TeamLab,type RatedTeams,type Unit } from '../lib/season';
import { Club,Grid,Head,Metrics,Source,num,usePage } from './SeasonUI';

const east='ATL BOS BKN CHA CHI CLE DET IND MIA MIL NYK ORL PHI TOR WAS'.split(' ');
const codes=Object.keys(teams);
const load=()=>Promise.all([results(),payload('season-teams')]);
export function TeamsLab(){return <Source load={load} id="standings">{([games,data])=><Standings games={games} data={data}/>}</Source>}
function Standings({games,data}:{games:Game[];data:TeamLab}){
 const {params,t,team,change}=usePage();
 const standingsRows=codes.map(c=>standings(games,c)).sort((a,b)=>(b.pct??0)-(a.pct??0)||a.team.localeCompare(b.team));
 const seasons=['2026-27',...new Set(data.history.map(r=>r.season).reverse())];
 const coveredGames=games.filter(g=>g.dateET<=data.through);
 const rows=[...data.history,...data.teamStats.map(r=>({team:data.codes[r.teamId],off:r.offensiveRating!,defense:r.defensiveRating!,season:'2026-27',gp:r.gamesPlayed!,w:standings(coveredGames,data.codes[r.teamId]).w}))];
 const one=params.get('from')||'2025-26',two=params.get('to')||'2026-27';
 const from=rows.filter(r=>r.season===one),to=rows.filter(r=>r.season===two);
 const ab=codes.find(k=>k===params.get('team'))||'OKC';
 const track=rows.filter(r=>r.team===ab);
 const trend=to.map(b=>{const a=from.find(x=>x.team===b.team);return {...b,chg:a?b.off-b.defense-a.off+a.defense:null,deltaOff:a?b.off-a.off:null,deltaDef:a?b.defense-a.defense:null}}).sort((a,b)=>(b.chg??0)-(a.chg??0));
 return <>
 <Head title={t('NBA standings','东西部战绩')} note={t('Regular season through ','常规赛统计至 ')+games[0].dateET+t(' ET · Sorted by win percentage. Ties ordered alphabetically, without playoff tiebreakers.','（美东）· 按胜率排序，同胜率按队名缩写排列，未应用季后赛决胜规则。')} links={[[ '/team/compare',t('Compare teams','球队比较')],['/lineups',t('Five-man units','五人阵容')]]}/>
 <div className="sl-tabs"><button onClick={()=>document.getElementById('trend')?.scrollIntoView()}>{t('Jump to season changes','跳至跨季涨幅')} ↓</button></div>
 {[true,false].map(isEast=><section key={String(isEast)}><h2>{isEast?t('Eastern Conference','东部联盟'):t('Western Conference','西部联盟')}</h2>
 <Grid labels={[t('Rank / Team','排名 / 球队'),t('Wins','胜'),t('Losses','负'),t('Win %','胜率'),t('Home','主场'),t('Away','客场'),t('Last 10','近十场'),t('Streak','近期走势')]}>
 {standingsRows.filter(r=>east.includes(r.team)===isEast).map((r,i)=><tr key={r.team} className={ab===r.team?'is-selected':''}><td>{i+1} <button onClick={()=>{change({team:r.team});document.getElementById('trend')?.scrollIntoView()}}>{team(r.team)}</button></td><td>{r.w}</td><td>{r.l}</td><td>{num((r.pct??0)*100)}%</td><td>{r.home}</td><td>{r.away}</td><td>{r.last}</td><td>{Math.abs(r.streak)} {r.streak>0?t('W','连胜'):t('L','连败')}</td></tr>)}
 </Grid></section>)}
 <section id="trend" style={{scrollMarginTop:110}}><h2>{t('Season change · per 100 possessions','跨季攻防 · 每百回合')}</h2><p>{t('PBPStats · 2015–16 to 2025–26 regular seasons. Current season through '+data.through+'. A lower defensive rating means fewer points allowed.','PBPStats · 2015–16 至 2025–26 常规赛。本赛季截至 '+data.through+'，仍在进行。防守效率越低表示失分越少。')}</p>
 <div className="sl-bar"><Club value={ab} onChange={team=>change({team})}/>{[one,two].map((v,i)=><label key={i}>{i?t('Comparison season','对比赛季'):t('Base season','基准赛季')}<select value={v} onChange={e=>change({[i?'to':'from']:e.target.value})}>{seasons.map(s=><option key={s}>{s}</option>)}</select></label>)}</div>
 <Grid labels={[team(ab),t('Games','场次'),t('Wins','胜场'),t('Offense','进攻效率'),t('Defense','防守效率'),t('Net','净效率')]}>
 {track.map(r=><tr key={r.season} className={[one,two].includes(r.season)?'is-selected':''}><td>{r.season}</td><td>{r.gp}</td><td>{r.w??'—'}</td><td>{num(r.off)}</td><td>{num(r.defense)}</td><td>{num(r.off-r.defense)}</td></tr>)}</Grid></section>
 <section><h2>{one} → {two}</h2><Grid labels={[t('Team','球队'),t('Offense Δ','进攻变化'),t('Defense Δ','防守变化'),t('Net Δ','净效率变化')]}>{trend.map(r=><tr key={r.team} className={ab===r.team?'is-selected':''}><td>{team(r.team)}</td><td>{num(r.deltaOff)}</td><td>{num(r.deltaDef)}</td><td>{num(r.chg)}</td></tr>)}</Grid></section>
 </>;
}
export function Units(){return <Source id="units" load={()=>payload('season-units')}>{data=><Rotation data={data}/>}</Source>}
function Rotation({data}:{data:RatedTeams}){
 const path=useLocation().pathname.replace(/\/$/,'');
 const {params,change,team,t}=usePage();
 const tabs:[string,string][]=[['/lineups',t('Five-man units','五人阵容')],['/onoff',t('On / off','在场与离场')],['/teammates',t('Teammate impact','队友影响')],['/duo',t('Two-man combinations','二人组合')]];
 const ab=codes.find(k=>k===params.get('team'))||'DEN';
 const sample=data.samples[ab];
 const limited=data.leaders.filter(u=>u.team===ab);
 const alternate=limited.length>0&&params.get('scope')==='source';
 const units=alternate?[]:sample.units;
 const partial=alternate&&path==='/lineups';
 const ids=Array.from(new Set((partial?limited:units).flatMap(u=>u.ids))).sort((a,b)=>data.names[a].localeCompare(data.names[b]));
 const who=ids.find(k=>params.get('player')===k)||ids[0];
 const which=(k:string)=>ids.filter(id=>params.get(k)?.split(',').includes(id));
 const on=which('with'),off=which('without'),min=Math.max(0,Number(params.get('min')??(path==='/lineups'?20:0))||0);
 const toggle=(key:string,id:string,selected:string[])=>change({[key]:selected.includes(id)?selected.filter(k=>k!==id).join(','):[...selected,id].join(',')});
 const reverse=params.get('direction')==='reverse';
 const accepts=(u:{ids:string[]})=>on.every(id=>u.ids.includes(id))&&!off.some(id=>u.ids.includes(id));
 const matches=units.filter(accepts);
 const sortKeys=['min','off','def','net'] as const;
 const order=sortKeys.find(k=>k===params.get('order'))??'min';
 const orderLabel={min:t('Minutes','分钟'),off:t('Offense','进攻效率'),def:t('Defense · lower first','防守效率 · 低值优先'),net:t('Net','净效率')};
 const sortBy=(a:number|null,b:number|null)=>a==null||b==null?Number(a==null)-Number(b==null):order==='def'?a-b:b-a;
 const altKey=order==='min'?'minutes':order==='def'?'defense':order;
 const visible=limited.filter(u=>accepts(u)&&u.minutes>=min).sort((a,b)=>sortBy(a[altKey],b[altKey])||b.minutes-a.minutes);
 const groups=new Map<string,Unit[]>();
 function record(label:string,u:Unit){if(!groups.has(label))groups.set(label,[]);groups.get(label)!.push(u)}
 for(const u of matches){
   if(path==='/duo')u.ids.forEach((a,i)=>u.ids.slice(i+1).forEach(b=>record([a,b].sort().join(','),u)));
   else record(u.ids.join(','),u);
 }
 const summaries=Array.from(groups,([k,u])=>({...summarizeUnits(u),key:k})).filter(x=>x.min>=min).sort((a,b)=>sortBy(a[order],b[order])||b.min-a.min);
 const eligible=summaries.filter(x=>x[order]!=null);
 const extremes=[eligible[0],eligible.at(-1)];
 const total=summarizeUnits(matches.filter(u=>u.sec>=60*min));
 const shared=units.filter(u=>u.ids.includes(who)),absent=units.filter(u=>!u.ids.includes(who));
 const net=(a:Unit[],b:Unit[])=>{const x=summarizeUnits(a).net,y=summarizeUnits(b).net;return x!=null&&y!=null?x-y:null};
 const labels=[t('Minutes','分钟'),t('Off. poss.','进攻回合'),t('Def. poss.','防守回合'),t('Offense','进攻效率'),t('Defense','防守效率'),t('Net','净效率')];
 function cells(a:ReturnType<typeof summarizeUnits>){return <><td>{num(a.min)}</td><td>{a.op}</td><td>{a.dp}</td><td>{num(a.off)}</td><td>{num(a.def)}</td><td>{num(a.net)}</td></>}
 const filters=path==='/lineups'||path==='/duo';
 return <>
 <Head title={tabs.find(([p])=>p===path)?.[1]||tabs[0][1]} note={t('2026–27 · Verified samples through '+data.through+'. Ratings per 100 team possessions depend on teammates, opponents and playing time.','2026–27 常规赛 · 已验证样本截至 '+data.through+'。按球队每百回合统计，结果受阵容、对手和出场时段影响。')} links={tabs.filter(([p])=>p!==path).map(([p,n])=>[p+'?team='+ab+(who?'&player='+who:''),n])}/>
 {limited.length>0&&<nav className="sl-tabs">
  <button aria-pressed={!alternate} onClick={()=>change({scope:'',player:'',with:'',without:''})}>{t('Verified games','已核比赛')}</button>
  {path==='/lineups'?<button aria-pressed={alternate} onClick={()=>change({scope:'source',player:'',with:'',without:''})}>{t('NBA partial leaderboard','NBA 部分榜单')}</button>:<Link to={'/lineups?team='+ab+'&scope=source'}>{t('NBA partial leaderboard','NBA 部分榜单')} ↗</Link>}
 </nav>}
 <div className="sl-bar"><Club value={ab} onChange={team=>change({team,player:'',with:'',without:'',scope:''})}/>
 {filters&&<label>{t('Order by','排序依据')}<select value={order} onChange={e=>change({order:e.target.value})}>{sortKeys.map(k=><option key={k} value={k}>{orderLabel[k]}</option>)}</select></label>}
 {!filters&&units.length>0&&<label>{t('Player','球员')}<select value={who||''} onChange={e=>change({player:e.target.value})}>{ids.map(k=><option key={k} value={k}>{data.names[k]}</option>)}</select></label>}
 {path!=='/onoff'&&(!!units.length||partial)&&<label>{t('Minimum minutes','最低分钟')}<input type="number" min="0" value={min} onChange={e=>change({min:e.target.value})}/></label>}
 </div>
 {!alternate&&<section className="sl-box" aria-live="polite">
  <b>{team(ab)} · {sample.included.length} / {sample.included.length+sample.excluded.length} {t('games with verified possessions','场有已核回合数据')}</b>
  <p>{t('PBPStats · Each included game reconciles player minutes and plus/minus, team scoring and both sides of each possession.','PBPStats · 逐场核对球员上场时间、正负值、球队得失分及双方攻防回合数。')}</p>
  {sample.excluded.length>0&&<div className="sl-links">{t('Excluded from ratings · time and margin only','以下比赛只展示时间和分差，未计入效率')}
   {sample.excluded.map(g=><Link key={g.id} to={'/game?id='+g.id}>{g.date} · {team(g.opponent)} ↗</Link>)}</div>}
 </section>}
 {!units.length&&!partial?<section className="sl-box" role="status">{team(ab)} · {t('This leaderboard cannot be used for on/off ratings. Two source rows listed six players. Switch to verified games for a reconciled sample.','赛季源有两条六人记录。部分榜单不能用于计算整队效率，请切换至已核比赛。')} <Link to={'/lineups?team='+ab+'&scope=source'}>{t('View the partial NBA leaderboard','查看 NBA 部分五人组榜单')} ↗</Link></section>:filters?<>
 {partial&&<section className="sl-box" role="status"><b>{t('NBA advanced lineup leaderboard · partial sample','NBA 五人组进阶榜单 · 部分样本')}</b><p>{t('Two six-player records disqualify the PBPStats team totals. This separate list uses NBA advanced ratings, rounded minutes and possessions as supplied. These rows cannot be added together to estimate the full team.','PBPStats 有两条六人记录，因此全队汇总暂不可用。下表独立采用 NBA 进阶数据中的效率、取整分钟及回合，不能加总估算整队。')} <a href="https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_lineups" target="_blank" rel="noreferrer">{t('Source','来源')} ↗</a></p></section>}
 <details className="sl-box" open={on.length+off.length>0||undefined}><summary>{t('Include / exclude players','同场与排除筛选')} · {on.length} / {off.length}</summary>
 {([['with',on,t('All on','同时在场')],['without',off,t('All off','全部离场')]] as const).map(([key,selected,label])=><div key={key}><b>{label}</b><div className="sl-tabs">{ids.map(id=><button key={id} aria-pressed={selected.includes(id)} disabled={(key==='with'?off:on).includes(id)} onClick={()=>toggle(key,id,selected)}>{data.names[id]}</button>)}</div></div>)}
 <button onClick={()=>change({with:off.join(','),without:on.join(',')})}>{t('Swap on / off','互换在场与离场')}</button> <button onClick={()=>change({with:'',without:''})}>{t('Clear conditions','清空条件')}</button></details>
 {partial?<><p>{visible.length} / {limited.length} {t('published five-man units','组已发布的五人阵容')}</p>
 <Grid labels={[t('Players','球员'),t('Games','场次'),t('Minutes','分钟'),t('Possessions','回合'),...labels.slice(3)]}>{visible.map(r=><tr key={r.ids.join('-')}><td>{r.ids.map(id=>data.names[id]).join(' · ')}</td><td>{r.gp}</td><td>{r.minutes}</td><td>{r.poss}</td><td>{num(r.off)}</td><td>{num(r.defense)}</td><td>{num(r.net)}</td></tr>)}</Grid></>:<>
 <p>{summaries.length} {t('combinations · filters apply to the full five on court. Very small samples can produce extreme ratings.','组 · 筛选条件作用于五名在场球员，小样本可能出现极端效率值。')}</p>
 {path==='/lineups'&&summaries.length>0&&<Metrics items={[[t('Selected minutes','筛选后合计分钟'),num(total.min)],[labels[3],num(total.off)],[labels[4],num(total.def)],[labels[5],num(total.net)]]}/>}
 {path==='/duo'&&eligible.length>1&&extremes[0]?.[order]!==extremes[1]?.[order]&&<div className="sl-pair">{extremes.map((row,i)=>row&&<div className="sl-box" key={i}><small>{orderLabel[order]} · {i?t('Last','末位'):t('First','首位')}</small><h2>{row.key.split(',').map(id=>data.names[id]).join(' + ')}</h2><b>{num(row[order])}</b> · {num(row.min)} {t('minutes together','分钟同场')}</div>)}</div>}
 <Grid labels={[t('Players','球员'),...labels]}>{summaries.map(r=><tr key={r.key}><td>{r.key.split(',').map(id=>data.names[id]).join(' · ')}</td>{cells(r)}</tr>)}</Grid></>}
 </>:path==='/onoff'?<>
 <Metrics items={[[t('On court','在场分钟'),num(summarizeUnits(shared).min)],[t('Off court','离场分钟'),num(summarizeUnits(absent).min)],[t('Net difference','净效率差'),num(net(shared,absent))]]}/>
 <Grid labels={['',...labels]}>{[shared,absent].map((u,i)=><tr key={i}><td>{i?t('Off','离场'):t('On','在场')}</td>{cells(summarizeUnits(u))}</tr>)}</Grid>
 <p>{t('Off-court minutes include games missed. Both samples use the same team and season.','离场包含整场缺席时段。两组样本采用同队同一赛季。')}</p></>:<>
 <div className="sl-tabs">{[false,true].map(f=><button key={String(f)} aria-pressed={f===reverse} onClick={()=>change({direction:f?'reverse':''})}>{f?t('How teammates change with ','队友搭档以下球员时的变化 · ')+data.names[who]:data.names[who]+t(' with each teammate',' 搭档不同队友时的变化')}</button>)}</div>
 <p>{t('Shared time as a share of the focal player’s minutes. Deltas show team ratings together minus apart. A negative defensive delta means fewer points conceded.','同场占比为共同时间除以观察对象的上场时间。效率差均为同队同场减去分开时的球队效率，防守差为负表示失分减少。')}</p>
 <Grid labels={[t('Teammate','队友'),t('Shared %','同场占比'),t('Offense Δ','进攻效率差'),t('Defense Δ','防守效率差'),t('Shared minutes','同场分钟'),t('Together · net','同场净效率'),t('Apart · minutes','分开分钟'),t('Apart · net','分开净效率'),t('Net Δ','净效率差')]}>
 {ids.filter(k=>k!==who).map(k=>{const both=shared.filter(u=>u.ids.includes(k)),without=reverse?absent.filter(u=>u.ids.includes(k)):shared.filter(u=>!u.ids.includes(k));return {k,a:summarizeUnits(both),b:summarizeUnits(without),diff:net(both,without)}}).filter(x=>x.a.min>=min&&x.a.min>0).sort((a,b)=>b.a.min-a.a.min).map(({k,a,b,diff})=><tr key={k}><td>{data.names[k]}</td><td>{num(100*a.min/(a.min+b.min))}%</td><td>{num(a.off!=null&&b.off!=null?a.off-b.off:null)}</td><td>{num(a.def!=null&&b.def!=null?a.def-b.def:null)}</td><td>{num(a.min)}</td><td>{num(a.net)}</td><td>{num(b.min)}</td><td>{num(b.net)}</td><td>{num(diff)}</td></tr>)}</Grid>
 </>}
 </>;
}
