# CourtMatch Analytics · NBA 直接对位

**文班亚马进攻、格林防守。两人换边后，得分和命中率会有什么变化？**

[打开对位速览](https://gfthcode.github.io/courtmatch-analytics/duel/) · [English demo](https://gfthcode.github.io/courtmatch-analytics/duel/en/) · [完整比较](https://gfthcode.github.io/courtmatch-analytics/comparison/?a=1641705&b=203110&season=2025-26&type=regular&minPossessions=0) · [指标口径](https://gfthcode.github.io/courtmatch-analytics/methodology/)

[![2025–26 常规赛历史快照。文班亚马和格林进攻面对彼此时每百对位回合得分为 32.8 和 23.2。数据映射仍待核验。](courtmatch-preview.png)](https://gfthcode.github.io/courtmatch-analytics/duel/)

Compare how two NBA players scored against each other on offense. Switch between points per 100 matchup possessions, shooting percentage and total points. Share a link to the exact metric. The bilingual previews work without downloading the full catalogue.

| 2025–26 常规赛历史快照 | 中文 | English |
| --- | --- | --- |
| 文班亚马 / 格林 | [看每百回合得分](https://gfthcode.github.io/courtmatch-analytics/duel/) | [Wembanyama vs Green](https://gfthcode.github.io/courtmatch-analytics/duel/en/) |
| 约基奇 / 戈贝尔 | [看投篮命中率](https://gfthcode.github.io/courtmatch-analytics/duel/jokic-gobert/?metric=fg) | [Jokić vs Gobert](https://gfthcode.github.io/courtmatch-analytics/duel/jokic-gobert/en/?metric=fg) |
| 詹姆斯 / 布鲁克斯 | [看总得分](https://gfthcode.github.io/courtmatch-analytics/duel/james-brooks/?metric=points) | [James vs Brooks](https://gfthcode.github.io/courtmatch-analytics/duel/james-brooks/en/?metric=points) |

**数据质量警告**　当前快照仍有球员 ID 与位置映射缺口。每百对位回合得分按得分 ÷ 对位回合 × 100 计算。请结合样本量解读，单个对位无法说明球员整体防守水平。

If the comparisons are useful, **Star** this repository to find it again. For a companion example, [compare a Wembanyama rookie card listing with two demo sales](https://nucleus-cards.vercel.app/examples/asking-vs-sold) · [球星卡示例备用入口](https://nucleus-cards-gfthcode.netlify.app/examples/asking-vs-sold).

## Run the site locally

Use Node.js 22+ and pnpm from a clean working copy.

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm run build
pnpm preview
```

Open [the local preview](http://127.0.0.1:4173/courtmatch-analytics/duel/). The build also refreshes the repository-root Pages files. Review [the release scope guard](#production-release-scope-guard) before staging anything.

[The generator](scripts/duels.mjs) aggregates both directions at build time from the published catalogue. [The tests](scripts/duels.test.mjs) cover season filters, weighting and invalid samples. For a correction, please include both player IDs, season, offensive direction, metric and a public source in the [issue tracker](https://github.com/gfthcode/courtmatch-analytics/issues).

## Current data state

The public catalogue is served from `data/manifest.json`. The current manifest is
**quality-gated / stale**, not a production Live release: the published files contain
unresolved player-ID and position mapping gaps. The UI therefore surfaces
**STALE DATA / 数据质量警告** and must not claim that the catalogue is a verified
NBA Tracking feed.

A manifest with `status: "demo"` uses the deterministic built-in demo dataset.
A manifest with `status: "stale"` keeps the published JSON available for inspection,
but it is not presented as Live data. Only `status: "live"` may receive the Live
label, and only after the validation gates below pass.

## NBA matchup explorer

[League matchups](https://gfthcode.github.io/courtmatch-analytics/matchups/) and
[head-to-head](https://gfthcode.github.io/courtmatch-analytics/matchups/player/?season=2026-27&type=regular&leftPlayer=1629627&rightPlayer=203932)
open in English for first-time visitors and remember an explicit language choice.
The [classic explorer](https://gfthcode.github.io/courtmatch-analytics/matchups/?view=classic)
and Agent retain their own catalogue and status.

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

To refresh manually, install DuckDB in a Python environment and use Node 22+.
Omit `--apply` for a validation-only dry run. A cache directory with the
original Parquet files, `releases.json`, four annual crosswalk CSVs and
`crosswalk-releases.json` can be passed with `--cache`. Refreshing these files never promotes the base catalogue.

```sh
python3 scripts/import_matchup_seasons.py --apply
node scripts/validate-matchup-seasons.mjs data
node scripts/validate-game-details.mjs data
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

The upstream reference repository contains the NBA API / pbpstats ingestion scripts
used as a schema and pipeline reference. It is not treated as an automatic production
source for this public Pages build; data is promoted only after the local validation
gates pass.

## Verification

```bash
python3 scripts/build_id_maps.py
python3 -m unittest discover -s scripts -p 'test_*.py'
node --test scripts/*.test.mjs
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
2. List every intended staged path explicitly; the check fails on another branch,
   an empty stage, a deletion/rename, whitespace errors, or any staged path not
   listed in the allowlist:

```bash
pnpm release:check -- --allow src/components/ModuleNavigation.tsx src/components/module-navigation.css
```

For a site release, include the exact reviewed root Pages entrypoints and asset
paths produced by `pnpm run build` as well. Unstaged and untracked files are not
part of the release check or a commit; rerun the check after changing the staged
set.
