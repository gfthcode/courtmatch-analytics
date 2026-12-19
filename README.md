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
