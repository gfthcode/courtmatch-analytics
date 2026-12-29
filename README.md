# CourtMatch Analytics · NBA 直接对位分析

**[Open CourtMatch · 打开正式站](https://gfthcode.github.io/courtmatch-analytics/)**　[Matchups · 联盟对位](https://gfthcode.github.io/courtmatch-analytics/matchups/)　[Rankings · 排行榜](https://gfthcode.github.io/courtmatch-analytics/rankings/)　[Schedule · 赛程比分](https://gfthcode.github.io/courtmatch-analytics/schedule/)

How did each player score when the other guarded him? Compare possessions, shooting and points per 100 in both directions. CourtMatch opens in English and remembers your language choice.

**2026–27 NBA**　选两名球员，交换攻防方向，比较对位回合、投篮命中率和每百回合得分。点击「中」切换中文。

[![CourtMatch 2026–27 · Zion Williamson vs Aaron Gordon · 点击打开正式站](courtmatch-home-2026-27.png)](https://gfthcode.github.io/courtmatch-analytics/)

## Explore the season · 赛季看点

| Question · 想看什么 | Open on CourtMatch · 直达 |
| --- | --- |
| How did they score against each other? · 交换攻防，查看出手和得分 | [Zion Williamson vs Aaron Gordon](https://gfthcode.github.io/courtmatch-analytics/matchups/player/?season=2026-27&type=regular&leftPlayer=1629627&rightPlayer=203932) |
| Where did the shots fall? · 切换节次，查看出手位置和球员技术统计 | [Denver at Golden State · 掘金客场对勇士](https://gfthcode.github.io/courtmatch-analytics/game/?id=14) |
| Who stood out on Christmas Day? · 查看美东时间圣诞大战的球员表现 | [Daily leaders · 每日最佳](https://gfthcode.github.io/courtmatch-analytics/daily/?date=2026-12-25) |
| How do the numbers change per 100 possessions? · 对比场均与每百回合数据 | [Stephen Curry](https://gfthcode.github.io/courtmatch-analytics/players/?q=Stephen+Curry&category=per100) · [All players · 球员总览](https://gfthcode.github.io/courtmatch-analytics/players/) |
| Which units played together? · 结合战绩查看五人阵容与双人组合 | [Standings · 战绩](https://gfthcode.github.io/courtmatch-analytics/standings/) · [Lineups · 阵容](https://gfthcode.github.io/courtmatch-analytics/lineups/) · [Duos · 双人组](https://gfthcode.github.io/courtmatch-analytics/duo/) |
| Who is available? · 查看伤病、交易和合同 | [Injuries · 伤病](https://gfthcode.github.io/courtmatch-analytics/injury/) · [Transactions · 交易](https://gfthcode.github.io/courtmatch-analytics/transactions/) · [Salaries · 薪金](https://gfthcode.github.io/courtmatch-analytics/salary/) |

Try **NBA Agent** on the [homepage](https://gfthcode.github.io/courtmatch-analytics/) with `Stephen Curry last 5 games`. 在首页打开 **NBA Agent**，可查询球员近五场表现。[News · 新闻](https://gfthcode.github.io/courtmatch-analytics/news/)　[Methodology · 指标口径](https://gfthcode.github.io/courtmatch-analytics/methodology/)　[Sources · 来源](https://gfthcode.github.io/courtmatch-analytics/sources/)

## Data coverage · 数据覆盖

<!-- courtmatch:coverage:start -->

| 2026–27 regular season · 常规赛 | Coverage · 样本 | Date · 日期 |
| --- | --- | --- |
| Direct matchups · 直接对位 | 499 players / 61,501 matchups | Source updated · 来源更新 2026-12-18 |
| Box scores · 技术统计 | 505 players / 457 games | Through · 截至 2026-12-25 |
| Verified possessions · 已核验回合 | 438 games | Through · 截至 2026-12-23 |

**Base catalogue · 基础目录**　Stale data · 数据已过期 (verified-cache) · [Manifest · 数据清单](https://gfthcode.github.io/courtmatch-analytics/data/manifest.json)

<!-- courtmatch:coverage:end -->

Tracking includes players with a recorded matchup. Box scores include everyone who played. The schedule shows Beijing time. Game dates here follow US Eastern time.

对位统计只覆盖有追踪记录的球员，技术统计覆盖实际出场球员。两者人数可能不同。赛程页显示北京时间，比赛统计按美东比赛日汇总。

<details>
<summary>2025–26 archive · 历史对位速览</summary>

These lightweight pages use the 2025–26 regular season. 每百对位回合得分按得分 ÷ 对位回合 × 100 计算。请结合样本量解读，单组对位不能代表球员整体防守水平。

| 2025–26 常规赛历史快照 | 中文 | English |
| --- | --- | --- |
| 文班亚马 / 格林 | [看每百回合得分](https://gfthcode.github.io/courtmatch-analytics/duel/) | [Wembanyama vs Green](https://gfthcode.github.io/courtmatch-analytics/duel/en/) |
| 约基奇 / 戈贝尔 | [看投篮命中率](https://gfthcode.github.io/courtmatch-analytics/duel/jokic-gobert/?metric=fg) | [Jokić vs Gobert](https://gfthcode.github.io/courtmatch-analytics/duel/jokic-gobert/en/?metric=fg) |
| 詹姆斯 / 布鲁克斯 | [看总得分](https://gfthcode.github.io/courtmatch-analytics/duel/james-brooks/?metric=points) | [James vs Brooks](https://gfthcode.github.io/courtmatch-analytics/duel/james-brooks/en/?metric=points) |

[Compare Wembanyama and Green in 2025–26 · 查看历史完整比较](https://gfthcode.github.io/courtmatch-analytics/comparison/?a=1641705&b=203110&season=2025-26&type=regular&minPossessions=0)

[Wembanyama card demo · 球星卡示例](https://nucleus-cards.vercel.app/examples/asking-vs-sold) · [Mirror · 备用入口](https://nucleus-cards-gfthcode.netlify.app/examples/asking-vs-sold)

</details>

If you find CourtMatch useful, **Star** the repository to find it again. 欢迎点星收藏。

## Run the site locally

Use Node.js 22+ and pnpm from a clean working copy.

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm run build:preview
pnpm preview
```

Open [the local preview](http://127.0.0.1:4173/courtmatch-analytics/). For release, `pnpm run build` also refreshes the repository-root Pages files. Review [the release scope guard](#production-release-scope-guard) before staging anything.

[The generator](scripts/duels.mjs) aggregates both directions at build time from the published catalogue. [The tests](scripts/duels.test.mjs) cover season filters, weighting and invalid samples. For a correction, please include both player IDs, season, offensive direction, metric and a public source in the [issue tracker](https://github.com/gfthcode/courtmatch-analytics/issues).

## Current data state

The [published manifest](https://gfthcode.github.io/courtmatch-analytics/data/manifest.json) describes independent data sources. The classic catalogue carries its own freshness status. The season tables use their own coverage dates. News has a separate update time.

The interface labels expired or incomplete base data **STALE DATA / 数据已过期**. Demo mode uses the built-in dataset. Only a validated `live` catalogue can receive the Live label.

## NBA matchup explorer

[League matchups](https://gfthcode.github.io/courtmatch-analytics/matchups/) and
[head-to-head](https://gfthcode.github.io/courtmatch-analytics/matchups/player/?season=2026-27&type=regular&leftPlayer=1629627&rightPlayer=203932)
open in English for first-time visitors and remember an explicit language choice.
The [classic explorer](https://gfthcode.github.io/courtmatch-analytics/matchups/?view=classic) uses the base catalogue. NBA Agent can query current games and specific archived seasons.

- Seven independent snapshots cover the 2023–24 through 2026–27 regular seasons
  and the first three postseasons. The three-season view pools 2023–24 through
  2025–26, recomputing rates from totals. The [reference explorer](https://www.surennba.com/matchup)
  informed the filters and scoring formula. Source revisions can differ.
- The importer reads NBA Stats [season totals](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_matchups)
  and [game rosters](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_game_matchups)
  from SportsDataverse. Only positive tracked exposure enters chart and ranking
  calculations. Zero-possession rows are searchable and exportable separately,
  including any scoring events reported by the source.
  Each file's source digests, date, zero-possession count, player count, matchup count
  and decompressed SHA-256 are recorded in `data/manifest.json`.
- Verified NBA IDs are linked to [SportsDataverse player IDs](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_crosswalk)
  only for rendering portraits. Missing photos fall back to NBA headshots
  and then initials. The chart export draws only CORS-enabled images.
- Matchup PPP uses points divided by FGA + 0.44 × FTA + turnovers. Points per
  100 uses tracked possessions, which can be fractional. A missing rate is
  shown as a dash. A player traded midseason retains a full sample when
  filtering by any team they represented. For players who faced the same
  defender while representing different teams, the team splits table and
  CSV show each offensive stint. The importer requires one unique set of
  games matching all 15 additive season fields. It rejects ambiguous totals.
  The expanded count replaces each split pair with its team rows and includes
  zero-possession records. Season rankings count the original pair once.
- The [2026–27 schedule](https://gfthcode.github.io/courtmatch-analytics/schedule/)
  uses the [NBA schedule PDF](https://ak-static.cms.nba.com/wp-content/uploads/sites/46/2026/08/2026-27-NBA-Regular-Season-Schedule-By-Date.pdf)
  with 30 regular-season additions and two December date changes verified
  against [ESPN](https://www.espn.com/nba/schedule/_/date/20261204) and PBPStats.
  Updated games carry ESPN event IDs. [NBA player game logs](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_stats_player_game_logs)
  and [PBPStats](https://www.pbpstats.com/) supply completed box scores.
  When available, the player table links to the [NBA official scorer report](https://statsdmz.nba.com/pdfs/20261219/20261219_LALDEN_book.pdf).
  Games imported from these reports store the PDF's SHA-256 and use the scorer's
  shooting splits, clock and plus/minus. Validation reconciles each side's
  plus/minus with five times the margin and checks regulation and overtime minutes.
  The knockout final does not count toward the 82-game regular season.

For manual refreshes, install DuckDB in a Python environment and use Node 22+.
Omit `--apply` for a validation-only dry run. A cache directory with the
original Parquet files, `releases.json`, four annual crosswalk CSVs and
`crosswalk-releases.json` can be passed with `--cache`. Refreshing these files never promotes the base catalogue.

```sh
python3 scripts/import_matchup_seasons.py --apply
node scripts/validate-matchup-seasons.mjs data
node scripts/validate-game-details.mjs data
node scripts/validate-season-preview.mjs data
pnpm exec vitest run src/lib/tracking.test.ts
node --test scripts/validate-matchup-seasons.test.mjs scripts/validate-game-details.test.mjs
```

## Data release policy

- `data/manifest.json` is the only browser-visible catalogue entry point.
- A Live release requires numeric official NBA IDs, complete player/team/matchup joins,
  exact counts for every referenced file, complete position mapping, and source
  timestamps no older than 30 days (active game logs use a stricter 7-day limit).
- `node scripts/validate-data.mjs data` checks structure, references, business rules,
  counts, uniqueness, freshness metadata, and manifest state before publication.
- Push, pull-request, and scheduled Actions only validate. Live promotion requires
  dispatching `Sync validated NBA data` on `main` with **publish_live=true**.
- Failed source fetches or incomplete ID mappings preserve the existing public
  catalogue and cannot silently turn stale or demo data into Live data.

## Reusable trusted publishing skill

The [Trusted Data Publishing skill](skills/trusted-data-publishing/SKILL.md) packages
this fail-closed workflow for this repository and other static data products.

## Reference ingestion project

The [SuRen NBA data repository](https://github.com/suren504/surennba_stats) provides a reference for NBA API and PBPStats ingestion. CourtMatch publishes its own validated snapshots.

## Verification

After validating a season update, regenerate the coverage table with `node scripts/project-overview.mjs --write` and review the README diff alongside the data. The manual Live workflow does this only after all data checks pass and the README is clean. The regression tests check the website links and preview.

```bash
python3 scripts/build_id_maps.py
python3 -m unittest discover -s scripts -p 'test_*.py'
node --test scripts/*.test.mjs
node scripts/project-overview.mjs --check
node scripts/validate-data.mjs data
python3 scripts/validate_pages.py
```

The same checks run on pull requests, relevant pushes, and the daily scheduled
validation workflow.

## Production release scope guard

GitHub Pages serves this repository's root, so only reviewed files should be
staged for a production release. Build outputs and other local changes can remain
in the worktree, but they must not be swept into a release with `git add .`.

1. Prepare the release on `main` and stage only reviewed source and generated
   Pages files.
2. List every intended staged path explicitly. The check fails on another branch,
   an empty stage, a deletion/rename, whitespace errors, or any staged path not
   listed in the allowlist.

```bash
pnpm release:check -- --allow src/components/ModuleNavigation.tsx src/components/module-navigation.css
```

For a site release, include the exact reviewed root Pages entrypoints and asset
paths produced by `pnpm run build` as well. Unstaged and untracked files are not
part of the release check or a commit. Rerun the check after changing the staged set.
