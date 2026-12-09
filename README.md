# CourtMatch Analytics

NBA-only direct-matchup exploration published as a GitHub Pages static site.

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
