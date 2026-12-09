---
name: trusted-data-publishing
description: Audit and harden data publication pipelines so unverified, stale, incomplete, or internally inconsistent data cannot be promoted as trustworthy production data. Use when reviewing manifests, ingestion jobs, validation scripts, scheduled syncs, CI publishing, static-data deployments, or user-facing freshness disclosures.
---

# Trusted Data Publishing

Use this skill when a data product must fail closed: if the evidence is incomplete, keep the last validated publication and block promotion.

## Operating rules

- Inspect the existing manifest, validator, ID-map builder, static-site checks, release-scope guard, workflows, tests, and published policy before editing. Preserve working controls and unrelated changes.
- Treat the manifest as the only browser-visible catalogue entry point. Frontends load referenced resources through it; they do not infer trust from filenames, workflow success, or local caches.
- Never turn missing, stale, cached, estimated, or partially mapped data into Live by changing a label. A failed check throws or exits nonzero.
- Keep candidate data isolated until every import and validator succeeds. Promote the manifest last. On any source, mapping, count, or schema failure, leave the last published snapshot untouched.
- Separate validation from publication. Push, pull-request, and schedule events validate only. Live promotion requires a manual workflow dispatch, an explicit boolean approval input, a protected target branch, and a final candidate-state assertion.
- Publish only exact reviewed paths. Never use a wildcard allowlist or stage all workspace files.

## Manifest contract

For a non-demo release, require:
- A supported status and explicit `isDemo` boolean. `isDemo=true` iff `status=demo`.
- `refreshMode`, `lastUpdated`, `dataQualityCheckedAt`, `staleReasons`, and source timestamps plus computed ages for every published source.
- A safe relative JSON filename and a matching `*RecordCount` for every dataset file.
- State consistency: `refreshMode=verified-cache` implies stale; nonempty stale reasons imply stale; empty stale reasons imply live. Do not persist a `recently-updated` state unless its semantics are explicitly reconciled with these implications.
- Demo data must pass demo/status consistency checks and then short-circuit before production source or payload checks.

## Required fail-closed checks

Review all eight controls:

1. **Manifest state:** required fields, allowed values, timestamps, dataset references, matching counts, demo consistency, and deterministic state transitions.
2. **Structure and business rules:** schema, types, enums, numeric bounds, make/attempt relationships, percentages, and mathematically plausible efficiency.
3. **Referential integrity:** every foreign key resolves to a validated entity and each official stable ID is covered by the ID crosswalk.
4. **Uniqueness:** no duplicate entity or record key, including composite keys; no entity matched against itself.
5. **Path safety:** filenames must be simple relative basenames; reject slashes, backslashes, dot segments, leading dashes, traversal, and resolved paths outside the expected directory.
6. **Freshness:** every source has a timezone-aware update timestamp; compute age from the quality-check time; stale thresholds add explicit reasons and force stale state. A scheduled check must not upgrade Live.
7. **CI and release:** validate-only on push, pull request, and schedule; explicit manual Live input for any publishing job; no partial commits; diagnostics and a summary on both success and failure.
8. **Honest serving:** validate root metadata disclosure, every direct-entry route, exact canonical URLs, deep-link recovery, 404 fallback, `.nojekyll`, sitemap, and robots policy.

Do not weaken a gate just to make CI green. If a provider cannot meet a requirement, preserve the current data as stale or block release and explain the evidence gap.

## Implementation sequence

1. Record current behavior and identify which controls already exist.
2. Add the smallest code changes to the existing data pipeline; avoid unrelated UI or architecture rewrites.
3. Add positive and negative tests for every new state invariant and release gate.
4. Run unit tests, data validation, mapping validation, Pages validation, and the candidate Live gate.
5. Inspect the final diff and stage only exact reviewed files. Confirm the branch and staged set before release.
6. If publishing is explicitly in scope, wait for CI and verify the deployed manifest and routes, not just a successful commit or workflow response.

## Completion report

For each of the eight controls, report **current state / gap / change** and label the result as already present, newly completed, or intentionally not done with a reason. List changed files, test commands and results, current manifest state, candidate publication outcome, and any remaining upstream evidence gaps. Never claim Live unless the deployed manifest and all release gates support it.
