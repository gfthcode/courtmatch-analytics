import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { writeDuels } from './duels.mjs';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
const base = '/courtmatch-analytics/';
const origin = 'https://gfthcode.github.io';
const publicUrl = `${origin}${base}`;
const shell = await readFile(resolve(dist, 'index.html'), 'utf8');

const routes = [
  ["game", "Game center | CourtMatch", "Scores and game flow."],
  ["standings", "Standings | CourtMatch", "Conference and season trends."],
  ["lineups", "Lineups | CourtMatch", "Filter five-man units."],
  ["duo", "Duos | CourtMatch", "Shared minutes and net rating."],
  ["teammates", "Teammate impact | CourtMatch", "Two-way teammate splits."],
  ["player/scatter", "Player scatter | CourtMatch", "Compare two statistics."],
  ["player/filter", "Stat intersections | CourtMatch", "Find overlapping player groups."],
  ["player/multi", "Compare players | CourtMatch", "Compare up to four players."],
  ["injury", "Injury report | CourtMatch", "Availability and estimated return."],
  ["transactions", "Transactions | CourtMatch", "Signings, trades and waivers."],
  ["", "NBA Matchup Analytics | CourtMatch", "Explore NBA player matchups, compare both scoring directions and check sample sizes by season."],
  ["matchups", "League Matchups | CourtMatch", "Compare NBA players on offense and defense. Filter by season, roster and possessions, then explore shooting splits and matchup PPP."],
  ["players", "NBA Player Directory | CourtMatch", "Browse players, teams, positions and season statistics."],
  ["player", "Player Overview | CourtMatch", "Find NBA players and compare their statistics across seasons."],
  ["player/compare", "Compare Players | CourtMatch", "Compare scoring, shot attempts and efficiency for two NBA players."],
  ["teams", "NBA Teams | CourtMatch", "Explore all 30 NBA teams and their published season data."],
  ["team", "Team Overview | CourtMatch", "Explore the league by team and season."],
  ["team/pk", "Team Offense and Defense | CourtMatch", "Compare team pace, offensive efficiency and defensive efficiency."],
  ["team/compare", "Compare Teams | CourtMatch", "Compare season statistics for two NBA teams."],
  ["comparison", "Player Comparison | CourtMatch", "Compare two NBA players and share a summary of their matchups."],
  ["matchup", "League Matchups | CourtMatch", "Filter individual NBA matchups by season, roster and possession count."],
  ["matchup/player", "Head-to-Head | CourtMatch", "Compare two NBA players on both sides of the ball across four seasons."],
  ["matchups/player", "Head-to-Head | CourtMatch", "Compare direct scoring, possessions, shooting and turnovers in both directions."],
  ["rankings", "NBA Matchup Rankings | CourtMatch", "Rank players by matchup efficiency, defense and sample size."],
  ["playtypes", "NBA Play Types | CourtMatch", "Explore frequency, points per possession and percentiles by play type."],
  ["news", "NBA News | CourtMatch", "Find NBA stories, team updates and links to original reporting."],
  ["salaries", "Salary Vault | CourtMatch", "Review NBA salary data and source coverage."],
  ["salary", "Salary Overview | CourtMatch", "Explore available NBA salary data and its sources."],
  ["salary/player", "Player Salaries | CourtMatch", "Review salary data by player."],
  ["salary/compare", "Compare Player Salaries | CourtMatch", "Compare available player salary information."],
  ["salary/team-compare", "Compare Team Salaries | CourtMatch", "Compare the available salary data for two teams."],
  ["future", "Outlook | CourtMatch", "Review current coverage and the CourtMatch roadmap."],
  ["predict", "Player Outlook | CourtMatch", "Review player trends and coverage."],
  ["predict/compare", "Compare Player Outlooks | CourtMatch", "Review player outlooks and the data behind them."],
  ["predict/team-compare", "Team Outlooks | CourtMatch", "Review available team outlooks and coverage."],
  ["impact", "Offensive and Defensive Impact | CourtMatch", "Compare individual matchup results with the league baseline."],
  ["onoff", "Player Impact | CourtMatch", "Compare individual offensive and defensive matchup results."],
  ["daily", "Daily Leaders | CourtMatch", "Review recent NBA player performances."],
  ["schedule", "2026–27 NBA Schedule | CourtMatch", "Find home and away teams, tipoff times in Beijing and scores for completed games when available."],
  ["countries", "Player Countries | CourtMatch", "Check national origin data and coverage for NBA players."],
  ["country", "Player Countries | CourtMatch", "Explore country data and player coverage."],
  ["changelog", "Release Notes | CourtMatch", "Review data releases, coverage and product updates."],
  ["methodology", "Methodology | CourtMatch", "Understand matchup PPP, points per 100 possessions, weighted averages and sample size."],
  ["sources", "Sources and Coverage | CourtMatch", "Review data providers, update dates and limitations."],
  ["settings", "Settings | CourtMatch", "Manage CourtMatch appearance and data preferences."],
];

function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

// GitHub Pages returns a site's custom 404 for unknown deep links. Move through
// its real index document, then restore the complete URL before React mounts.
const restoreScript = `<script>(function(){var u=new URL(location.href),r=u.searchParams.get('__route');if(r&&r.startsWith(${JSON.stringify(base)})&&!r.startsWith('//')){history.replaceState(null,'',r)}})();</script>`;
for (const [path, title, description] of routes) {
  const url = `${publicUrl}${path ? `${path}/` : ''}`;
  let html = shell
    .replace(/<title>.*?<\/title>/, `<title>${escape(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${escape(description)}">`)
    .replace(/<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${escape(title)}">`)
    .replace(/<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${escape(description)}">`)
    .replace(/<meta name="twitter:title" content="[^"]*"\s*\/?>/, `<meta name="twitter:title" content="${escape(title)}">`)
    .replace(/<meta name="twitter:description" content="[^"]*"\s*\/?>/, `<meta name="twitter:description" content="${escape(description)}">`)
    .replace('</head>', `<link rel="canonical" href="${url}"><meta property="og:url" content="${url}">${restoreScript}</head>`);
  html = html.replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${publicUrl}courtmatch-preview.png$2`);
  const folder = resolve(dist, path);
  await mkdir(folder, { recursive: true });
  await writeFile(resolve(folder, 'index.html'), html);
}

const duelRoutes = await writeDuels({ root, dist, base, publicUrl, restoreScript });
const notFound = `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Opening analysis | CourtMatch</title><script>var b=${JSON.stringify(base)};if(location.pathname.startsWith(b)){location.replace(b+'?__route='+encodeURIComponent(location.pathname+location.search+location.hash))}</script></head><body><p>Opening CourtMatch…</p><noscript>Enable JavaScript to use the analysis tools.</noscript><a href="${base}">Return to CourtMatch</a></body></html>`;
await writeFile(resolve(dist, '404.html'), notFound);
await writeFile(resolve(dist, '.nojekyll'), '');
await writeFile(resolve(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...routes, ...duelRoutes].map(([path]) => `  <url><loc>${publicUrl}${path ? `${path}/` : ''}</loc></url>`).join('\n')}\n</urlset>\n`);
await writeFile(resolve(dist, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${publicUrl}sitemap.xml\n`);
console.log(`Generated ${routes.length + duelRoutes.length} direct-entry pages, 404 recovery and sitemap.`);
