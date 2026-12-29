import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const season = '2025-26';
const pairs = [
  { slug: '', ids: ['1641705', '203110'], en: ['Wembanyama', 'Green'], zh: ['文班亚马', '格林'] },
  { slug: 'jokic-gobert/', ids: ['203999', '203497'], en: ['Jokić', 'Gobert'], zh: ['约基奇', '戈贝尔'] },
  { slug: 'james-brooks/', ids: ['2544', '1628415'], en: ['James', 'Brooks'], zh: ['詹姆斯', '布鲁克斯'] },
];

function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

// Use both offensive directions and the same season filters as /comparison/.
export function summarizeDuel(rows, offense, defense) {
  const subset = rows.filter(row => row.season === season && row.seasonType === 'regular'
    && row.offensivePlayerId === offense && row.defensivePlayerId === defense);
  if (!subset.length) throw new Error('Missing matchup ' + offense + ' vs ' + defense);
  const sum = key => subset.reduce((total, row) => {
    if (!Number.isFinite(row[key]) || row[key] < 0) throw new Error('Invalid ' + key);
    return total + row[key];
  }, 0);
  const possessions = sum('matchupPossessions');
  const points = sum('points');
  const attempts = sum('fieldGoalAttempts');
  const made = sum('fieldGoalsMade');
  if (possessions <= 0 || attempts <= 0 || made > attempts) throw new Error('Invalid matchup denominator or makes');
  return { possessions, points, attempts, made, rate: points / possessions * 100, fg: made / attempts * 100 };
}

const pathFor = (pair, en) => 'duel/' + pair.slug + (en ? 'en/' : '');

export async function writeDuels({ root, dist, base, publicUrl, restoreScript }) {
  const readData = async file => JSON.parse(await readFile(resolve(root, 'data', file), 'utf8'));
  const manifest = await readData('manifest.json');
  if (manifest.isDemo || manifest.league !== 'NBA') throw new Error('Duel pages require the published NBA catalogue');
  const rows = await readData(manifest.matchups);
  const players = new Map((await readData(manifest.players)).map(p => [p.id, p.name]));
  if (rows.length !== manifest.matchupRecordCount) throw new Error('Matchup count differs from manifest');
  const updated = (manifest.matchupSourceUpdatedAt || manifest.lastUpdated).slice(0, 10);
  const css = await readFile(resolve(root, 'scripts/duel.css'), 'utf8');
  const js = await readFile(resolve(root, 'scripts/duel-client.js'), 'utf8');
  const pages = [];
  for (const pair of pairs) {
    const stats = pair.ids.map((id, i) => summarizeDuel(rows, id, pair.ids[1 - i]));
    const names = pair.ids.map((id, i) => {
      const full = players.get(id);
      if (!full || !full.endsWith(pair.en[i])) throw new Error('Check featured player ID ' + id);
      return escape(full);
    });
    for (const en of [false, true]) {
      const t = (zh, english) => en ? english : zh;
      const path = pathFor(pair, en);
      const url = publicUrl + path;
      const cardHost = en ? 'https://nucleus-cards.vercel.app' : 'https://nucleus-cards-gfthcode.netlify.app';
      const preview = (pair.slug.slice(0, -1) || 'courtmatch') + '-preview.png';
      const short = en ? pair.en : pair.zh;
      const title = short.join(' vs ') + ' · ' + t('NBA 双向对位', 'NBA head-to-head') + ' | CourtMatch';
      const summary = t('看两名球员在对方防守下的得分、出手和回合数。2025–26 常规赛历史快照，数据存在质量警告。',
        'Compare points, shooting and possessions in both directions. A 2025–26 regular season snapshot with data quality limitations.');
      const compare = base + 'comparison/?' + new URLSearchParams({
        a: pair.ids[0], b: pair.ids[1], season, type: 'regular', minPossessions: '0',
      });
      const metrics = [
        ['rate', t('每百回合得分', 'Points / 100'), t('直接对位得分 ÷ 对位回合 × 100。回合数显示到小数点后一位。', 'Points scored against this defender per 100 matchup possessions. Possessions are shown to one decimal place.')],
        ['fg', t('投篮命中率', 'FG %'), t('命中数 ÷ 出手数。分母是该组对位下的出手次数。', 'Field goals made divided by attempts against this defender.')],
        ['points', t('总得分', 'Points'), t('只统计该球员面对这名防守人时的得分。两人的进攻回合数不同。', 'Points scored against this defender. Each player had a different number of possessions.')],
      ];
      const metricRows = metrics.map(([key, , note], m) =>
        '<section class="lines" id="' + key + '"' + (m ? ' hidden' : '') + '>' +
        stats.map((stat, i) => {
          const value = key === 'points' ? String(stat.points) : stat[key].toFixed(1) + (key === 'fg' ? '%' : '');
          const max = key === 'fg' ? 100 : Math.max(1, ...stats.map(row => row[key]));
          return '<article class="line"><div class="labels"><div><h2>' + names[i] + '</h2><p>' +
            t('进攻面对' + short[1-i], 'Offense vs ' + short[1-i]) + '</p></div><strong>' + value +
            '</strong></div><div class="track" aria-hidden="true"><i style="width:' +
            (stat[key] * 100 / max).toFixed(2) + '%"></i></div><small>' +
            [stat.possessions.toFixed(1) + t(' 对位回合',' poss'), stat.points + t(' 分',' pts'),
              t('投篮 ' + stat.made + '/' + stat.attempts, stat.made + '/' + stat.attempts + ' FG')].join(' &nbsp; · &nbsp; ') +
            '</small></article>';
        }).join('') + '<p class="note">' + note + '</p></section>'
      ).join('');
      const html = `<!doctype html>
<html lang="${t('zh-CN', 'en')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${summary}">
<meta name="theme-color" content="#141619">
<meta name="courtmatch-data-status" content="Historical snapshot from data/manifest.json. STALE DATA warnings apply.">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="zh-CN" href="${publicUrl + pathFor(pair, false)}">
<link rel="alternate" hreflang="en" href="${publicUrl + pathFor(pair, true)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="CourtMatch Analytics">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${summary}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${publicUrl}${preview}">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="640">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${base}favicon.svg">
<style>${css}</style>${restoreScript}
</head>
<body><main>
<header>
<a class="mark" href="${base}">COURT<span>MATCH</span></a>
<div><a class="switch" href="${base + pathFor(pair,!en)}" lang="${en ? 'zh-CN' : 'en'}">${t('EN', '中文')}</a>
<a class="star" href="https://github.com/gfthcode/courtmatch-analytics" target="_blank" rel="noopener noreferrer"><span aria-hidden="true">☆</span> ${t('在 GitHub 点 Star', 'Star on GitHub')}</a></div>
</header>
<aside class="archive-note">
  <span>2025–26 · ${t('历史对位', 'Matchup archive')}</span>
  <a href="${base}">${t('查看当前赛季', 'Open current season')} <span aria-hidden="true">→</span></a>
</aside>
<nav aria-label="${t('选择对位', 'Choose a matchup')}">${pairs.map(p =>
  '<a href="' + base + pathFor(p,en) + '"' + (pair === p ? ' aria-current="page"' : '') + '>' +
  (en ? p.en : p.zh).join(' / ') + '</a>').join('')}</nav>
<section class="matchup">
  <div class="lead">
    <p class="season">2025–26 &nbsp; / &nbsp; ${t('NBA 常规赛', 'NBA REGULAR SEASON')}</p>
    <h1>${short[0]}<br><em>vs</em> ${short[1]}</h1>
    <p class="question">${t('攻守互换后，两人面对彼此的表现有什么不同？', 'How did each player score when the other guarded him?')}</p>
    <div class="actions">
      <a href="${escape(compare)}">${t('打开完整比较', 'Full comparison')} <span aria-hidden="true">↗</span></a>
      <button id="copy" type="button" data-success="${t('已复制链接','Link copied')}" data-fallback="${t('请手动复制','Copy manually')}">${t('复制这组对位', 'Copy link')}</button>
    </div>
    <input id="permalink" readonly hidden aria-label="${t('对位链接', 'Matchup link')}">
    <span role="status" id="status"></span>
  </div>
  <div class="chart">
    <div class="metrics" role="group" aria-label="${t('对比指标','Metric')}">${metrics.map(([key, text],i) =>
      '<button type="button" aria-controls="'+key+'" aria-pressed="'+(i===0)+'">'+text+'</button>').join('')}</div>
    <div aria-live="polite">${metricRows}</div>
  </div>
</section>
<footer>
  <div><b>${t('历史快照 · 数据质量警告', 'Historical snapshot · Data quality warning')}</b>
  <p>${escape(updated)} · ${t('球员资料仍有映射缺口。对位数据只描述样本，不能单独衡量防守能力。', 'Player mapping is incomplete. These samples alone cannot measure defensive ability.')}</p></div>
  <div class="sources"><a href="${base}data/manifest.json">${t('数据清单', 'Manifest')} ↗</a>
  <a href="${base}methodology/">${t('指标口径','Methodology')} ↗</a>
  ${pair === pairs[0] ? '<a href="' + cardHost + '/examples/asking-vs-sold">' + t('文班亚马球星卡示例','Wembanyama card demo') + ' ↗</a>' : ''}</div>
</footer>
</main>
<script>${js}</script>
</body></html>`;
      await mkdir(resolve(dist, path), { recursive: true });
      await writeFile(resolve(dist, path, 'index.html'), html);
      pages.push([path.slice(0,-1)]);
    }
  }
  return pages;
}
