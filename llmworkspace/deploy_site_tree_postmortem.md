# Site-tree deploy round — postmortem (landed and reverted, 2026-12-31)

Working material (per the doc-set rule: not part of the live set; never cite this from code, comments, test names, or the live docs). This records a round that landed and was fully reverted the same day, so any future attempt starts with the evidence in hand. `architecture.md` §12 describes the pre-round system again — the revert commit `dfc7903` restored a tree byte-identical to `e060f95`.

## What we tried

The round's design record is `archive/deploy_site_tree_design.md` (written before landing; its §2 is the shape that shipped briefly). Summary: the live site became a machine-owned branch `site` — root files plus one `<segment>/` directory per channel; a deploy run read that ref, replaced only the segment it owned, pruned retired segments, pushed one commit, and deployed the assembled tree. Two jobs: an un-queued parallel build (the full gate on `main`, a one-segment fast path for channels), and a queued deploy job holding `contents: write` as the sole writer of `site`. Motives: no rewinds (no deploy writes files it did not build), root provably never ungated (a channel deploy cannot touch root files at all), deploys cheap and parallel. Landed 2026-12-31 in `5f98258` (pushed to `main` and both channels), `site` bootstrapped, and the landing runs verified the mechanism: each deploy commit on the `site` ref touched exactly its own files.

## What the problem was

`actions/deploy-pages` identifies each deployment to Pages by `pages_build_version`, hardcoded to `GITHUB_SHA`. Pages drops a deployment whose build version it already serves — the run reports success while the previous artifact keeps serving (actions/deploy-pages #383). The Pages deployment API's docs suggest a unique string per deployment, but the action offers no input to override the key, and at least one report says the API rejects values that are not commit-hash-like (community discussion #170184).

The old full-snapshot design was immune by accident: every run built the same artifact from the same checkout (`ref: main`, every channel rebuilt from branch tips), so same-SHA deployments were byte-identical and a drop lost nothing — the dedupe was correct idempotence for redundant deploys. The site-tree design deliberately made same-SHA runs carry *different* slices of the site, so the same dedupe silently discarded new content. The collision is systematic, not incidental: the documented propagation pattern pushes one commit to `main` and both channels, so every landed change produces a same-SHA deployment triple.

Evidence, 2026-12-31 (UTC):

- `f5cc6bc` pushed to `main` (00:25) — the main deployment published at 00:27:52.
- Same-SHA channel runs deployed at 00:31:00 and 00:31:12 — both reached deployment status "success" (00:31:59) without publishing; the origin kept serving the 00:27 generation through at least 00:49 (verified by fresh cache-key fetches reading the origin directly).
- An empty-commit retrigger on `channel/dev` (`821fe0e`, 00:49 — a fresh SHA) published within ~90 seconds (origin generation updated 00:51:01).

Repair for a dropped deployment: an empty-commit re-push (fresh SHA, new version key). Never "re-run failed jobs" — a re-run reuses the same SHA and is dropped again.

## Serving-side facts measured on the way (true for both designs)

- Pages serves per-URL with `Cache-Control: max-age=600`. A green deploy does not mean every URL has flipped — the root can be fresh while a segment URL still serves its previous cached copy. Query strings do not bust the cache (Fastly ignores them); distinct `Accept-Encoding` values are distinct cache keys.
- 404s are cached as well — never reuse a probe path.

## Considered, not taken

- **Verify-only** — a per-deploy marker fetched back from the live site turns a silent drop into a red run. Proposed; not accepted.
- **Verify + self-heal** — a failed verification pushes an empty commit from the deploy job itself. Proposed; not accepted (it would grant the bot autonomous branch pushes, and `main` cannot self-heal anyway once branch protection excludes the bot).
- **Per-channel unique sync commits** — a re-sync mints an empty commit per channel so every deployment has a distinct version key by construction; the leading candidate at the time of the revert, not taken up.
- **Direct Pages API calls with a unique version key** — replacing `actions/deploy-pages` means re-implementing its internal artifact-exchange handshake and OIDC flow against a semi-documented endpoint; rejected as fragile machinery.

## The revert

Human decision, 2026-12-31: revert everything and restore the old behaviour exactly. `dfc7903` on `main` (revert of `5f98258` + `f5cc6bc`), tree byte-identical to `e060f95` — empty `git diff` against the pre-round commit on all three refs; the same commit on `channel/newpuzzles`; `channel/dev` force-aligned to `main`'s tip by a later human request. The `site` branch was deleted from origin. Channel builds are ungated full-snapshot deploys again, with the recorded rewind trade-off that motivated the round in the first place.

## Leftovers

- The branch-protection rulesets created during the round remain active: "main push lock" (update restriction, owner bypassed) and "main integrity" (deletion and non-fast-forward blocked, no bypass). Under the restored workflow the bot holds `contents: read` only, so both are redundant but harmless; removing them is a repo-settings action, not a repo change.
- The 2026-12-30 runner-assignment incident shows as three anomalously long runs (33m / 38m / 119m) in the Actions history; they are incident artifacts, not pipeline duration.
