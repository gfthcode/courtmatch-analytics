import { teamLabelPositions } from '../lib/team-plot';
import { useRef, useState, useLayoutEffect } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { BarChart3, CheckCircle2, History, Rocket, Search, Shield } from 'lucide-react';
import { useData, useDataStatus } from '../state';
import { getRankings, getTeamPlayTypes, getTeamStats } from '../lib/api';
import { DataMethodNote, Empty, PageHead, PlayerLink, number } from '../components/Common';
import { teamOptionLabel } from '../lib/team-display';
import { Button } from '../components/ui/button';
import { NBAPlayerStatsPage, NBADailyPage } from './NBAStatsPages';
import { useLanguage } from '../i18n';
import '../data-ops.css';
import { payload } from '../lib/season';
import { Grid,Source,num,usePage } from './SeasonUI';

function TeamStyle({id,labels,off}:{id:string;labels:Record<string,string>;off:boolean}){
 const {t}=usePage();
 return <Source id="team-style" load={()=>payload('season-styles')}>{data=><>
 <p>{t('Adjusted efficiency model · SportsDataverse. Frequency is offensive only. Missing estimates are shown as dashes.','经调整的效率模型，来源为 SportsDataverse。频率仅统计进攻，未提供的估计值用横线表示。')} · {data.teamUpdated.slice(0,10)}</p>
 <Grid labels={[t('Play type','打法'),...(off?[t('Share','进攻占比')]:[]),off?t('Adjusted points per play','调整后每回合得分'):t('Adjusted points allowed','调整后每回合失分')]}>{data.teams.filter(r=>r.teamId===id).sort((a,b)=>(b.share??-1)-(a.share??-1)).map(r=><tr key={r.playType}><td>{t(r.playType,labels[r.playType])}</td>{off&&<td>{r.share==null?'—':num(100*r.share)+'%'}</td>}<td>{num(off?r.attack:r.defense,3)}</td></tr>)}</Grid></>}</Source>
}

function StatusCard({ label }: { label?: string }) {
  const status = useDataStatus();
  const {t}=usePage();
  const current = status.state === 'live' || status.state === 'recently-updated';
  const tone = current ? 'success' : (status.state === 'unavailable'||status.state === 'stale') ? 'warning' : 'muted';
  const tag = status.state==='stale'?t('STALE DATA','数据已过期'):status.isDemo?t('DEMO DATA','演示数据'):status.state==='live'?t('LIVE DATA','实时数据'):current?t('Recently updated','近期更新'):t('Unavailable','暂无数据');
  return <div className={`data-availability data-availability-${tone}`} role="status">
    <span className="status-dot" /><div><strong>{label??t('Base catalogue','基础目录')} · {tag}</strong>
    <small>{t('Catalogue updated','目录更新于')} {status.lastUpdated.slice(0,10)}</small></div>
  </div>;
}

export function PlayerDirectoryPage() { return <NBAPlayerStatsPage />; }

function useTeamPeriod(){
  const data=useData();
  const {t,params,change}=usePage();
  const seasons=[...new Set(data.teamStats.map(r=>r.season))].sort().reverse();
  const season=params.get('season')||seasons[0]||data.seasons[0];
  const type=params.get('type')==='playoffs'?'playoffs' as const:'regular' as const;
  const updated=data.teamStats.find(r=>r.season===season&&r.seasonType===type)?.updatedAt;
  const filters=<><label className="field"><span>{t('Season','赛季')}</span>
    <select value={season} onChange={e=>change({season:e.target.value})}>
      {[...new Set([...seasons,season])].map(s=><option key={s}>{s}</option>)}</select></label>
    <label className="field"><span>{t('Stage','赛段')}</span><select value={type} onChange={e=>change({type:e.target.value})}>
      <option value="regular">{t('Regular season','常规赛')}</option><option value="playoffs">{t('Playoffs','季后赛')}</option>
    </select></label>
    <small>{updated&&season===data.manifest.teamStatsSeason&&data.manifest.advancedThrough?t('Team stats through ','球队数据截至 ')+data.manifest.advancedThrough:updated?t('Team stats updated ','球队数据更新于 ')+updated.slice(0,10):t('No verified statistics for this stage.','本赛段暂无已核验的球队统计。')}</small>
  </>;
  return {data,season,type,filters,query:'?season='+encodeURIComponent(season)+'&type='+type};
}

function TeamCard({id,season,type,query}:{id:string;season:string;type:'regular'|'playoffs';query:string}){
 const data=useData();
 const {t,en}=usePage();
 const team=data.teams.find(team=>team.id===id);
 if(!team)return <article className="unavailable-panel"><h2>{t('Select a team','请选择球队')}</h2></article>;
 const row=getTeamStats(data,id,{season,type})[0];
 const pct=(value?:number|null)=>value==null?'—':number(value*100)+'%';
 return <article className="directory-card">
   <div className="team-mark" aria-hidden="true">{team.abbreviation}</div>
   <div><h3>{en?team.name:team.chineseName}</h3><p>{team.abbreviation} · {season}</p></div>
   <dl>
    <div><dt>{t('Offensive rating','进攻效率')}</dt><dd>{number(row?.offensiveRating)}</dd></div>
    <div><dt>{t('Defensive rating','防守效率')}</dt><dd>{number(row?.defensiveRating)}</dd></div>
    <div><dt>{t('Pace','节奏')}</dt><dd>{number(row?.pace)}</dd></div>
    <div><dt>{t('eFG%','有效命中率')}</dt><dd>{pct(row?.effectiveFieldGoalPercentage)}</dd></div>
    <div><dt>{t('TS%','真实命中率')}</dt><dd>{pct(row?.trueShootingPercentage)}</dd></div>
   </dl>
   <Link className="card-link" to={'/teams/'+team.id+query}>{t('Team profile','查看球队详情')} →</Link>
 </article>;
}

export function TeamDirectoryPage() {
  const {pathname}=useLocation();
  return /^\/team\/?$/.test(pathname)?<TeamScatterPage/>:<TeamDirectoryCards/>;
}
function TeamDirectoryCards(){
  const period=useTeamPeriod();
  const {t}=usePage();
  const [q,setQ]=useState('');
  const rows=period.data.teams.filter(team=>[team.id,team.name,team.chineseName,team.abbreviation].some(v=>v.toLowerCase().includes(q.trim().toLowerCase())));
  return <><TeamLinks/><PageHead eyebrow="TEAM DIRECTORY" title={t('Teams','球队数据')} description={t('Explore team efficiency by season and stage.','按赛季和赛段查看各队效率。')}/><StatusCard/>
    <section className="directory-toolbar"><label className="field"><span><Search size={14}/> {t('Search teams','搜索球队')}</span>
      <input value={q} placeholder={t('Name or abbreviation','球队名称或缩写')} onChange={e=>setQ(e.target.value)}/></label>{period.filters}</section>
    <section className="directory-grid team-directory">{rows.map(team=><TeamCard key={team.id} id={team.id} {...period}/>)}</section>
    {!rows.length&&<Empty title={t('No matching teams','没有匹配的球队')} message={t('Try a different name or abbreviation.','请尝试其他名称或缩写。')}/>}
  </>;
}

export function TeamScatterPage() {
 const {data,season,type,filters,query}=useTeamPeriod();
 const {t,params,change}=usePage();
 const defense=params.get('rating')==='defense',flip=params.get('flip')==='1',fill=params.get('display')==='fill';
 const label=defense?t('Defensive rating','防守效率'):t('Offensive rating','进攻效率'),pace=t('Pace','比赛节奏');
 const rows=data.teams.flatMap(team=>{
   const row=getTeamStats(data,team.id,{season,type})[0];
   const rating=defense?row?.defensiveRating:row?.offensiveRating;
   if(rating==null||row?.pace==null)return [];
   return [{team,x:flip?rating:row.pace,y:flip?row.pace:rating,rating}];
 });
 const sx=rows.map(r=>r.x),sy=rows.map(r=>r.y);
 const plot=useRef<HTMLDivElement>(null);
 const [size,setSize]=useState({w:0,h:0});
 const visible=rows.length>0;
 useLayoutEffect(()=>{
  const el=plot.current;
  if(!el)return;
  const measure=()=>setSize(s=>s.w===el.clientWidth&&s.h===el.clientHeight?s:{w:el.clientWidth,h:el.clientHeight});
  const resize=new ResizeObserver(measure);measure();resize.observe(el);
  return ()=>resize.disconnect();
 },[visible]);
 const width=size.w<520?38:46, height=(size.w<520?31:38)-(fill?7:0);
 const points=(()=>{
  const scale=(v:number,series:number[])=>{
    const min=Math.min(...series),max=Math.max(...series);
    return min===max ? .5 : .07+(v-min)*.86/(max-min);
  };
  const ax=sx.map((a,i)=>({x:scale(a,sx)*size.w,y:(1-scale(sy[i],sy))*size.h}));
  const labels=teamLabelPositions(ax,size.w,size.h,width,height);
  return ax.map((pt,i)=>({pt,target:labels[i]??pt}));
 })();
 const x=flip?label:pace,y=flip?pace:label;
 const average=rows.reduce((n,r)=>n+r.rating,0)/rows.length;
 const chosen=rows.find(r=>r.team.id===params.get('focus'));
 return <><TeamLinks/><PageHead eyebrow="TEAM SCATTER" title={t('Team scatter','球队散点')} description={t('Select a team to see its pace and efficiency. Lower defensive ratings mean fewer points allowed.','选择球队查看比赛节奏和效率。防守效率越低，每百回合失分越少。')}/>
   <section className="directory-toolbar">{filters}
    <label className="field"><span>{t('Metric','指标')}</span><select value={defense?'defense':'offense'} onChange={e=>change({rating:e.target.value})}>
     <option value="offense">{t('Offense','进攻效率')}</option><option value="defense">{t('Defense','防守效率')}</option></select></label>
    <label className="check-field"><input type="checkbox" checked={flip} onChange={e=>change({flip:e.target.checked?'1':''})}/>{t('Swap axes','交换坐标轴')}</label>
    <Button variant={fill?'default':'secondary'} aria-pressed={fill} onClick={()=>change({display:fill?'number':'fill'})}>{fill?t('Fill','填色'):t('Number','数值')}</Button>
   </section>
   {!rows.length?<p className="sl-box">{t('No pace and efficiency pairs available.','缺少同赛段的节奏与效率数据。')}</p>:<section className="sl sl-box">
    <p>↑ {y} · {num(Math.min(...sy))} – {num(Math.max(...sy))} {fill&&<> · {t('Orange indicates better than the team average','橙色表示优于球队平均值')} {num(average)}</>}</p>
    <div className="sl-team-plot" ref={plot}>
     <svg width="100%" height="100%" aria-hidden="true">
       {points.map(({pt,target},i)=><line key={i} x1={pt.x} y1={pt.y} x2={target.x} y2={target.y} stroke="var(--muted)" strokeOpacity=".58"/>)}
       {points.map(({pt},i)=><circle key={i} cx={pt.x} cy={pt.y} r={chosen?.team.id===rows[i].team.id?5:3}
        fill={chosen?.team.id===rows[i].team.id?'var(--accent)':'var(--text)'}/>)}
     </svg>
     {rows.map(({team,x:a,y:b,rating},i)=><button key={team.id} title={team.abbreviation+' · '+x+' '+num(a)+' · '+y+' '+num(b)}
      aria-label={team.abbreviation+' · '+x+' '+num(a)+' · '+y+' '+num(b)} aria-pressed={chosen?.team.id===team.id} className={fill&&(defense?rating<average:rating>average)?'above':''}
      style={{left:points[i].target.x,top:points[i].target.y,width,height}} onClick={()=>change({focus:chosen?.team.id===team.id?'':team.id})}>{team.abbreviation}{!fill&&<small>{num(rating)}</small>}</button>)}</div>
    <p>→ {x} · {num(Math.min(...sx))} – {num(Math.max(...sx))}</p>
    {chosen&&<p><Link to={'/teams/'+chosen.team.id+query}>{chosen.team.abbreviation} · {x} {num(chosen.x)} · {y} {num(chosen.y)} ↗</Link></p>}
    <Grid labels={[t('Team','球队'),x,y]}>{rows.map(r=><tr key={r.team.id}><td><Link to={'/teams/'+r.team.id+query}>{r.team.abbreviation} ↗</Link></td><td>{num(r.x)}</td><td>{num(r.y)}</td></tr>)}</Grid>
   </section>}
 </>;
}

export function TeamDetailPage(){
 const period=useTeamPeriod();
 const {data,season,type,query,filters}=period;
 const {teamId}=useParams(),{en,t}=usePage();
 const team=data.teams.find(team=>team.id===teamId);
 if(!team)return <Empty title={t('Unknown team','未找到球队')} message={t('Select a team from the directory.','请从球队目录选择球队。')}><Link to="/teams">{t('Teams','球队目录')}</Link></Empty>;
 const rows=data.playerStats.filter(r=>r.season===season&&r.seasonType===type&&(r.teamId===team.id||r.teamCodes?.includes(team.abbreviation))).sort((a,b)=>b.pointsPerGame-a.pointsPerGame);
 const stats=getTeamStats(data,team.id,{season,type})[0];
 return <><TeamLinks/><PageHead eyebrow="TEAM PROFILE" title={en?team.name:team.chineseName} description={t('Points scored and allowed per 100 possessions. A lower defensive rating is better.','进攻与防守效率分别为每百回合得分和失分，防守效率越低越好。')}/>
  <section className="directory-toolbar">{filters}</section>
  <TeamCard id={team.id} {...period} />
  <p>{t('Games','场次')} {stats?.gamesPlayed??'—'} · <Link to={'/team/pk'+query+'&team='+team.id}>{t('Play types','球队打法')} ↗</Link></p>
  <section className="section"><div className="section-title"><h2>{t('Players by season','赛季球员')}</h2><Link to={'/players'+query}>{t('All players','全部球员')} →</Link></div>
  <div className="directory-list">{rows.length?rows.map(r=>{
   const player=data.players.find(p=>p.id===r.playerId);
   const to='/players/'+r.playerId+query;
   return player?<PlayerLink key={r.playerId} to={to} player={player}/>:<Link key={r.playerId} to={to}>{r.playerName??r.playerId} ↗</Link>;
  }):t('No verified roster for this stage.','当前赛段暂无已验证名单。')}</div></section></>;
}

export function TeamAnalysisPage() {
  const data = useData(); const {t,en}=usePage();
  const [params, setParams] = useSearchParams();
  const teamId = params.get('team') ?? data.teams[0]?.id ?? '';
  const season = params.get('season') ?? [...new Set(data.teamStats.map((row) => row.season))].sort().reverse()[0] ?? data.seasons[0] ?? '';
  const seasonType = params.get('type') === 'playoffs' ? 'playoffs' : 'regular';
  const [grouping, setGrouping] = useState<'offensive' | 'defensive'>('offensive');
  const team = data.teams.find((item) => item.id === teamId);
  const stats = team ? getTeamStats(data, team.id, { season, type: seasonType })[0] : undefined;
  const playRows = team ? getTeamPlayTypes(data, team.id, { season, type: seasonType }).filter((row) => row.grouping === grouping).sort((a, b) => b.possessions - a.possessions) : [];
  const maxPossessions = Math.max(...playRows.map((row) => row.possessions), 0.1);
  const modeled=season==='2026-27'&&seasonType==='regular'&&!data.manifest.isDemo;
  const sourceUpdated = modeled?(data.manifest.adjustedStylesUpdatedAt?.slice(0,10)??'—'):playRows.length?data.manifest.teamPlaytypesSourceUpdatedAt?.slice(0,10)??'—':'—';
  const teamStatsUpdated = (season===data.manifest.teamStatsSeason&&stats?data.manifest.advancedThrough:undefined) ?? stats?.updatedAt?.slice(0,10) ?? (season === data.manifest.teamStatsSeason ? data.manifest.teamStatsSeasonSourceUpdatedAt : data.manifest.teamStatsSourceUpdatedAt)?.slice(0, 10) ?? '—';
  const setFilter = (key: string, value: string) => { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); setParams(next, { replace: true }); };
  const playLabels: Record<string, string> = { Isolation: '单打', Transition: '转换进攻', PRBallHandler: '挡拆持球', PRRollman: '挡拆顺下', Postup: '低位', Spotup: '定点投篮', Handoff: '手递手', Cut: '空切', OffScreen: '绕掩护', OffRebound: '进攻篮板', Misc: '其他' };
  return <><TeamLinks/><PageHead eyebrow={t("TEAM ANALYSIS","球队分析")} title={t("Team play types & efficiency","球队打法与攻防")} description={t("Explore team pace, shooting and play types. Each season identifies its source and model.","查看效率、节奏、命中质量和攻防打法。每个赛季分别标注数据来源和计算方式。")} /><StatusCard /><section className="directory-toolbar team-analysis-filters"><label className="field"><span>{t("Team","选择球队")}</span><select value={teamId} onChange={(event) => setFilter('team', event.target.value)}>{data.teams.map((item) => <option key={item.id} value={item.id}>{teamOptionLabel(item,en?'en':'zh')}</option>)}</select></label><label className="field"><span>{t("Season","赛季")}</span><select value={season} onChange={(event) => setFilter('season', event.target.value)}>{[...new Set(data.teamStats.map((row) => row.season))].sort().reverse().map((item) => <option key={item}>{item}</option>)}</select></label><label className="field"><span>{t("Stage","赛段")}</span><select value={seasonType} onChange={(event) => setFilter('type', event.target.value)}><option value="regular">{t("Regular season","常规赛")}</option><option value="playoffs">{t("Playoffs","季后赛")}</option></select></label></section>{team ? <><div className="metrics-grid"><article className="metric"><span className="metric-label">{t("Offensive rating","进攻效率")}</span><strong>{number(stats?.offensiveRating)}</strong><p>{season}{t(" · Points per 100 possessions"," · 每100回合得分")}</p></article><article className="metric"><span className="metric-label">{t("Defensive rating","防守效率")}</span><strong>{number(stats?.defensiveRating)}</strong><p>{t("Allowed per 100 possessions · lower is better","每100回合失分；越低越好")}</p></article><article className="metric"><span className="metric-label">{t("Pace","比赛节奏")}</span><strong>{number(stats?.pace)}</strong><p>{t("Possessions per game","回合/场 · 来源球队统计")}</p></article><article className="metric"><span className="metric-label">{t("Effective FG%","有效命中率 eFG%")}</span><strong>{stats?.effectiveFieldGoalPercentage == null ? '—' : `${number(stats.effectiveFieldGoalPercentage * 100)}%`}</strong><p>{t("Accounts for the added value of threes","包含三分球额外价值")}</p></article><article className="metric"><span className="metric-label">{t("True shooting","真实命中率 TS%")}</span><strong>{stats?.trueShootingPercentage == null ? '—' : `${number(stats.trueShootingPercentage * 100)}%`}</strong><p>{t("Includes free throws","综合投篮与罚球得分效率")}</p></article></div>{!stats && <div className="unavailable-panel" role="status"><BarChart3 size={24} /><h2>{t("No verified team statistics for this stage","当前赛段没有已验证的球队统计")}</h2><p>{t("No estimates from player figures. Team snapshot · ","没有数据时保留空值；不会用球员数据估算球队效率。球队统计源快照：")}{teamStatsUpdated}{t(". ","。")}</p></div>}<section className="team-playtype-panel section"><header className="team-playtype-header"><div><span className="eyebrow">{modeled?'SPORTSDATAVERSE · TEAM':'NBA SYNERGY · TEAM'}</span><h2>{en?team.name:team.chineseName}{t(" · Play types","打法分布")}</h2><p>{season} · {seasonType==='regular'?t('Regular season','常规赛'):t('Playoffs','季后赛')}{t(" · Source updated "," · 来源快照 ")}{sourceUpdated}</p></div><div className="playtype-tabs" role="group" aria-label={t("Play type grouping","球队打法攻防分组")}><Button variant={grouping === 'offensive' ? 'default' : 'secondary'} onClick={() => setGrouping('offensive')}>{t("Offense","进攻打法")}</Button><Button variant={grouping === 'defensive' ? 'default' : 'secondary'} onClick={() => setGrouping('defensive')}>{t("Defense","防守端")}</Button></div></header>{modeled?<TeamStyle id={team.id} labels={playLabels} off={grouping==='offensive'}/>:playRows.length ? <><div className="team-playtype-summary"><span><strong>{playRows.length}</strong>{t(" play types"," 类打法")}</span><span><strong>{playRows[0]?.gamesPlayed ?? 0}</strong>{t(" games"," 场样本")}</span><span>{grouping === 'offensive' ? t('Offensive PPP','进攻每回合得分') : t('Opponent PPP','对手每回合得分')}{t(" average ","均值 ")}<strong>{number(playRows.reduce((sum, row) => sum + (row.pointsPerPossession ?? 0), 0) / Math.max(1, playRows.filter((row) => row.pointsPerPossession != null).length), 3)}</strong></span></div><div className="team-playtype-list">{playRows.map((row, index) => <article className="team-playtype-row" key={`${row.teamId}-${row.playType}-${row.grouping}-${row.seasonType}`}><span className="team-playtype-rank">{String(index + 1).padStart(2, '0')}</span><div className="team-playtype-name"><strong>{en?row.playType:playLabels[row.playType]??row.playType}</strong></div><div className="team-playtype-volume"><div><span>{t("Plays per game ","场均回合 ")}{number(row.possessions)}</span><span>{t("Share ","使用占比 ")}{row.possessionShare == null ? '—' : `${number(row.possessionShare * 100)}%`}</span></div><i><b style={{ width: `${Math.max(2, row.possessions / maxPossessions * 100)}%` }} /></i></div><div className="team-playtype-metric"><small>{grouping === 'offensive' ? t('PPP','每回合得分') : t('Opponent PPP','对手每回合得分')}</small><strong>{number(row.pointsPerPossession, 3)}</strong></div><div className="team-playtype-metric"><small>{t("Source percentile","提供方百分位")}</small><strong>{row.percentile == null ? '—' : `${Math.round(row.percentile * 100)}%`}</strong></div></article>)}</div><p className="team-playtype-source">{t("NBA Synergy team export · per-game plays and frequency. Source updated ","字段来自参考仓库公布的 NBA Synergy 球队导出；场均回合和使用占比是频率口径，不是赛季累计。来源更新日期：")}{sourceUpdated}{t(". ","。")}<a href="https://github.com/suren504/surennba_stats/blob/main/team_playtype.py" target="_blank" rel="noreferrer">{t("Collection script ↗","查看采集脚本 ↗")}</a></p></> : <div className="unavailable-panel"><BarChart3 size={24} /><h2>{t("No team play types available","该赛段暂无已发布球队打法记录")}</h2><p>{t("No team data for ","当前数据源没有提供 ")}{season} {seasonType==='regular'?t('Regular season','常规赛'):t('Playoffs','季后赛')}{t(".","的这支球队记录；不会使用球员数据推算球队打法。")}</p></div>}</section><section className="notice-card"><Shield size={18} /><span>{modeled?t("Ratings use team scoring and possessions. Adjusted play type estimates are shown separately. Team stats through ","球队效率按实际得分和回合计算，打法单独展示调整后的估计值。球队统计截至 "):t("Ratings use team scoring and possessions. Play type percentiles refer to the source sample. Team snapshot · ","球队效率按实际得分和回合计算，打法百分位表示来源样本内的相对位置。球队统计快照 ")}{teamStatsUpdated}{t(" · Play types · ","；打法快照：")}{sourceUpdated}{t(". ","。")}</span></section><Link className="card-link" to={`/teams/${team.id}?season=${encodeURIComponent(season)}&type=${seasonType}`}>{t("Open ","打开 ")}{en?team.name:team.chineseName}{t(" profile →"," 球队详情 →")}</Link></> : <Empty title={t("Unknown team","未找到球队")} message={t("Select a team from the list.","请从球队选择器中选择有效球队。")} />}</>;
}

export function TeamComparePage(){
 const period=useTeamPeriod();
 const {params,change,t,en}=usePage();
 const teams=period.data.teams;
 const left=teams.find(x=>x.id===params.get('left'))??teams[0];
 const right=teams.find(x=>x.id===params.get('right')&&x!==left)??teams.find(x=>x!==left);
 return <><TeamLinks/><PageHead eyebrow="TEAM COMPARISON" title={t('Team comparison','球队对比')} description={t('Compare two teams in the same season and stage. Missing statistics are shown as dashes.','对比同赛季、同赛段的两支球队。暂缺的指标显示为横线。')}/>
  <StatusCard/><section className="directory-toolbar">
   {(['left','right'] as const).map((side,i)=><label key={side} className="field"><span>{i?t('Second team','右侧球队'):t('First team','左侧球队')}</span>
    <select value={(i?right:left)?.id??''} onChange={e=>change({left:left?.id,right:right?.id,[side]:e.target.value})}>
     {teams.map(item=><option disabled={item===(i?left:right)} key={item.id} value={item.id}>{teamOptionLabel(item,en?'en':'zh')}</option>)}
    </select></label>)}
   {period.filters}
  </section>
  <div className="directory-grid team-directory sl-team-pair">{[left,right].map(team=>team&&<TeamCard key={team.id} id={team.id} {...period}/>)}</div>
 </>;
}

export function FuturePage() { return <><PageHead eyebrow="PRODUCT ROADMAP" title="未来展望" description="CourtMatch 的公开产品路线图：只标记已完成、开发中和计划中的功能。" /><section className="roadmap-grid">{[['已完成','NBA-only 数据边界、GitHub JSON 发布层、对位筛选、排行榜、双人比较、抽屉导航'],['正在开发','官方球员目录 ID 映射、生产数据管线、数据质量报告'],['计划开发','历史赛季扩展、更多球队画像、可审计的每日摘要'],['明确边界','WNBA 暂不支持；预测模型不会在可靠数据和验证方案完成前上线']].map(([title, copy], i) => <article className="roadmap-card" key={title}><span>0{i + 1}</span><Rocket size={18} /><h2>{title}</h2><p>{copy}</p></article>)}</section><DataMethodNote /></>; }

export function ImpactPage() { const data = useData(); const {t}=usePage(); const rankings = getRankings(data, { season: data.manifest.selectedSeason??data.seasons[0], type: data.manifest.selectedType??'regular', minPossessions: 25, metric: 'edge', order: 'desc' }).slice(0, 12); return <><PageHead eyebrow="OFFENSE × DEFENSE" title={t("Matchup impact","攻防影响")} description={t("Direct matchup ratings against the league baseline. These comparisons do not establish causality.","通过直接对位和联盟基准观察攻防影响，结果不代表因果关系。")} /><StatusCard /><DataMethodNote /><section className="section"><div className="section-title"><h2>{t("Matchup leaders","当前覆盖范围的攻防影响")}</h2><span>{rankings.length}{t(" qualified players"," 位达到最低样本门槛的球员")}</span></div><div className="impact-list">{rankings.map((r) => <article key={r.player.id}><PlayerLink player={r.player} /><span><b>{number(r.offense)}</b><small>{t("Scored /100","进攻 /100")}</small></span><span><b>{number(r.defense)}</b><small>{t("Allowed /100","被攻 /100")}</small></span><span className={r.edge && r.edge >= 0 ? 'positive' : 'negative'}><b>{r.edge == null ? '—' : `${r.edge >= 0 ? '+' : ''}${number(r.edge)}`}</b><small>{t("Defensive edge","防守压制")}</small></span></article>)}</div></section></>; }

export function DailyPage() { return <NBADailyPage />; }

export function ChangelogPage() {
  const data = useData();
  const status = useDataStatus();
  const { language } = useLanguage();
  const en = language === 'en';
  const manifest = data.manifest;
  const feeds = [
    [en ? 'NBA player stats & game logs' : 'NBA 球员统计与比赛日志', manifest.nbaStatsDataThrough ?? manifest.playerStatsSourceUpdatedAt ?? manifest.dailySourceUpdatedAt, 7],
    [en ? 'Player play types' : '球员打法数据', manifest.playerPlaytypesSourceUpdatedAt, 30],
    [en ? 'Team play types' : '球队打法数据', manifest.teamPlaytypesSourceUpdatedAt, 30],
    [en ? 'Team season stats' : '球队赛季统计', manifest.teamStatsSourceUpdatedAt, 30],
  ] as const;
  const sourceAge = (name: string) => manifest.sourceAgeDays?.[name];
  const ageLabels = ['球员统计与比赛日志', '球员打法快照', '球队打法快照', '球队统计快照'];
  return <>
    <PageHead eyebrow="DATA OPERATIONS" title={en ? 'Automatic updates & data quality' : '自动更新与数据质量'} description={en ? 'Daily scheduled refresh, manual recovery, source freshness and fail-closed publication in one auditable view.' : '每日自动刷新、手动恢复、来源新鲜度与失败保护集中展示；数据状态按真实来源判断。'} />
    <StatusCard label={en ? 'Published dataset' : '当前发布数据'} />
    <section className="metrics-grid data-ops-metrics" aria-label={en ? 'Refresh overview' : '更新概览'}>
      <article className="metric"><span className="metric-label">{en ? 'Refresh mode' : '本轮刷新模式'}</span><strong>{manifest.refreshMode === 'live' ? (en ? 'LIVE SOURCE' : '实时源') : manifest.refreshMode === 'verified-cache' ? (en ? 'VERIFIED CACHE' : '已验证缓存') : '—'}</strong><p>{en ? 'Cache fallback never claims a live refresh.' : '使用缓存时不会冒充实时更新。'}</p></article>
      <article className="metric"><span className="metric-label">{en ? 'Position coverage' : '球员位置覆盖率'}</span><strong>{manifest.positionMappingRate == null ? '—' : `${manifest.positionMappingRate.toFixed(1)}%`}</strong><p>{en ? `${manifest.positionUnknownCount ?? 0} unknown positions remain unfilled.` : `${manifest.positionUnknownCount ?? 0} 位未确认位置保留为空。`}</p></article>
      <article className="metric"><span className="metric-label">{en ? 'Published records' : '已发布记录'}</span><strong>{data.matchups.length.toLocaleString()}</strong><p>{en ? `${data.players.length} players · ${data.teams.length} teams` : `${data.players.length} 位球员 · ${data.teams.length} 支球队`}</p></article>
    </section>
    {manifest.staleReasons?.length ? <section className="unavailable-panel data-quality-warnings" role="status"><h2>{en ? 'Quality warnings — dataset retained, not presented as fresh' : '数据质量提示：保留有效数据，但不标记为最新'}</h2><ul>{manifest.staleReasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></section> : <section className="data-availability data-availability-success"><CheckCircle2 size={18}/><strong>{en ? 'All published freshness checks passed.' : '所有已发布的数据新鲜度检查均通过。'}</strong></section>}
    <section className="section">
      <div className="section-title"><h2>{en ? 'Source freshness' : '各数据源新鲜度'}</h2><span>{en ? 'Thresholds: last game within 7 days; source snapshots within 30 days.' : '阈值：比赛日期 7 天；打法/球队源快照 30 天。'}</span></div>
      <div className="directory-list data-source-freshness">{feeds.map(([label, timestamp, threshold], index) => { const age = index === 0 ? manifest.nbaStatsDataAgeDays ?? sourceAge(ageLabels[index]) : sourceAge(ageLabels[index]); const fresh = typeof age === 'number' && age <= threshold; const date = timestamp ? (index === 0 && manifest.nbaStatsDataThrough ? timestamp : new Date(timestamp).toLocaleString(en ? 'en-AU' : 'zh-CN')) : (en ? 'Source timestamp unavailable' : '未提供源更新时间'); return <article className="data-source-row" key={label}><div><strong>{label}</strong><small>{index === 0 ? (en ? `Last game recorded: ${date}` : `比赛数据截止：${date}`) : date}</small></div><span className={fresh ? 'freshness-good' : 'freshness-old'}>{typeof age === 'number' ? (en ? `${age} days old` : `${age} 天前`) : (en ? 'Not verified' : '未核验')}</span></article>; })}</div>
    </section>
    <section className="section timeline"><div className="section-title"><h2>{en ? 'Automation & release safeguards' : '自动化与发布保护'}</h2></div><article><History size={20}/><div><strong>{en ? 'Daily + manual GitHub Actions run' : 'GitHub Actions 每日运行 + 手动触发'}</strong><span>{en ? 'Daily at 19:15 UTC; queued runs do not overlap.' : '每日 UTC 19:15；并发运行排队，避免相互覆盖。'}</span><p>{en ? 'NBA stats retry with verified-cache fallback; staged data must pass reference, schema, ID-map and position checks before atomic publication.' : 'NBA API 失败时重试并回退到已验证缓存；候选数据需通过关联、结构、ID 映射与位置检查后才原子发布。'}</p><small>{en ? `Last checked ${manifest.dataQualityCheckedAt ?? status.lastUpdated}` : `最近校验：${manifest.dataQualityCheckedAt ?? status.lastUpdated}`}</small></div><a className="card-link" href="https://github.com/gfthcode/courtmatch-analytics/actions/workflows/sync-data.yml" target="_blank" rel="noreferrer">{en ? 'View runs ↗' : '查看运行记录 ↗'}</a></article></section>
    <DataMethodNote />
  </>;
}

export function PlayerDetailRoute() { return null; }

function TeamLinks(){
 const en=useLanguage().language==='en';
 return <nav className="sl-links"><Link to="/standings">{en?'Standings & history':'战绩与跨季数据'} ↗</Link><Link to="/lineups">{en?'Lineups':'五人阵容'} ↗</Link><Link to="/onoff">{en?'On / off':'在场与离场'} ↗</Link></nav>;
}
