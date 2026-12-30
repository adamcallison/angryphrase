# Deploy single-queue design — no rewinds ever

Working material (per the doc-set rule: not part of the live set; never cite this from code, comments, test names, or the live docs). When the round lands, `architecture.md` §12's CI/CD paragraph is the amended, authoritative home; this document is the design record until then.

Human decisions on record, 2026-12-30: the goal is **no rewinds ever** — "forget optimization". Queue-delayed gate feedback accepted without the gate split ("that's fine"). Serialized builds accepted. All optimization routes (overlay-from-deployed-artifact, SHA-keyed build cache) rejected as correctness-neutral savings on a cost that doesn't matter at this repo's scale.

## 1. The problem

Every deploy run's Pages artifact is a full-site snapshot: root from `main`, plus every `channel/*` branch built into `dist/<segment>/`. The snapshot is *taken* in the `build` job at push time (jobs across refs run in parallel) but *published* by the `deploy` job under the shared `pages-deploy` queue (Pages allows one deployment in flight per environment). Two clocks: snapshot order is build order; publish order is queue order. A run that built early and deployed late republishes an older snapshot — every channel subfolder, including channels nobody pushed, rewinds until the next deploy repaints it. The `architecture.md` §12 sentence "an older artifact can briefly be the live snapshot after a newer one" records the accepted consequence; this round deletes that acceptance by removing the race.

Root content rewinds only in the interleave where a `main` push lands while a channel run is queued behind it (the channel run's checkout of `main` predates the push). Same fix covers it.

## 2. The design

Collapse build and deploy into **one job** that runs entirely inside the queue. A job cannot enter the `pages-deploy` slot until the previous holder has finished deploying; therefore every run takes its snapshot of all branch state (the `main` checkout, the `git ls-remote` enumeration, each channel's `git fetch` in the loop) strictly *after* the currently-live site was published. Each artifact is at least as fresh as whatever it replaces. Publish order = snapshot order by construction — monotonicity is a property of the mechanism, not of a selection rule someone has to implement correctly (that distinction is why the alternative in §5.1 was not chosen).

### Job structure (`.github/workflows/deploy.yml`)

One `deploy` job replaces today's `build` + `deploy` pair:

- Steps, in order (all inherited from today's build job, unchanged in content): `actions/checkout@v4` with `ref: main` → `setup-node` from `.nvmrc` → `npm ci` → Playwright chromium install (`if: main` only) → `npm run ci` (`if: main` only — the gate) → fast-path `npm run build` (`if: not main`) → the existing channel loop (`ls-remote`, per-channel worktree, `npm ci`, `APP_BUILD_CHANNEL` build, copy into `dist/<segment>/`, skip-with-warning on failure) → `upload-pages-artifact` → **`actions/deploy-pages`** (newly in this job; it and the upload action work in a single job — the workflow already grants `pages: write` + `id-token: write`).
- The job carries: `concurrency: { group: pages-deploy, cancel-in-progress: false }` and `environment: github-pages` (both move from today's deploy job; the `url:` output line goes with them).
- The separate `deploy` job is deleted, and with it the `needs:` edge.
- **Unchanged, load-bearing:** the workflow-level `concurrency: { group: pages-${{ github.ref }}, cancel-in-progress: true }` — same-ref re-pushes still kill their own stale runs, so the empty-commit retrigger pattern survives; the branch policy (`main` + `channel/*`) and the `on.push` trigger; the environment's deployment-branch protection setting (a repo setting, untouched).

### Load-bearing invariant for reviewers

All branch-state reads happen inside the queued job. If any future "simplification" moves a checkout, an `ls-remote`, or a fetch ahead of the `pages-deploy` group, the race returns. The YAML comment block and the §12 amendment are the paper guard; there is no test pinning the workflow's shape, so review is the only enforcement.

## 3. Behaviour preserved, gained, lost

**Preserved.** Gate-before-root-deploy (a `main` run that fails `npm run ci` never reaches the deploy step; root never ships ungated). Per-ref cancellation and the retrigger pattern. Channel builds ungated. Environment protection — with a small gain: today an unallowed branch's run wastes a full build before the deploy job is rejected; merged, the single job is rejected before any step runs. Burst coalescing: GitHub keeps at most one pending run per concurrency group, so a burst of pushes leaves the newest pending run, which rebuilds every channel from *current* branch state — superseded pushes' content ships via the survivor, nothing is lost.

**Gained.** No rewinds, including the root interleave. One failed-gate run can no longer strand a queued update behind it (a failing gate releases the slot without deploying; today the failure strands any queued deploy's update until some later deploy — the stranded-update case today's `cancel-in-progress: false` comment already worries about).

**Lost (accepted).** Gate feedback on `main` is queue-delayed: the red/green check arrives at *queue-wait + gate duration* instead of gate duration — a broken `main` push can sit behind a channel deploy for minutes before telling you it was broken all along (human decision 2026-12-30: fine). Builds serialize across refs; time-to-live under churn grows by each ahead-run's full duration. "Re-run failed jobs" redoes the whole build, not just the deploy. Failure attribution lives in one long job's step list rather than two job stages.

**Revisitable, deliberately not taken now:** the gate split — gate as a parallel un-queued job, deploy job `needs: gate`. Restores immediate gate feedback at the cost of one extra job declaration; monotonicity is unaffected (snapshot-taking still happens inside the slot). Take it if main-gate latency ever grates.

## 4. Edge cases

- **Same-ref re-push mid-run:** the workflow-level group cancels the in-flight job wherever it is, including mid-deploy. Pre-existing behaviour, unchanged. The newer run of the same ref redeploys the same content, so no update is lost; a mid-deploy cancellation can leave the site on the previous snapshot until the re-push lands — same as today.
- **Channel build fails:** warning + skip, deploy proceeds with the remaining channels — unchanged.
- **`npm ci` / gate / Pages outage:** job fails, slot released, site unchanged; the next run republishes. No rewind path exists — a run either publishes a fresher-than-live snapshot or nothing.
- **Queue depth:** under a burst, intermediate runs are superseded (never run); the survivor's snapshot includes every push in the burst. There is no unbounded queue to drain.

## 5. Alternatives rejected

1. **Deploy-time newest-artifact selection** — deploy job queries the API for the newest *completed successful* run across refs and deploys that artifact (selection keyed by `run_number`/creation order, never completion order). Correct and keeps parallel builds, but the guarantee is a policy: it lives in a selection query that must be specified exactly right (completion-time selection reintroduces the rewind silently), it needs `actions: read` added, and a stale run spends a deployment slot re-publishing bytes that are already live. Chosen mechanism-over-policy: the merged queue cannot be specified wrong.
2. **Overlay-from-deployed-artifact** — fetch the last deployment's Pages artifact, overwrite only the changed segment, deploy the merge. Destroys self-healing (a rewind baked into a base persists for untouched segments), needs an explicit retired-channel cleanup (today branch deletion retires a channel for free via `ls-remote`), and compounds statefully. Only defensible as a hybrid with `main`-periodic full regeneration — machinery for minutes this repo doesn't spend.
3. **SHA-keyed build cache** — build only changed channels, restore the rest from Actions cache. Correctness-neutral by construction (miss → build), so it cannot address "no rewinds" at all; and the cache is best-effort (7-day-unused eviction, repo-wide LRU, branch-scoped write visibility) so even the savings are unreliable. Rejected as optimization of a non-cost.
4. **Leave as-is** — the rewind is documented and self-healing; rejected by the human's stated goal.

## 6. Migration checklist (one change-set)

1. Restructure `deploy.yml` per §2: single job, steps moved, `concurrency` + `environment` moved onto it, second job deleted. Keep the `set -o pipefail` channel loop and the segment guard verbatim.
2. Rewrite the YAML comment blocks: the concurrency note (queue wraps build *and* deploy; why `cancel-in-progress` stays false on the group) and the load-bearing invariant from §2.
3. Amend `architecture.md` §12's CI/CD paragraph in the same commit: the two-layer concurrency description becomes workflow-level per-ref cancel + single queued build-gate-deploy job; delete "The accepted consequence of queueing…" sentence and the ordering-race acceptance; record the human decisions from this doc's header and the accepted losses (gate feedback queue-delayed, serialized builds); keep the environment-protection paragraph (its "observed twice" history stays, add the no-wasted-build gain).
4. No code, src/, test/, or token changes — workflow and doc only. `npm run ci` is unaffected (it gates the app, not the workflow).

## 7. Verification

- **Mechanical:** YAML parses (a workflow-syntax check is the only automatable gate; there is no workflow test harness and none should be invented for one file).
- **Structural review:** against §2's job-structure list and the load-bearing invariant — the review is the enforcement.
- **Live, once Actions is healthy again** (the 2026-12-30 runner-assignment incident): push a trivial commit to `channel/dev`, confirm one job runs, `/<segment>/` updates. Then the rewind probe: record the versionstamps of `/dev/` and `/newpuzzles/`, push to `channel/newpuzzles`, wait out the deploy, and confirm `/dev/`'s stamp did not move. Under the old design that interleave is exactly the rewind window; under the new one `/dev/` cannot republish.
- **Retrigger pattern:** empty-commit re-push to a channel mid-run still cancels the stale run (workflow-level group untouched).
