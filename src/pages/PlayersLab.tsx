import { SeasonChartSave } from '../components/SeasonChartSave';
import { Link, useLocation } from 'react-router-dom';
import { useMemo } from 'react';
import { catalogue, payload } from '../lib/season';
import type { PlayerStats } from '../lib/types';
import { Club,Grid,Head,Source,num,usePage } from './SeasonUI';
import { Portrait } from '../components/TrackingChart';

const metrics=[
 ['pointsPerGame','Points','得分',20],['assistsPerGame','Assists','助攻',5],['reboundsPerGame','Rebounds','篮板',7],['stealsPerGame','Steals','抢断',1],
 ['blocksPerGame','Blocks','盖帽',1],['minutesPerGame','Minutes','分钟',25],['trueShootingPercentage','TS %','真实命中率 %',58],
 ['fieldGoalPercentage','FG %','投篮命中率 %',45],['threePointPercentage','3P %','三分命中率 %',38],['usagePercentage','Usage %','使用率 %',25],
 ['turnoversPerGame','Turnovers','失误',2],['gamesPlayed','Games','场次',15],['plusMinusPerGame','Plus/minus','正负值',0]
] as const;
type Row=PlayerStats & {name:string};
const read=(p:Row,i:number)=>{const key=metrics[i][0];const v=p[key];return v==null?null:key.endsWith('Percentage')?v*100:v};
const code=(p:Row)=>p.playerId;
export function PlayersLab(){return <Source id="stats" load={async()=>{const [stats,players,scope]=await Promise.all([payload('player-stats'),payload('players'),catalogue()]);const names=new Map(players.map(p=>[p.id,p.name]));return {stats:stats.map(x=>({...x,playerName:x.playerName||names.get(x.playerId)})),scope}}}>{data=><Analysis data={data.stats} through={data.scope.through} advanced={data.scope.advancedThrough}/>}</Source>}
function Analysis({data,through,advanced}:{data:PlayerStats[];through:string;advanced:string}){
 const coverage='NBA '+through+' · PBPStats '+advanced;
 const {params,t,team,change,en}=usePage();
 const path=useLocation().pathname.replace(/\/$/,'');
 const scatter=path==='/player/scatter',cross=path==='/player/filter';
 const seasons=Array.from(new Set(data.map(p=>p.season))).sort().reverse();
 const season=params.get('season')||seasons[0],type=params.get('type')||'regular';
 const min=Math.max(0,Number(params.get('min')??(scatter?10:0)));
 const club=params.get('team')||'';
 const sample=useMemo(()=>data.filter(r=>(!club||(r.teamCodes??[r.teamAbbreviation]).includes(club))&&r.season===season&&r.seasonType===type&&r.gamesPlayed>=min).map(r=>({...r,name:r.playerName||r.playerId})).sort((a,b)=>b.pointsPerGame-a.pointsPerGame),[data,season,type,min,club]);
 const url='?season='+season+'&type='+type;
 const axes=[0,1,2].map(i=>{const x=Number(params.get('axis'+i)??i);return metrics[x]?x:i});
 const label=(i:number)=>metrics[i][en?1:2];
 const limits=axes.map((k,i)=>Number(params.get('min'+i)??metrics[k][3]));
 const cmp=axes.map((_,i)=>params.get('op'+i)==='le');
 const n=params.get('sets')==='3'?3:2;
 const mask=(p:Row)=>axes.slice(0,n).reduce((m,k,i)=>{const v=read(p,k);return m+(v!=null&&(cmp[i]?v<=limits[i]:v>=limits[i])?1<<i:0)},0);
 const region=Number(params.get('area')??((1<<n)-1));
 const chosen=cross?sample.filter(p=>mask(p)===region):sample;
 const ids=Array.from(new Set((params.get('ids')??sample.slice(0,2).map(code).join(',')).split(',').filter(id=>sample.some(p=>code(p)===id)))).slice(0,4);
 const picks=ids.map(id=>sample.find(p=>code(p)===id)!);
 const pin=sample.find(p=>code(p)===params.get('pin'));
 const query=params.get('q')?.toLowerCase()||'';
 const list=chosen.filter(r=>(r.name+' '+r.teamAbbreviation).toLowerCase().includes(query));
 const [x,y]=axes;
 const dots=sample.flatMap(p=>{const a=read(p,x),b=read(p,y);return a!=null&&b!=null?[{p,a,b}]:[]});
 const range=(vals:number[])=>[Math.min(0,...vals),Math.max(1,...vals)];
 const [xmin,xmax]=range(dots.map(v=>v.a)),[ymin,ymax]=range(dots.map(v=>v.b));
 const xpos=(v:number)=>62+(v-xmin)*674/(xmax-xmin),ypos=(v:number)=>339-(v-ymin)*308/(ymax-ymin);
 const links:[string,string][]=[['/player/scatter',t('Scatter','双轴散点')],['/player/filter',t('Intersections','数据交集')],['/player/multi',t('Compare 2–4','多人比较')],['/players',t('Player table','球员总表')]];
 const toggle=(id:string)=>change({ids:(ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]).join(',')||'none'});
 const areas=n===2?[[1,116,115],[2,280,115],[3,198,115]]:[[1,110,94],[2,290,94],[3,200,65],[4,200,235],[5,140,165],[6,260,165],[7,200,131]];
 const counts=sample.reduce<Record<number,number>>((acc,p)=>{const k=mask(p);acc[k]=(acc[k]||0)+1;return acc},{});
 return <>
 <Head title={links.find(([p])=>p===path)![1]} note={season+' · '+(season==='2026-27'?t('Box scores through ','技术统计截至 ')+through+t(' · Usage and ratings through ',' · 使用率和攻防效率截至 ')+advanced+' (PBPStats)':'NBA Stats')+' · '+sample.length+t(' players. Missing values are excluded per metric.',' 名球员。各项指标单独排除缺失值。')} links={links.filter(([p])=>p!==path).map(([p,s])=>[p+url,s])}/>
 <div className="sl-bar"><label>{t('Season','赛季')}<select value={season} onChange={e=>change({season:e.target.value,type:'regular',area:'',pin:'',ids:''})}>{seasons.map(s=><option key={s}>{s}</option>)}</select></label><label>{t('Stage','赛段')}<select value={type} onChange={e=>change({type:e.target.value,area:'',pin:'',ids:''})}><option value="regular">{t('Regular','常规赛')}</option><option value="playoffs">{t('Playoffs','季后赛')}</option></select></label>
 <label>{t('Minimum games','最低场次')}<input min={0} type="number" value={min} onChange={e=>change({min:e.target.value})}/></label>
 <Club all value={club} onChange={team=>change({team,pin:'',area:'',q:''})}/>
 {cross&&<button onClick={()=>change({sets:n===2?3:2,area:''})}>{n===2?t('Add third metric','添加第三项'):t('Use two metrics','改为两项')}</button>}
 </div>
 {club&&<p>{t('Team selection uses season membership. Numbers include all stints.','按赛季效力名单筛选。数值包含该球员在本赛季所有球队的数据。')}</p>}
 {!sample.length?<p>{t('No verified data for this period and sample.','该赛段和样本条件下无已核实数据。')}</p>:<>
 {(scatter||cross)&&<div className="sl-bar">{axes.slice(0,scatter?2:n).map((k,i)=><fieldset key={i} className="sl-tabs"><label>{(scatter?['X','Y']:['A','B','C'])[i]}<select value={k} onChange={e=>change({['axis'+i]:e.target.value,['min'+i]:'',area:''})}>{metrics.map((m,j)=><option key={j} value={j}>{label(j)}</option>)}</select></label>
 {cross&&<><button onClick={()=>change({['op'+i]:cmp[i]?'':'le'})}>{cmp[i]?'≤':'≥'}</button><input aria-label={label(k)} type="number" step="0.1" value={limits[i]} onChange={e=>change({['min'+i]:e.target.value})}/></>}</fieldset>)}</div>}
 {scatter?<section className="sl-box"><h2>{label(y)} ↑ {label(x)} →</h2>
 <div className="sl-tabs">{!!dots.length&&<SeasonChartSave target="cm-player-plot" title={label(y)+' ↑   '+label(x)+' →   '+(pin?.name||'')} caption={[season,type==='regular'?t('Regular','常规赛'):t('Playoffs','季后赛'),club?team(club):t('All teams','全部球队'),t('Minimum games ','最低场次 ')+min,dots.length+t(' players',' 人'),season==='2026-27'?coverage:'NBA Stats'].join(' · ')} filename={'courtmatch-scatter-'+season}/>}</div>
 <svg id="cm-player-plot" className="plot" viewBox="0 0 760 376" aria-label={t('Player scatter','球员散点图')}>
 {[0,.25,.5,.75,1].map(f=><g key={f} stroke="var(--line)"><path d={'M62 '+(339-308*f)+'H736 M'+(62+674*f)+' 31V339'}/><g fill="currentColor" stroke="none" fontSize="16"><text x={52} textAnchor="end" y={344-308*f}>{num(ymin+f*(ymax-ymin))}</text><text x={62+674*f} y={365} textAnchor="middle">{num(xmin+f*(xmax-xmin))}</text></g></g>)}
 {dots.sort((a,b)=>Number(a.p===pin)-Number(b.p===pin)).map(({p,a,b})=><circle key={code(p)} role="button" tabIndex={0} aria-label={p.name+' '+num(a)+' / '+num(b)} cx={xpos(a)} cy={ypos(b)} r={pin===p?9:4.4} stroke={p===pin?'var(--text)':'var(--panel)'} fill="var(--accent)" opacity={p===pin?1:.68} onClick={()=>change({pin:p===pin?'':code(p)})} onKeyDown={e=>{if(e.key==='Enter')change({pin:code(p)})}}><title>{p.name} · {num(a)} / {num(b)}</title></circle>)}</svg>
 {pin?<div className="sl-tabs"><Link to={'/players/'+code(pin)+url}>{pin.name} ↗</Link><b>{label(x)} {num(read(pin,x))} {label(y)} {num(read(pin,y))}</b><button onClick={()=>change({pin:''})}>{t('Unpin','解除锁定')}</button></div>:<p>{t('Pin a dot or select a player from the table.','点击圆点或表格中的球员锁定。')}</p>}</section>:cross?<section className="sl-box sl-pair">
 <svg viewBox={'0 0 400 '+(n===3?300:230)} className="plot" aria-label={t('Exclusive set regions','互斥区域人数')}>
 {[[150,110],[250,110],[200,185]].slice(0,n).map(([x,y],i)=><g key={i}><circle cx={x} cy={y} r={100} stroke={['var(--accent)','#199883','#718cc9'][i]} fill={['var(--accent)','#199883','#718cc9'][i]} fillOpacity={.15}/><text x={i===0?25:i===1?358:315} y={i===2?253:60} fontWeight={800} fill="currentColor">{'ABC'[i]}</text></g>)}
 {areas.map(([k,x,y])=><g key={k} tabIndex={0} role="button" onKeyDown={e=>{if(e.key==='Enter')change({area:k})}} onClick={()=>change({area:k})}><circle cx={x} cy={y} r={21} fill={k===region?'var(--accent)':'var(--panel)'}/><text x={x} y={y+6} textAnchor="middle" fill={k===region?'white':'var(--text)'}>{counts[k]||0}</text></g>)}</svg>
 <div><h2>{t('Select a region','选择交集区域')}</h2><p>{t('Each player appears once. Counts describe only the selected sets. Circle areas are schematic.','每人只计一次。区域仅含命中所列条件的球员，圆形面积不代表人数。')}</p><div className="sl-tabs">{areas.map(([k])=><button key={k} aria-pressed={region===k} onClick={()=>change({area:k})}>{['A','B','C'].filter((_,i)=>k&(1<<i)).join(' ∩ ')} · {counts[k]||0}</button>)}</div></div>
 </section>:<>
 <div className="sl-tabs">{picks.map(p=><button key={code(p)} onClick={()=>toggle(code(p))}>{p.name} ×</button>)}<button onClick={()=>change({ids:'none'})}>{t('Clear','清空')}</button>{picks.length===2&&<Link to={'/matchup/player'+url+'&leftPlayer='+ids[0]+'&rightPlayer='+ids[1]}>{t('Head-to-head','直接对位')} ↗</Link>}</div>
 {picks.length<2?<p>{t('Choose 2 to 4 players below.','请在下表选取 2 至 4 名球员。')}</p>:<Grid labels={[t('Per game','场均'),...picks.map(p=>p.name)]}>{metrics.map((m,i)=>{
 const vals=picks.map(p=>read(p,i)),ok=vals.filter((v):v is number=>v!=null);
 return <tr key={i}><td>{label(i)}</td>{vals.map((v,j)=><td className={v!=null&&ok.length>1&&v===(m[0]==='turnoversPerGame'?Math.min:Math.max)(...ok)?'sl-hot':''} key={j}>{num(v)}</td>)}</tr>})}</Grid>}
 </>}
 <div className="sl-bar"><label>{t('Find in results','在结果中搜索')}<input type="search" value={query} onChange={e=>change({q:e.target.value})}/></label>{list.length} {t('players','名球员')}</div>
 <Grid labels={[t('Player','球员'),t('Team','球队'),t('Games','场次'),...axes.slice(0,cross?n:2).map(label)]}>{list.map(p=><tr key={code(p)} className={scatter?pin===p?'is-selected':'':!cross&&picks.includes(p)?'is-selected':''}>
 <td><Portrait player={{id:Number(code(p)),name:p.name,teams:[]}} size={26}/>{cross?<Link to={'/players/'+code(p)+url}>{p.name} ↗</Link>:<button disabled={!scatter&&ids.length>=4&&!picks.includes(p)} onClick={()=>scatter?change({pin:code(p)}):toggle(code(p))}>{p.name}</button>}</td><td>{team(p.teamAbbreviation||'')}</td><td>{p.gamesPlayed}</td>{axes.slice(0,cross?n:2).map((k,j)=><td key={j}>{num(read(p,k))}</td>)}</tr>)}</Grid></>}
 </>;
}
