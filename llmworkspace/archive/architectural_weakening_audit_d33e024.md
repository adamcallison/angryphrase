# angryphrase — Architectural Weakening Audit

Range: `d33e0245974e306e4e66ac4dbbd686fec7adfc2a` (add hash routing) … `523bede`
(Add PWA/chrome-app install support), 16 commits, 2026-12-08 → 2026-12-26.
Question asked: did any of this work weaken the architecture?

Admission criterion (the live doc set's own): a weakening is a change that trades
a guard, a contract, a principle, or an enforcement mechanism for convenience —
including silently, by drift, or by leaving the live doc set describing a system
that no longer exists.

---

## Site inventory

| # | Commit / site | Kind |
|---|---|---|
| S1 | `3bc6694` player session (port, scheduler, appStore policy, boot, codec, e2e) | persistence policy |
| S2 | `d5bc2dd`/`9377b87`/`7b34f60` symmetry round (`domain/grid/Symmetry.ts`, `set-symmetries`, format v3, VM gates) | domain + format + state |
| S3 | `a89ae39` dev pipeline (`.github/workflows/deploy.yml`, `APP_BUILD_CHANNEL`, `manifest.dev.json`, `chromeAppPlugin`) | build/deploy + channel |
| S4 | `a8cec15`/`aa7bb1a` bundled puzzles (`puzzles/` → `src/assets/included_puzzles/`, glob site, facade wiring) | acquisition path + enforcement |
| S5 | `0ad043d` clickable logo (`Header` asset import, `boundaries.js` allowPath) | layer import surface |
| S6 | `f791515` settings/theme (settings slice, `themeBinding`, sync write, pre-paint script) | state + persistence + UI |
| S7 | `048f054` dark mode grid (tailwind semantic tokens, `--c-*` family) | style vocabulary |
| S8 | `523bede` chrome-app (`src/chrome-app/`, `sw.js`, index.html marked block, plugin) | launch plumbing |
| S9 | `3b7e923`/`99a5fb6`/`002f46c`/`6b9ba3a` visual + doc touches | non-architectural |

Enforcement config over the whole range: `eslint.config.js` and `knip.json`
**unchanged** — zero new lint or knip exceptions; brand-owner set unchanged;
non-null-assertion ban intact. Deletions in the range are dominated by the
4,950-line `puzzles/guardian_bank_holiday…json` removal — no guard or test was
deleted anywhere.

---

## Findings

### F1 — The dev channel ships without the test gate, and the live doc set still claims otherwise (S3)

**What changed.** Pushes to `development` now deploy to the public
`/dev/` URL via `npm run build` only — `npm run ci` (lint, typecheck, unit,
e2e) runs only on `main` pushes. The dev-branch checkout is
`continue-on-error: true`. Concurrency groups became per-ref
(`pages-${{ github.ref }}`).

**Why it is the one real weakening.** Two layers to it:

1. **Policy.** The project's own on-record decision (2026-12-04) was that "`ci`
   must mean the whole gate" and that "Pages never ships with broken wiring; a
   future workflow cannot accidentally skip a piece." The dev pipeline is the
   first workflow that deliberately skips the piece: broken `development`
   code ships publicly at `/dev/` with only the build's compile errors between
   it and users. That may be an acceptable trade for a preview channel — but
   it is a trade of the recorded gate principle for iteration speed, and it
   was recorded only in the README, which is not the live doc set.
2. **Doc drift.** `architecture.md` §12 was not amended: line 537 still reads
   "**Single-env production build**; no `import.meta.env` flags in use" and
   describes a gate-then-deploy workflow, and §12's e2e paragraph still claims
   "Pages never ships with broken wiring." §1 (chrome-app) documents the dev
   channel's *existence* but not the gate skip — so the live doc set now
   contradicts both itself and the workflow file. Per the doc's own header
   ("where it disagrees with the code, the code wins"), the map is stale on a
   gate policy — the exact failure mode the single-gate-definition decision
   was made to prevent.

**Sub-finding (race, low severity).** With per-ref concurrency groups, a
`development`-push run and a `main`-push run can upload the Pages artifact
concurrently; ordering is not guaranteed, so the root site can briefly serve
an older `main` snapshot until the next deploy. Root *content* is always
main-branch code (the dev run checks out `ref: main` for the root build, and
every `main` push gates its own content), so this is an ordering wrinkle, not
an ungated-content hole. Self-healing on the next push.

**Remedy.** A human decision to make, then a doc edit (the lead's): either
  (a) accept the ungated preview channel and amend `architecture.md` §12 to
  record the two-channel gate policy with its accepted risk (cheap, honest,
  matches README), or (b) gate the dev channel too (`npm run ci` in
  `dev-src`, minus e2e if iteration speed demands). Do not leave the doc
  claiming a single-env gate it no longer has.

### F2 — The pre-paint theme script is the repo's only unenforced logic, and its validator already diverges from the codec's (S6)

The inline `<head>` script in `index.html` duplicates the
`angryphrase:app-settings` key, the theme-union check, and the system
resolution outside every enforcement mechanism: no layer, no typecheck, no
lint, no unit test — only the e2e one-shot reload read pins it. The
duplication is deliberate and documented (§3 Layer 2, §8, and the script's own
comment): the module graph cannot run before first paint, so the duplication
is the point. Fail-open to a light flash is the accepted failure mode.

The drift risk is already realised in embryo: the inline script validates only
the `theme` value and ignores `version`/`kind`, while `parseAppSettings`
rejects the blob whole on a wrong version or kind. A blob like
`{version: 2, kind: "app-settings", theme: "dark"}` gets dark applied
pre-paint, then the codec discards it at boot and the resolved theme flips
post-paint. Cosmetic-only consequence, fail-open by design — but the two
validators are not the same function and can keep diverging silently. Options:
align the inline script to also require version 1 and kind `'app-settings'`
(two tokens), or record the divergence as known. Either is cheap; the point of
this entry is that the duplication has a live drift surface, not that it
breaks anything.

### F3 — Watch item: the appStore dispatch loop is accumulating slice policies (S1, S6)

`appStore.svelte.ts`'s dispatch loop now inlines five cross-slice policies:
autosave scheduling, the player-session phase-transition rule (enter/exit,
flush-then-clear), the synchronous settings write + callback, the
route-change notification, and the any-dispatch-clears-modal rule. Every one
of these is the *designed* owner (the bindings seam is where state-comparison
policies live per §8), each block is comment-justified and test-pinned, and
the loop is at ~110 lines. Not a weakening today. Flagged because the next
persistence blob or cross-slice rule lands in the same function, and the
extraction decision (e.g. a per-slice policy table) is better made before
that than after.

---

## Verified sound (with evidence)

- **S1 session round** — port contract extended consistently (never-throw,
  `LoadResult`/`Error|null`, no clear for settings); the session is a
  state-comparison policy at the same seam that owns autosave, exactly as §8
  records; both invariants (session ⟺ solving; exit lands the pending
  progress) are pinned in `appStore.test.ts` (+285 lines) and the e2e
  reload-direct-restore / return-to-import journeys.
- **S2 symmetry round** — `Symmetry.ts` imports no brand module, mints only
  through `Row.of`/`Col.of`, and keeps `Grid.tryCoord` the sole `CellCoord`
  minter; orbit expansion lives inside the reducer (one dispatch = one future
  undo step, pre-recorded in future_considerations "Undo"); the v3 format path
  is a genuine parallel path *sharing* `validateHeader`/`parseCore` and every
  sub-validator — the two paths differ only in the top-level key set and the
  symmetries rules, so there is no duplicated validator to drift. Followed the
  recorded pre-decision in future_considerations "Format versioning".
- **S4 bundled puzzles** — the glob extension to `boundaryRule.js` closed a
  real enforcement hole (glob imports were previously invisible to the import
  visitor — verified by four new boundary self-test probes, forbidden and
  allowed sides); the one sanctioned glob site is the only one; fail-soft at
  the seam is documented and tested (complete/garbage/incomplete/sorted/empty).
- **S5 logo asset import** — a single exact-file `allowPath`, the allowlist
  mechanism working as designed; the broader `assets` grant stays blocked
  (self-test fixture pins a `src/ui` glob of the puzzle directory as
  forbidden).
- **S6 settings round** (apart from F2) — `resolveTheme` pure in state layer,
  `themeBinding` the single owner of the `dark` class, the synchronous write
  documented with rationale, `set-theme` a dumb union-typed write, modal-vs-
  settings dialog rules structural. 166 lines of new unit tests + e2e.
- **S8 chrome-app round** — the isolation rule holds mechanically: grep finds
  the concept referenced only by `src/chrome-app/public/sw.js` and
  `tools/chromeAppPlugin.js`; no TS/Svelte under `src/chrome-app/`, so the
  layer matrix, knip entries, and madge edges are untouched; the manifest
  transform has a unit test; `sw.js` is navigation-only network-first with
  cache fallback, exactly as documented; e2e pins the sidecar wiring.

## Pass 2 — re-derived without the doc as authority (2026-12-27)

Premise of this pass, per the human's direction: the architecture doc describes
what is built, and a decision being *recorded* there is a claim to examine, not
a defence. Every "human decision on record" from pass 1 was re-derived on its
merits. One pass-1 verdict is downgraded (S1); two recorded decisions are
found to rest on weaker reasoning than the doc presents; the rest survive.

### F4 — The session policy's invariant rests on an unenforced premise, and the most likely roadmap feature breaks it (downgrades pass-1 S1 from "verified sound")

The §8 claim: "the session blob exists ⟺ the player slice is solving that
puzzle", enforced "by construction at one comparison site, so every current
and future intent that flips the phase is covered". Pass 2 finding: the
construction covers phase **flips**, not same-phase **replacements** — and one
unguarded intent can mint a replacement.

- `handleImportPuzzle` (`player/state/internal/lifecycle.ts:12`) takes no state
  and is routed unconditionally (`reducer.ts:43` — no phase check). Dispatched
  while solving, it returns `PlayerState.loaded(newPuzzle)`: a solving→solving
  transition with a **different puzzle**. No test pins this path; no UI action
  currently dispatches it (the import screen's actions exist only in the import
  phase), so it is latent today.
- Under the appStore comparison policy such a dispatch: (1) schedules a
  progress save for the **new** key (coalescing away the old puzzle's still-
  pending debounced save — its last-typed letters die, the exact exit-race
  class the 2026-12-08 e2e round fixed, resurfacing through an unguarded
  intent); (2) schedules **no** session save (the enter-solve check is
  `previousPlayer.phase !== 'solving'` — false), so the session blob keeps
  pointing at the **old** puzzle — the ⟺ invariant breaks, and a reload boots
  into the old puzzle while state holds the new one.
- The trigger is on the recorded roadmap: `future_considerations.md` "Routing"
  names **puzzle-level shareable URLs** as the remaining future feature — a
  boot-time or while-solving import is exactly that path. The "comparison
  cannot forget" defence was a future-intent defence; this is the future
  intent it cannot see.

**Remedy (structural, house-precedented):** phase-guard `handleImportPuzzle`
— no-op outside the import phase, the `handleRequestResetPlayer` /
`handleConfirmResetPlayer` pattern (both carry the identical guard; one is
pinned as "import phase is no-op (defensive)"). Any future swap feature then
routes through the import phase, where the comparison policy already behaves
correctly end-to-end (exit-flush lands the old letters, the session clears,
the new session saves). The alternative — keying the comparison on
`puzzle.key` identity — adds policy complexity to cover a case the guard
makes unreachable. Cost: a few lines in `lifecycle.ts` + one pinned test;
no overlap with Task 42's files.

### F5 — `symmetries` lives in the domain wire format; its true precedent (`mode`) lives in the snapshot wrapper

The doc justifies the v3 `symmetries` field by "the `displacedClues`
precedent" plus migration avoidance. Re-derived: `displacedClues` is
puzzle-adjacent **content** (clue text the puzzle needs); `symmetries` is
pure **editor configuration** — the same class as `mode`, which the builder
snapshot carries as a **wrapper** field, outside the embedded puzzle. The
cited precedent does not match the concept. The migration-avoidance rationale
is also symmetrical (an optional wrapper field restores the `[]` default from
old snapshots exactly as easily — neither placement needs migration code), so
it does not decide anything. The question the placement actually turns on —
*should the symmetry selection survive export/import round-trips through the
file format, or is it builder-session state like `mode`?* — is never stated
in the doc, let alone answered. Costs already paid for the chosen answer: a
format-version bump with a parallel parse path, six bundled puzzles
re-versioned, a required field third-party producers must know. All sunk and
versioned; recoverable. **Remedy:** record the real question and its answer
in §10, or leave the field and amend the rationale so the next format
decision does not inherit a mismatched precedent.

### F6 — The restyle round shipped with zero mechanical protection of its own headline claim

The dark-mode sweep's core promise — "light stays pixel-identical" — is
human-eye-verified only. The e2e suite is deliberately restyle-transparent
(by design, and correctly so for logic), and visual baselines are a recorded
non-goal deferred on the rationale "the current design is slated for
replacement — baselines belong after the new design lands". The collision:
that rationale was written for a world of ad-hoc literal classes, and the
sweep replaced it with a semantic-token palette — precisely the stable
vocabulary under which baselines are cheap and durable. The deferral's safest
moment (this round) was the moment it was skipped. **Remedy (human call):**
revisit the non-goal for the token layer — a handful of screenshots pinning
the current palette — or explicitly accept manual verification as the price
of restyles.

### Pass-2 observations (no action)

- **Bundle cost, now with the number on record:** the six bundled puzzles are
  196 kB of JSON ≈ 40% of the 509 kB single-file artifact (177 kB gzip).
  Deliberate (offline bundled library), but the ratio deserves to be visible
  when the library grows — each new puzzle costs ~30 kB of shipped bytes on
  every load.
- **Settings sync-write** re-derived: a second persistence idiom beside the
  scheduler, but the scheduler is debounce machinery and a synchronous write
  forced through it would be ceremony; failures stay data, warn-only. Endorsed.
- **`uiLeaf` allowPath** asset import re-derived: a precedent-setter for
  value-importing assets from components; watched, and the boundary self-test
  pins the general grant as still forbidden. Endorsed.
- **`sw.js` read in full for the first time** (pass 1 trusted the doc's
  description): every claim holds in the bytes — navigate-only, same-origin
  only, in-passing refresh of good responses only, constant cache name with
  no version churn (the SW's own bytes never change, so it installs once and
  never re-installs). Sound on merits.
- **`hashRouting.ts`** (the range's starting commit, excluded from pass 1's
  range): the halves-cannot-loop property is real (`pushState` fires no
  `hashchange`; the write-guard makes the boot handshake write-free; reads
  dispatch `navigate` so the reducer stays the single owner of route). Sound.

## Verification record (both passes)

- `npm run lint` — eslint + `madge --circular` (138 files, no cycles) +
  `knip --production`: clean, no exceptions added.
- `npm run typecheck` — svelte-check: 0 errors, 0 warnings.
- `npm run test` — 105 files, 1634 tests, all passing.
- `npm run test:e2e` — 23/23 journeys passing against the built artifact.

## Not addressed

| Site | Reason | Landing |
|---|---|---|
| F1 remedy | **Resolved 2026-12-27**: human accepted the ungated dev channel; `architecture.md` §12 (both the CI/CD paragraph and the e2e paragraph's "never ships with broken wiring" claim) amended to record the two-channel policy, its accepted risk, and the ordering race | `architecture.md` §12 |
| F2 strictness alignment | **Resolved 2026-12-27**: human chose align; `index.html`'s pre-paint script now mirrors `parseAppSettings`'s acceptance rule, and `test/ui/bindings/prePaintTheme.test.ts` (conformance harness over the shipped script bytes) pins the two validators equal — it also caught and closed a second pre-existing drift (the coarse `try/catch` skipped the resolution on unparseable blobs). `architecture.md` §3 (themeBinding row) and §12 amended | `architecture.md` §3 Layer 2, §12; `test/ui/bindings/prePaintTheme.test.ts` |
| F3 extraction | **Resolved 2026-12-27 (Task 42 accepted)**: the four comparison policies live in `src/ui/bindings/dispatchPolicies.ts` as factories over `(before, after)`; the loop keeps queue/fold/modal-clear/external-events; 52 appStore tests passed unedited (behaviour-preservation proof), 23/23 e2e. `architecture.md` §3 (appStore row + new dispatchPolicies row) and §8 amended | `architecture.md` §3 Layer 2, §8; `src/ui/bindings/dispatchPolicies.ts` |
| F4 import phase guard | **In flight (Task 43)**: human chose guard now; `handleImportPuzzle` gains the confirm-reset-player phase-guard pattern + pinned defensive test | Task 43 |
| F5 symmetries relocation | **Resolved 2026-12-27 (Task 44 accepted)**: human chose relocation — format v4 retires the wire-format `symmetries` field (v4 rejoins the legacy path, versions {1,2,4}; v3 parses permanently, its selection restored on import); the builder-snapshot wrapper owns the selection beside `mode` (wrapper stays version 1; v3-era snapshots migrate through the embedded-puzzle fallback); bundled puzzles + e2e fixture at v4. Full gate green (1672 unit, 23/23 e2e). `architecture.md` §3/§7/§8/§10/§12, README, `future_considerations.md` amended | Task 44; `architecture.md` §10 |
| F6 visual baselines | **Resolved 2026-12-27**: human accepted manual verification as the price of restyles; §12's non-goal rationale amended to record the F6 collision and the revisit trigger | `architecture.md` §12 |
