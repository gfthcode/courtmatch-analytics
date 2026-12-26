import { SeasonChartSave } from '../components/SeasonChartSave';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { results, runs, timeline, bestScoringSpans, summarizeUnits, type Box, type Game, type Unit } from '../lib/season';
import { Grid, Head, Metrics, Source, usePage, num } from './SeasonUI';
import { Portrait } from '../components/TrackingChart';

export function GameCenter(){return <Source load={results} id="finals">{games=><Viewer games={games}/>}</Source>}
function Viewer({games}:{games:Game[]}){
 const {params,change,t,team}=usePage();
 const date=params.get('date');
 const game=params.has('id')?games.find(g=>String(g.id)===params.get('id')):games.find(g=>!date||g.dateET===date);
 if(!game)return <div className="sl-box"><h2>{t('No verified final for this game','这场比赛暂无已核验的赛果')}</h2><Link to="/game">{t('Latest finals','最近完赛')}</Link></div>;
 const g=game;
 const switchGame=(id:number)=>change({id,date:undefined,q:undefined,shooter:undefined,range:undefined,result:undefined});
 const tabs=games.filter(m=>m.dateET===g.dateET);
 return <>
 <Head title={t('Game center','球场速递')} note={t('2026–27 · Final scores through ','2026–27 · 完赛统计至 ')+games[0].dateET+t(' ET · Scheduled tipoff shown in Beijing time.','（美东比赛日）· 开球时间按北京时间展示。')} links={[[ '/daily?date='+g.dateET,t('Daily leaders','每日最佳')],['/standings',t('Standings','球队战绩')],['/schedule',t('Schedule','赛程')]]}/>
 <div className="sl-bar">
 <label>{t('Game date · ET','美东比赛日')}<select value={g.dateET} onChange={e=>switchGame(games.find(m=>m.dateET===e.target.value)!.id)}>{[...new Set(games.map(m=>m.dateET))].map(d=><option key={d}>{d}</option>)}</select></label>
 <label>{t('Final · Away @ Home','已完赛 · 客队 @ 主队')}<select value={g.id} onChange={e=>switchGame(Number(e.target.value))}>{tabs.map(m=><option key={m.id} value={m.id}>{team(m.away)} @ {team(m.home)}</option>)}</select></label>
 <a className="sl-go" href={g.sourceUrl||'https://www.espn.com/nba/boxscore/_/gameId/'+g.espnEventId} target="_blank" rel="noreferrer">{t('Box score source','比赛来源')} ↗</a>
 </div>
 <section className="sl-box">
 <p>{t('Beijing','北京时间')} · {g.dateBeijing} {g.timeBeijing}</p>
 <div className="sl-score"><span><small>{t('Away','客队')}</small>{team(g.away)}</span><b>{g.awayScore} – {g.homeScore}</b><span><small>{t('Home','主队')}</small>{team(g.home)}</span></div>
 <Grid labels={[t('Team','球队'),...g.periods[0].map((_,i)=>i<4?t('Q','第')+(i+1)+t('','节'):t('OT','加时')+(i-3)),t('Final','总分')]}>
 {g.periods.map((row,i)=><tr key={i}><td>{team(i?g.home:g.away)}</td>{row.map((v,j)=><td className={v>g.periods[1-i][j]?'sl-hot':''} key={j}>{v}</td>)}<td>{i?g.homeScore:g.awayScore}</td></tr>)}</Grid>
 </section>
 {g.timelineHash?<Timeline key={g.id} g={g}/>:<p>{t('The play sequence did not reconcile with every period. Only verified totals are shown.','逐次得分未能与各节比分完全核对，暂只展示已核数据。')}</p>}
 <Grid labels={[t('Team comparison','攻防对比'),...['FG','3PT','FT','REB','AST','STL','BLK','TO'].map((s,i)=>t(s,['投篮','三分','罚球','篮板','助攻','抢断','盖帽','失误'][i]))]}>
 {[g.away,g.home].map(c=>{const sum=(key:keyof Box)=>g.players.filter(p=>p.team===c).reduce((n,p)=>n+Number(p[key]),0);return <tr key={c}><td>{team(c)}</td><td>{sum('fgm')}/{sum('fga')}</td><td>{sum('fg3m')}/{sum('fg3a')}</td><td>{sum('ftm')}/{sum('fta')}</td>{(['rebounds','assists','steals','blocks','turnovers'] as const).map(k=><td key={k}>{sum(k)}</td>)}</tr>})}
 </Grid>
 <p>{t('Sums of individual box scores exclude team-only rebounds and turnovers.','按球员数据相加，不含单独记在球队名下的篮板和失误。')}</p>
 {[g.away,g.home].map(c=><section key={c}><h2>{team(c)}</h2>
 <Grid labels={[t('Player','球员'),t('Role','角色'),t('MIN','时间'),t('PTS','得分'),t('REB','篮板'),t('AST','助攻'),t('STL','抢断'),t('BLK','盖帽'),t('TO','失误'),t('FG','投篮'),t('3PT','三分'),t('FT','罚球'),t('+/-','正负值')]}>
 {g.players.filter(p=>p.team===c).sort((a,b)=>b.points-a.points).map(p=><tr key={p.playerId}><td><Link to={'/players/'+p.playerId+'?season=2026-27'}><Portrait player={{id:Number(p.playerId),name:p.name,teams:[c]}} size={28}/> {p.name}</Link></td><td>{p.starter==null?'—':p.starter?t('Starter','首发'):t('Bench','替补')}</td><td>{p.minutes||'—'}</td>{[p.points,p.rebounds,p.assists,p.steals,p.blocks,p.turnovers,p.fgm+'/'+p.fga,p.fg3m+'/'+p.fg3a,p.ftm+'/'+p.fta,p.plusMinus??'—'].map((v,i)=><td key={i}>{v}</td>)}</tr>)}
 </Grid></section>)}
 <p className="sl-foot">{t('Scores and individual lines · NBA / PBPStats. Periods · ESPN. Plays and rotations · NBA / ESPN. Missing fields are shown as dashes.','比分及个人数据来自 NBA、PBPStats，分节来自 ESPN，事件及阵容来自 NBA 和 ESPN。横线表示未核实。')}</p>
 </>;
}
function Timeline({g}:{g:Game}){
 const {params,change,t,team}=usePage();
 const ev=useQuery({queryKey:['events',g.timelineHash],queryFn:()=>timeline(g),staleTime:Infinity,retry:1});
 if(!ev.data)return <p>{ev.isError?t('Event data failed validation.','事件数据未通过校验。'):t('Loading plays…','正在读取事件…')}</p>;
 const {plays,shots,teamShots=[],shotUrl,rotations,shotSource,lineupSource,playSource}=ev.data;
 const {changes,best,lead}=runs(plays);
 const q=g.periods[0].findIndex((_,i)=>i+1===Number(params.get('q')))+1,player=g.players.find(p=>p.playerId===params.get('shooter')&&p.fga)?.playerId||'';
 const heaves=teamShots.filter(h=>!q||q===h.period);
 const selected=plays.filter(p=>!q||q===p[0]);
 const range=['2','3'].find(k=>k===params.get('range'))||'';
 const result=['made','missed'].find(k=>k===params.get('result'))||'';
 const attempts=shots.filter(s=>(!q||q===s[0])&&(!player||s[2]===player)&&(!range||s[6]===Number(range)));
 const visible=attempts.filter(s=>!result||Boolean(s[5])===(result==='made'));
 const long=visible.some(s=>s[4]>41.75);
 const summary=(rows:typeof attempts)=>{
   const made=rows.filter(s=>s[5]).length;
   return made+' / '+rows.length+(rows.length?' · '+(made*100/rows.length).toFixed(1)+'%':'');
 };
 const names=new Map(g.players.map(p=>[p.playerId,p.name]));
 const max=Math.max(...lead,1);
 const spans=bestScoringSpans(plays);
 const flow=spans.map(([start,end,total],k)=>{
   const scorers=new Map<string,number>();
   for(let i=start;i<=end;i++){
    const item=plays[i],id=item?.[4];if(!id)continue;
    const col=k===0?2:3;
    scorers.set(id,(scorers.get(id)||0)+item[col]-(plays[i-1]?.[col]??0));
   }
   const top=[...scorers.entries()].sort((a,b)=>b[1]-a[1])[0];
   const clock=(i:number)=>t('Q','第')+plays[i]?.[0]+t(' ','节 ')+plays[i]?.[1];
   return total?team(k?g.home:g.away)+' '+total+'–0 · '+clock(start)+' → '+clock(end)+(top?' · '+names.get(top[0])+' '+top[1]+t(' PTS',' 分'):''):'';
 });
 const period=q>4?t('OT ','加时 ')+(q-4):q?t('Q','第')+q+t('','节'):t('All','全场');
 return <section className="sl-box">{plays.length?<><h2>{t('Lead tracker · game totals','领先走势 · 全场统计')} · {g.playReportUrl?<a className="sl-hot" href={g.playReportUrl} target="_blank" rel="noreferrer">{t('NBA report','NBA 比赛报告')} ↗</a>:playSource}</h2>
 <Metrics items={[[t('Lead changes','领先交换'),changes],[t('Largest lead · away / home','最大领先 · 客 / 主'),lead.join(' / ')],[t('Best run · away / home','最长连续得分 · 客 / 主'),best.join(' / ')]]}/>
 </>:<p>{t("Scoring sequence withheld because the period totals or scorers did not reconcile.","得分顺序未能与分节比分或球员得分核对，暂不展示走势。")}</p>}
 <div className="sl-tabs">{[0,...g.periods[0].map((_,i)=>i+1)].map(i=><button key={i} aria-pressed={q===i} onClick={()=>change({q:i})}>{!i?t('All','全场'):i>4?t('OT ','加时 ')+(i-4):t('Q','第')+i+t('','节')}</button>)}</div>
 {plays.length>0&&<><p>{t('Top · ','上方 · ')}{team(g.away)} {t('Bottom · ','下方 · ')}{team(g.home)} {t('Horizontal axis · scoring sequence','横轴 · 得分先后顺序')}</p>
 <svg id="cm-game-flow" className="plot" viewBox="0 0 800 150" role="img" aria-label={t('Margin after each basket or free throw','每次得分后的分差')}><path d="M0 75H800" stroke="currentColor" strokeDasharray="3 5"/><polyline fill="none" stroke="var(--accent)" strokeWidth="3" points={selected.map((p,i)=>[i*800/Math.max(1,selected.length-1),75-(p[2]-p[3])*70/max].join(',')).join(' ')}/></svg>
 {!q&&flow.map((s,i)=><p key={i}>{s}</p>)}
 <div className="sl-tabs"><SeasonChartSave target="cm-game-flow" title={g.dateET+' · '+team(g.away)+' '+g.awayScore+' – '+g.homeScore+' '+team(g.home)+' · '+period} caption={q?t('Scoring sequence · away above, home below','按得分顺序 · 上为客队领先，下为主队领先'):flow.join('    /    ')} filename={'courtmatch-flow-'+g.gameId+'-'+q}/></div>
 </>}
 {shots.length?<section className="sl-shots"><h2>{t('Shot locations','投篮位置')} · {summary(attempts)}</h2>
 {!!heaves.length&&<aside className="sl-team-heaves"><strong>{t('End-of-period team attempts','节末全队出手')}</strong>
 <p>{t('These misses count toward the team only and are excluded from individual shot charts.','这些未命中仅计入球队出手，不计入个人投篮图。')}</p>
 {heaves.map((h,i)=><div key={i}>{team(h.team)} · {t('Q'+h.period,'第 '+h.period+' 节')} · {t(h.seconds.toFixed(1)+' seconds left','还剩 '+h.seconds.toFixed(1)+' 秒')} · {h.feet} {t('ft','英尺')}</div>)}</aside>}
 <div className="sl-bar sl-pair">
 <label>{t('Shooter','投篮球员')}<select value={player} onChange={e=>change({shooter:e.target.value})}><option value="">{t('Both teams','两队全部')}</option>{g.players.filter(p=>p.fga).map(p=><option key={p.playerId} value={p.playerId}>{p.name}</option>)}</select></label>
 <label>{t('Shot value','投篮类型')}<select value={range} onChange={e=>change({range:e.target.value})}><option value="">{t('All shots','全部出手')}</option><option value="2">{t('Two-pointers','两分球')}</option><option value="3">{t('Three-pointers','三分球')}</option></select></label>
 <label>{t('Show markers','显示标记')}<select value={result} onChange={e=>change({result:e.target.value})}><option value="">{t('All results','全部结果')}</option><option value="made">{t('Makes only','仅看命中')}</option><option value="missed">{t('Misses only','仅看未中')}</option></select></label>
 <button onClick={()=>change({shooter:'',range:'',result:'',q:''})}>{t('Reset shots','重置投篮图')}</button></div>
 <p>{shotUrl?<a href={shotUrl} target="_blank" rel="noreferrer">{t('NBA play-by-play','NBA 官方逐回合记录')} ↗</a>:shotSource} · {t('Solid for makes, hollow for misses. Marker visibility does not change the shooting percentage.','实心为命中，空心为未中。切换标记不改变命中率。')}</p>
 <div className="sl-pair">{[g.away,g.home].map((code,k)=>{
   const marks=visible.filter(s=>s[1]===k),rows=attempts.filter(s=>s[1]===k);
   if(player&&!g.players.some(p=>p.playerId===player&&p.team===code))return null;
   const color=k?'#198e93':'var(--accent)';
   return <figure key={code} style={{margin:0,minWidth:0}}>
   <figcaption><b>{k?t('Home','主队'):t('Away','客队')} · {team(code)}</b> · {summary(rows)} · {marks.length} {t('markers','个标记')}</figcaption>
   {marks.length?<svg className="plot sl-shot-map" viewBox={long?'-1 -7 52 103':'-1 -7 52 51'} role="img" aria-label={t('Shot chart','投篮图')}>
   <title>{team(code)} · {summary(rows)}</title>
   <g fill="none" stroke="currentColor" opacity=".55" strokeWidth=".18">
   <path d="M0 -5.25H50V41.75H0Z M17 -5.25V13.75H33V-5.25 M3 -5.25V8.95 A23.75 23.75 0 0 0 47 8.95V-5.25 M22 -1.25H28 M21 0 A4 4 0 0 0 29 0 M19 41.75 A6 6 0 0 1 31 41.75"/>
   <circle cx="25" cy="13.75" r="6"/><circle cx="25" cy="0" r=".75"/>
   {long&&<g transform="translate(50 83.5) rotate(180)"><path d="M0 -5.25H50V41.75H0Z M17 -5.25V13.75H33V-5.25 M3 -5.25V8.95 A23.75 23.75 0 0 0 47 8.95V-5.25 M19 41.75 A6 6 0 0 1 31 41.75"/><circle cx="25" cy="13.75" r="6"/><circle cx="25" cy="0" r=".75"/></g>}
   </g>
   {marks.map((s,i)=><circle key={i} cx={s[3]} cy={s[4]} r={long ? .72 : .62} fill={s[5]?color:'none'} stroke={s[5]?color:'currentColor'} strokeWidth=".24"><title>{names.get(s[2])} · {s[6]} {t('PT','分')} · {s[5]?t('Made','命中'):t('Missed','未中')}</title></circle>)}</svg>:<p>{t('No attempts match these conditions.','当前条件下没有匹配的出手。')}</p>}
   </figure>
 })}</div></section>:<p>{t('Shot coordinates did not cover every verified attempt.','坐标无法覆盖全部已核出手，暂不展示投篮图。')}</p>}
 {!!rotations.length&&<details><summary>{t('Single-game on / off','单场在场与离场')}</summary>
 {lineupSource==='NBA report'&&<p>{t('NBA scorer’s report · Period starters and substitution order were checked against player minutes and plus/minus.','NBA 官方记录表 · 按每节首发与换人顺序还原，并与出场时间和正负值逐人核对。')}</p>}
 <p>{lineupSource==='PBPStats'?t('PBPStats · Team points scored and allowed per 100 possessions while each player was on or off the court.','PBPStats · 球员在场及离场时，球队每百回合得分和失分。'):t('Only minutes and point differential were verified. Per-possession ratings are withheld.','仅核实了在场时间和分差，无可靠回合数，暂不展示百回合效率。')}</p>
 {[g.away,g.home].map(c=>{
    const rows=rotations.filter(u=>u.team===c);
    const labels=[t('Minutes','分钟'),t('Margin','分差'),...(lineupSource==='PBPStats'?[t('Off. poss.','进攻回合'),t('Def. poss.','防守回合'),t('Offense','进攻效率'),t('Defense','防守效率'),t('Net','净效率')]:[])];
    const cells=(sample:typeof rows)=>{
     const minutes=sample.reduce((n,u)=>n+u.sec,0)/60;
     const ratings=lineupSource==='PBPStats'?summarizeUnits(sample as Unit[]):null;
     return <><td>{num(minutes)}</td><td>{sample.length?sample.reduce((n,u)=>n+u.margin,0):'—'}</td>
     {ratings&&<><td>{ratings.op}</td><td>{ratings.dp}</td><td>{num(ratings.off)}</td><td>{num(ratings.def)}</td><td>{num(ratings.net)}</td></>}</>;
    };
    return <Grid key={c} labels={[team(c),...labels.map(x=>t('On · ','在场 · ')+x),...labels.map(x=>t('Off · ','离场 · ')+x)]}>
    {g.players.filter(p=>p.team===c).map(p=><tr key={p.playerId}><td>{p.name}</td>{cells(rows.filter(r=>r.ids.includes(p.playerId)))}{cells(rows.filter(r=>!r.ids.includes(p.playerId)))}</tr>)}</Grid>
 })}</details>}
 <details open={rotations.length>0}><summary>{t('Best lineups · full game','最佳五人组 · 全场')}</summary>
 {rotations.length?<><p>{lineupSource==='NBA clock'?t('NBA · Free throws are credited to the lineup at the stoppage.','NBA · 罚球按停表时在场的五人组统计。'):lineupSource==='NBA report'?t('NBA report','NBA 官方记录表'):lineupSource} · {t('Top five units per team by plus/minus, then playing time. Player minutes and margins checked against the box score.','每队按正负值、共同时间依次排序，展示前五组。已逐人核对出场时间和正负值。')}</p>
 {[g.away,g.home].map(c=><Grid key={c} labels={[team(c),t('Minutes','分钟'),t('Plus/minus','正负值')]}>
 {rotations.filter(r=>r.team===c).sort((a,b)=>b.margin-a.margin||b.sec-a.sec).slice(0,5).map(r=><tr key={r.ids.join('-')}><td style={{whiteSpace:'normal',minWidth:172}}>{r.ids.map(k=>names.get(k)).join(' · ')}</td><td>{(r.sec/60).toFixed(1)}</td><td className={r.margin>0?'sl-hot':''}>{r.margin>0?'+':''}{r.margin}</td></tr>)}
 </Grid>)}</>:<p>{t('Substitutions, playing time or player margins could not be reconciled.','换人、上场时间或正负值未能完整核对，暂不展示阵容。')}</p>}</details>
 {plays.length>0&&<details><summary>{t('Scoring plays','得分明细')} · {selected.length}</summary><Grid labels={[t('Quarter','节次'),t('Clock','剩余时间'),t('Scorer','得分球员'),t('Away','客队'),t('Home','主队')]}>{selected.map(([period,time,a,h,id],i)=><tr key={i}><td>{period}</td><td>{time}</td><td>{id?names.get(id):'—'}</td><td>{a}</td><td>{h}</td></tr>)}</Grid></details>}
 </section>;
}
