# angryphrase — Orphan-Detection Plan (knip, production mode)

# angryphrase — Orphan-Detection Plan (knip, production mode)

**Status:** executed and closed 2026-12-04 — resolution at `knip_orphan_resolution.md` (same directory); all 24 baseline findings migrated, zero sanctioned exceptions, `knip --production` wired into `npm run lint`. One mid-round human decision beyond this plan: the `deriveActiveClueBannerVM` `puzzle: null` arm was narrowed away (see the resolution's Decision section). The leftover findings list is empty. This file is retained as working material per §14; it may be retired. **Original plan text below.**

**Status (original):** plan only, nothing executed. Human decision on record 2026-12-04: full integration — wire the tool in and triage every current finding. Execution awaits the human's go. Author: lead. Companion rules live in `architecture.md` §4 once this lands; this file is working material for the round and may be retired after the resolution write-up exists.

## 1. The failure mode and the precedent

2026-12-04: making the builder's fresh canvas all-black left `Grid.blank` with zero non-test consumers (106 test uses, no `src/` uses). The orphan shipped green — typecheck, lint and all 1442 tests passed — because nothing in the toolchain measures *who consumes an export*. It was caught by human review, not by machinery, and closed by removing the constructor and moving the all-white fixture shape to `test/helpers/whiteGrid.ts`.

The class is mechanical: "an export of `src/**` whose consumers are all outside the production entry graph." A mechanical class gets a mechanical detector, in the same spirit as the ESLint boundary matrix (§4's allowlist, not convention).

## 2. The tool, and why this one

**knip, `--production` mode.** Production mode analyzes usage from the production entry graph only — test files do not count as consumers — which is exactly the trap `Grid.blank` fell into. An export consumed only by tests fails the check; so does an export consumed by nobody.

Evidence it works on this repo (baseline run 2026-12-04, `npx knip --production`, zero configuration):

- it resolved the Svelte import graph correctly — the only files in its unused-files list are `test/**` and `tools/**` files, no `src/` component was falsely flagged;
- it found 24 real findings (§3) — including `test/helpers/whiteGrid.ts` itself appearing as an unused *file*, which is the expected production-mode behaviour for test files and is configured away in §4.

Rejected alternatives:

- **ts-prune** — unmaintained; no production-vs-test distinction.
- **ESLint `import/no-unused-modules`** — no production-mode story; cannot express "used only by tests" as a failure.
- **A custom boundary-style self-test** — reimplements knip worse; the boundary self-test pattern is right for rules this repo *invented* (the layer matrix), not for a solved general problem.

## 3. Baseline inventory and dispositions

All findings from the 2026-12-04 baseline run, with the intended disposition per finding. Every disposition is verified against the tree at execution time before it is applied — knip is trustworthy but each family gets one manual confirmation of the consumption graph.

### Family A — port factories (5 findings)

`createDownloadPort`, `createFilePickPort`, `createLocalStoragePort`, `createRngPort`, `createUrlLoadPort`.

**Finding:** each port module mints its production singleton in-file (`export const downloadPort: DownloadPort = createDownloadPort();`) and `main.ts` imports the singletons; the factories are imported only by the ports' own test files.

**Disposition — delete the singletons; `main.ts` mints via the factories.** The factory becomes the one form, with a production consumer; the "benign stateless singletons" carve-out in `architecture.md` §3 Layer 4 disappears instead of gaining a new test-coupling sanction. `main.ts` is the composer — construction at the composition root is the cleaner reading of the layer diagram, and the ports' stateless contract (`§3` Layer 4: "every method is self-contained over per-call locals") makes this a behaviour-invariant rewiring. Port test files are untouched (they already import the factories).

Files: `src/ports/*.ts` (5, delete the `export const …Port` lines), `src/main.ts` (import + call the 5 factories).

### Family B — view-model sub-derive functions (8 findings)

`deriveBuilderToolbarVM`, `deriveDisplacedCluesPanelVM`, `deriveBuilderSubModeBannerVM` (`builderVM.ts`); `deriveActiveClueBannerVM`, `derivePlayerCluePanelVM`, `derivePlayerToolbarVM`, `deriveCheckResultVM` (`playerVM.ts`); `deriveToastVM` (`toastVM.ts`).

**Finding:** the facades import only `deriveBuilderShellVM` / `derivePlayerShellVM` (verified 2026-12-04 — `builderFacade.ts:2`, `playerFacade.ts:2`); the seven builder/player sub-derives are composed in-file by their shell derives and imported only by tests.

**Disposition — unexport the seven composed sub-derives; migrate their tests to assert through the shell derives** (`deriveBuilderShellVM(state).toolbar`, `…banner`, `…displacedClues`, `derivePlayerShellVM(state).cluePanel`, `…toolbar`, `…checkResult`, `…banner`). The public surface of `viewmodels/` becomes what the facades actually consume: the shell derives and the VM types. This mirrors the state trees' `internal/` precedent ("tests import from `internal/` freely") without introducing new folders — the sub-derives already live in-file; only their `export` keywords are test-facing.

**`deriveToastVM` is the one candidate for fully-dead code** (the `Grid.blank` shape, not just a dead keyword): toasts are not part of either shell VM, so if verification confirms no in-file composition, the function **and its test** are deleted — the toast facade's own derivation path is what production uses. If verification instead finds an in-file consumer, it takes the unexport disposition above.

Files: `src/ui/bindings/viewmodels/{builderVM,playerVM,toastVM}.ts`, `test/ui/bindings/viewmodels/{builderVM,playerVM,toastVM}.test.ts`.

### Family C — exported types with zero importers (11 findings)

`AppIntent` (`app/state/intents.ts`), `Chain` (`domain/chain/ChainIndex.ts`), `ImportReject` (`player/state/state.ts`), `BuilderGridActions` (`bindings/builderFacade.ts`), `FilePickFailureIntent` (`bindings/filePickActions.ts`), `PlayerGridActions` (`bindings/playerFacade.ts`), `AnagramTileVM` (`viewmodels/anagramVM.ts`), `DisplacedClueEntryVM` (`viewmodels/builderVM.ts`), `CellSeparator` + `GridCellVM` (`viewmodels/gridVM.ts`), `PlayerCluePanelVM` (`viewmodels/playerVM.ts`).

**Finding:** no file imports any of these names. Several are used *in-file* (`AppIntent` narrows the app reducer's switch; `GridCellVM` is the element type of `GridVM.cells`) — for those, the type stays and only the `export` keyword dies. Others may be imported by tests (knip production mode does not count test usage) — same rule as Family B.

**Disposition — unexport each, one line at a time; the compiler and the test run close the accounting.** Any test that imported the name migrates to the still-exported parent type or a structural equivalent. Nothing is deleted unless the type itself proves unreferenced everywhere (`deriveToastVM` is the only deletion candidate in this round).

Files: the 9 files above plus whichever test files import the affected names.

### Closure

The goal state is a **zero-finding baseline**: every finding above ends *migrated* (unexported/deleted/rewired) with a disposition recorded in the resolution write-up, or — only if execution reveals a genuinely intended API surface — *sanctioned* in the knip config with a one-line reason. The "Not addressed" table of the resolution write-up is expected to be empty; a non-empty row requires the human's agreement, per house rules.

## 4. Configuration and wiring

1. **devDependency:** `knip` (pin the major version; the schema-driven config keeps upgrades mechanical).
2. **`knip.json`:** production mode scoped to `src/`:
   ```json
   {
     "$schema": "https://unpkg.com/knip@5/schema.json",
     "production": {
       "entry": ["src/main.ts"],
       "project": ["src/**/*.{ts,svelte}"]
     }
   }
   ```
   Scoping `project` to `src/**` is what silences the expected test/tools noise (all `test/**` and `tools/**` files appear "unused" in production mode by design — they are not part of the production graph; that is the mode working, not a false positive). `ignoreExportsUsedInFile` stays off — exports used only in-file are precisely the finding class this round exists to surface.
3. **Script wiring — after the baseline is clean, never before:** `"lint": "eslint . && madge --circular --extensions ts,svelte src/ && knip --production"`. A red check is never wired into `npm run lint`.
4. **Escape hatch:** per-export exceptions are recorded in the knip config's ignore list with a one-line reason. The default is an empty list. This is the same shape as the brand-owner allowlist in `tools/boundaries.js` — exceptions exist, are mechanical, and carry their reason beside them.

## 5. Documentation amendments (lead-owned, part of the round)

- `architecture.md` §4 — new paragraph: **Production-dead exports.** No export of `src/**` may be production-dead (zero consumers, or test-only consumers). Enforcement: `knip --production`, wired into `npm run lint`; exceptions live in `knip.json` with a reason. The triggering precedent (`Grid.blank`, 2026-12-04) is named so the rule's origin survives.
- `architecture.md` §3 Layer 4 — ports row: the "benign stateless singletons" sentence is replaced by the factory-at-composition-root form.
- `architecture.md` §3 Layer 2 — viewmodels row: the public surface is the shell derives + VM types; sub-derives are in-file.
- `architecture.md` §5/§6 — `main.ts` "instantiates production ports directly" becomes literal (it calls the factories).

## 6. Execution decomposition (dispatch sequence)

Sequenced so no two dispatches share files:

- **5a — config first, report-only:** add the devDependency + `knip.json`; run `npx knip --production`; confirm the finding list matches §3's inventory (the plan and the tool must agree before anything is deleted). No wiring into `lint` yet.
- **5b — Family A (ports):** delete singletons, rewire `main.ts`, port tests untouched. Verifiable in parallel with 5c after 5a (disjoint files).
- **5c — Families B+C together:** they share files (`builderVM.ts`, `playerVM.ts` carry both sub-derives and dead types), so one dispatch: unexports, the `deriveToastVM` verify-then-delete, and the test migrations through the shell derives.
- **5d — wiring + closure:** append `knip --production` to `npm run lint`; final zero-finding proof + full `npm run test` / `typecheck` / `lint` tails; doc amendments (§5 above, lead's); resolution write-up with the per-finding disposition table.

Per-task verification: `npm run test`, `npm run typecheck`, `npm run lint` (pre-wiring), plus `npx knip --production` showing exactly the expected delta — findings may only *decrease*.

## 7. Risks and open questions

- **`deriveToastVM` — delete vs unexport** is the round's one verification-gated fork (§3 Family B). Resolved by reading `toastVM.ts` composition at 5c time; both outcomes are closed by the same dispatch.
- **Port test isolation** — a non-issue by the stateless-port contract, and the port tests themselves pin that contract; if any port test breaks on the singleton removal, that is a statefulness finding to surface, not a test to loosen.
- **knip version drift** — the config is schema-driven; pin the major and let CI catch breaking report changes (the check fails loud, which is the correct direction for a lint gate).
- **Scope guard** — this round touches no behaviour: one production rewiring (`main.ts` port construction), unexports, deletions of dead code, and test migrations that keep every assertion's meaning. Any finding that seems to require a *behaviour* change to close is escalated, not absorbed.
