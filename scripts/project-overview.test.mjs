import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { coverage, updateOverview } from './project-overview.mjs';

const site = 'https://gfthcode.github.io/courtmatch-analytics/';
const read = name => readFileSync(resolve(import.meta.dirname, '..', name));
const page = read('README.md').toString();
const manifest = JSON.parse(read('data/manifest.json'));
const season = manifest.seasonPreview.season;
const image = 'courtmatch-home-' + season + '.png';
const tracking = m => m.matchupSeasons.find(s => s.season === season && s.type === 'regular');
const links = [...page.matchAll(/\]\((https:\/\/gfthcode\.github\.io\/[^)]+)\)/g)].map(m => m[1]);

test('the published README agrees with the season manifest and regenerates only the marked block', () => {
  assert.equal(updateOverview(page, manifest), page);
  const old = page.replace(coverage(manifest), '| Old table |');
  assert.notEqual(old, page);
  assert.equal(updateOverview(old, manifest), page);
  const next = structuredClone(manifest);
  next.seasonPreview.counts.finals++;
  const updated = updateOverview(page, next);
  assert.notEqual(updated, page);
  assert.equal(updateOverview(updated, manifest), page);
  assert.ok(coverage(manifest).includes(tracking(manifest).sourceUpdatedAt.slice(0, 10)));
  assert.ok(coverage(manifest).includes(manifest.seasonPreview.advancedThrough));
  assert.ok(coverage(manifest).includes(manifest.seasonPreview.through));
});

test('refuse missing markers, unexpected text, historical homepage overrides and stale previews', () => {
  const start = '<!-- courtmatch:coverage:start -->';
  const end = '<!-- courtmatch:coverage:end -->';
  for (const invalid of [
    page.replace(start, ''), page + end, start + page, page.replace(end, ''),
    page.replace(start, 'TEMP').replace(end, start).replace('TEMP', end),
    page.replace(start, start + '\n## A hand-written heading'),
    page.replace(site, site + 'duel/'), page.replace(image, 'courtmatch-preview.png'),
    page.replace('](' + image + ')](' + site, '](' + image + ')](' + site + 'duel/'),
    page.replace('matchups/player/?season=' + season, 'matchups/player/?season=2025-26'),
  ]) assert.throws(() => updateOverview(invalid, manifest));
});

test('reject ambiguous tracking, mismatched counts and dates, and unverified live labels', () => {
  for (const corrupt of [
    m => { m.isDemo = true; },
    m => { m.playerStatsSeason = '2024-25'; },
    m => { m.playerStatsRecordCount++; },
    m => { m.seasonPreview.counts.ratedGames = m.seasonPreview.counts.finals + 1; },
    m => { m.seasonPreview.totalsThrough = '2026-02-29'; },
    m => { m.matchupSeasons = []; },
    m => { m.matchupSeasons.push(tracking(m)); },
    m => { tracking(m).recordCount++; },
    m => { tracking(m).playerCount = 0; },
    m => { tracking(m).sourceUpdatedAt = '2026-02-31T12:00:00Z'; },
    m => { m.status = 'live'; m.refreshMode = 'verified-cache'; m.staleReasons = []; },
    m => { m.status = 'stale'; m.staleReasons = []; },
  ]) {
    const candidate = structuredClone(manifest);
    corrupt(candidate);
    assert.throws(() => coverage(candidate));
  }
});

test('all GitHub links to CourtMatch resolve to published paths and the featured pair exists both ways', () => {
  assert.equal(links[0], site);
  const routes = new Set([...read('sitemap.xml').toString().matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]));
  for (const href of links) {
    assert.ok(href.startsWith(site), href);
    const url = href.split('?')[0];
    if (url !== site + 'data/manifest.json') assert.ok(routes.has(url), href);
  }
  for (const path of ['matchups/', 'rankings/', 'schedule/', 'game/', 'players/', 'daily/']) {
    assert.ok(links.some(link => link.startsWith(site + path)), path);
  }
  const pair = new URL(links.find(href => href.startsWith(site + 'matchups/player/'))).searchParams;
  assert.equal(pair.get('season'), season);
  assert.equal(pair.get('type'), 'regular');
  const left = Number(pair.get('leftPlayer'));
  const right = Number(pair.get('rightPlayer'));
  assert.notEqual(left, right);
  const file = tracking(manifest).file;
  assert.match(file, /^tracking-\d{4}-regular\.json\.gz$/);
  const data = JSON.parse(gunzipSync(read('data/' + file)));
  for (const [off, def] of [[left, right], [right, left]]) {
    assert.ok(data.rows.some(([a,b,,poss]) => a === off && b === def && poss > 0));
    assert.ok(page.includes(data.players.find(([id]) => id === off)[1]));
  }
  const gameId = new URL(links.find(href => href.startsWith(site + 'game/'))).searchParams.get('id');
  const games = JSON.parse(read('data/game-details-' + season + '.json')).games;
  assert.equal(games[gameId].status, 'final');
  const date = new URL(links.find(href => href.startsWith(site + 'daily/'))).searchParams.get('date');
  const fixtures = JSON.parse(read('data/nba-schedule-' + season + '.json')).games;
  assert.ok(fixtures.some(g => String(g.id) === gameId && g.dateET === date && g.away === 'DEN' && g.home === 'GSW'));
});

test('app pages share the current preview and every archive preserves its own image and links back', () => {
  const png = read(image);
  assert.ok(read('public/' + image).equals(png));
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  for (const [, href] of read('sitemap.xml').toString().matchAll(/<loc>([^<]+)<\/loc>/g)) {
    assert.ok(href.startsWith(site));
    const path = href.slice(site.length);
    assert.match(path, /^(?:[a-z-]+\/)*$/);
    const html = read(path + 'index.html').toString();
    const preview = html.match(/property="og:image" content="([^"]+)"/)?.[1];
    if (path.startsWith('duel/')) {
      assert.ok(links.some(link => link.split('?')[0] === href), path);
      assert.ok(html.includes('<aside class="archive-note">'));
      assert.match(html, /<a href="\/courtmatch-analytics\/">(?:查看当前赛季|Open current season)/);
      assert.ok(preview.startsWith(site) && preview.endsWith('-preview.png'));
    } else {
      assert.equal(preview, site + image, path);
      assert.ok(html.includes('property="og:image:width" content="' + png.readUInt32BE(16) + '"'));
      assert.ok(html.includes('property="og:image:height" content="' + png.readUInt32BE(20) + '"'));
    }
  }
});
