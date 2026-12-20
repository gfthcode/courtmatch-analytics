import { Activity, BarChart3, CalendarDays, Home, Newspaper, UsersRound, UserRoundSearch } from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { useLanguage } from '../i18n';
import './core-quick-navigation.css';

const shortcuts = [
  { label: '首页', href: '/', icon: Home },
  { label: '联盟对位', href: '/matchups', icon: Activity },
  { label: '球员总览', href: '/players', icon: UserRoundSearch },
  { label: '球员比较', href: '/comparison', icon: UsersRound },
  { label: '排行榜', href: '/rankings', icon: BarChart3 },
  { label: '新闻', href: '/news', icon: Newspaper },
  { label: '新赛季赛程', href: '/schedule', icon: CalendarDays },
];

export function CoreQuickNavigation() {
  const { language, t } = useLanguage();
  const { pathname } = useLocation();
  const compact: Record<string, string> = { '球员总览': 'Players', '球员比较': 'Compare', '新赛季赛程': 'Schedule' };
  const isMatchupAlias = /^\/matchup(?:\/|$)/.test(pathname);

  return <nav className="core-quick-nav core-quick-nav--top" aria-label={language === 'en' ? 'Core features' : '核心功能快捷入口'}>
    <div className="core-quick-nav-links">
      {shortcuts.map(({ label, href, icon: Icon }) => <NavLink
        key={href}
        to={href}
        end={href === '/'}
        className={({ isActive }) => `core-quick-nav-link${isActive || (href === '/matchups' && isMatchupAlias) ? ' is-active' : ''}`}
      >
        <Icon size={15} aria-hidden="true" />
        <span>{language === 'en' ? compact[label] ?? t(label) : t(label)}</span>
      </NavLink>)}
    </div>
  </nav>;
}
