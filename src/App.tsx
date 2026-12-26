import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { Search, X, Sun, Moon, ArrowUpRight, Activity, Users, Trophy, Home as HomeIcon, Newspaper, Sparkles } from 'lucide-react';
import { DataGate, useSettings } from './state';
import { Button } from './components/ui/button';
import { SearchPlayers } from './components/Common';
import { HomePage } from './pages/Home 2';
import { MatchupsPage } from './pages/Matchups';
import { TrackingPage } from './pages/Tracking';
import { PlayerPage } from './pages/Player';
import { ComparisonPage } from './pages/Comparison';
import { RankingSnapshot } from './components/RankingSnapshot';
import { RankingsPage } from './pages/Rankings';
import { InformationPage, SettingsPage } from './pages/Information';
import { PlayTypesPage } from './pages/PlayTypes';
import { NewsPage } from './pages/News';
import { Schedule202627 } from './pages/Schedule202627';
import { NavigationToggle } from './components/NavigationToggle';
import { ModuleNavigation } from './components/ModuleNavigation';
import { CoreQuickNavigation } from './components/CoreQuickNavigation';
import { SideDrawer } from './components/SideDrawer';
import { ScoutAssistant } from './components/ScoutAssistant';
import './pages/season.css';
import { useLanguage } from './i18n';
import { openScoutAgent, SCOUT_AGENT_OPEN_EVENT } from './lib/scout-events';
import { ChangelogPage, DailyPage, FuturePage, ImpactPage, PlayerDirectoryPage, TeamAnalysisPage, TeamComparePage, TeamDetailPage, TeamDirectoryPage } from './pages/Expansion';

const PlayersLab=lazy(()=>import('./pages/PlayersLab').then(m=>({default:m.PlayersLab})));
const GameCenter=lazy(()=>import('./pages/GameCenter').then(m=>({default:m.GameCenter})));
const LeagueWire=lazy(()=>import('./pages/LeagueWire').then(m=>({default:m.LeagueWire})));
const Contracts=lazy(()=>import('./pages/Contracts').then(m=>({default:m.Contracts})));
const TeamsLab=lazy(()=>import('./pages/TeamsLab').then(m=>({default:m.TeamsLab})));
const Units=lazy(()=>import('./pages/TeamsLab').then(m=>({default:m.Units})));
function MatchupRoute({ pair = false, detail = false }: { pair?: boolean; detail?: boolean }) {
  const {forceDemo, simulateError} = useSettings();
  const {search} = useLocation();
  if (forceDemo || simulateError || import.meta.env.VITE_DATA_MODE?.trim() === 'demo' || new URLSearchParams(search).get('view') === 'classic') {
    return <DataGate>{pair ? <ComparisonPage/> : <MatchupsPage detail={detail}/>}</DataGate>;
  }
  return <TrackingPage pair={pair}/>;
}

// Keep search and Agent on the same season snapshot. Other seasons load on demand.
function AgentEntry() {
  const { language } = useLanguage();
  const [requested, setRequested] = useState(false);
  useEffect(() => {
    const activate = () => setRequested(true);
    window.addEventListener(SCOUT_AGENT_OPEN_EVENT, activate);
    return () => window.removeEventListener(SCOUT_AGENT_OPEN_EVENT, activate);
  }, []);
  if (!requested) {
    return <button className="scout-launcher" type="button" onClick={() => openScoutAgent()}
      aria-label={language === 'en' ? 'Open CourtMatch Agent' : '打开 CourtMatch Agent'}><Sparkles size={19}/><span>NBA Agent</span></button>;
  }
  return <DataGate embedded provideFeedback={requested}><ScoutAssistant /></DataGate>;
}

export function App(){
 const [searchOpen,setSearchOpen]=useState(false);const [drawerOpen,setDrawerOpen]=useState(false);const {theme,setTheme}=useSettings();const {language,setLanguage,t}=useLanguage();const location=useLocation();const navigate=useNavigate();
 useEffect(()=>{const media=matchMedia('(prefers-color-scheme:dark)');const apply=()=>{document.documentElement.dataset.theme=theme==='system'?(media.matches?'dark':'light'):theme;};apply();media.addEventListener('change',apply);return()=>media.removeEventListener('change',apply);},[theme]);
 useEffect(()=>{function onKey(e:KeyboardEvent){if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setSearchOpen(v=>!v);}}window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[]);
 useEffect(()=>{setDrawerOpen(false);window.scrollTo({top:0});if(location.hash){requestAnimationFrame(()=>document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({behavior:'smooth',block:'start'}));}const labels:Record<string,string>={'/':'NBA 直接对位分析','/players':'球员数据','/player':'球员数据','/teams':'球队数据','/team':'球队数据','/team/pk':'球队攻防','/team/compare':'球队对比','/matchups':'联盟对位','/matchup':'联盟对位','/matchup/player':'球员对位','/matchups/player':'球员对位','/comparison':'球员比较','/rankings':'排行榜','/playtypes':'打法类型','/news':'NBA 新闻','/schedule':'2026–27 赛季赛程','/salaries':'薪金仓库','/salary':'薪金仓库','/future':'未来展望','/predict':'未来展望','/impact':'攻防影响','/game':'球场速递','/standings':'球队战绩','/lineups':'五人阵容','/duo':'二人组合','/teammates':'队友影响','/onoff':'在场与离场','/player/scatter':'球员散点','/player/filter':'数据交集','/player/multi':'多人比较','/injury':'伤病报告','/transactions':'交易动态','/salary/player':'多年合同','/salary/compare':'合同对比','/salary/team-compare':'工资单对比','/daily':'每日最佳','/countries':'球员国家','/country':'球员国家','/changelog':'更新日志','/methodology':'方法论','/sources':'数据来源','/settings':'设置'};const route=labels[location.pathname.replace(/\/$/,'')||'/']??(/^\/matchups\/player\//.test(location.pathname)?'球员对位':'球员数据');document.documentElement.lang=language==='en'?'en':'zh-CN';document.title=`${t(route)} | CourtMatch`;},[location.pathname,location.hash,language,t]);
 useEffect(()=>{const old:Record<string,string>={'#matchups':'/matchups','#comparison':'/comparison','#rankings':'/rankings','#method':'/methodology'};if(location.pathname==='/'&&old[location.hash])navigate(old[location.hash]+location.search,{replace:true});},[location.hash,location.pathname,location.search,navigate]);
 return <>
  <a className="skip-link" href="#main">{language === 'en' ? 'Skip to content' : '跳转到主要内容'}</a>
  <header className="site-header">
   <NavigationToggle open={drawerOpen} onClick={() => setDrawerOpen(true)} />
   <Link className="brand" to="/" aria-label={t('CourtMatch 首页')}><span className="brand-ball" aria-hidden="true" />COURT<span>MATCH</span><small>ANALYTICS</small></Link>
   <CoreQuickNavigation />
   <ModuleNavigation />
   <div className="header-actions">
    <span className="nba-badge">NBA</span>
    <Button variant="ghost" className="agent-header-entry" aria-label={language === 'en' ? 'Open NBA Agent' : '打开 NBA Agent'} onClick={() => openScoutAgent()}><Sparkles size={16} /><span>Agent</span></Button>
    <Button variant="ghost" aria-label={t('全局搜索')} onClick={() => setSearchOpen(true)}><Search size={18} /><kbd>⌘ K</kbd></Button>
    <Button variant="ghost" className="language-toggle" aria-label={language === 'zh' ? '切换到英文' : 'Switch to Chinese'} onClick={() => setLanguage(language === 'zh' ? 'en' : 'zh')}>{language === 'zh' ? 'EN' : '中'}</Button>
    <Button variant="ghost" aria-label={t('切换主题')} onClick={() => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')}>{theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}</Button>
   </div>
  </header>
  <SideDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} onSearch={() => { setDrawerOpen(false); setSearchOpen(true); }} />
  <main id="main" className="main-container"><Routes>
   <Route path="/settings" element={<SettingsPage />} />
   <Route path="/" element={<HomePage onSearch={() => setSearchOpen(true)} />} />
   <Route path="/rankings" element={<RankingSnapshot><RankingsPage /></RankingSnapshot>} />
   <Route path="/game" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><GameCenter/></Suspense>} />
   <Route path="/standings" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><TeamsLab/></Suspense>} />
   <Route path="/lineups" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><Units/></Suspense>} />
   <Route path="/duo" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><Units/></Suspense>} />
   <Route path="/teammates" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><Units/></Suspense>} />
   <Route path="/onoff" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><Units/></Suspense>} />
   <Route path="/player/scatter" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><PlayersLab/></Suspense>} />
   <Route path="/player/filter" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><PlayersLab/></Suspense>} />
   <Route path="/player/multi" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><PlayersLab/></Suspense>} />
   <Route path="/injury" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><LeagueWire/></Suspense>} />
   <Route path="/transactions" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><LeagueWire/></Suspense>} />
   <Route path="/salary/player" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><Contracts/></Suspense>} />
   <Route path="/salary/compare" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><Contracts/></Suspense>} />
   <Route path="/salary/team-compare" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><Contracts/></Suspense>} />
   <Route path="/salary" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><Contracts/></Suspense>} />
   <Route path="/salaries" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><Contracts/></Suspense>} />
   <Route path="/country" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><LeagueWire/></Suspense>} />
   <Route path="/countries" element={<Suspense fallback={<p role="status">{language==='en'?'Loading…':'加载中…'}</p>}><LeagueWire/></Suspense>} />
   <Route path="/schedule" element={<Schedule202627 />} />
   <Route path="/matchups" element={<MatchupRoute />} />
   <Route path="/matchup" element={<MatchupRoute />} />
   <Route path="/matchup/player" element={<MatchupRoute pair />} />
   <Route path="/matchups/player" element={<MatchupRoute pair />} />
   <Route path="/matchups/player/:playerId" element={<MatchupRoute detail />} />
   <Route path="*" element={<DataGate><Routes>
    <Route path="/news" element={<NewsPage />} />
    <Route path="/players" element={<PlayerDirectoryPage />} /><Route path="/players/:playerId" element={<PlayerPage />} /><Route path="/player" element={<PlayerDirectoryPage />} /><Route path="/player/compare" element={<ComparisonPage />} />
    <Route path="/teams" element={<TeamDirectoryPage />} /><Route path="/teams/:teamId" element={<TeamDetailPage />} /><Route path="/team" element={<TeamDirectoryPage />} /><Route path="/team/pk" element={<TeamAnalysisPage />} /><Route path="/team/compare" element={<TeamComparePage />} />
    <Route path="/comparison" element={<ComparisonPage />} />
    <Route path="/playtypes" element={<PlayTypesPage />} /><Route path="/playtypes/:playerId" element={<PlayTypesPage detail />} />

    <Route path="/future" element={<FuturePage />} /><Route path="/predict" element={<FuturePage />} /><Route path="/predict/compare" element={<FuturePage />} /><Route path="/predict/team-compare" element={<FuturePage />} /><Route path="/impact" element={<ImpactPage />} />
    <Route path="/daily" element={<DailyPage />} /><Route path="/changelog" element={<ChangelogPage />} /><Route path="/methodology" element={<InformationPage />} /><Route path="/sources" element={<InformationPage sources />} />
    <Route path="*" element={<section className="empty"><h1>{language==='en'?'Page not found':'这个页面没有出现在赛程里'}</h1><p>{language==='en'?'Check the link or return to league matchups.':'检查链接，或返回联盟对位重新开始。'}</p><Button asChild><Link to="/matchups">{language==='en'?'Explore matchups':'探索联盟对位'}</Link></Button></section>} />
   </Routes></DataGate>} />
  </Routes></main>
  <AgentEntry />
  <footer className="site-footer"><Link className="brand" to="/">COURT<span>MATCH</span></Link><span>TRACKING THE GAME WITHIN THE GAME</span><div><Link to="/sources">{t('数据来源')} <ArrowUpRight size={13} /></Link><Link to="/methodology">{t('指标口径')}</Link><Link to="/settings">{t('设置')}</Link><a href="https://github.com/gfthcode/courtmatch-analytics" target="_blank" rel="noopener noreferrer"><span aria-hidden="true">☆ </span>{language === 'en' ? 'Star on GitHub' : '在 GitHub 点 Star'}</a></div><small>© {new Date().getFullYear()} CourtMatch Analytics</small></footer>
  <nav className="bottom-nav" aria-label={language === 'en' ? 'Mobile navigation' : '手机底部导航'}>{[[HomeIcon, '/', '首页'], [Activity, '/matchups', '对位'], [Users, '/comparison', '比较'], [Trophy, '/rankings', '榜单'], [Newspaper, '/news', '新闻']].map(([Icon, path, label]) => { const I = Icon as typeof HomeIcon; return <NavLink key={String(path)} to={String(path)} end={path === '/'}><I size={19} /><span>{t(String(label))}</span></NavLink>; })}</nav>
  <Dialog.Root open={searchOpen} onOpenChange={setSearchOpen}><Dialog.Portal><Dialog.Overlay className="dialog-overlay" /><Dialog.Content className="dialog-content"><div className="dialog-header"><Dialog.Title>{t('找到你的球员')}</Dialog.Title><Dialog.Close asChild><Button variant="ghost" aria-label={t('关闭搜索')}><X size={20} /></Button></Dialog.Close></div><Dialog.Description>{t('支持中英文姓名、球队、缩写；↑ ↓ 选择，Enter 打开球员详情。')}</Dialog.Description><DataGate><SearchPlayers autoFocus label={t('搜索球员')} onChoose={p => { setSearchOpen(false); navigate(`/players/${p.id}`); }} /></DataGate></Dialog.Content></Dialog.Portal></Dialog.Root>
 </>;
}
