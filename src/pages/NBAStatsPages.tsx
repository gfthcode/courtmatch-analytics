import { dailyAwards } from '../lib/daily-awards';
import { useMemo, useState } from 'react';
import { percentiles } from '../lib/season';
import { positionName, teamCodesLabel, teamName } from '../lib/nba-teams';
import { Link, useSearchParams } from 'react-router-dom';
import { Download, Search, X } from 'lucide-react';
import { useData } from '../state';
import { useLanguage } from '../i18n';
import { DataMethodNote, Empty, PageHead, PlayerLink, number } from '../components/Common';
import type { Player, PlayerStats } from '../lib/types';
import './nba-stats.css';

const categories = ['perGame', 'per36', 'efficiency', 'total', 'per100'] as const;
type Category = typeof categories[number];
type PlayerColumn = { label: string; value: (row: PlayerStats) => number | null; percent?: boolean; lowerIsBetter?: boolean };

const statLabelsZh: Record<string, string> = {
  MIN: '上场时间', PTS: '得分', REB: '篮板', AST: '助攻', OREB: '进攻篮板', DREB: '防守篮板',
  STL: '抢断', BLK: '盖帽', TOV: '失误', PF: '个人犯规', FGM: '投篮命中', FGA: '投篮出手',
  'FG%': '投篮命中率', '3PM': '三分命中', '3PA': '三分出手', '3P%': '三分命中率',
  FTM: '罚球命中', FTA: '罚球出手', 'FT%': '罚球命中率', '+/-': '正负值',
  'PTS/36': '得分/36分钟', 'REB/36': '篮板/36分钟', 'AST/36': '助攻/36分钟',
  'STL/36': '抢断/36分钟', 'BLK/36': '盖帽/36分钟', 'eFG%': '有效命中率',
  'TS%': '真实命中率', 'USG%': '使用率', ORtg: '进攻效率', DRtg: '防守效率', NetRtg:'净效率',
};
const displayStatLabel = (label: string, en: boolean) => en ? label : statLabelsZh[label] ?? label;

function PlayerStatDistribution({ column, rows, selectedPlayerId, onClose, en }: {
  column: PlayerColumn;
  rows: { stat: PlayerStats; player?: Player }[];
  selectedPlayerId: string | null;
  onClose: () => void;
  en: boolean;
}) {
  const label = displayStatLabel(column.label, en);
  const points = rows.map(({ stat, player }) => ({ player, stat, value: column.value(stat) })).filter((item): item is { player: Player | undefined; stat: PlayerStats; value: number } => item.value != null);
  const values = points.map((point) => point.value);
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 0;
  const range = max - min || 1;
  const stacks = new Map<number, number>();
  const dots = points.map((point) => {
    const bin = Math.round(((point.value - min) / range) * 92);
    const stack = stacks.get(bin) ?? 0;
    stacks.set(bin, stack + 1);
    return { ...point, left: Math.max(1, Math.min(99, (bin / 92) * 100)), bottom: 7 + stack * 6 };
  });
  const sorted = values.slice().sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;

  return <aside className="player-stat-distribution" aria-label={en ? `${label} distribution` : `${label}分布`}>
    <header><div><span>{en ? 'LEAGUE DISTRIBUTION' : '联盟分布'}</span><h3>{label}</h3></div><button type="button" onClick={onClose} aria-label={en ? 'Close distribution' : '关闭分布图'}><X size={18}/></button></header>
    <p>{en ? 'Each dot is a player in the current filters.' : '每个圆点代表当前筛选范围内的一名球员。'}</p>
    <div className="player-stat-swarm" role="img" aria-label={en ? `${points.length} players; range ${number(min)} to ${number(max)}; median ${number(median)}` : `${points.length} 位球员；区间 ${number(min)} 至 ${number(max)}；中位数 ${number(median)}`}>
      {dots.map(({ player, stat, value, left, bottom }) => <i key={stat.playerId} className={player?.id === selectedPlayerId ? 'is-selected' : ''} style={{ left: `${left}%`, bottom: `${bottom}px` }} title={`${player?.name ?? stat.playerName ?? stat.playerId}: ${number(value)}${column.percent ? '%' : ''}`} />)}
    </div>
    <div className="player-stat-swarm-axis"><span>{number(min)}</span><span>{en ? `Median ${number(median)}` : `中位数 ${number(median)}`}</span><span>{number(max)}</span></div>
    <small>{en ? `${points.length} players · current season and filters` : `${points.length} 位球员 · 当前赛季与筛选条件`}</small>
  </aside>;
}

export function NBAPlayerStatsPage() {
  const data = useData();
  const { language } = useLanguage();
  const en = language === 'en';
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [distributionColumn, setDistributionColumn] = useState<PlayerColumn | null>(null);
  const [distributionOpen, setDistributionOpen] = useState(false);
  const [distributionDismissed, setDistributionDismissed] = useState(false);
  const [params, setParams] = useSearchParams();
  const playerSeasons = [...new Set(data.playerStats.map((row) => row.season))].sort((a, b) => b.localeCompare(a));
  const season = params.get('season') ?? playerSeasons[0] ?? data.seasons[0] ?? '2025-26';
  const type = params.get('type') === 'playoffs' ? 'playoffs' : 'regular';
  const category: Category = season!=='2026-27'&&['total','per100'].includes(params.get('category')||'')?'perGame':categories.includes(params.get('category') as Category) ? params.get('category') as Category : 'perGame';
  const query = params.get('q') ?? '';
  const team = params.get('team') ?? '';
  const teams=team.split(',').filter(Boolean);
  const scope=params.get('scope')||'none';
  const minMinutes = Math.max(0, Number(params.get('minMinutes') ?? (season === '2026-27' ? '0' : '500')));
  const direction = params.get('order') === 'asc' ? -1 : 1;
  const sort = params.get('sort') ?? (category === 'per36' ? 'PTS/36' : category === 'efficiency' ? 'TS%' : 'PTS');
  const set = (key: string, value: string) => { const next = new URLSearchParams(params); if(key==='season'||key==='category'){next.delete('sort');next.delete('category');setDistributionOpen(false);setSelectedPlayerId(null)}if (value) next.set(key, value); else next.delete(key); next.delete('page'); if (key === 'category') { next.delete('sort'); next.delete('order'); } setParams(next, { replace: true }); };
  const columns = useMemo<PlayerColumn[]>(() => {
    const stat = (key: keyof PlayerStats) => (row: PlayerStats) => typeof row[key] === 'number' ? row[key] as number : null;
    const rate = (label: string, key: keyof typeof data.playerStats[number]) => ({ label, value: stat(key), percent: true });
    const ordinary = (label: string, key: keyof PlayerStats, lowerIsBetter = false) => ({ label, value: stat(key), percent: false, lowerIsBetter });
    if(category==='total'||category==='per100')return (['pointsPerGame','reboundsPerGame','assistsPerGame','stealsPerGame','blocksPerGame','turnoversPerGame','fieldGoalsMadePerGame','fieldGoalsAttemptedPerGame','threePointersMadePerGame','threePointersAttemptedPerGame','freeThrowsMadePerGame','freeThrowsAttemptedPerGame'] as const).map((k,i)=>({
      label:['PTS','REB','AST','STL','BLK','TOV','FGM','FGA','3PM','3PA','FTM','FTA'][i],
      value:(row:PlayerStats)=>{const v=row[k];if(v==null)return null;
        const total=[row.pointsTotal,row.reboundsTotal,row.assistsTotal][i]??(k==='threePointersMadePerGame'?row.threePointersMadeTotal:undefined)??(row.season==='2026-27'?Math.round(v*row.gamesPlayed):null);
        return category==='total'?total:row.ratedTotals?.[i]!=null&&row.possessions?100*row.ratedTotals[i]/row.possessions:null;},
      lowerIsBetter:i===5}));
    if (category === 'per36') return (['pointsPerGame','reboundsPerGame','assistsPerGame','stealsPerGame','blocksPerGame'] as const).map((key,index)=>({label:['PTS/36','REB/36','AST/36','STL/36','BLK/36'][index],value:(row:PlayerStats)=>row.minutesPerGame?row[key]*36/row.minutesPerGame:null,percent:false}));
    if (category === 'efficiency') return [rate('FG%', 'fieldGoalPercentage'), rate('3P%', 'threePointPercentage'), rate('FT%', 'freeThrowPercentage'), rate('eFG%', 'effectiveFieldGoalPercentage'), rate('TS%', 'trueShootingPercentage'), rate('USG%', 'usagePercentage'), ordinary('ORtg', 'offensiveRating'), ordinary('DRtg', 'defensiveRating', true), ordinary('NetRtg','netRating')];
    return [ordinary('MIN','minutesPerGame'),ordinary('PTS','pointsPerGame'),ordinary('AST','assistsPerGame'),ordinary('OREB','offensiveReboundsPerGame'),ordinary('DREB','defensiveReboundsPerGame'),ordinary('STL','stealsPerGame'),ordinary('BLK','blocksPerGame'),ordinary('TOV','turnoversPerGame',true),ordinary('PF','personalFoulsPerGame',true),ordinary('FGM','fieldGoalsMadePerGame'),ordinary('FGA','fieldGoalsAttemptedPerGame'),rate('FG%','fieldGoalPercentage'),ordinary('3PM','threePointersMadePerGame'),ordinary('3PA','threePointersAttemptedPerGame'),rate('3P%','threePointPercentage'),ordinary('FTM','freeThrowsMadePerGame'),ordinary('FTA','freeThrowsAttemptedPerGame'),rate('FT%','freeThrowPercentage'),ordinary('+/-','plusMinusPerGame')];
  }, [category, data.playerStats]);
  const activeSort = columns.find(column => column.label === sort) ?? columns[0];
  const players = new Map(data.players.map(player => [player.id, player]));
  const pool=data.playerStats.filter(x=>x.season===season&&x.seasonType===type&&x.gamesPlayed>0&&(x.minutesPerGame??0)*x.gamesPlayed>=minMinutes);
  const rows = pool.filter(stat => stat.season === season && stat.seasonType === type && stat.gamesPlayed > 0 && (stat.minutesPerGame ?? 0) * stat.gamesPlayed >= minMinutes).map(stat => ({ stat, player: players.get(stat.playerId) })).filter(({stat,player}) => (!team || teams.includes(stat.teamId??player?.teamId??'') || stat.teamCodes?.some(ab=>data.teams.some(x=>x.abbreviation===ab&&teams.includes(x.id)))) && (!query || [player?.name ?? stat.playerName ?? '',player?.chineseName ?? '',...(stat.teamCodes??[stat.teamAbbreviation??player?.teamAbbreviation??'']).flatMap(k=>[k,teamName(k,false),teamName(k,true)])].some(value=>value.toLowerCase().includes(query.toLowerCase())))).sort((a,b)=>{const av=activeSort.value(a.stat),bv=activeSort.value(b.stat);if(av==null)return bv==null?0:1;if(bv==null)return -1;return (bv-av)*direction;});
  const rowsPage=rows;
  const rankCache=new Map<string,Map<number,number>>();
  const percentile=(c:PlayerColumn,r:PlayerStats,v:number|null)=>{
    if(v==null||scope==='none')return null;
    const primary=teams.find(id=>id===r.teamId||r.teamCodes?.includes(data.teams.find(t=>t.id===id)?.abbreviation??''));
    const teamId=scope==='team'?primary||r.teamId:'';
    const ab=data.teams.find(x=>x.id===teamId)?.abbreviation;
    const key=c.label+'-'+teamId;
    if(!rankCache.has(key))rankCache.set(key,percentiles(pool.filter(p=>!teamId||p.teamId===teamId||!!ab&&p.teamCodes?.includes(ab)).map(c.value)));
    return rankCache.get(key)?.get(v)??null;
  };
  const exportCsv = () => {
    const quote = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const header = [en?'Player':'球员',en?'Team':'球队',en?'Position':'位置',en?'Season':'赛季',en?'Season type':'赛段',en?'Category':'口径',...(isBoxSeason?[en?'Box scores through (ET)':'技术统计截止日（美东）',en?'Possessions through (ET)':'回合截止日（美东）',en?'Games with possession data':'回合统计场次',en?'Offensive possessions':'进攻回合数']:[]),...columns.map(column=>displayStatLabel(column.label,en))];
    const body = rows.map(({stat,player})=>[player?.name ?? stat.playerName ?? stat.playerId,teamCodesLabel(stat.teamCodes?.join(' / ') ?? stat.teamAbbreviation ?? player?.teamAbbreviation ?? '',en),positionName(player?.position,en),stat.season,en?stat.seasonType:stat.seasonType==='regular'?'常规赛':'季后赛',en?category:({perGame:'场均',per36:'每36分钟',efficiency:'效率',total:'总计',per100:'每百回合'})[category],...(isBoxSeason?[data.manifest.boxesThrough,data.manifest.advancedThrough,stat.ratedGames,stat.possessions]:[]),...columns.map(column=>{const value=column.value(stat);return value==null?'':column.percent?(value*100).toFixed(1):value.toFixed(1);})]);
    const csv = `\uFEFF${[header,...body].map(line=>line.map(quote).join(',')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const anchor = document.createElement('a'); anchor.href=url; anchor.download=`nba-player-stats-${season}-${type}.csv`; anchor.click(); window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const sortBy = (column: PlayerColumn) => {
    const next=params.get('sort')===column.label&&params.get('order')!=='asc'?'asc':'desc';
    const p=new URLSearchParams(params);p.set('sort',column.label);p.set('order',next);p.delete('page');setParams(p,{replace:true});
    setDistributionColumn(column);if(!distributionDismissed)setDistributionOpen(true);
  };
  const distributionCache = new Map<string, number[]>();
  const toneFor = (column: PlayerColumn, value: number | null) => {
    if (value == null || rows.length < 4) return 'neutral';
    const available=distributionCache.get(column.label)??rows.map(row=>column.value(row.stat)).filter((item):item is number=>item!=null).sort((a,b)=>a-b);
    distributionCache.set(column.label,available);
    let lo=0,hi=available.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(available[mid]<value)lo=mid+1;else hi=mid}
    const rank=lo/Math.max(1,available.length-1);
    const relative=column.lowerIsBetter?1-rank:rank;
    return relative>=.72?'high':relative<=.28?'low':'mid';
  };
  const toggleSelection = (playerId: string) => setSelectedPlayerId(current=>current===playerId?null:playerId);
  const selectedPlayer=selectedPlayerId?data.players.find(player=>player.id===selectedPlayerId):undefined;
  const showDistribution=distributionOpen&&!distributionDismissed&&distributionColumn!=null;
  const tableRows=rowsPage.map(({stat,player},index)=><tr key={stat.playerId+'-'+stat.seasonType} className={player&&selectedPlayerId===player.id?'is-selected':''} aria-selected={!!player&&selectedPlayerId===player.id} tabIndex={player?0:-1} onClick={event=>{if((event.target as HTMLElement).closest('a,button')||!player)return;toggleSelection(player.id);}} onKeyDown={event=>{if(event.target!==event.currentTarget||!player)return;if(event.key==='Enter'||event.key===' '){event.preventDefault();toggleSelection(player.id);}}}>
    <td>{index+1}</td><td>{player?<PlayerLink player={player} to={'/players/'+player.id+'?season='+season+'&type='+type}/>:<strong>{stat.playerName ?? stat.playerId}</strong>}</td><td>{(stat.teamCodes??[stat.teamAbbreviation??player?.teamAbbreviation??'—']).map(k=>teamName(k,en)).join(' / ')}</td><td>{positionName(player?.position,en)}</td>
    {columns.map(column=>{const value=column.value(stat),pct=percentile(column,stat,value);return <td key={column.label}><span className={`player-stat-value tone-${toneFor(column,value)}`}>{value==null?'—':column.percent?`${(value*100).toFixed(1)}%`:value.toFixed(1)}</span>{pct!=null&&<small className="mt-pct">{pct}</small>}</td>;})}
  </tr>);
  const isBoxSeason = type==='regular' && season === data.manifest.playerStatsSeason && data.manifest.playerStatsSource === 'NBA verified boxes';
  const totals = isBoxSeason ? [
    { label: en ? 'Season points' : '赛季总得分', field: 'pointsTotal' as const },
    { label: en ? 'Season rebounds' : '赛季总篮板', field: 'reboundsTotal' as const },
    { label: en ? 'Season assists' : '赛季总助攻', field: 'assistsTotal' as const },
    { label: en ? 'Made threes' : '赛季三分命中', field: 'threePointersMadeTotal' as const },
  ].map(({label,field}) => {
    const leader = rows.reduce<(typeof rows)[number] | undefined>((best,row) => (row.stat[field] ?? -1) > (best?.stat[field] ?? -1) ? row : best, undefined);
    return { label, value: leader?.stat[field], player: leader?.player?.name ?? leader?.stat.playerName ?? '—' };
  }) : [];
  return <div className="player-stats-page"><PageHead eyebrow={en?'NBA STATS · PLAYER SEASON DATA':'NBA 统计 · 球员赛季数据'} title={en?'NBA Player Stats':'NBA 球员统计榜'} description={en?'Season totals and per-game rates, sortable league distribution, team filters and CSV export.':'赛季累计与场均数据，支持效率榜、联盟分布、球队筛选和 CSV 导出。'} />
    <section className="directory-toolbar player-stats-toolbar"><label className="field"><span>{en?'Season':'赛季'}</span><select value={season} onChange={e=>set('season',e.target.value)}>{playerSeasons.map(value=><option key={value}>{value}</option>)}</select></label><label className="field"><span>{en?'Season type':'赛段'}</span><select value={type} onChange={e=>set('type',e.target.value)}><option value="regular">{en?'Regular season':'常规赛'}</option><option value="playoffs">{en?'Playoffs':'季后赛'}</option></select></label><label className="field"><span>{en?'Category':'统计口径'}</span><select value={category} onChange={e=>set('category',e.target.value)}><option value="perGame">{en?'Per game':'场均'}</option><option value="per36">{en?'Per 36 minutes':'每36分钟'}</option>{season==='2026-27'&&<><option value="total">{en?'Totals':'赛季累计'}</option><option value="per100">{en?'Per 100 possessions':'每百回合'}</option></>}<option value="efficiency">{en?'Efficiency':'效率'}</option></select></label><label className="field"><span>{en?'Percentiles':'数值百分位'}</span><select value={scope} onChange={e=>set('scope',e.target.value)}><option value="none">{en?'Off':'关闭'}</option><option value="league">{en?'League':'联盟'}</option><option value="team">{en?'Team':'队内'}</option></select></label><label className="field"><span><Search size={14}/>{en?'Search':'搜索球员'}</span><input value={query} onChange={e=>set('q',e.target.value)} placeholder={en?'Player / team':'姓名或球队'} /></label><label className="field"><span>{en?'Minimum season minutes':'最低赛季分钟'}</span><input type="number" min="0" value={minMinutes} onChange={e=>set('minMinutes',e.target.value)} /></label></section>
    <div className="sl"><details className="sl-box"><summary>{en?'Teams':'球队'} · {teams.length?data.teams.filter(x=>teams.includes(x.id)).map(x=>teamName(x.abbreviation,en)).join(' / '):en?'All teams':'全部球队'}</summary>
      <div className="sl-tabs">{data.teams.map(x=><button key={x.id} aria-pressed={teams.includes(x.id)} onClick={()=>set('team',(teams.includes(x.id)?teams.filter(id=>id!==x.id):[...teams,x.id]).join(','))}>{teamName(x.abbreviation,en)}</button>)}<button onClick={()=>set('team','')}>{en?'Clear':'清空'}</button></div></details>
      <nav className="sl-links">{[['scatter',en?'Player scatter':'球员散点'],['filter',en?'Stat intersections':'数据交集'],['multi',en?'Compare 2–4':'多人比较']].map(([link,title])=><Link key={link} to={'/player/'+link+'?season='+season+'&type='+type}>{title} ↗</Link>)}</nav>
      <p>{isBoxSeason?(en?'NBA box scores through ':'NBA 技术统计截至 ')+(data.manifest.boxesThrough??'—')+' · '+(data.manifest.finalCount??'—')+(en?' games. Per 100, usage and ratings use games through ':' 场。每百回合、使用率和攻防效率采用截至 ')+(data.manifest.advancedThrough??'—')+(en?' (PBPStats, matched offensive possessions).':' 的同批比赛，回合数取自 PBPStats。'):season}
        {scope!=='none'&&(en?' Small numbers show percentiles among qualifying players. Team percentiles use the first matching filter or latest team. All stats span the season.':' 小字为合格球员中的数值百分位。队内参照首个匹配的筛选球队，未选时按最近效力球队。球员数据按完整赛季计算。')}</p></div>
    {totals.length > 0 && <section className="season-total-grid" aria-label={en?'Season leaders':'赛季数据领跑者'}>{totals.map((item) => <article key={item.label}><span>{item.label}</span><strong>{item.value?.toLocaleString(en?'en-US':'zh-CN') ?? '—'}</strong><small>{item.player}</small></article>)}</section>}
    <section className="section table-section player-stats-section"><header className="player-stats-section-head"><div><h2>{en?`${season} Player Stats`:`NBA ${season} 赛季球员数据表`}</h2><p>{en?'Click a stat heading to sort and view its distribution. Select a row; select again to clear.':'点击数值列排序并切换分布指标；点击表格行选中球员，再次点击取消。'}</p><small>{rows.length} {en?'players':'位球员'} · {isBoxSeason?'NBA / PBPStats': 'NBA Stats API'} · {(isBoxSeason?data.manifest.playerStatsSeasonSourceUpdatedAt:data.manifest.playerStatsSourceUpdatedAt)?.slice(0,10)??data.updatedAt.slice(0,10)} · {en?'season feed':'赛季数据流'} {isBoxSeason && <a href="https://api.pbpstats.com/get-totals/nba?Season=2026-27&SeasonType=Regular%2BSeason&StartType=All&Type=Player" target="_blank" rel="noreferrer">{en?'Source ↗':'数据源 ↗'}</a>}</small><small>{en?'Color indicates relative rank within current filters, not an overall grade.':'颜色仅表示当前筛选范围内的相对分位，不代表综合评分。'} {isBoxSeason && (en?'TS% = points per shooting possession; eFG% credits the added value of threes; USG% estimates used possessions.':'TS% 综合衡量投篮与罚球得分效率；eFG% 体现三分额外价值；USG% 表示球员进攻回合使用占比。')}</small></div><button className="player-stats-download" type="button" onClick={exportCsv}><Download size={16}/>{en?'Download CSV':'下载数据'}</button></header>
      {selectedPlayer&&<div className="player-selection-note" role="status"><span>{en?'Selected':'已选球员'}：<PlayerLink player={selectedPlayer}/></span><button type="button" onClick={()=>setSelectedPlayerId(null)}>{en?'Clear':'取消选择'} <X size={14}/></button></div>}
      <div className={`player-stats-results${showDistribution?' has-distribution':''}`}>
        <div className="table-scroll player-stats-table-scroll"><table className="player-stats-table"><thead><tr><th>{en?'Rank':'排名'}</th><th>{en?'Player':'球员'}</th><th>{en?'Team':'球队'}</th><th>{en?'Position':'位置'}</th>{columns.map(column=><th key={column.label}><button className={`text-button${sort===column.label?' is-current':''}`} aria-pressed={sort===column.label} onClick={()=>sortBy(column)}>{displayStatLabel(column.label,en)}{sort===column.label?(direction===-1?' ↑':' ↓'):''}</button></th>)}</tr></thead><tbody>{tableRows}</tbody></table></div>
        {showDistribution&&distributionColumn&&<PlayerStatDistribution column={distributionColumn} rows={rows} selectedPlayerId={selectedPlayerId} en={en} onClose={()=>{setDistributionOpen(false);setDistributionDismissed(true);}}/>}
      </div>
      {!rows.length&&<Empty title={en?'No players match':'没有匹配球员'} message={en?'Try a lower minute threshold or clear filters.':'调低出场分钟门槛或清除筛选。'}/>}
    </section><DataMethodNote />
  </div>;
}

export function NBADailyPage() {
  const data = useData(); const { language } = useLanguage(); const en = language==='en'; const [params,setParams]=useSearchParams();
  const all = data.daily ?? []; const type=params.get('type')==='playoffs'?'playoffs':'regular';
  const seasons=[...new Set([...all.map(row=>row.season),...(data.manifest.playerStatsSource==='NBA verified boxes'?['2025-26']:[])])].sort((a,b)=>b.localeCompare(a));
  const season=params.get('season')??seasons[0]??'';
  if(season && !seasons.includes(season))seasons.push(season);
  const dates=[...new Set(all.filter(row=>row.season===season&&row.seasonType===type).map(row=>row.date))].sort((a,b)=>b.localeCompare(a));
  const requestedDate=params.get('date')??''; const date=requestedDate||dates[0]||'';
  if(requestedDate && !dates.includes(requestedDate))dates.unshift(requestedDate);
  const query=params.get('q')??''; const team=params.get('team')??'';
  const teams=new Map(data.teams.map(team=>[team.id,team])); const players=new Map(data.players.map(player=>[player.id,player]));
  const role=params.get('role')||'',min=Math.max(0,Number(params.get('min')||0));
  const filteredLogs=all.filter(row=>row.season===season&&row.seasonType===type&&row.date===date&&(!min||row.minutes>=min)&&(!role||row.starter===(role==="start"))&&(!team||row.teamId===team)&&(!query||[players.get(row.playerId)?.name??'',players.get(row.playerId)?.chineseName??'',players.get(row.playerId)?.shortName??'',row.teamAbbreviation,teamName(row.teamAbbreviation,false),teamName(row.teamAbbreviation,true),row.opponent,row.opponent.replace(/\b[A-Z]{3}\b/g,k=>teamName(k,false))].some(value=>value.toLowerCase().includes(query.toLowerCase())))).sort((a,b)=>b.points-a.points);
  const logs=filteredLogs;
  const fixture=(label:string)=>en?label:label.replace(/\b[A-Z]{3}\b/g,k=>teamName(k,false));
  const set=(key:string,value:string)=>{const next=new URLSearchParams(params);if(value)next.set(key,value);else next.delete(key);next.delete('page');if(key==='type'||key==='season')next.delete('date');setParams(next,{replace:true});};
  return <><PageHead eyebrow={en?'NBA GAME LOGS':'NBA 逐场技术统计'} title={en?'Daily NBA Box Scores':'每日 NBA 球员数据'} description={en?'Game dates are Eastern. Tipoffs use Beijing time. Select a matchup to view the game.':'按美东比赛日浏览，开球时间为北京时间。点击对阵查看比赛详情。'} />
    <section className="directory-toolbar"><label className="field"><span>{en?'Season':'赛季'}</span><select value={season} onChange={e=>set('season',e.target.value)}>{seasons.map(value=><option key={value}>{value}</option>)}</select></label><label className="field"><span>{en?'Season type':'赛段'}</span><select value={type} onChange={e=>set('type',e.target.value)}><option value="regular">{en?'Regular season':'常规赛'}</option><option value="playoffs">{en?'Playoffs':'季后赛'}</option></select></label><label className="field"><span>{en?'Date':'比赛日期'}</span><select value={date} onChange={e=>set('date',e.target.value)}>{dates.map(value=><option key={value}>{value}</option>)}</select></label><label className="field"><span>{en?'Team':'球队'}</span><select value={team} onChange={e=>set('team',e.target.value)}><option value="">{en?'All teams':'全部球队'}</option>{data.teams.map(value=><option key={value.id} value={value.id}>{value.abbreviation}</option>)}</select></label><label className="field"><span><Search size={14}/>{en?'Player / team':'球员或球队'}</span><input value={query} onChange={e=>set('q',e.target.value)} /></label></section>
    <div className="sl-bar"><label>{en?'Role':'出场角色'}<select value={role} onChange={e=>set('role',e.target.value)}><option value="">{en?'All':'全部'}</option><option value="start">{en?'Starter':'首发'}</option><option value="bench">{en?'Bench':'替补'}</option></select></label><label>{en?'Minimum minutes':'最低分钟'}<input type="number" value={min} min="0" onChange={e=>set('min',e.target.value)}/></label>
    {season==='2026-27'&&<Link to={'/game?date='+date}>{en?'Game center':'球场速递'} ↗</Link>}</div>
    <p>{en?'Leaders in the filtered sample. Role filters exclude games without confirmed lineups.':'当前筛选范围内的单项最佳。按角色筛选时排除未核实首发的记录。'}</p>
    <section className="daily-grid">{dailyAwards(filteredLogs).map(({en:title,zh,top,leaders})=><article className="directory-card" key={title}>
      <strong>{en?title:zh} · {top}</strong>
      {leaders.map(row=>{
        const profile=players.get(row.playerId);
        const player=profile&&{...profile,teamAbbreviation:row.teamAbbreviation||profile.teamAbbreviation};
        return player?<PlayerLink key={row.id} player={player} to={'/players/'+player.id+'?season='+season+'&type='+type}/>:<span key={row.id}>{row.playerId}</span>
      })}</article>)}</section>
    {!!filteredLogs.length&&<details className="sl-box"><summary>{en?'How daily leaders are selected':'每日最佳评选规则'}</summary>
     <p>{en?'Leaders use the filtered pool. Points, rebounds, assists, steals and blocks use single-game totals. Bench scoring only includes confirmed reserves. The defensive activity metric adds steals and blocks. All positive ties are shown.':'前五项分别取当前筛选范围内单场得分、篮板、助攻、抢断、盖帽的最高值。替补得分仅统计已核验的替补。防守活跃度取抢断与盖帽之和。正数并列时全部展示。'}</p>
     <p>{en?'CourtMatch fantasy score = PTS + 1.2 × REB + 1.5 × AST + 3 × (STL + BLK) − TO. These are site calculations.':'本站范特西得分 = 得分 + 1.2 × 篮板 + 1.5 × 助攻 + 3 ×（抢断 + 盖帽）− 失误。以上均为本站按技术统计计算的结果。'}</p>
    </details>}
    <section className="section table-section"><div className="section-title"><div><h2>{date|| (en?'No game logs available':'暂无逐场数据')}</h2><p>{filteredLogs.length} {en?'player box scores':'条球员比赛记录'} · NBA / PBPStats / ESPN · {season} · {type==='regular'?(en?'Regular season':'常规赛'):(en?'Playoffs':'季后赛')}</p></div><small>{data.manifest.dailySourceUpdatedAt?.slice(0,10)??data.updatedAt.slice(0,10)}</small></div>
    <div className="table-scroll"><table><thead><tr><th>{en?'Player':'球员'}</th><th>{en?'Matchup':'比赛'}</th>{(en?['MIN','PTS','REB','AST','STL','BLK','TOV','FG','3P','FT','+/-']:['上场时间','得分','篮板','助攻','抢断','盖帽','失误','投篮','三分','罚球','正负值']).map(label=><th key={label}>{label}</th>)}<th>{en?'Result':'结果'}</th></tr></thead><tbody>{logs.map(row=>{const player=players.get(row.playerId);return player?<tr key={row.id}><td><PlayerLink player={player} to={'/players/'+player.id+'?season='+season+'&type='+type}/></td><td>{row.scheduleId?<Link to={'/game?id='+row.scheduleId}>{fixture(row.matchup)} ↗</Link>:fixture(row.matchup)}</td><td>{Number.isFinite(row.minutes)?number(row.minutes,1):'—'}</td><td><strong>{number(row.points,0)}</strong></td><td>{number(row.rebounds,0)}</td><td>{number(row.assists,0)}</td><td>{number(row.steals,0)}</td><td>{number(row.blocks,0)}</td><td>{number(row.turnovers,0)}</td><td>{number(row.fieldGoalsMade,0)}-{number(row.fieldGoalsAttempted,0)}</td><td>{number(row.threePointersMade,0)}-{number(row.threePointersAttempted,0)}</td><td>{number(row.freeThrowsMade,0)}-{number(row.freeThrowsAttempted,0)}</td><td>{(row.plusMinus??0)>0?'+':''}{number(row.plusMinus,0)}</td><td>{row.result}</td></tr>:null})}</tbody></table></div>{!logs.length&&<Empty title={en?'No game logs':'当前日期暂无记录'} message={en?'Select another date, team, or season type.':'请选择其他比赛日期、球队或赛段。'}/>}</section>
    <small className="data-source-caption">{teams.size} {en?'teams':'支球队'} · {all.filter(r=>r.season===season&&r.seasonType===type).length.toLocaleString()} {en?'player game logs':'条球员逐场数据'} · NBA / PBPStats / ESPN</small><DataMethodNote />
  </>;
}
