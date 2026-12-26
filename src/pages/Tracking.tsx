import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useTrackingData } from '../lib/use-tracking';
import { ArrowLeftRight, ArrowUpRight, ChevronDown, Copy, Download, RotateCcw, Search, X } from 'lucide-react';
import { DuelCard } from '../components/DuelCard';
import { percentiles } from '../lib/season';
import { PageHead } from '../components/Common';
import { Button } from '../components/ui/button';
import { Portrait, TrackingChart } from '../components/TrackingChart';
import { useLanguage } from '../i18n';
import { copyLink, downloadCSV } from '../lib/export';
import { teamName } from '../lib/nba-teams';
import { columnRanks, teamStints, untrackedEvents, threshold, trackingParams, format, opponents, orderRows, roster, ROLLUP, SEASONS, summarize,
  type Directory, type Metric, type Opponent, type Stats, type TrackedPlayer, type TrackingFile } from '../lib/tracking';
import './tracking.css';

type Patch = Record<string, string | number | undefined>;
type Update = (patch: Patch) => void;
type Context = {
  files: TrackingFile[]; players: TrackedPlayer[]; teams: string[]; en: boolean; codes: Map<string,number>;
  season: string; type: string; period: string; date: string; update: Update; params: URLSearchParams;
};
const columns: [Metric,string,string][] = [
  ['possessions','Poss','回合'],['ppp','Matchup PPP','对位效率'],['games','GP','场次'],['points','PTS','得分'],
  ['assists','AST','助攻'],['turnovers','TOV','失误'],['blocks','BLK','盖帽'],['fg','FG%','投篮命中率'],
  ['fga','FGA','投篮出手'],['three','3P%','三分命中率'],['fg3a','3PA','三分出手'],['fta','FTA','罚球出手'],
  ['per100','PTS / 100','每百回合得分'],['fgm','FGM','投篮命中'],['fg3m','3PM','三分命中'],['ftm','FTM','罚球命中'],
  ['minutes','Minutes','对位分钟'],['teamPoints','Team PTS','球队得分'],['fouls','Shooting fouls','投篮犯规'],
];
const digits = (raw: string | null, fallback: number, max: number) =>
  raw && /^\d+$/.test(raw) ? Math.min(max, Number(raw)) : fallback;
const normalize = (q: string) => q.toLowerCase().normalize('NFD').replace(/\p{M}|[\s.'’-]/gu, '');
const matches = (p: TrackedPlayer, text: string) => normalize([p.name, p.id, p.profile?.chineseName, ...p.profile?.aliases ?? [],
  ...p.teams.flatMap(t => [t,teamName(t,true),teamName(t,false)])].join(' ')).includes(normalize(text));
const label = (p: TrackedPlayer, en: boolean) => p.teams.map(t => en ? t : teamName(t,false)).join(' / ');
const sample = (s: Stats, en: boolean) => en ? {high:'High', medium:'Medium',low:'Low'}[s.quality] :
  {high:'大样本',medium:'中样本',low:'小样本'}[s.quality];
function query(base: URLSearchParams, patch: Patch) {
  const next = new URLSearchParams(base);
  for (const [key, val] of Object.entries(patch)) {
    if (val === undefined || val === '') next.delete(key);
    else next.set(key, String(val));
  }
  return next;
}
function Share({ en }: { en: boolean }) {
  const [result, setResult] = useState('');
  return <Button onClick={async () => {
    const ok = await copyLink();
    setResult(ok ? (en ? 'Copied' : '已复制') : (en ? 'Copy from address bar' : '请复制地址栏链接'));
    setTimeout(() => setResult(''), 2600);
  }}><Copy size={15}/>{result || (en?'Copy link':'复制链接')}</Button>;
}
function PlayerPicker({ players, value, teams, team, onPick, onTeam, en, title, exclude }: {
  players: TrackedPlayer[]; value?: TrackedPlayer; teams: string[]; team: string; onPick: (p: TrackedPlayer) => void;
  onTeam: (team: string) => void; en: boolean; title: string; exclude?: number;
}) {
  const [input, setInput] = useState('');
  const choices = useMemo(() => players.filter(p => p.id !== exclude && (!team || p.teams.includes(team)) &&
    (!input || matches(p,input))), [players, team, input, exclude]);
  function pick(p?: TrackedPlayer) { if (p) { setInput(''); onPick(p); } }
  return <div className="mt-picker">
    <label><span>{en?'Team':'球队'} · {title}</span>
      <select value={team} onChange={event => {setInput(''); onTeam(event.target.value);}}>
        <option value="">{en?'All teams':'全部球队'}</option>
        {teams.map(code => <option key={code} value={code}>{teamName(code,en)}</option>)}
      </select>
    </label>
    <label><span>{title}</span>
      <select value={value?.id ?? ''} onChange={e => pick(choices.find(p => p.id === Number(e.target.value)))}>
        <option value="" disabled>{en?'Choose a player':'选择球员'}</option>
        {value && !choices.includes(value) && <option value={value.id}>{value.name}</option>}
        {choices.map(p => <option key={p.id} value={p.id}>{p.name} · {label(p,en)}</option>)}
      </select>
    </label>
    <div className="mt-search">
      <label><span>{en?'Find player':'查找球员'}</span>
        <span className="mt-input"><Search size={15}/><input type="search" placeholder={en?'Name or team':'姓名或球队'}
          value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => {
            if (e.key === 'Enter') pick(choices[0]);
            if (e.key === 'Escape') setInput('');
          }}/></span>
      </label>
      {input && <div className="mt-results">
        {choices.slice(0,12).map(p => <button key={p.id} onClick={() => pick(p)}>
          <Portrait player={p} size={30}/><b>{p.name}</b><small>{label(p,en)}</small></button>)}
        {!choices.length && <p>{en?'No players match.':'没有符合条件的球员。'}</p>}
      </div>}
    </div>
  </div>;
}
function RosterFilter({ en, teams, selected, onSelect }: { en: boolean; teams: string[]; selected: string[]; onSelect: (codes: string[]) => void }) {
  return <details className="mt-rosters">
    <summary>{en?'Opponent rosters':'对手阵容'} · {selected.length || (en?'All':'全部')} <ChevronDown size={14}/></summary>
    <div className="mt-roster-options">
      <p>{en?'Includes a traded player’s entire sample for every team they represented.' :
        '按赛季阵容筛选。转会球员的全部对位会计入其效力过的每支球队。'}</p>
      <div>{teams.map(code => <label key={code}>
        <input type="checkbox" checked={selected.includes(code)} onChange={e => onSelect(e.target.checked ?
          [...selected,code] : selected.filter(t => t !== code))}/>{teamName(code,en)}</label>)}</div>
      <Button onClick={() => onSelect([])}>{en?'Clear teams':'清空球队'}</Button>
    </div>
  </details>;
}

function MatchupTable({ rows, ctx, focus, onFocus, pairUrl, owner, defense }: {
  rows: Opponent[]; ctx: Context; focus?: number; onFocus: (id?: number) => void; pairUrl: (id:number) => string;
  owner: TrackedPlayer; defense: boolean;
}) {
  const {en, params, update, season, type, date} = ctx;
  const metric = columns.find(c => c[0] === params.get('sort'))?.[0] ?? 'possessions';
  const asc = params.get('order') === 'asc';
  const heat = params.get('displayMode') === 'fill';
  const sorted = orderRows(rows,metric,asc);
  const hidden = columns.map(c => c[0]).filter(k => params.get('hide')?.split(',').includes(k));
  if (hidden.length === columns.length) hidden.length = 0;
  const visible = columns.filter(([key]) => !hidden.includes(key));
  const pct=new Map(visible.map(([k])=>[k,percentiles(rows.map(r=>r[k]))]));
  const metricLabel=(key:Metric,eng:string,zh:string)=>key==='blocks'?(defense?(en?'Blocks made':'送出盖帽'):(en?'Blocked attempts':'被盖帽')):en?eng:zh;
  const ranks = new Map(visible.map(([key]) => [key, columnRanks(rows.map(r => r[key]))]));
  function csv() {
    const labels = (en ? ['Rank','Offense ID','Offense','Defense ID','Defense','Season','Type','Source updated'] :
      ['排名','进攻球员编号','进攻方','防守球员编号','防守方','赛季','比赛类型','来源更新时间']).concat(columns.map(c => metricLabel(c[0],c[1],c[2])));
    downloadCSV('CourtMatch-' + season + '-' + type + '-' + owner.id + (defense?'-defense':'-offense') + '.csv',labels,
      sorted.map(r => {
        const a = defense ? r.player : owner, b = defense ? owner : r.player;
        return [r.rank,a.id,a.name,b.id,b.name,season,en?type:(type==='regular'?'常规赛':'季后赛'),date,
          ...columns.map(([key]) => r[key] === null ? null : format(r[key],key))];
      }));
  }
  return <section className="mt-box mt-table-box">
    <div className="mt-between">
      <div><h2>{en?'Opponent breakdown':'对手数据明细'} <em>{rows.length}</em></h2>
        <p>{en?'Sort any statistic. Select a name to pin or use the arrow to compare both directions.' :
          '点列名排序，点球员姓名锁定，点箭头查看两人的双向对位。'}</p></div>
      <div className="mt-actions">
        <div className="mt-toggle">
          <button aria-pressed={!heat} onClick={() => update({displayMode:undefined})}>{en?'Values + percentile':'数值与百分位'}</button>
          <button aria-pressed={heat} onClick={() => update({displayMode:'fill'})}>{en?'Rank fill':'排名填色'}</button>
        </div>
        <details className="mt-col-select"><summary>{en?'Columns':'显示列'} <ChevronDown size={14}/></summary>
          <div>{columns.map(([key,eng,zh]) => <label key={key}><input type="checkbox" checked={!hidden.includes(key)}
            disabled={visible.length === 1 && !hidden.includes(key)} onChange={e => update({hide:(e.target.checked ?
              hidden.filter(x => x !== key) : [...hidden,key]).join(',')})}/>{metricLabel(key,eng,zh)}</label>)}</div>
        </details>
        <Button disabled={!rows.length} onClick={csv}><Download size={15}/> CSV</Button>
      </div>
    </div>
    <div className="mt-scroll" tabIndex={0}>
      <table>
        <caption className="sr-only">{owner.name} · {ctx.period} · {defense ? (en?'Defense':'防守') : (en?'Offense':'进攻')}</caption>
        <thead><tr><th scope="col">{en?'Rank / opponent':'排名 / 对手'}</th>
          {visible.map(([key,eng,zh]) => <th key={key} scope="col" aria-sort={key === metric ? asc ? 'ascending' : 'descending' : 'none'}>
            <button onClick={() => update({sort:key, order:metric===key && !asc?'asc':'desc'})}>
              {metricLabel(key,eng,zh)} {metric===key?(asc?'↑':'↓'):''}
            </button></th>)}<th>{en?'Sample':'样本'}</th>
        </tr></thead>
        <tbody>{sorted.map(row => <tr key={row.player.id} className={row.player.id===focus?'mt-current':''} onClick={event=>{if(!(event.target as Element).closest('a,button'))onFocus(row.player.id===focus?undefined:row.player.id)}}>
          <th scope="row">
            <div className="mt-identity">
              <button aria-pressed={row.player.id===focus} onClick={() => onFocus(row.player.id===focus?undefined:row.player.id)}>
                <small>{row.rank??'—'}</small><Portrait player={row.player} size={34}/>
                <span><b>{row.player.name}</b><small>{label(row.player,en)}</small></span>
              </button>
              <Link to={pairUrl(row.player.id)} aria-label={(en?'Compare with ':'对比 ')+row.player.name}><ArrowUpRight size={17}/></Link>
            </div>
          </th>
          {visible.map(([key]) => {
            const value = row[key];
            const item = value === null ? undefined : ranks.get(key)?.get(value);
            const score = item?.intensity ?? 0;
            const percentile=value!=null?pct.get(key)?.get(value):undefined;
            const hue = key==='turnovers'||key==='fouls'?'var(--muted)':score > 0 ? 'var(--mt-high)' : 'var(--mt-low)';
            const ink = 'color-mix(in srgb,' + hue + ' ' + Math.round(100 * Math.abs(score)) + '%,var(--text))';
            return <td key={key} className={key === metric ? 'mt-sorted':''}
              title={item ? (en?'Rank in column ':'本列排名 ') + item.rank + ' / ' + item.count : undefined}>
              {heat && <i style={{background:hue,opacity:0.16*Math.abs(score)}}/>}
              <span style={{color:heat || !score ? 'var(--text)' : ink}}>{format(value,key)}</span>{!heat&&percentile!=null&&<small className="mt-pct" title={en?'Value percentile':'数值百分位'}>{percentile}</small>}
            </td>;
          })}
          <td>{sample(row,en)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p>{en?'Points, assists and turnovers belong to the attacker. Blocks are credited to the defender. Colors show rank within each column. Green means higher, orange lower, including turnovers.' :
      '得分、助攻和失误属于进攻方，盖帽属于防守方。颜色按各列数值排名，绿色偏高，橙色偏低。失误也按数值着色，颜色不代表优劣。'}</p>
  </section>;
}

function TeamStints({ctx, player, other, defense = false}: {
  ctx: Context; player: TrackedPlayer; other?: TrackedPlayer; defense?: boolean;
}) {
  const { en, files, players, period } = ctx;
  const [open, setOpen] = useState(!!other || window.location.hash==='#team-stints');
  const [queryText, setQueryText] = useState('');
  const [team, setTeam] = useState('');
  const names = useMemo(()=>new Map(players.map(p=>[p.id,p])),[players]);
  const entries = useMemo(()=>teamStints(files,player.id,defense,other?.id),[files,player.id,defense,other?.id]);
  if (!entries.length) return null;
  const teams = [...new Set(entries.map(x=>x.team))].sort();
  const singleDirection = !!other && entries.every(x=>x.row[0]===entries[0].row[0]);
  const scope = singleDirection ? names.get(entries[0].row[0])!.name + (en?' on offense vs ':' 进攻，对位 ') + names.get(entries[0].row[1])!.name :
    other ? player.name+' ↔ '+other.name : player.name + ' · ' + (defense ? (en?'Defense':'防守') : (en?'Offense':'进攻'));
  const matching = entries.filter(x=>(!team || x.team===team) &&
    (!queryText || matches(names.get(x.row[0])!,queryText) || matches(names.get(x.row[1])!,queryText)));
  const headings = en ? ['Season','Offense','Team','Defense','Poss','Matchup PPP','GP','PTS','FG','3PT','FT','AST','TOV','BLK','Min','Team PTS','Shooting fouls'] :
    ['赛季','进攻方','效力球队','防守方','回合','对位效率','场次','得分','投篮','三分','罚球','助攻','失误','盖帽','分钟','球队得分','投篮犯规'];
  const values = ({row,team,season}:typeof entries[number]) => [
    season,names.get(row[0])!.name,en?team:teamName(team,false),names.get(row[1])!.name,
    (row[3]/10).toFixed(1),row[3] ? format(summarize([row]).ppp,'ppp') : '—',row[2],row[4],
    row[8]+'/'+row[9],row[10]+'/'+row[11],row[12]+'/'+row[13],row[5],row[6],row[7],
    (row[14]/600).toFixed(1),row[15],row[16]
  ];
  // Keep the team and key stats visible on phones. The heading already names
  // both players for one-direction pairs. The download always keeps every ID.
  const opponentCol = other || defense ? 1 : 3;
  const visible = [2, ...(singleDirection?[]:[opponentCol]), 4,5,7,6,8,9,10,11,12,13,14,15,16];
  return <details id="team-stints" className="mt-box mt-audit mt-stints" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary><span>{en?'Team splits after a trade':'换队前后对位明细'} · {entries.length}
      <small>{scope}</small></span><ChevronDown size={15}/></summary>
    {open && <>
      <p>{en?'Same opponent, different offensive teams. The season totals already include these stints. Filters here affect only this table.':
        '同赛季，同一防守人，按进攻球员当时效力的球队拆分。赛季合计已包含这些记录，筛选只影响本表。'}</p>
      <div className="mt-between">
        <div className="mt-actions">
          <select aria-label={en?'Offensive team for split':'按进攻方效力球队筛选'} value={team} onChange={e=>setTeam(e.target.value)}>
            <option value="">{en?'All offensive teams':'进攻方全部球队'}</option>
            {teams.map(t=><option key={t} value={t}>{teamName(t,en)}</option>)}
          </select>
          {!other && <input type="search" value={queryText} onChange={e=>setQueryText(e.target.value)}
            aria-label={en?'Find a player in team splits':'搜索换队明细'} placeholder={en?'Search players':'搜索球员'}/>}
        </div>
        <div className="mt-actions">
          <small aria-live="polite">{matching.length} / {entries.length}</small>
          <Button disabled={!matching.length} onClick={()=>downloadCSV('CourtMatch-'+ctx.season+'-'+ctx.type+'-team-splits.csv',
            [...headings,en?'Offense ID':'进攻方编号',en?'Defense ID':'防守方编号',en?'Team code':'球队代码',en?'Game file updated':'逐场文件更新'],
            matching.map(r=>[...values(r),r.row[0],r.row[1],r.team,r.source]))}><Download size={15}/>CSV</Button>
        </div>
      </div>
      {matching.length ? <div className="mt-scroll" tabIndex={0}>
        <table><caption className="sr-only">{period} · {en?'By offensive team':'按进攻方效力球队拆分'}</caption>
          <thead><tr>{visible.map(i=><th scope="col" key={i}>{headings[i]}</th>)}</tr></thead>
          <tbody>{matching.map(item=>{
            const cells = values(item);
            return <tr key={[item.season,item.team,item.row[0],item.row[1]].join('/')}>
              {visible.map(i=>i===2 ? <th scope="row" key={i}><b>{cells[i]}</b>
                {files.length>1 && <small>{item.season}</small>}</th> :
                <td key={i} className={i===opponentCol?'mt-stint-player':undefined}>
                  {i===opponentCol && !other ?
                    <Link to={'/matchups/player/?'+new URLSearchParams({season:item.season,type:ctx.type,
                      leftPlayer:String(item.row[0]),rightPlayer:String(item.row[1])})+'#team-stints'}>{cells[i]} ↗</Link> : cells[i]}
                </td>)}
            </tr>;
          })}</tbody>
        </table></div> : <p>{en?'No matching team splits.':'没有符合条件的换队明细。'}</p>}
    </>}
  </details>;
}

function ZeroEvents({ ctx, player, other, defense = false, initiallyOpen = false }: {
  ctx: Context; player: TrackedPlayer; other?: TrackedPlayer; defense?: boolean; initiallyOpen?: boolean;
}) {
  const { en, files, players, period } = ctx;
  const [showAll, setShowAll] = useState(false);
  const [expanded, setExpanded] = useState(initiallyOpen);
  const [search, setSearch] = useState('');
  const lookup = useMemo(() => new Map(players.map(p => [p.id,p])),[players]);
  const current = useMemo(() => other ? [
    ...untrackedEvents(files,player.id,other.id), ...untrackedEvents(files,other.id,player.id),
  ] : defense ? untrackedEvents(files,undefined,player.id) : untrackedEvents(files,player.id),[files,player,other,defense]);
  const total = files.reduce((n, f) => n + f.zeroPossessionEvents.length, 0);
  if (!total) return null;
  const all = !current.length || showAll;
  const scope = other ? player.name+' ↔ '+other.name : player.name + ' · ' +
    (defense ? (en?'Defense':'防守') : (en?'Offense':'进攻'));
  const available = expanded && all ? untrackedEvents(files) : current;
  const items = search ? available.filter(r => matches(lookup.get(r.offense)!,search) || matches(lookup.get(r.defense)!,search)) : available;
  const headings = en ? ['Season','Offense','Defense','Poss','GP','PTS','FG','3PT','FT','AST','TOV','BLK'] :
    ['赛季','进攻方','防守方','回合','场次','得分','投篮','三分','罚球','助攻','失误','盖帽'];
  const values = (r:typeof items[number]) => [r.season,lookup.get(r.offense)!.name,lookup.get(r.defense)!.name,
    0,r.games,r.points,r.fg,r.three,r.ft,r.assists,r.turnovers,r.blocks];
  return <details className="mt-box mt-audit" open={expanded} onToggle={e => setExpanded(e.currentTarget.open)}>
    <summary><span>{en?'Zero-possession records':'零回合记录'} · {total}
      <small>{scope} · {current.length}</small></span><ChevronDown size={15}/></summary>
    {expanded && <>
      <p>{en?'The source reports zero tracked possessions for these rows, sometimes with scoring events. They are excluded from totals, rankings and charts.':
        '来源将以下对位的追踪回合记为零，部分仍有得分等事件。这里仅列原始记录，不计入汇总、排名和图表。'}</p>
      <div className="mt-between">
        <div className="mt-toggle">
          <button disabled={!current.length} aria-pressed={!all} onClick={()=>{setShowAll(false);setSearch('');}}>
            {en?'Selection':'当前选择'} · {current.length}</button>
          <button aria-pressed={all} onClick={()=>{setShowAll(true);setSearch('');}}>
            {en?'All players':'全部球员'} · {total}</button>
        </div>
        <div className="mt-actions">
          <input type="search" value={search} aria-label={en?'Filter raw records':'筛选原始记录'}
            placeholder={en?'Find player or team':'搜索球员或球队'} onChange={e=>setSearch(e.target.value)}/>
          <Button disabled={!items.length} onClick={()=>downloadCSV('CourtMatch-'+ctx.season+'-'+ctx.type+'-zero-possessions.csv',
            [...headings,en?'Offense ID':'进攻方编号',en?'Defense ID':'防守方编号',en?'Type':'阶段',en?'Source updated':'来源更新'],
            items.map(r=>[...values(r),r.offense,r.defense,en?ctx.type:(ctx.type==='regular'?'常规赛':'季后赛'),files.find(f=>f.ref.season===r.season)!.ref.sourceUpdatedAt]))}>
            <Download size={15}/>CSV</Button>
        </div>
      </div>
      {items.length ? <div className="mt-scroll" tabIndex={0}>
        <table><caption className="sr-only">{period} · {en?'Zero-possession records':'零回合记录'}</caption>
          <thead><tr>{headings.map(h=><th key={h}>{h}</th>)}</tr></thead>
          <tbody>{items.map(r=><tr key={[r.season,r.offense,r.defense].join('/')}>
            {values(r).map((value,i)=>i===0 ? <th scope="row" key={i}>{value}</th> : <td key={i}>{value}</td>)}
          </tr>)}</tbody>
        </table></div> : <p>{en?'No matching events.':'没有符合条件的记录。'}</p>}
    </>}
  </details>;
}

function Explorer({ ctx, pathId }: { ctx: Context; pathId?: string }) {
  const {en, files, players, teams, params, update, period, date} = ctx;
  const defense = params.get('perspective') === 'defense';
  const team = teams.find(code => code === params.get('team')) ?? '';
  const requested = pathId || params.get('player');
  const within = players.filter(p => !team || p.teams.includes(team));
  const owner = within.find(p => p.id === Number(requested)) ?? within.find(p => p.id===201939) ?? within[0];
  const all = useMemo(() => opponents(files,players,owner.id,defense), [files,players,owner,defense]);
  const rosterOn=params.get('rosters')!=='off';
  const chosenTeams = [...new Set((params.get('opponentTeam')??'').split(',').filter(code => teams.includes(code)))];
  const teamFilters=rosterOn?chosenTeams:[];
  const locked = params.get('lockedOpponent') === '1' || !!(pathId && params.has('opponent'));
  const search = params.get('search') ?? '';
  const quality = params.get('quality') ?? '';
  const position = params.get('position') ?? '';
  const filtered = all.filter(r => (!teamFilters.length || r.player.teams.some(t => teamFilters.includes(t))) &&
    (!locked || r.player.id === Number(params.get('opponent'))) && (!search || matches(r.player,search)) &&
    (!quality || quality === r.quality) && (!position || position === r.player.profile?.position));
  const peak = filtered[0]?.possessions ?? 0;
  const {minimum, quartiles} = threshold(peak,params.get('minPossessions'),locked);
  const allRows = filtered.filter(r => r.possessions >= minimum);
  const unlimited = !!teamFilters.length || params.get('limit') === 'all';
  const rows = unlimited ? allRows : allRows.slice(0,60);
  const total = allRows.length ? summarize(allRows.flatMap(r => r.rows)) : undefined;
  const pinned = rows.find(r => r.player.id === Number(params.get('opponent')))?.player.id;
  const metric = params.get('axis')==='per100' ? 'per100' : 'ppp';
  const size = Math.max(30, Math.round(digits(params.get('size'), params.get('avatarSize')==='small'?30:params.get('avatarSize')==='large'?70:50,80)/5)*5);
  const reset = { opponent: undefined, lockedOpponent: undefined, minPossessions: undefined };
  const pick = (id: number) => update({...reset, player:id, empty:undefined, search:undefined});
  const focus = (id?:number) => update({opponent:id, lockedOpponent:undefined});
  const pairUrl = (id:number) => '/matchups/player/?' + query(new URLSearchParams(),{
    season:ctx.season, type:ctx.type, leftPlayer:owner.id, rightPlayer:id, perspective:defense?'defense':undefined,
  });
  const resetView = () => update({...reset, team:undefined, opponentTeam:undefined, search:undefined, quality:undefined,
    position:undefined, minPossessions:0, limit:'all', player:owner.id});
  if(params.get('empty')==='1')return <section className="mt-box"><PlayerPicker players={players} teams={teams} team={team} en={en} title={en?'Player':'球员'} onPick={p=>pick(p.id)} onTeam={team=>update({team})}/><Button onClick={()=>update({empty:undefined,player:201939,team:undefined})}>{en?'Curry example':'查看 Curry 示例'}</Button></section>;
  if (requested && owner.id !== Number(requested)) return <section className="mt-box mt-empty">
    <p>{en?'No tracking sample for the requested player in this period or team.':'所选球员在该阶段或球队没有追踪样本。'}</p>
    <Button onClick={resetView}>{en?'Choose another player':'选择其他球员'}</Button>
  </section>;
  return <>
    <section className="mt-box mt-control">
      <div className="mt-between">
        <div className="mt-primary">
          <Portrait player={owner} size={62}/><div><h2>{owner.name}</h2>
          <small>{label(owner,en)} · {period}</small></div>
          {<Link to={'/players/'+owner.id+'?season='+ctx.season+'&type='+ctx.type} aria-label={en?'Player profile':'球员画像'}><ArrowUpRight size={17}/></Link>}
        </div>
        <div className="mt-toggle">
          <button aria-pressed={!defense} onClick={() => update({...reset,perspective:'offense'})}>{en?'Offense':'进攻'}</button>
          <button aria-pressed={defense} onClick={() => update({...reset,perspective:'defense'})}>{en?'Defense':'防守'}</button>
        </div>
      </div>
      <PlayerPicker players={players} value={owner} teams={teams} team={team} en={en} title={en?'Player':'球员'}
        onPick={p => pick(p.id)} onTeam={code => update({...reset, team:code, player:(!code || owner.teams.includes(code))?owner.id:
          players.find(p => p.teams.includes(code))?.id})}/>
      <div className="sl-strip">
       <Button onClick={()=>update({...reset,player:undefined,empty:1})}>{en?'Clear player':'清空选人'}</Button>
       <label><input type="checkbox" checked={rosterOn} onChange={e=>update({...reset,rosters:e.target.checked?'':'off'})}/> {en?'Filter by opponent roster':'按对手赛季阵容筛选'}</label>
       <small>{en?'Each opponent counts once, including traded players.':'同一球员即使效力多队也只计一次。'}</small>
      </div>
      <div className="mt-filters">
        {rosterOn&&<RosterFilter teams={teams} selected={teamFilters} en={en} onSelect={codes => update({...reset,opponentTeam:codes.join(',')})}/>}
        <input aria-label={en?'Search opponents':'搜索对手'} type="search" placeholder={en?'Search opponents':'搜索对手'}
          value={search} onChange={e => update({...reset, search:e.target.value})}/>
        <select aria-label={en?'Sample size':'样本等级'} value={quality} onChange={e => update({...reset, quality:e.target.value})}>
          <option value="">{en?'All samples':'全部样本'}</option>
          <option value="high">{en?'High':'大样本'} ≥ 75</option><option value="medium">{en?'Medium':'中样本'} 25–74.9</option>
          <option value="low">{en?'Low':'小样本'} &lt; 25</option>
        </select>
        <select aria-label={en?'Opponent position':'对手位置'} value={position} onChange={e => update({...reset,position:e.target.value})}>
          <option value="">{en?'All positions':'所有位置'}</option>
          {['G','G-F','F','F-C','C'].map((v,i) => <option value={v} key={v}>{en?v:['后卫','锋卫','前锋','锋线内线','中锋'][i]}</option>)}
        </select>
        <Button onClick={resetView}><RotateCcw size={14}/>{en?'Reset':'重置'}</Button>
      </div>
      {!!(teamFilters.length || locked || position) && <div className="mt-actions">
        {teamFilters.map(code => <button className="mt-chip" key={code} onClick={() => update({...reset,opponentTeam:teamFilters.filter(t=>t!==code).join(',')})}><img alt="" width="22" height="22" src={'https://cdn.nba.com/logos/nba/'+ctx.codes.get(code)+'/global/L/logo.svg'} onError={event=>{event.currentTarget.hidden=true}}/>{en?code:teamName(code,false)} <X size={13}/></button>)}
        {locked && <Button onClick={() => focus()}>{en?'Clear matchup':'解除对位锁定'} <X size={13}/></Button>}
        {position && <p>{en?'Position uses the profile directory. Unclassified players are excluded.':'位置按球员档案筛选，未核实位置的球员不参与。'}</p>}
      </div>}
      <div className="mt-threshold">
        <label>{en?'Minimum possessions':'最低对位回合'} <output>{minimum}</output></label>
        <div><input aria-label={en?'Minimum possessions':'最低对位回合'} type="range" min={0} step={0.1} max={peak} disabled={!peak} value={Math.min(peak,minimum)}
          onChange={e => update({minPossessions:e.target.value})}/>
          <div className="mt-ticks">{quartiles.map(n =>
            <button key={n} onClick={() => update({minPossessions:n})}>{n}</button>)}</div>
        </div>
        <button className="mt-text" onClick={() => update({minPossessions:undefined})}>{en?'Auto · 25% of peak':'自动 · 峰值的 25%'}</button>
      </div>
    </section>
    {rows.length && total ? <>
      <div className="mt-between mt-count">
        <span>{en ? 'Showing ' + rows.length + ' of ' + allRows.length + ' qualifying opponents' :
          '符合条件的对手共 ' + allRows.length + ' 人，展示 ' + rows.length + ' 人'}</span>
        {allRows.length > 60 && !teamFilters.length && <button className="mt-text" onClick={() => update({limit:unlimited?undefined:'all'})}>
          {unlimited?(en?'Top 60 by possessions':'只看回合最多的 60 人'):(en?'Show all':'显示全部')}</button>}
      </div>
      <small>{en?'Summary uses all qualifying opponents. Chart, means and percentiles use displayed rows.':'汇总覆盖全部合格对手。图表、均线与百分位按已展示行计算。'}</small>
      <div className="mt-stats">
        {([['possessions',en?'Tracked possessions':'追踪回合'],['ppp',en?(defense?'PPP allowed':'Matchup PPP'):(defense?'对手对位效率':'进攻对位效率')],
          ['per100',en?(defense?'Allowed / 100':'Points / 100'):(defense?'每百回合失分':'每百回合得分')],['fg',en?(defense?'Opponent FG%':'Field goal %'):(defense?'对手投篮命中率':'投篮命中率')]] as [Metric,string][]).map(([k,text]) =>
            <div key={k}><span>{text}</span><strong>{format(total[k],k)}</strong></div>)}
      </div>
      <TrackingChart rows={rows} owner={owner} season={period} date={date} defense={defense} metric={metric} setMetric={m => update({axis:m})}
        size={size} onSize={n => update({size:n})} focus={pinned} onFocus={focus} pairUrl={pairUrl}/>
      <MatchupTable rows={rows} ctx={ctx} focus={pinned} onFocus={id=>{focus(id);if(id)requestAnimationFrame(()=>{const dot=document.querySelector<HTMLElement>('.mt-point[data-player="'+id+'"]');(dot||document.querySelector('.mt-inspector'))?.scrollIntoView({block:'center',behavior:'smooth'});dot?.focus({preventScroll:true})})}} owner={owner} defense={defense} pairUrl={pairUrl}/>
    </> : <div className="mt-box mt-empty"><h2>{en?'No matchups meet these filters':'暂无符合条件的对位'}</h2>
      <Button onClick={resetView}>{en?'Show all opponents':'显示全部对手'}</Button></div>}
    <TeamStints ctx={ctx} player={owner} defense={defense} key={'stints-'+owner.id+'-'+defense+'-'+ctx.season+ctx.type}/>
    <ZeroEvents ctx={ctx} player={owner} defense={defense} key={owner.id+'-'+defense+'-'+period}/>
  </>;
}

function Pair({ ctx }: { ctx: Context }) {
  const { en, params, teams, players, files, update, period, date } = ctx;
  const a = Number(params.get('leftPlayer') || params.get('a') || params.get('player'));
  const b = Number(params.get('rightPlayer') || params.get('b') || params.get('opponent'));
  const teamA = teams.find(t => params.get('teamA') === t) ?? '';
  const teamB = teams.find(t => params.get('teamB') === t) ?? '';
  const lookup = (id: number, team: string) => players.find(p => p.id === id && (!team || p.teams.includes(team)));
  const first = a ? lookup(a,teamA) : lookup(201939,teamA) ?? players.find(p => !teamA || p.teams.includes(teamA));
  const choices = first ? opponents(files,players,first.id,false) : [];
  const other = b ? lookup(b,teamB) : choices.find(r => !teamB || r.player.teams.includes(teamB))?.player;
  const second = first?.id !== other?.id ? other : undefined;
  const forward = choices.find(row => row.player.id === second?.id);
  const reverse = second ? opponents(files,players,second.id,false).find(row => row.player.id === first?.id) : undefined;
  const sides = [{player:first,other:second,team:teamA,key:'leftPlayer',teamKey:'teamA',row:forward},
    {player:second,other:first,team:teamB,key:'rightPlayer',teamKey:'teamB',row:reverse}];
  const both = !!(first && second);
  const onlyEvents = !!(first && second && !forward && !reverse && files.some(file => file.zeroPossessionEvents.some(
    ([a,b]) => (a === first.id && b === second.id) || (b === first.id && a === second.id)
  )));
  function csv() {
    if (!first || !second) return;
    downloadCSV('CourtMatch-' + first.id + '-' + second.id + '.csv',
      [...(en?['Season','Updated','Offense','Defense']:['赛季','更新','进攻方','防守方']), ...columns.map(c => c[en?1:2])],
      sides.filter(s => s.row).map(s => [period,date,s.player!.name,s.other!.name,...columns.map(([key]) => format(s.row![key],key))]));
  }
  return <>
    <section className="mt-box">
      <div className="mt-between"><h2>{en?'Head-to-head':'双向对位'}</h2>
        <div className="mt-actions"><Button disabled={!both} onClick={() => update({leftPlayer:second?.id,rightPlayer:first?.id,teamA:teamB,teamB:teamA})}>
          <ArrowLeftRight size={16}/>{en?'Swap players':'交换球员'}</Button>
          <Button disabled={!forward && !reverse} onClick={csv}><Download size={15}/> CSV</Button></div>
      </div>
      <p>{en?'Team selections only narrow the player list. Matchups cover the entire selected period.':'球队仅用于筛选球员，对位数据覆盖整个所选赛段。'}</p>
      {first&&second&&(forward||reverse)&&<DuelCard en={en} date={date} period={period} names={[first.name,second.name]} rows={[forward,reverse]}/>}
      <div className="mt-sides">
        {sides.map(({player,other,team,key,teamKey,row},i) => <div className="mt-side" key={key}>
          <PlayerPicker players={players} value={player} en={en} teams={teams} team={team} title={en?'Player '+(i?'B':'A'):'球员 '+(i?'乙':'甲')}
            exclude={other?.id} onPick={p => update({leftPlayer:first?.id, rightPlayer:second?.id, [key]:p.id})}
            onTeam={code => update({leftPlayer:first?.id, rightPlayer:second?.id, [teamKey]:code, [key]:player && (!code || player.teams.includes(code)) ? player.id :
              players.find(p => p.id !== other?.id && (!code || p.teams.includes(code)))?.id})}/>
          {player ? <div className="mt-primary">
            <Portrait player={player} size={64}/><div><h3>{player.name}</h3>
              <small>{label(player,en)} · {en?'Offense':'进攻'}</small></div>
            <Link to={'/matchups/?'+new URLSearchParams({season:ctx.season,type:ctx.type,player:String(player.id)})}>
              {en?'All opponents':'全部对手'} ↗</Link>
          </div> : <p role="status">{en?'Choose a different player in this season.':'请为本赛季选择另一位球员。'}</p>}
          {both && (row ? <div className="mt-pair-stat">
            <strong>{format(row.ppp,'ppp')}</strong><div><a href="#tracking-notes"><b>{en?'Matchup PPP':'对位效率'} ↓</b></a>
              <small>{en?'Guarded by ':'防守方 '}{other!.name}</small>
              <small>{format(row.possessions,'possessions')} {en?'poss.':'回合'} · {sample(row,en)}</small>
            </div>
          </div> : <p>{en?'No tracked possessions in this direction.':'该方向没有可用追踪回合。'}</p>)}
        </div>)}
      </div>
    </section>
    {both && (!forward && !reverse ? <div className="mt-box mt-empty">
      <h2>{en?'No positive tracked possessions in this period':'本阶段没有可计算的对位回合'}</h2>
      <p>{onlyEvents ? (en?'See the zero-possession records below. These events have no efficiency rating.':'下方可查看零回合记录，这些事件不计算效率。') :
        (en?'Try another opponent or season. Missing records are not counted as zero.':'可切换赛季或对手。没有记录时不计为零。')}</p>
      <div className="mt-actions">{choices.slice(0,3).map(r => <Button key={r.player.id} onClick={() => update({rightPlayer:r.player.id, teamB:undefined})}>
        {r.player.name} · {r.possessions}</Button>)}</div>
    </div> : <section className="mt-box mt-duel">
      <h2>{en?'Both scoring directions':'攻防互换明细'}</h2>
      <p>{en?'Each column shows the named player on offense. Blocks belong to the defender.':'每列以该球员为进攻方，盖帽记在防守方名下。'}</p>
      <table><thead><tr><th>{first!.name}</th><th>{en?'Metric':'指标'}</th><th>{second!.name}</th></tr></thead>
        <tbody>{columns.map(([key,eng,zh]) => {
          const max = Math.max(forward?.[key] ?? 0,reverse?.[key] ?? 0);
          const cell = (r?: Opponent) => <td>
            {max>0 && <i style={{ width:((r?.[key]??0)/max*100)+'%' }}/>}<b>{format(r?.[key]??null,key)}</b>
          </td>;
          return <tr key={key}>{cell(forward)}<th scope="row">{key==='ppp'||key==='per100'?<a href="#tracking-notes">{en?eng:zh} ↓</a>:key==='blocks'?(en?'Blocked attempts':'被盖帽'):en?eng:zh}</th>{cell(reverse)}</tr>;
        })}</tbody>
      </table>
      {files.length>1 && <div className="mt-pair-years"><h3>{en?'Season splits':'分赛季明细'}</h3>
        {files.map(file => <Link key={file.ref.season} to={'/matchups/player/?'+query(params,{season:file.ref.season,leftPlayer:first!.id,rightPlayer:second!.id})}>
          {sides.map(({player,other}) => {
            const r = file.offense.get(player!.id)?.find(row => row[1] === other!.id);
            const s = r ? summarize([r]) : undefined;
            return <span key={player!.id}>{s ? format(s.possessions,'possessions')+(en?' poss.':' 回合')+' · '+s.points+(en?' pts':' 分') : '—'}</span>;
          }).reduce<React.ReactNode[]>((all, item, i) => i ? [...all,<b key="season">{file.ref.season} ↗</b>,item] : [item],[])}
        </Link>)}
      </div>}
    </section>)}
    {first && second && <TeamStints ctx={ctx} player={first} other={second} key={'stints-'+first.id+'-'+second.id+'-'+ctx.season+ctx.type}/>}
    {first && second && <ZeroEvents ctx={ctx} player={first} other={second} initiallyOpen={onlyEvents} key={first.id+'-'+second.id+'-'+period}/>}
  </>;
}

function SnapshotView({ files, directory, season, type, pair, pathId, update, params }: {
  files: TrackingFile[]; directory: Directory; season: string; type: string; pair: boolean; pathId?: string;
  update: Update; params: URLSearchParams;
}) {
  const en = useLanguage().language==='en';
  const players = useMemo(() => roster(files,directory),[files,directory]);
  useEffect(() => {
    const hash = window.location.hash;
    if (hash === '#tracking-notes' || hash === '#team-stints') document.getElementById(hash.slice(1))?.scrollIntoView();
  },[]);
  const teams = useMemo(() => [...new Set(players.flatMap(p => p.teams))].sort(),[players]);
  const codes = (key: string) => params.get(key)?.split(',').map(value =>
    directory.codes.get(Number(value)) || value.toUpperCase()).filter(code => teams.includes(code)).join(',');
  params = query(params,{team:codes('team'),opponentTeam:codes('opponentTeam'),teamA:codes('teamA'),teamB:codes('teamB')});
  const dates = [...new Set(files.map(f => f.ref.sourceUpdatedAt.slice(0,10)))].sort();
  const date = dates.join(' / ');
  const period = season+' · '+(type==='regular'?(en?'Regular season':'常规赛'):(en?'Playoffs':'季后赛'));
  const excluded = files.reduce((sum,x) => sum + x.ref.excludedZeroPossessions,0);
  const sourceRows = files.reduce((sum,x) => sum + x.ref.recordCount,0);
  const expandedRows = files.reduce((sum,x) => sum + x.ref.byOffenseTeamRecordCount,0);
  const splitPairs = files.reduce((sum,x) => sum + x.ref.splitPairCount,0);
  const ctx = {files,players,teams,en,season,type,period,date,params,update,codes:new Map([...directory.codes].map(([id,code])=>[code,id]))};
  return <>
    <div className="mt-meta">
      <span>{en?'Tracking file':'对位源文件'} · {date}</span>
      <span>{players.length} {en?'players':'位球员'} · {sourceRows.toLocaleString('en-US')} {en?'positive samples':'条有效对位'}</span>
      <span>{expandedRows.toLocaleString('en-US')} {en?'rows by offensive team':'条按进攻球队拆分的记录'}</span>
      {directory.status === 'stale' && <Link to="/sources/">{en?'Base catalogue · stale data':'基础目录 · 数据已过期'}</Link>}
      {directory.coverage?.season===season&&type==='regular'&&<Link to={'/daily?season='+season+'&date='+directory.coverage.through}>
        {en?'Box scores through ':'赛果截至 '}{directory.coverage.through} ↗
      </Link>}
      <a href="#tracking-notes">{en?'Source & formulas':'数据来源和口径'} ↓</a>
    </div>
    {pair ? <Pair ctx={ctx}/> : <Explorer ctx={ctx} pathId={pathId}/>}
    <section id="tracking-notes" className="mt-box mt-notes">
      <h2>{en?'Reading the numbers':'数据口径'}</h2>
      {directory.coverage?.season===season&&type==='regular'&&<p>{en?
        'Tracking file dated '+date+'. Box scores cover '+directory.coverage.counts.finals+' games through '+directory.coverage.through+' ET. Tracking and box scores refresh separately. Roster filters retain the full matchup sample for traded players.':
        '对位源文件更新于 '+date+'。赛果覆盖美东 '+directory.coverage.through+' 及之前的 '+directory.coverage.counts.finals+' 场比赛。两类数据分开更新。球队筛选按效力名单匹配，换队球员保留整个赛段的对位数据。'}</p>}
      <p>{en?'Matchup PPP = points ÷ (field goal attempts + 0.44 × free throw attempts + turnovers). Points per 100 = 100 × points ÷ tracked matchup possessions.' :
        '对位效率 = 得分 ÷（投篮出手 + 0.44 × 罚球出手 + 失误）。每百回合得分 = 得分 × 100 ÷ 追踪对位回合。'}</p>
      <details><summary>{en?'Tracking, samples and team filters':'追踪回合、样本和球队筛选'}</summary>
        <p>{en?'Possessions can be fractional after switches. A dash indicates missing data or a zero denominator. Small samples can swing wildly. These numbers do not isolate a defender’s impact.' :
          '换防会使对位回合带有小数。横线表示无数据或分母为零。小样本波动大，无法单凭这些数据判断个人防守能力。'}</p>
        <p>{en?'Roster filters use all teams a player represented in the period, in order of appearances. Traded players keep their full sample. No head-to-head team result is implied.' :
          '球队采用本阶段逐场名单，按出场次数排列。转会球员保留完整样本，不能用来推断两队实际交手结果。'}</p>
        <p>{en?'The three-year view pools 2023–24 through 2025–26 by NBA player ID, then recalculates every rate from totals. Regular season and playoffs are separate.' :
          '三年汇总覆盖 2023–24 至 2025–26，按球员编号分别合并常规赛和季后赛，再按总数重算效率。'}</p></details>
      <details><summary>{en?'Sources and coverage':'来源和覆盖范围'}</summary>
        <p>{en?'NBA Stats via SportsDataverse. Dates refer to file updates. The separate zero-possession table contains ' :
          '数据来自 SportsDataverse 发布的 NBA 统计。日期为文件更新时间，零回合表单独保留 '}{excluded}{en?' rows.':' 条记录。'}</p>
        {splitPairs>0 && <p>{en?'Breaking down '+splitPairs+' multi-team matchups by offensive team gives '+expandedRows.toLocaleString('en-US')+' rows including zero-possession records. Each pair counts once in the season rankings.' :
          '按进攻球队展开 '+splitPairs+' 组跨队对位后，共 '+expandedRows.toLocaleString('en-US')+' 条记录，包含零回合记录。单季排名中每组对位只计一次。'}</p>}
        {files.map(({ref}) => <p key={ref.file}>{ref.season} · {ref.recordCount.toLocaleString('en-US')} ·
          {' '}<a href="https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_matchups" target="_blank" rel="noreferrer">{en?'Season totals':'赛季统计'} {ref.sourceUpdatedAt.slice(0,10)} ↗</a>
          {' / '}<a href="https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_game_matchups" target="_blank" rel="noreferrer">{en?'Game logs and rosters':'逐场记录与名单'} {ref.rosterUpdatedAt.slice(0,10)} ↗</a></p>)}
        <p>{en?'This view uses NBA season totals. Different releases of tracking data can revise possessions or shot assignments for the same matchup.' :
          '本页使用 NBA 赛季汇总。不同批次的追踪数据可能调整回合数或投篮归属，同一对位的统计会有差异。'}</p>
        <p><a href="https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_crosswalk" target="_blank" rel="noreferrer">
          {en?'Player photo IDs':'球员头像编号来源'} ↗</a> · {en?'Photos via ESPN and NBA. Initials appear if unavailable.':'照片来自 ESPN 和 NBA，加载失败时显示姓名缩写。'}</p>
        <p>{en?'Tracking and traditional box scores have separate coverage. ': '追踪与基础统计分别披露覆盖范围。'}
          <Link to="/sources">{en?'Catalogue status':'查看目录状态'} ↗</Link></p>
      </details>
    </section>
  </>;
}

export function TrackingPage({ pair = false }: { pair?: boolean }) {
  const [rawParams,setParams] = useSearchParams();
  const params = trackingParams(rawParams);
  const navigate = useNavigate();
  const {playerId} = useParams();
  const en = useLanguage().language === 'en';
  const season = params.get('season') || SEASONS[0];
  const type = params.get('type') || 'regular';
  const client = useQueryClient();
  const { directory, unavailable, failed, pending, files } = useTrackingData(season,type);
  const retry = () => {
    void client.invalidateQueries({ queryKey: ['tracking-catalogue'] });
    void client.refetchQueries({ queryKey: ['tracking'], type:'active', predicate: q => q.state.status === 'error' });
  };
  const update: Update = patch => {
    const next = query(params,patch);
    if (playerId && ('player' in patch || 'opponent' in patch || 'season' in patch || 'type' in patch)) {
      if (!next.get('player')) next.set('player',playerId);
      navigate('/matchups/?'+next,{replace:true});
    } else setParams(next,{replace:true,preventScrollReset:true});
  };
  const changePeriod = (value: string, stage: string) => update({season:value,type:stage,team:undefined,teamA:undefined,teamB:undefined,
    minPossessions:undefined,opponentTeam:undefined,opponent:pair ? params.get('opponent') ?? undefined : undefined,lockedOpponent:undefined,quality:undefined,position:undefined,search:undefined});
  const onTab = new URLSearchParams({season,type});
  const active = playerId ?? (pair ? params.get('leftPlayer') ?? params.get('a') : null) ?? params.get('player') ??
    (files?.some(f => f.offense.has(201939)) ? '201939' : undefined);
  if (active) onTab.set(pair?'player':'leftPlayer',active);
  const other = params.get('opponent');
  if (!pair && other) onTab.set('rightPlayer',other);
  if (params.get('perspective') === 'defense') onTab.set('perspective','defense');
  return <div className="mt-page">
    <PageHead eyebrow={en?'COURTMATCH / NBA TRACKING':'球员追踪 · NBA'} title={pair?(en?'Player matchups':'球员对位'):(en?'League matchups':'联盟对位')}
      description={en?'Compare scoring, shooting and turnovers against individual defenders.':'按直接对位查看得分、投篮和失误，切换攻防视角对照表现。'}>
      <div className="mt-actions">
        <Share en={en}/>
        <Link className="mt-text" to={pair?'/comparison/':'/matchups/?view=classic'}>{pair?(en?'Player comparison':'球员比较'):(en?'Classic view':'原版分析')} ↗</Link>
      </div>
    </PageHead>
    <div className="mt-between mt-period">
      <div className="mt-toggle">
        <Link aria-current={!pair?'page':undefined} to={pair?'/matchups/?'+onTab:'?'+params}>{en?'Opponents':'对手分布'}</Link>
        <Link aria-current={pair?'page':undefined} to={pair?'?'+params:'/matchups/player/?'+onTab}>{en?'Head-to-head':'双向对位'}</Link>
      </div>
      <div className="mt-actions">
        <select aria-label={en?'Season':'赛季'} value={season} onChange={e=>changePeriod(e.target.value,e.target.value===SEASONS[0]?'regular':type)}>
          {SEASONS.map(s => <option key={s} value={s}>{s===ROLLUP?(en?'2023–26 · 3 seasons':'2023–26 · 三年合并'):s}</option>)}
        </select>
        <div className="mt-toggle">
          <button aria-pressed={type==='regular'} onClick={()=>changePeriod(season,'regular')}>{en?'Regular season':'常规赛'}</button>
          <button disabled={season===SEASONS[0]} aria-pressed={type==='playoffs'} onClick={()=>changePeriod(season,'playoffs')}>{en?'Playoffs':'季后赛'}</button>
        </div>
      </div>
    </div>
    {failed ? <div className="mt-box mt-empty" role="alert"><h2>{en?'Could not verify the matchup data':'对位数据未通过加载校验'}</h2>
      <p>{en?'Retry to load the complete snapshot. No partial results are shown.':'请重试以获取完整快照，页面不会展示部分数据。'}</p>
      <Button onClick={retry}>{en?'Retry':'重试'}</Button></div>
    : !pending && unavailable ? <div className="mt-box mt-empty"><p>{en?'This period has no published tracking data.':'该阶段尚无已发布的追踪数据。'}</p>
      <Button onClick={()=>changePeriod(SEASONS[0],'regular')}>{en?'Current regular season':'当季常规赛'}</Button></div>
    : pending || !files || !directory ? <div className="mt-box mt-empty" role="status">{en?'Loading matchup records…':'正在读取对位记录…'}</div>
    : <SnapshotView files={files} directory={directory} pair={pair} season={season} type={type}
      params={params} pathId={playerId} update={update}/>}
  </div>;
}
