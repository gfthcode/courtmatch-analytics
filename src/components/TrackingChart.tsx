import { useRef, useState } from 'react';
import { PlayerPhoto } from './PlayerPhoto';
import { ArrowUpRight, Copy, Download, Share2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { distribution, format, type Opponent, type TrackedPlayer } from '../lib/tracking';
import { Button } from './ui/button';
import { useLanguage } from '../i18n';

export function Portrait({ player, size = 36, pending = false }: { player: TrackedPlayer; size?: number; pending?: boolean }) {
  return <span className="mt-face" style={{ width: size, height: size, fontSize: Math.max(10, size * .33) }} aria-hidden>
    {player.name.split(' ').map(part => part[0]).slice(0,2).join('')}
    {!pending && <PlayerPhoto nba={player.id} espn={player.espnId}/>}
  </span>;
}

type ChartProps = {
  rows: Opponent[]; owner: TrackedPlayer; season: string; date: string; defense: boolean;
  metric: 'ppp' | 'per100'; setMetric: (m: 'ppp' | 'per100') => void;
  size: number; onSize: (n: number) => void;
  focus?: number; onFocus: (id?: number) => void; pairUrl: (other: number) => string;
};
const ticks = [0, 1, 2, 3, 4];
function niceMax(value: number) {
  if (value <= 0) return 1;
  const scale = 10 ** Math.floor(Math.log10(value / 4));
  return 4 * Math.ceil(value / (4 * scale)) * scale;
}

export function TrackingChart(props: ChartProps) {
  const { rows, owner, metric, size, onSize, focus, onFocus, pairUrl, defense } = props;
  const en = useLanguage().language === 'en';
  const [hover, setHover] = useState<number>();
  const plot = useRef<HTMLDivElement>(null);
  const { dots, xMean, yMean, xMax, yMax, high, low } = distribution(rows, metric);
  const xEnd = niceMax(xMax), yEnd = niceMax(yMax);
  const peek = rows.find(row => row.player.id === focus) ?? rows.find(row => row.player.id === hover);
  const axis = metric === 'ppp' ? (en ? 'Matchup PPP' : '对位效率') : (en ? 'Points / 100' : '每百回合得分');
  const xLabel = en ? 'Matchup possessions' : '直接对位回合';
  const perspective = defense ? (en ? 'Defense' : '防守') : (en ? 'Offense' : '进攻');
  const [notice, setNotice] = useState('');
  const filename = 'CourtMatch-' + owner.id + '-' + (defense?'defense':'offense') + '-' + metric + '.png';
  function drawPlot() {
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 1000;
    const c = canvas.getContext('2d');
    if (!c) throw new Error('Canvas unavailable');
    c.fillStyle = '#f5f2ea';
    c.fillRect(0, 0, 1600, 1000);
    function label(text: string, x: number, y: number, font: number, color = '#202528', align: CanvasTextAlign = 'left', maxWidth = 1460) {
      c!.font = 'bold ' + font + 'px sans-serif';
      c!.textAlign = align;
      c!.fillStyle = color;
      c!.fillText(text, x, y, maxWidth);
    }
    label('COURTMATCH   /   NBA   ·   ' + props.season + '   /   ' + perspective, 65, 64, 28, '#c44016', 'left', 850);
    label(owner.name + '   ·   ' + axis, 65, 134, 48, '#202528', 'left', 850);
    label(xLabel + ' →', 1510, 917, 23, '#51575b', 'right');
    const px = (value: number) => 140 + 1350 * value / xEnd;
    const py = (value: number) => 813 - 590 * value / yEnd;
    for (const i of ticks) {
      const x = px(i * xEnd / 4), y = py(i * yEnd / 4);
      c.fillStyle = '#d8d3c9';
      c.fillRect(x, 223, 2, 590);
      c.fillRect(140, y, 1350, 2);
      label(String(+(xEnd * i / 4).toFixed(2)), x, 881, 22, '#50565a', 'center');
      label(String(+(yEnd * i / 4).toFixed(2)), 93, y + 6, 22, '#50565a', 'right');
    }
    c.strokeStyle = '#b78a76';
    c.setLineDash([8, 8]);
    c.beginPath();
    c.moveTo(px(xMean), 223);
    c.lineTo(px(xMean), 813);
    c.moveTo(140, py(yMean));
    c.lineTo(1490, py(yMean));
    c.stroke();
    c.setLineDash([]);
    const featured = focus ?? high?.player.id ?? low?.player.id ?? dots[0]?.r.player.id;
    for (const {r, x, y} of [...dots].reverse().sort((a,b) => Number(a.r.player.id === featured) - Number(b.r.player.id === featured))) {
      const chosen = r.player.id === featured;
      const image = plot.current?.querySelector<HTMLImageElement>('[data-player="'+r.player.id+'"] img.is-loaded');
      const radius = Math.max(15, size * .45) + (chosen ? 8 : 0);
      // Draw only ready, CORS-enabled images. An unsupported CDN must never taint a downloadable canvas.
      const photographed = image?.crossOrigin === 'anonymous' && image.complete && image.naturalWidth > 0;
      c.fillStyle = photographed ? '#f7ece0' : chosen ? '#dd491b' : '#293943';
      c.beginPath(); c.arc(px(x), py(y), radius, 0, Math.PI * 2); c.fill();
      if (photographed) {
        const side = Math.min(image.naturalWidth, image.naturalHeight);
        c.save(); c.clip();
        c.drawImage(image,(image.naturalWidth-side)/2,0,side,side,px(x)-radius,py(y)-radius,radius*2,radius*2);
        c.restore();
      } else {
        label(r.player.name.split(' ').map(s => s[0]).slice(0, 2).join(''), px(x), py(y)+6, chosen ? 20 : 15, '#fff', 'center');
      }
      c.strokeStyle = chosen ? '#dd491b' : '#879097'; c.lineWidth = chosen ? 4 : 1.5; c.stroke();
      if (chosen) {
        const caption = focus ? (en ? 'Pinned opponent' : '选中对手') : (en ? 'Featured opponent' : '重点对手');
        label(caption, 1530, 64, 26, '#c44016', 'right', 560);
        label(r.player.name + '  ·  ' + format(y, metric), 1530, 134, 34, '#96320e', 'right', 560);
      }
    }
    label('NBA Stats via SportsDataverse   ·   ' + props.date + '   ·   ' + dots.length + (en ? ' opponents' : ' 名对手'), 65, 954, 22, '#555e63');
    return canvas;
  }
  async function exportPlot(action: 'save' | 'copy' | 'share') {
    setNotice('');
    try {
      const canvas = drawPlot();
      if (action === 'save') {
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = filename;
        a.click();
        return;
      }
      const png = new Promise<Blob>((resolve,reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('PNG unavailable')), 'image/png'));
      if (action === 'copy') {
        await navigator.clipboard.write([new ClipboardItem({'image/png': png})]);
        setNotice(en?'Image copied':'已复制图表');
      } else {
        const files = [new File([await png], filename, {type:'image/png'})];
        const title = owner.name + ' · ' + props.season + ' · ' + perspective + ' · CourtMatch';
        if (navigator.canShare?.({files})) await navigator.share({title, text: title + ' ' + location.href, files});
        else await navigator.share({title, url: location.href});
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      setNotice(action === 'save' ? (en?'PNG export failed.':'图片导出失败。') :
        (en?'Could not share here. Download PNG or copy the link.':'浏览器无法分享，请下载图片或复制链接。'));
    }
  }
  const spotlight = (row: Opponent | undefined, positive: boolean) => {
    const title = positive ? (defense ? (en ? 'Strong containment' : '有效限制') : (en ? 'Efficient scoring' : '高效得分'))
      : (defense ? (en ? 'Difficult assignment' : '防守难题') : (en ? 'Difficult defender' : '进攻受限'));
    return <div className="mt-pick">
      <span>{title}</span>
      {row ? <Link to={pairUrl(row.player.id)}>
        <Portrait player={row.player} size={44} />
        <span><b>{row.player.name}</b><small>{format(row.possessions, 'possessions')} {en ? 'poss.' : '回合'} · {axis} {format(row[metric],metric)}</small></span>
        <ArrowUpRight size={16} />
      </Link> : <small>{en ? 'No opponent meets both criteria.' : '没有同时符合这两项条件的对手。'}</small>}
    </div>;
  };
  return <section className="mt-box mt-chart">
    <div className="mt-between">
      <div><h2>{en ? 'Matchup distribution' : '对位分布'}</h2>
        <p>{en ? 'Select a face to pin an opponent. Dashed lines show the displayed averages.' : '点击头像锁定对手，虚线表示图中对手的平均值。'}</p></div>
      <div className="mt-actions">
        <div className="mt-toggle" role="group" aria-label={en ? 'Efficiency metric' : '纵轴指标'}>
          <button aria-pressed={metric === 'ppp'} onClick={() => props.setMetric('ppp')}>{en ? 'Matchup PPP' : '对位效率'}</button>
          <button aria-pressed={metric === 'per100'} onClick={() => props.setMetric('per100')}>{en ? 'Points / 100' : '每百回合得分'}</button>
        </div>
        <Button disabled={!dots.length} onClick={()=>exportPlot('save')}><Download size={15} />PNG</Button>
        {typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function' && <Button disabled={!dots.length}
          onClick={()=>exportPlot('copy')}><Copy size={15}/>{en?'Copy image':'复制图片'}</Button>}
        {typeof navigator.share === 'function' && <Button disabled={!dots.length}
          onClick={()=>exportPlot('share')}><Share2 size={15}/>{en?'Share':'分享'}</Button>}
      </div>
    </div>
    {notice && <p role="status">{notice}</p>}
    <div className="mt-plot-tools">
      <strong>{axis} ↑</strong>
      <label>{en ? 'Face size' : '头像大小'} <input aria-label={en ? 'Face size' : '头像大小'} type="range" min={30} max={80} step={5}
        value={size} onChange={e => onSize(Number(e.target.value))} /><output>{size}</output></label>
    </div>
    {(high || low) && <><div className="mt-picks">{spotlight(defense ? low : high,true)}{spotlight(defense ? high : low,false)}</div>
      <p>{en ? 'Picks favor high volume and extreme efficiency relative to this view. They are not league rankings.' :
        '只从回合高于图中均值的对手里，综合回合量和效率选出两端代表。结果仅适用于当前筛选。'}</p></>}
    {dots.length ? <div className="mt-chart-bed" style={{ padding: (size/2 + 8) + 'px ' + (size/2 + 12) + 'px ' + (size/2 + 36) + 'px 52px' }}>
      <div className="mt-plot" ref={plot}>
        {ticks.map(i => <div key={i}>
          <i className="mt-grid-x" style={{left: i * 25 + '%'}}><span>{+(xEnd*i/4).toFixed(2)}</span></i>
          <i className="mt-grid-y" style={{bottom: i * 25 + '%'}}><span>{+(yEnd*i/4).toFixed(2)}</span></i>
        </div>)}
        <i className="mt-x-mean" style={{left: 100*xMean/xEnd+'%'}} />
        <i className="mt-y-mean" style={{bottom: 100*yMean/yEnd+'%'}} />
        <i className="mt-corner top">{en?'High volume · high efficiency':'高回合 · 高效率'}</i>
        <i className="mt-corner bottom">{en?'High volume · low efficiency':'高回合 · 低效率'}</i>
        {dots.map(({ r, x, y }, i) => {
          const { id, name } = r.player;
          const label = name + ' · ' + format(x, 'possessions') + (en ? ' poss. · ' : ' 回合 · ') + axis + ' ' + format(y,metric)+' · '+r.games+(en?' GP':' 场')+' · '+r.points+(en?' PTS':' 分')+' · '+format(r.fg,'fg')+' · '+r.turnovers+(en?' TOV':' 失误');
          return <button key={id} data-player={id} className={'mt-point' + (peek?.player.id === id ? ' is-pinned' : '')}
            aria-pressed={focus === id} aria-label={label} title={label} style={{ left: x/xEnd*100+'%', bottom: y/yEnd*100+'%',
              zIndex: peek?.player.id === id ? dots.length+1 : dots.length-i }}
            onMouseEnter={() => setHover(id)} onMouseLeave={() => setHover(undefined)}
            onFocus={() => setHover(id)} onBlur={() => setHover(undefined)}
            onClick={() => { setHover(undefined); onFocus(focus === id ? undefined : id); }}>
            <Portrait player={r.player} size={size} />
          </button>;
        })}
      </div>
    </div> : <div className="mt-empty">{en ? 'No calculable values. Switch to points per 100 or lower the cutoff.' : '当前没有可计算的效率，请切换每百回合得分或调低门槛。'}</div>}
    <div className="mt-between mt-axis"><span>{en ? 'Mean' : '均值'} · {format(xMean, 'possessions')} {en ? 'poss.' : '回合'} / {dots.length ? format(yMean, metric) : '—'}</span>
      <b>{xLabel} →</b></div>
    {dots.length !== rows.length && <p>{en ? (rows.length-dots.length) + ' opponents have no scoring events. They remain in the table.' :
      (rows.length-dots.length) + ' 名对手没有可计算效率的进攻事件，已保留在表格中。'}</p>}
    <div className="mt-inspector" aria-live="polite">
      {peek ? <>
        <Portrait player={peek.player} />
        <b>{peek.player.name}</b>
        <span>{format(peek.possessions,'possessions')} {en?'poss.':'回合'} · {peek.points} {en?'pts':'分'} · {axis} {format(peek[metric],metric)} · {en?'FG':'投篮'} {peek.fgm}/{peek.fga}
          {' · '}{peek.games} {en?'games':'场'} · {en?'FG':'命中率'} {format(peek.fg,'fg')} · {en?'3PT':'三分'} {peek.fg3m}/{peek.fg3a} · {peek.assists} {en?'AST':'助攻'} · {peek.turnovers} {en?'TOV':'失误'}</span>
        <Link to={pairUrl(peek.player.id)}>{en?'Head-to-head':'双向对位'} <ArrowUpRight size={15}/></Link>
        {focus && <button aria-label={en?'Unpin':'取消锁定'} onClick={() => onFocus()}><X size={16}/></button>}
      </> : <span>{en ? 'Pin a player here or select their row below to inspect the matchup.' : '点选头像或下方表格的球员，可在这里查看对位数据。'}</span>}
    </div>
  </section>;
}
