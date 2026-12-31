# Site-branch deploy design — Pages from-branch at `site`, GITHUB_TOKEN only

Working material (per the doc-set rule: not part of the live set; never cite this from code, comments, test names, or the live docs). When the round lands, `architecture.md` §12's CI/CD paragraph is the amended, authoritative home; this document is the design record until then. It supersedes the provisionally promised filename `deploy_site_staging_design.md` — the branch is named `site`, so the record is too.

Human decisions on record, 2026-12-31: **route B** chosen after empirical verification (§8) — the Pages site is served natively from a branch named `site`; no `actions/deploy-pages` anywhere; **no stored credentials of any kind** (deploy key, PAT, and App all considered and retired). Builds stay parallel, publishes serialize through a queue. Retirement is owned by an `on: delete` prune job. Hole 5 accepted-and-recorded (§9). Rollback offered by the human and planned: restore today's design exactly if the production cutover fails (§7).

## 1. The problem

Two, one old and one inherited. The old one is today's rewind race: snapshots are taken in the parallel `build` job but published by the queued `deploy` job, so a run that built early and deployed late briefly republishes an older full-site snapshot (`architecture.md` §12 records the acceptance this round deletes). The inherited one is the site-tree round's death: `actions/deploy-pages` keys each deployment to the run's `GITHUB_SHA`, and Pages drops a deployment whose key it already serves — and the propagation pattern pushes one commit to `main` plus both channels, so any design that deploys from main/channel-triggered runs re-creates the same-SHA deployment triple that silently dropped channel deployments on 2026-12-31.

Route B deletes the second problem's mechanism entirely: there is no `deploy-pages` call, no Pages artifact exchange (`upload-pages-artifact`), and no run-SHA build key. (The `build`→`publish` handoff does use a generic short-lived Actions artifact — internal plumbing with no deployment semantics.) GitHub serves the `site` branch natively; each deployment is a Pages build of a branch tip that is a fresh, never-served commit. The empty-commit repair survives too: a *human* push to `site` is not token-suppressed and auto-builds natively.

## 2. The design

**The `site` branch** — an orphan branch holding the assembled site tree: the root files (from `main`'s gated build) plus one `<segment>/` directory per channel, plus a `.nojekyll` file. It carries no `.github/` (route B needs no workflow on it), so nothing on `site` needs preserving beyond `.nojekyll` and the segment directories.

**The Pages repo setting** — Build and deployment source: "Deploy from a branch", branch `site`, path `/`. `build_type` becomes `legacy`.

**`.github/workflows/deploy.yml`** — two jobs plus a prune job:

- **`build`** (parallel, un-queued, `permissions: contents: read`): default checkout of the pushed ref (today's `ref: main` pin existed only for the channel loop, which is deleted — on a channel push the wanted tree is the channel's own). `setup-node` from `.nvmrc` → `npm ci`. On `main` only: Playwright chromium install → `npm run ci` (the whole gate). On a channel push: derive `segment` from the branch name, guard with the load-bearing regex `^[a-z0-9][a-z0-9-]*$` (an invalid segment ends the run green with a warning and no publish — today's skip-with-warning semantics), then `APP_BUILD_CHANNEL=<segment> npm run build`. The channel loop, `git ls-remote`, and worktrees are **deleted**: a run builds exactly its own slice.
- **`publish`** (`needs: build`; `concurrency: { group: site-write, cancel-in-progress: false }`; `permissions: { contents: write, pages: write }`): checkout `site` (`fetch-depth: 1`) → download the `dist` artifact to `${{ runner.temp }}` (outside the worktree) → assemble → commit → push → request a Pages build. Assembly rules: a `main` push removes all non-directory entries at the `site` root except dotfiles, then copies `dist/.` to the root (segment directories are never touched); a channel push replaces exactly `site/<segment>/` wholesale. Git identity `github-actions[bot]` / `41898282+github-actions[bot]@users.noreply.github.com`; commit only when the tree changed. The build request is `POST /repos/{owner}/{repo}/pages/builds` with the job token, expecting HTTP 201 (`"status":"queued"`).
- **`prune`** (the `on: delete` half of the same file, evaluated from the default branch's tree): no-op unless the deleted ref was a branch matching `channel/<segment>` with the same regex; queued on `site-write`; checkout `site`; `rm -rf <segment>/` (missing dir is a no-op); commit/push/request-build as above. It never removes anything outside `<segment>/`.

**Load-bearing invariants (review is the only enforcement — there is no workflow test harness and none should be invented):**

1. Every writer of `site` serializes on the `site-write` group. Moving the checkout, assembly, or push ahead of that group reintroduces the lost-update race.
2. The explicit `pages/builds` request is the only deployment trigger. A publish that pushes without requesting deploys nothing (bot pushes never auto-build — documented suppression). A channel run never publishes root; a main run never publishes segments.
3. The segment regex guards every path operation under `site/`.
4. The per-ref cancelling group `pages-${{ github.ref }}` lives on the **`build` job, not at workflow level**. `GITHUB_REF` for `delete` events is the *default branch*, so a workflow-level group would sweep prune runs into `pages-refs/heads/main` and a channel deletion would cancel an in-flight `main` deploy — a silently dropped root publish. At job level it still kills a stale same-ref build (the empty-commit retrigger survives end to end), and a run whose build already finished is left alone: its publish serializes on `site-write` behind the newer run's, and the later publish of the same ref lands last — the end state is fresh either way.
5. The built `dist` must never sit inside the `site` worktree when `git add -A` runs: the artifact downloads to `${{ runner.temp }}`, outside the checkout, and the assembly copies from there. (A `dist/` inside the worktree would be staged into the `site` commit and served at `/dist/`.)

**Retired from the pipeline:** the `deploy` job, `upload-pages-artifact`, `actions/deploy-pages`, the `pages-deploy` queue, and `environment: github-pages`. The environment's deployment-branch policy becomes moot for writers (nothing but the legacy Pages pipeline deploys); whether it also gates legacy builds is untested — the cutover verifies, and if the first legacy build is rejected the policy gains `site` (§7 step 3).

## 3. Behaviour preserved, gained, lost

**Preserved.** Gate-before-root-deploy (a failing `main` gate never reaches `publish`; root in `site` is always gated `main` code). Channel builds ungated. Per-ref cancellation and the retrigger pattern. The segment guard. Version-stamp and manifest identity derivation (`APP_BUILD_CHANNEL`), unchanged. The carried-workflow constraint: every deploy-triggering branch (`main`, each `channel/*`) must carry `deploy.yml`, so workflow changes still merge into channels.

**Gained.** No rewinds of any kind: each `site` segment has exactly one writer, publishes serialize, and `site` history is per-segment monotonic — every served state is at least as fresh per segment as whatever it replaces. Monotonicity is a property of the mechanism, not a selection rule. A channel push no longer rebuilds the root or any sibling channel — the whole-snapshot rebuild cost is gone (a main push builds one site, a channel push builds one segment). Gate feedback stays immediate (the gate runs un-queued, before the publish slot). Nothing strands: a failed build or gate releases the publish slot without publishing, and each publish carries its own complete slice.

**Lost (accepted).** Deploy observability moves to the auto-generated `pages build and deployment` runs — watchable in the Actions history, not cancellable or configurable. Every real build is preceded by a phantom build entry (`status: errored`, `"Page build failed."`, duration 0) — verified to appear in every request and to be followed by the successful build (§8); it is cosmetic noise that must not trigger alarm. The build queue is Pages-internal (one concurrent build per repo; requests queue, ~40s per build). A channel push no longer re-ships root — root changes only on `main` pushes (visibly identical today, since root content only changes when `main` changes).

## 4. Edge cases

- **Channel build fails:** nothing publishes for that run; the previous segment content persists; red run visible. Equivalent site state to today's skip-with-warning.
- **`main` gate fails:** no publish, site unchanged, slot released.
- **Publish push rejected (non-fast-forward):** only via a concurrent *human* push to `site` (writers serialize on `site-write`). The job fails red; repair is re-running or the empty-commit retrigger. A repo ruleset (§7) makes this near-impossible in practice.
- **Burst:** publishes queue on `site-write`; each mints its own commit and requests a build; Pages queues builds one at a time, each serving a progressively fresher `site` head. No drops that matter; no unbounded queue (the publish group holds one pending).
- **`re-run failed jobs`:** safe. The rebuild re-commits identical or empty content and requests a build — an idempotent republish. The postmortem's "never re-run" rule is retired with the mechanism that made it fatal.
- **Deleted channel:** the prune job retires the segment and publishes the retirement. A deletion while a `main` or channel run is in flight cancels nothing (invariant 4): the prune queues on `site-write` and everything lands in turn.
- **Pages outage / request-build failure:** the publish job goes red after the push; the site branch holds the new content and the *next* publish request builds it. Repair: a human empty-commit push to `site` (auto-builds natively) or re-run.

## 5. Alternatives rejected

1. **Leave as-is** — the rewind acceptance stands in `architecture.md` §12; rejected by the human's no-rewinds goal.
2. **Single-queue (`deploy_single_queue_design.md`)** — removes the race by queueing build+deploy in one job; rejected this round for its accepted losses (serialized builds, queue-delayed gate feedback). The document remains valid working material; its mechanism is mutually exclusive with this one.
3. **Dispatch route (route A)** — `GITHUB_TOKEN` push plus `workflow_dispatch` on `ref: site` with a deploy workflow on the branch; all-documented, but needs `actions: write`, a workflow file living on `site`, an environment-policy change, and carries a documented-placement ambiguity. Rejected as more machinery for the same result.
4. **Deploy key / PAT / App** — stored credentials (a PAT belonging to the owner would additionally inherit the `main push lock` bypass — strictly worse). Retired after the GITHUB_TOKEN-only routes proved out.
5. **`actions/deploy-pages` from the writer's own run** — dead by the postmortem: the run's `GITHUB_SHA` is the main/channel commit, reproducing the same-SHA triple.
6. **Relying on auto-trigger for legacy builds** — dead by documented suppression: commits pushed with `GITHUB_TOKEN` never trigger a Pages build; hence the explicit request is invariant 2.

## 6. Migration checklist

Code (one change-set, lands first): restructure `deploy.yml` per §2 on `main`, merged into both channels; amend `architecture.md` §12's CI/CD + environment paragraphs in the same change (the live doc's authority moves with the code).

Repo settings and bootstrap, in a quiet window with no `main`/`channel/*` pushes:

1. Bootstrap `site`: orphan branch; root from a `main` build; each `channel/*` from its branch build (today's worktree loop, run manually once); add `.nojekyll`; push.
2. Flip Pages: source "Deploy from a branch" → `site` / (`build_type: legacy`). Restore target recorded: `build_type: workflow`, source `main /`, HTTPS enforced, `adamcallison.github.io/angryphrase/`.
3. Request a build; verify the live site serves byte-identical content. If the legacy build is rejected by the `github-pages` environment's deployment-branch policy, add `site` to the policy and re-request — that is the whole fix.
4. Recommended insurance: a ruleset "site integrity" on `refs/heads/site` blocking deletions and non-fast-forward pushes (writers only ever fast-forward; a future history reset needs a temporary bypass — that reset is optional anyway, see below).
5. First real push (e.g. `channel/dev`): one run, two jobs; the `site` commit touches exactly `dev/`; `/dev/` updates; root and `/newpuzzles/` untouched. Then a `main` push: the commit touches exactly the root files.
6. History growth is slow (~0.5MB of new blobs per segment deploy; the single-file `index.html` changes every build, other files dedupe by content hash) and never touches builds (`fetch-depth: 1`). If it ever matters, an orphan-reset (force-push one fresh commit) is safe — the new SHAs have never been served — and needs a one-time ruleset bypass.
7. Delete the scratch repo `adamcallison/routeb-pages-test` (kept as evidence until the cutover passes).

## 7. Verification and rollback

Mechanical: the workflow YAML parses. Structural: review against §2's invariant list — review is the enforcement. Live: §6 steps 3–5.

Rollback (human's standing offer): revert the workflow commits, restore `build_type: workflow` (one API call: `PUT /repos/{owner}/{repo}/pages` with `build_type=workflow`), optionally delete `site`. The live site never visibly changes during rollback — the last legacy build serves exactly the content the last workflow deploy published.

## 8. Empirical evidence (2026-12-31, scratch repo `adamcallison/routeb-pages-test`)

- A requested build (`POST /pages/builds`) serves the **configured source branch**, not the default branch — the REST docs' "latest revision on the default branch" sentence is stale. Verified by build commit = source branch head and by served content.
- The GITHUB_TOKEN-only chain works end to end: a workflow bot-pushed a new file to the source branch (`contents: write`) and requested a build (`pages: write`); the bot-pushed content served. No stored credential involved.
- Every request is preceded by a phantom build entry (`errored`, duration 0) and followed by the real build (~30–40s), 2 for 2.
- The legacy pipeline emits watchable `pages build and deployment` runs (jobs `deploy`, `report-build-status`) in the Actions history.
- Request queueing is documented and behaved: one concurrent build per repo, further requests queue.

## 9. Hole 5 — accept-and-record

Anyone with `channel/*` push access controls the workflow YAML that branch runs, and a workflow's `permissions:` block self-declares its token scopes up to the repo ceiling. Therefore channel code can write anywhere in the `site` tree — including root files, i.e. ungated content at the site root — with no credential to steal or gate. `main` remains protected by the surviving rulesets (`main integrity`: no bypass; `main push lock`: owner-only bypass). Accepted by human decision 2026-12-31: channel push access already implies shipping arbitrary ungated code at `/their-segment/`; the delta (site-root write) is accepted for a single-maintainer repo. The structural fix — channel runs that only upload an artifact, with all `site` writes done by a main-tree receiver holding an environment-gated credential — was considered and rejected as machinery.

## 10. Landing results (2026-12-31)

Landed the same day: commit `f930864` on `main` (fast-forwarded into both channels), `site` bootstrapped as `bf5647e` then published to by three runs (`publish root`/`publish dev`/`publish newpuzzles`, each commit touching exactly its own slice — `index.html` only, the single file whose bytes change per build), Pages source flipped to `site` (legacy), "site integrity" ruleset created. All three writer runs green; the full gate passed as the main run. Findings beyond §8: the `github-pages` environment's deployment-branch policy does **not** reject legacy builds (§6 step 3's contingency was not needed); the burst of three build requests coalesced as designed — the middle request's commit (`d5d231a`) has only phantom `errored` entries because the newer request's build served a tree already containing its content; the CDN lag (per-URL `max-age=600`) delayed the visible flip of unchanged URLs by a few minutes, as the postmortem's serving-side facts predicted. Bootstrap-only artifact: a locally-built `index.html` stamps the commit date as `+00:00` where the runner emits `Z` — overwritten by the first workflow publish. Scratch repo deletion deferred to the human (`delete_repo` scope not granted to the CLI token).
