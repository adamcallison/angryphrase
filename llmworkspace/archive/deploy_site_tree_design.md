# Deploy site-tree design — each branch deploys only its own files

Working material (per the doc-set rule: not part of the live set; never cite this from code, comments, test names, or the live docs). **Landed 2026-12-31, commit `5f98258`, pushed to `main`, `channel/dev`, and `channel/newpuzzles`; `architecture.md` §12 is now the authoritative description.** The §7 live probes were satisfied by the landing runs themselves: all three run types green; each deploy commit on the `site` ref touched exactly its own files (`7f4d7e5` → `newpuzzles/index.html`, `3e4e230` → `dev/index.html`, `ed6cbf6` → root `index.html`), the queue ran the three deploys out of push order (order-independence held), and both channel pushes landed without supersession. Branch protection verified the same day: ruleset "main push lock" (update restriction, owner bypass — dry-run push accepted) and "main integrity" (deletion + non-fast-forward, no bypass). This document is the historical design record; it supersedes the archived single-queue design, which was set aside before anything landed.

Human decisions on record, 2026-12-30: the goal is **no rewinds ever** — "forget optimization" (carried from the superseded round). Same day the goal widened to **main never lands ungated, fast paths kept, not fragile**; the site-tree model is the adopted answer. Acceptances from the superseded round that are now moot: queue-delayed gate feedback and serialized builds (the gate is un-queued and builds are parallel again). Carried forward: channel builds stay ungated (2026-12-27 decision) — and now physically cannot touch root.

Human decisions on record, 2026-12-31: the security call is taken — accept `contents: write` on the deploy job plus branch protection on `main` that excludes the bot (option 1 of the three surfaced; the central-writer variant rejected as machinery beyond this repo's threat model). The `site` name, the local-bootstrap plan, and the three lead calls (prune on every deploy, real commits with re-root as escape hatch, invalid-segment green-with-warning) confirmed. Recorded reasoning on the history choice: the `site` branch is not essentially different from any long-lived branch — unchanged blobs dedupe, growth is bounded by each deploy's changed bytes; that it powers a site changes nothing about growth or serving (deployments read the tip only) and only raises the value of the audit/revert trail, which is the property that answers the old "compounds statefully" objection.

## 1. The problem

Three symptoms, one cause. (a) **Rewinds:** every run's artifact is a full-site snapshot — root from `main` plus every `channel/*` — taken at build time and published in queue order, so a stale snapshot can repaint newer content (the acceptance sentence in `architecture.md` §12 that this round deletes). (b) **Ungated root:** channel-triggered runs build root from `main` without any gate having run on that commit, so a channel deploy can publish ungated root bytes. (c) **Cost:** every deploy rebuilds *every* channel (`npm ci` + build per channel in worktrees). All three exist because **a deploy writes files it did not build**.

## 2. The design

The live site becomes a machine-owned git ref: branch `site`, holding the built tree (root files + one directory per channel segment). A deploy run reads that ref, replaces only the segment it owns, prunes retired segments, pushes one commit, and deploys the resulting tree. Every other file is redeployed byte-for-byte as it stands in the ref.

**Ownership rules (the whole mechanism):**

1. Root files are written only by `main` runs, and those runs are gated by job dependency — a red gate fails the build job and the deploy job never runs. Root bytes only ever come from a commit the full gate passed: **"main never lands ungated" is a file-ownership fact, not a policy.**
2. `<segment>/` in the `site` tree is written only by `channel/<segment>` runs.
3. Pruning removes only segment directories (validated names) whose branch no longer exists.
4. No deploy writes bytes it didn't build itself ⇒ **no rewind is expressible** — each folder's bytes move only when its owning branch moves.

**Job structure (`.github/workflows/deploy.yml`) — two jobs, reshaped:**

- **`build`** (un-queued, parallel across refs; job `permissions: contents: read`): `actions/checkout` of the triggering SHA — channel runs build their *own* branch; today's "every run checks out `main`" ends → `setup-node` from `.nvmrc` → `npm ci` → main only: Playwright chromium + `npm run ci` (the gate, immediate red/green at push time — today's position, restored) → channel only: segment = `github.ref_name` minus `channel/`, guard `^[a-z0-9][a-z0-9-]*$` (invalid ⇒ `::warning`, run ends without deploying); valid ⇒ `APP_BUILD_CHANNEL=<segment> npm run build` → `actions/upload-artifact` of `dist`.
- **`deploy`** (`needs: build` — a failed gate or failed build simply never deploys): `concurrency: { group: pages-deploy, cancel-in-progress: false, queue: max }` — **`queue: max` is load-bearing** (below); `environment: github-pages`; job `permissions: contents: write` (push `site`) + `pages: write` + `id-token: write`. Steps: checkout `ref: site` → `git ls-remote --heads origin 'refs/heads/channel/*'` → keep-set (validated segments ∪ own segment) → prune `site`-tree segment dirs not in the keep-set → download the build artifact → overlay (main run: delete every top-level entry except keep-set segment dirs, copy the new root wholesale — files retired from the build disappear; channel run: replace `<segment>/` only) → `git commit` + `push origin site` → `upload-pages-artifact` of the assembled tree → `actions/deploy-pages`.
- The channel loop (`ls-remote` + per-channel worktree + per-channel `npm ci`) is **deleted** — each run builds exactly one thing.
- **Unchanged:** workflow-level `concurrency: { group: pages-${{ github.ref }}, cancel-in-progress: true }` (per-ref retrigger survives); the `on.push` branch policy (`main` + `channel/**`); the environment's deployment-branch protection (a repo setting, untouched).

**Load-bearing invariants for reviewers.** The `site` ref has exactly one writer at a time — the `pages-deploy` queue, and `queue: max` must stay: GitHub's default keeps only *one pending run per group*, so without it a channel push superseded by another ref's push would strand its segment update (no full rebuild covers it anymore). Git's non-fast-forward rejection is the backstop if the queue is ever bypassed, not the mechanism. And, carried from `architecture.md` §12: every deploy-triggering branch must carry the workflow file — workflow changes merge into `channel/*` branches, not just `main`.

## 3. Behaviour preserved, gained, lost

**Preserved.** Immediate gate feedback on `main`. Channel builds ungated. Same-ref cancellation and the empty-commit retrigger. Environment protection. Retired channels retire on the next deploy (prune on any run's `ls-remote`) — same as today's re-enumeration, minus the rebuilds. Invalid-named branches still never publish (today: skipped in the loop; now: a no-op run with a warning).

**Gained.** No rewinds by construction. Root provably never ungated — channel deploys cannot touch root at all, stronger than any gate arrangement (today's channel runs bypassed it). Builds parallel and small: one segment per run instead of every channel per run. A per-deploy audit trail — the `site` ref's history *is* the deploy log, one commit per deploy, revertable.

**Lost (accepted).** Self-healing becomes per-branch: a stale or broken segment heals only when its branch is pushed again; no deploy repaints everything anymore (the empty-commit retrigger is now the designated repair tool). Root shows the last *green* commit, not the tip, while a gate runs or while `main` is red — inherent to "never ungated". `contents: write` on the deploy job: write access can move the `site` ref by hand — the same trust boundary as before, now exercised by CI. Mitigation (2026-12-31, human decision): branch protection on `main` excluding the bot, so an ungated channel-branch workflow edit cannot move `main`; its ceiling is Pages content and the `site` ref. `site`-history growth, bounded by each deploy's changed blobs (git dedupes unchanged files); escape hatch if it ever matters: re-root the ref as a single orphan commit. A dependency on `queue: max` (GitHub.com since 2026-05; absent on GitHub Enterprise Server — not a concern for this repo).

## 4. Edge cases

- **Same-ref re-push mid-run:** the workflow-level group cancels the stale run wherever it is; the new run rebuilds the segment. Pre-existing behaviour, unchanged.
- **Build fails (incl. red gate on `main`):** deploy never runs; `site` ref and live site unchanged; no other ref is affected — deploys are independent.
- **Deploy fails after the `site` push:** the ref is ahead of live; the next run overlays from the ref and live catches up. Drift heals forward and never publishes stale bytes.
- **`site` ref missing:** loud checkout failure, nothing deploys (fails closed). Bootstrap is one push of a full build.
- **Burst across refs:** `queue: max` keeps every pending run; writes are disjoint, so order is irrelevant (GitHub does not guarantee pending order — it doesn't need to here).
- **Channel deleted while its own run is pending:** the keep-set includes the run's own segment, so the pending run still writes it; the next deploy's prune removes it.
- **Hand-edit or force-push of `site`:** privilege abuse, not fragility — the history shows it, and a fresh full rebuild re-roots the ref.

## 5. Alternatives, and why this one

The superseded single-queue design solved rewinds by *ordering the symptom* — serialize full-snapshot builds and deploy inside the slot — at the cost of queue-delayed gate feedback, serialized full builds, and an ungated-root hole it could only patch with a cursor ref (a policy expression that fails unsafe if mistyped) or gating every run (killing the channel fast path). The site-tree model removes the cause: no deploy writes files it didn't build. Overlay from the *Pages artifact* (rejected in the superseded round) was rejected rightly — a base with 90-day retention, mutability, and no audit trail; overlay from a *git ref* answers each of its recorded failures: root self-heals wholesale on every main run, a bad change is an ordinary revertable commit, and compounding is durable and inspectable. Deploy-time newest-artifact selection and SHA-keyed build caches stay rejected as before (policy-over-mechanism, and optimization of a non-cost). Leave-as-is stays rejected by the human's stated goal.

## 6. Migration checklist (one change-set)

1. Restructure `deploy.yml` per §2: build job reshaped (own-ref checkout, gate main-only, channel fast build, artifact upload), deploy job reshaped (`site` checkout, prune, overlay, commit + push, deploy), per-job `permissions`, channel loop deleted, `queue: max` added to the `pages-deploy` group. Keep the shell discipline (`set -o pipefail`) in the new deploy steps.
2. Bootstrap the `site` ref: one-time push of a full build of current state (root from `main` + both channels) — before or with the first new-style deploy; a missing ref fails closed anyway.
3. Push the new workflow to `channel/dev` and `channel/newpuzzles` (both sit at `main`'s HEAD today — fast-forward). **Load-bearing:** a channel push runs its branch's copy of the workflow; an old copy runs the old full-snapshot structure against the new ref.
4. Add the repo setting: branch protection on `main` restricting pushes to the human (the bot excluded) — closes the token-escalation path from an ungated channel-branch workflow copy while preserving direct-push-to-main as the trigger flow.
5. Rewrite the YAML comment blocks: the ownership rules, the `queue: max` why, the single-writer invariant, and the branch-propagation rule.
6. Amend `architecture.md` §12's CI/CD paragraph in the same commit: rewrite the two-layer concurrency description as the site-tree model, delete the "accepted consequence of queueing" sentence, record this doc's decisions and the per-branch-healing loss, keep the environment-protection paragraph with its observed-twice history.
7. No `src/`, `test/`, or token changes — workflow, repo settings, and docs only.

## 7. Verification

- **Mechanical:** YAML parses (a workflow-syntax check is the only automatable gate; there is no workflow test harness and none should be invented for one file). Note: older actionlint versions reject the `queue` key — don't add actionlint to the gate without upgrading it.
- **Structural review** against §2's job list and the ownership rules — the review is the enforcement.
- **Live, once Actions is healthy again** (the 2026-12-30 runner-assignment incident): push a trivial commit to `channel/dev`; confirm one un-queued build plus one queued deploy, `/dev/` updates, and — the bytes-as-is probe — record the versionstamps of `/newpuzzles/` and the root index and confirm both are unmoved. Then the burst probe: push both channels in quick succession and confirm both deploys land (no supersession), each segment updated exactly once. Root probe: a `main` push moves the root stamp only after the gate goes green.
- **Retrigger pattern:** empty-commit re-push mid-run still cancels the stale run.
