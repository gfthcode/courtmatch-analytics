export const teams: Record<string, { zh: string; en: string }> = {
  ATL: { zh: '老鹰', en: 'Atlanta Hawks' }, BOS: { zh: '凯尔特人', en: 'Boston Celtics' },
  BKN: { zh: '篮网', en: 'Brooklyn Nets' }, CHA: { zh: '黄蜂', en: 'Charlotte Hornets' },
  CHI: { zh: '公牛', en: 'Chicago Bulls' }, CLE: { zh: '骑士', en: 'Cleveland Cavaliers' },
  DAL: { zh: '独行侠', en: 'Dallas Mavericks' }, DEN: { zh: '掘金', en: 'Denver Nuggets' },
  DET: { zh: '活塞', en: 'Detroit Pistons' }, GSW: { zh: '勇士', en: 'Golden State Warriors' },
  HOU: { zh: '火箭', en: 'Houston Rockets' }, IND: { zh: '步行者', en: 'Indiana Pacers' },
  LAC: { zh: '快船', en: 'LA Clippers' }, LAL: { zh: '湖人', en: 'LA Lakers' },
  MEM: { zh: '灰熊', en: 'Memphis Grizzlies' }, MIA: { zh: '热火', en: 'Miami Heat' },
  MIL: { zh: '雄鹿', en: 'Milwaukee Bucks' }, MIN: { zh: '森林狼', en: 'Minnesota Timberwolves' },
  NOP: { zh: '鹈鹕', en: 'New Orleans Pelicans' }, NYK: { zh: '尼克斯', en: 'New York Knicks' },
  OKC: { zh: '雷霆', en: 'Oklahoma City Thunder' }, ORL: { zh: '魔术', en: 'Orlando Magic' },
  PHI: { zh: '76人', en: 'Philadelphia 76ers' }, PHX: { zh: '太阳', en: 'Phoenix Suns' },
  POR: { zh: '开拓者', en: 'Portland Trail Blazers' }, SAC: { zh: '国王', en: 'Sacramento Kings' },
  SAS: { zh: '马刺', en: 'San Antonio Spurs' }, TOR: { zh: '猛龙', en: 'Toronto Raptors' },
  UTA: { zh: '爵士', en: 'Utah Jazz' }, WAS: { zh: '奇才', en: 'Washington Wizards' },
};

export function teamName(code: string, english: boolean) {
  const team = teams[code];
  return team ? (english ? team.en : team.zh) : code;
}

const positionLabels:Record<string,string> = {
  G:'后卫', F:'前锋', C:'中锋', 'G-F':'后卫兼前锋', 'F-C':'前锋兼中锋',
  'F-G':'前锋兼后卫', 'C-F':'中锋兼前锋', Unknown:'未核验',
};
export function positionName(code: string | undefined, english:boolean) {
  if (!code) return english ? '—' : '未核验';
  return english ? code : positionLabels[code] ?? '未核验';
}

export function teamCodesLabel(codes: string, english:boolean) {
  return english ? codes : codes.split(/\s*\/\s*/).map(k=>teamName(k,false)).join(' / ');
}
