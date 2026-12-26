import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Github, Search, Sparkles, Star } from 'lucide-react';
import { Button } from '../components/ui/button';
import { PlayerIdentity, Quality, number, signed, Empty } from '../components/Common';
import { useLanguage } from '../i18n';
import { DataGate, useData, useSettings } from '../state';
import { RankingSnapshot } from '../components/RankingSnapshot';
import { useTrackingData } from '../lib/use-tracking';
import { featuredMatchups, SEASONS, type TrackedPlayer } from '../lib/tracking';
import type { Dataset, Player } from '../lib/types';
import { teamName } from '../lib/nba-teams';
import { Portrait } from '../components/TrackingChart';
import { openScoutAgent } from '../lib/scout-events';
import { calculateMatchupMetrics, getMatchups, getPlayerById, getRankings, leagueAverage } from '../lib/api';
import './home-legacy.css';
import './schedule.css';
import { Schedule202627 } from './Schedule202627';

type ChartMetric = 'offense' | 'defense' | 'possessions';

const chartChoices: Array<{ key: ChartMetric; label: string }> = [
  { key: 'offense', label: '进攻效率' },
  { key: 'defense', label: '防守限制' },
  { key: 'possessions', label: '对位回合' },
];

const summaryChoices = [
  { label: '进攻效率领先', metric: 'offense', order: 'desc' },
  { label: '防守限制领先', metric: 'defense', order: 'asc' },
  { label: '对位回合领先', metric: 'possessions', order: 'desc' },
  { label: '效率提升领先', metric: 'improvement', order: 'desc' },
  { label: '效率下降最多', metric: 'improvement', order: 'asc' },
] as const;

function BaseLeaders() {
  const data = useData();
  const { t } = useLanguage();
  const season = data.seasons[0];
  const [chartMetric, setChartMetric] = useState<ChartMetric>('offense');
  const chartConfig = {
    offense: { title: '进攻对位效率', description: '每 100 个进攻对位回合得分，数值越高越好。', unit: '每 100 回合' },
    defense: { title: '防守限制效率', description: '对手每 100 个进攻对位回合得分，数值越低越好。', unit: '每 100 回合' },
    possessions: { title: '对位样本回合', description: '统计该球员作为进攻方或防守方的对位回合总量。', unit: '对位回合' },
  }[chartMetric];
  const ranks = useMemo(() => getRankings(data, {
    season,
    type: 'regular',
    metric: chartMetric,
    order: chartMetric === 'defense' ? 'asc' : 'desc',
    minPossessions: 50,
  }).slice(0, 8), [chartMetric, data, season]);
  const chartMax = chartMetric === 'possessions'
    ? Math.max(100, Math.ceil((ranks[0]?.possessions ?? 0) / 500) * 500)
    : 100;
  const chartTicks = [0, 1, 2, 3, 4].map((step) => Math.round(chartMax * step / 4));
  const leaders = useMemo(() => summaryChoices.map(({label,metric,order}) => {
    const first = getRankings(data, { season, type: 'regular', metric, order, minPossessions:50 })[0];
    return {label, leader: first && (metric !== 'improvement' || first.improvement !== null) ? first : null};
  }), [season,data]);

  return (
      <section className="section home-rank">
        <div>
          <p className="eyebrow">LEAGUE LEADERS · {season}</p>
          <h2>{t('让表现')}<br />{t('进入视野。')}</h2>
          <p>{t('基于同一赛季、同一口径的对位回合加权汇总。')}</p>
          <div className="leader-summary">
            {leaders.map(({ label, leader }) => {
              return <div key={label}><span>{t(label)}</span>{leader
                ? <Link to={data.mode==='demo'?`/players/${leader.player.id}?season=${season}`:`/matchups/?season=${season}&player=${leader.player.id}&perspective=${label==='防守限制领先'?'defense':'offense'}`}>{leader.player.shortName}<ArrowUpRight size={13} /></Link>
                : <span>{t('暂无数据')}</span>}</div>;
            })}
          </div>
          <Button asChild><Link to="/rankings">{t('进入排行榜')} <ArrowRight size={17} /></Link></Button>
        </div>
        <article className="ranking-feature-chart">
          <header>
            <div><h3>{t(chartConfig.title)} · {season}</h3><p>{t(chartConfig.description)} {t('联盟对位')}</p></div>
            <span className="ranking-chart-unit">{t(chartConfig.unit)}</span>
          </header>
          <div className="ranking-chart-controls" role="group" aria-label={t('选择榜单指标')}>
            {chartChoices.map((option) => <button key={option.key} type="button" aria-pressed={chartMetric === option.key} onClick={() => setChartMetric(option.key)}>{t(option.label)}</button>)}
          </div>
          <div className="ranking-chart-scale" aria-hidden="true"><div /><div className="ranking-chart-ticks">{chartTicks.map((tick, index) => <span key={`${tick}-${index}`}>{number(tick, 0)}</span>)}</div><div /></div>
          <ol>
            {ranks.map((row, index) => {
              const value = chartMetric === 'offense' ? row.offense : chartMetric === 'defense' ? row.defense : row.possessions;
              const metricLabel = chartMetric === 'offense' ? '进攻对位效率' : chartMetric === 'defense' ? '防守限制效率' : '对位回合';
              return <li key={row.player.id}><Link to={data.mode==='demo'?`/players/${row.player.id}?season=${season}`:`/matchups/?season=${season}&player=${row.player.id}&perspective=${chartMetric==='defense'?'defense':'offense'}`} className="ranking-chart-row" aria-label={`${row.player.name}, ${t(metricLabel)} ${number(value, chartMetric === 'possessions' ? 0 : 1)}`}>
                <span className="ranking-chart-rank">{String(index + 1).padStart(2, '0')}</span>
                <PlayerIdentity player={row.player} size="medium" />
                <span className="ranking-chart-track" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, (value ?? 0) / chartMax * 100))}%` }} /></span>
                <strong>{number(value, chartMetric === 'possessions' ? 0 : 1)}</strong>
              </Link></li>;
            })}
          </ol>
        </article>
      </section>

  );
}

function LeaderSection({enabled}: {enabled:boolean}) {
  const marker = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const element = marker.current;
    if (!element || !('IntersectionObserver' in window)) { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, {rootMargin:'180px'});
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled]);
  return <div ref={marker} id="home-leaders">{visible && <RankingSnapshot home><BaseLeaders /></RankingSnapshot>}</div>;
}

function demoHighlights(data: Dataset) {
  const season = data.seasons[0];
  const average = leagueAverage(data, { season, type: 'regular' });
  const identity = (profile: Player): TrackedPlayer => ({
    id:Number(profile.id), name:profile.name, teams:[profile.teamAbbreviation], profile,
  });
  return getMatchups(data, { season, type:'regular', minPossessions:75 })
    .sort((a,b) => b.matchupPossessions - a.matchupPossessions).slice(0,3).map(row => {
      const offense = getPlayerById(data,row.offensivePlayerId)!, defense = getPlayerById(data,row.defensivePlayerId)!;
      const metrics = calculateMatchupMetrics(row, average);
      return { id:row.id, offense:identity(offense), defense:identity(defense), possessions:row.matchupPossessions,
        rate:metrics.pointsPer100, quality:metrics.sampleQuality, difference:metrics.differenceFromLeagueAverage,
        href:'/matchups/player/'+offense.id+'?view=classic&opponent='+defense.id+'&season='+season+'&minPossessions=0' };
    });
}

function FeaturedPlayer({ player, large }: { player:TrackedPlayer; large?:boolean }) {
  const { language } = useLanguage();
  if (player.profile && !Number.isFinite(player.id)) return <PlayerIdentity player={player.profile} large={large}/>;
  return <div className="player-identity">
    <Portrait player={player} size={large?80:34}/>
    <div><strong>{player.name}</strong><span>{player.teams.map(code=>teamName(code,language==='en')).join(' / ')}</span></div>
  </div>;
}

type HomeProps = {onSearch: () => void};
function DemoHome(props: HomeProps) {
  const data = useData();
  return <HomeContents {...props} demo={data}/>;
}

export function HomePage(props: HomeProps) {
  const {forceDemo, simulateError} = useSettings();
  if (forceDemo || simulateError || import.meta.env.VITE_DATA_MODE?.trim() === 'demo') {
    return <DataGate><DemoHome {...props}/></DataGate>;
  }
  return <HomeContents {...props}/>;
}

function HomeContents({onSearch, demo}: HomeProps & {demo?:Dataset}) {
  const { t, language } = useLanguage();
  const en = language==='en';
  const [scheduleReady, setScheduleReady] = useState(false);
  const season = demo?.seasons[0] ?? SEASONS[0];
  const { files, directory, pending } = useTrackingData(season,'regular',!demo);
  const file = files?.[0];
  const featured = useMemo(() => demo ? demoHighlights(demo) :
    file && directory ? featuredMatchups(file,directory) : [], [demo, file, directory]);
  const focus = featured[0];
  const playerHref = (p:TrackedPlayer) => demo ? '/players/'+p.profile!.id : '/matchups/?season='+season+'&player='+p.id;
  const snapshot = file?.ref.sourceUpdatedAt.slice(0,10);
  const unavailable = <Empty title={en?'Matchup snapshot unavailable':'暂时没有可用对位快照'}
    message={en?'Open the matchup page to check the data or retry.':'请在对位页查看数据或重试。'}>
    <Link className="text-link" to="/matchups/">{t('联盟对位')} ↗</Link></Empty>;

  return (
    <div className="home-v2">
      {!demo && <div className="data-strip" role="status">
        <span className="mode-tag">{en?'NBA matchup snapshot':'NBA 对位快照'}</span>
        {file && <><span>{season} · {t('常规赛')}</span>
          <span>{file.ref.playerCount} {en?'players':'位球员'} / {file.ref.recordCount.toLocaleString('en-US')} {en?'matchups':'条对位记录'}</span>
          <span>{en?'Source updated':'来源更新'} {snapshot}</span></>}
        {directory?.status==='stale' && <Link to="/sources/" className="mode-tag">{en?'Base catalogue · stale data':'基础目录 · 数据已过期'} ↗</Link>}
        {!file && <span>{pending?(en?'Loading…':'加载中…'):(en?'Unavailable':'暂不可用')}</span>}
      </div>}
      <section className="hero">
        <div className="hero-copy">
          <div className="hero-intro">
            <p className="eyebrow">BASKETBALL, UNDER THE SURFACE.</p>
            <Button asChild variant="secondary" className="hero-github">
              <a href="https://github.com/gfthcode/courtmatch-analytics" target="_blank" rel="noopener noreferrer">
                <Github size={15} aria-hidden="true" />
                {en ? 'Star on GitHub' : '去 GitHub 点星'}
                <Star size={14} color="var(--home-accent)" aria-hidden="true" />
              </a>
            </Button>
          </div>
          <h1>{t('读懂每一次')}<br /><em>{t('正面对位。')}</em></h1>
          <p className="hero-description">{t('用直接对位数据，看清谁在攻防回合中真正占据上风。')}</p>
          <Button variant="default" className="hero-search" onClick={onSearch}>
            <Search size={19} />
            <span>{t('搜索球员，开始探索')}<small>{language === 'en' ? 'Name or team' : '输入姓名或球队'}</small></span>
            <kbd>⌘ K</kbd>
            <ArrowRight size={20} />
          </Button>
          <div className="hero-secondary-actions">
            <Button variant="secondary" className="hero-agent-entry" onClick={() => openScoutAgent()}><Sparkles size={15}/>{t('打开数据 Agent')}</Button>
            <Link className="text-link" to="/comparison">{t('比较两名球员')} <ArrowUpRight size={17} /></Link>
            <a className="text-link hero-duel" href={import.meta.env.BASE_URL + (language === 'en' ? 'duel/en/' : 'duel/')}>{language === 'en' ? 'Wembanyama vs Green' : '文班亚马 vs 格林 · 对位速览'} <ArrowUpRight size={16} /></a>
          </div>
        </div>
        <div className="hero-board">
          {focus ? <>
            <div className="board-top"><span>{en?'FEATURED DIRECT MATCHUP':'精选直接对位'}</span><span>{season}</span></div>
            <div className="hero-players">
              <div><span className="jersey">{(en?'OFFENSE':'进攻')}</span><FeaturedPlayer player={focus.offense} large /></div>
              <span className="versus">VS</span>
              <div><span className="jersey">{(en?'DEFENSE':'防守')}</span><FeaturedPlayer player={focus.defense} large /></div>
            </div>
            <div className="board-score">
              <div><strong>{number(focus.rate)}</strong><span>{t('进攻方每 100 对位回合得分')}</span></div>
              <Quality quality={focus.quality} possessions={focus.possessions} />
            </div>
            <Link to={focus.href} className="board-link">
              {t('进入这组对位')} <ArrowUpRight size={20} />
            </Link>
          </> : pending && !demo ? <div className="skeleton chart" role="status">{en?'Loading matchup…':'正在载入对位…'}</div> : unavailable}
        </div>
      </section>

      <div className="brand-ribbon">
        <strong>THE GAME WITHIN THE GAME</strong>
        <span>{t('球员 → 视角 → 样本 → 对位')}</span>
        <Link to="/matchups/">{language === 'en' ? '2026–27 matchups' : '2026–27 赛季对位'} <ArrowUpRight size={18} /></Link>
      </div>

      <nav className="sl-links" aria-label={en?'Season tools':'赛季工具'}>
        <Link to="/game">{en?'Game center':'球场速递'} ↗</Link><Link to="/standings">{en?'Standings':'球队战绩'} ↗</Link>
        <Link to="/lineups">{en?'Lineups':'五人阵容'} ↗</Link><Link to="/injury">{en?'Injury report':'伤病报告'} ↗</Link>
        <Link to="/transactions">{en?'Transactions':'交易动态'} ↗</Link>
      </nav>
      <Schedule202627 onReady={setScheduleReady}/>

      <section id="home-matchups" className="section">
        <div className="section-title">
          <div><h2>{t('每一组对位，都有细节。')}</h2><p>{season} · {t('从样本量充足的记录切入，再看效率差异。')}</p></div>
          <Link className="text-link" to="/matchups">{t('全部对位')} <ArrowRight size={17} /></Link>
        </div>
        {!featured.length && !pending && unavailable}
        <div className="matchup-highlights">
          {featured.map((record, index) => {
            return (
              <article key={record.id} className="highlight">
                <div className="highlight-top"><span>{t('精选对位')} {String(index + 1).padStart(2, '0')}</span><Quality quality={record.quality} possessions={record.possessions} /></div>
                <Link className="player-link" to={playerHref(record.offense)}><FeaturedPlayer player={record.offense} /><ArrowUpRight size={15}/></Link>
                <span className="versus-small">{t('进攻面对')}</span>
                <Link className="player-link" to={playerHref(record.defense)}><FeaturedPlayer player={record.defense} /><ArrowUpRight size={15}/></Link>
                <div className="highlight-metric"><strong>{number(record.rate)}</strong><span>{t('每 100 回合得分')}<br />{signed(record.difference)}% {t('相对数据集均值')}</span></div>
                <Button asChild><Link to={record.href}>{t('查看对位详情')} <ArrowUpRight size={17} /></Link></Button>
              </article>
            );
          })}
        </div>
      </section>

      {demo ? <BaseLeaders/> : <LeaderSection enabled={scheduleReady}/>}

      <section id="home-methodology" className="method-teaser">
        <h2>{t('数字需要上下文。')}</h2>
        <p>{t('每一项效率都附带样本回合和比较基准。样本多不代表因果关系，了解算法后再做判断。')}</p>
        <Link className="text-link" to="/methodology">{t('阅读方法论')} <ArrowUpRight size={18} /></Link>
      </section>
    </div>
  );
}
