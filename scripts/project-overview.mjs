/** Keep the GitHub landing page tied to the approved CourtMatch manifest. */
import assert from 'node:assert/strict';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const start = '<!-- courtmatch:coverage:start -->';
const end = '<!-- courtmatch:coverage:end -->';
const site = 'https://gfthcode.github.io/courtmatch-analytics/';
const root = resolve(import.meta.dirname, '..');

function count(value) {
  assert(Number.isSafeInteger(value) && value > 0, 'Missing or invalid published count');
  return value.toLocaleString('en-US');
}

function day(value) {
  assert(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value),
    'Invalid coverage date');
  return value;
}

export function coverage(m) {
  assert(m.league === 'NBA' && m.provider === 'github-json' && m.isDemo === false, 'Published NBA data required');
  const p = m.seasonPreview;
  assert(p.season === m.playerStatsSeason && /^\d{4}-\d{2}$/.test(p.season)
    && String(Number(p.season.slice(0, 4)) + 1).slice(-2) === p.season.slice(-2), 'Mismatched player season');
  const totals = m.seasonDataSources[p.season];
  assert(totals.seasonType === 'regular' && totals.playerRows === m.playerStatsRecordCount
    && totals.through === p.through && p.totalsThrough === p.through, 'Inconsistent season totals');
  assert(totals.advancedThrough === p.advancedThrough && p.advancedThrough <= p.through
    && p.counts.ratedGames <= p.counts.finals, 'Inconsistent possession coverage');
  const regular = m.matchupSeasons.filter(s => s.season === p.season && s.type === 'regular');
  assert.equal(regular.length, 1, 'Expected one current regular-season tracking snapshot');
  const t = regular[0];
  assert(typeof t.sourceUpdatedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(t.sourceUpdatedAt)
    && Date.parse(t.sourceUpdatedAt) <= Date.now()
    && new Date(t.sourceUpdatedAt).toISOString().replace('.000Z', 'Z') === t.sourceUpdatedAt,
    'Invalid tracking source timestamp');
  assert(Number.isSafeInteger(t.sourceRecordCount) && t.recordCount + t.excludedZeroPossessions === t.sourceRecordCount
    && Number.isSafeInteger(t.excludedZeroPossessions) && t.excludedZeroPossessions >= 0, 'Inconsistent matchup count');
  const stale = m.status === 'stale';
  assert(['live', 'verified-cache', 'unknown'].includes(m.refreshMode) && Array.isArray(m.staleReasons)
    && (stale ? m.staleReasons.length > 0 : m.status === 'live' && m.refreshMode === 'live'
      && m.staleReasons.length === 0), 'Invalid base catalogue status');
  return [
    '| ' + p.season.replace('-', '–') + ' regular season · 常规赛 | Coverage · 样本 | Date · 日期 |',
    '| --- | --- | --- |',
    '| Direct matchups · 直接对位 | ' + count(t.playerCount) + ' players / ' + count(t.recordCount) + ' matchups | Source updated · 来源更新 ' + day(t.sourceUpdatedAt.slice(0, 10)) + ' |',
    '| Box scores · 技术统计 | ' + count(m.playerStatsRecordCount) + ' players / ' + count(p.counts.finals) + ' games | Through · 截至 ' + day(p.through) + ' |',
    '| Verified possessions · 已核验回合 | ' + count(p.counts.ratedGames) + ' games | Through · 截至 ' + day(p.advancedThrough) + ' |',
    '',
    '**Base catalogue · 基础目录**　' + (stale ? 'Stale data · 数据已过期' : 'Live · 已通过实时发布校验') +
      ' (' + m.refreshMode + ') · [Manifest · 数据清单](' + site + 'data/manifest.json)',
  ].join('\n');
}

export function updateOverview(markdown, manifest) {
  assert(markdown.split(start).length === 2 && markdown.split(end).length === 2
    && markdown.indexOf(start) < markdown.indexOf(end), 'Expected one ordered coverage block');
  const before = markdown.slice(0, markdown.indexOf(start));
  const after = markdown.slice(markdown.indexOf(end) + end.length);
  const previous = markdown.slice(markdown.indexOf(start) + start.length, markdown.indexOf(end));
  assert(previous.split('\n').every(line => !line.trim() || line.startsWith('|') || line.startsWith('**Base catalogue')),
    'Unexpected markup inside generated coverage');
  const season = manifest.seasonPreview.season;
  const image = 'courtmatch-home-' + season + '.png';
  assert.equal(before.match(/\]\(([^)]+)\)/)?.[1], site, 'Primary link must open CourtMatch');
  assert(before.includes('**' + season.replace('-', '–') + ' NBA**')
    && before.includes('](' + image + ')](' + site + ')')
    && before.includes('matchups/player/?season=' + season + '&type=regular&')
    && !before.includes('/duel/'), 'Review the season, preview and featured matchup');
  return before + start + '\n\n' + coverage(manifest) + '\n\n' + end + after;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const mode = process.argv[2] ?? '--check';
  assert(process.argv.length <= 3 && ['--check', '--write'].includes(mode), 'Use --check or --write');
  const path = resolve(root, 'README.md');
  assert(lstatSync(path).isFile(), 'Expected a regular README');
  const source = readFileSync(path, 'utf8');
  const manifest = JSON.parse(readFileSync(resolve(root, 'data/manifest.json'), 'utf8'));
  const updated = updateOverview(source, manifest);
  if (updated !== source) {
    assert(mode === '--write', 'Coverage differs from the manifest. Review and run node scripts/project-overview.mjs --write');
    writeFileSync(path, updated);
  }
  console.log('CourtMatch project overview matches the published season and base status.');
}
