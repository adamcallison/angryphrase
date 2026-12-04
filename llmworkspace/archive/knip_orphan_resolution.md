# angryphrase — Orphan-Detection Round: Resolution

**Round:** 2026-12-04. **Plan:** `knip_orphan_detection_plan.md` (same directory, working
material). **Human decisions on record:** the plan's full-integration approval
(2026-12-04) and one mid-round escalation resolved below (the banner null-arm).
This write-up follows the plan's §6 decomposition (5a–5d); all four steps landed
the same day.

## Recap and inventory

knip 6.51.1 in `--production` mode (test files do not count as consumers), scoped
to `src/**` via `!`-suffixed patterns in `knip.json`. The baseline run matched the
plan's §3 inventory exactly — 24 findings, no false positives, no unlisted
same-kind sites (the closure grep after the migrations found no leftover
encodings). Inventory with dispositions:

**Family A — port factories (S1–S5).** `createDownloadPort`, `createFilePickPort`,
`createLocalStoragePort`, `createRngPort`, `createUrlLoadPort`: each port module
minted a module-level singleton that `main.ts` imported; the factories were
imported only by the ports' own tests. **Migrated:** singletons deleted (5 sites),
`main.ts` mints via the factories at the composition root.

**Family B — view-model sub-derives (S6–S13).** `deriveBuilderToolbarVM`,
`deriveDisplacedCluesPanelVM`, `deriveBuilderSubModeBannerVM`,
`deriveActiveClueBannerVM`, `derivePlayerCluePanelVM`, `derivePlayerToolbarVM`,
`deriveCheckResultVM`, `deriveToastVM`: composed in-file by their shell derives,
imported only by tests. **Migrated:** all eight unexported; tests assert through
the shell derives (`deriveBuilderShellVM(state).toolbar` & co.,
`derivePlayerShellVM(state).banner/.cluePanel/.toolbar/.checkResult`,
`deriveToastListVM([toast])`).

**Family C — exported types with zero importers (S14–S24).** `AppIntent`,
`Chain`, `ImportReject`, `BuilderGridActions`, `FilePickFailureIntent`,
`PlayerGridActions`, `AnagramTileVM`, `DisplacedClueEntryVM`, `CellSeparator`
(a dead re-export in `gridVM.ts` — consumers import from
`domain/grid/CellSeparator`), `GridCellVM`, `PlayerCluePanelVM`. **Migrated:** the
`export` keyword dies on each; every type stays (all are used in-file). The two
test-file importers migrated structurally: `playerVM.test.ts` re-typed its
fixture param as `Extract<PlayerState, { phase: 'import' }>['lastImportReject']`
(derived from the still-exported state union, cannot drift);
`filePickActions.test.ts` inlined the two-member intent union locally.

## Decision

Per the plan; one fork resolved by verification, one escalated:

- **`deriveToastVM` (S13) — unexport, not delete.** The plan's delete-vs-unexport
  fork resolved by reading the file: `deriveToastListVM` composes it in-file
  (`toasts.map(deriveToastVM)`), so it is not the `Grid.blank` shape. The plan
  pre-sanctioned both outcomes; no human input needed.
- **`deriveActiveClueBannerVM`'s `puzzle: null` arm — escalated, human decision
  2026-12-04: narrow the signature.** Unexporting makes the shell the only
  caller, and the solving state's `puzzle` is structurally non-null — the arm
  became production-unreachable dead code that no test could reach either (an
  unexported function cannot be imported). Keeping the arm unpinned would
  silently unpin a deliberately-pinned defensive branch; keeping the export would
  permanently sanction test-only surface. The human chose the `Grid.blank`
  disposition: input narrowed to `{ puzzle: Puzzle; cursor: Cursor }`, the
  `puzzle === null` early-return deleted, its two test cases deleted. No
  observable behaviour change — production never passed null.
- **Plan inaccuracy found and closed:** §3 Family A claimed "port test files are
  untouched", but `test/ports/rngPort.test.ts` imported and pinned the `rngPort`
  singleton. The pin (a `describe('rngPort singleton')` block) died with the
  singleton it tested; the factory's own contract block is untouched. Recorded
  here as the plan's error, not the code's.

## Design as implemented

- `main.ts` is the sole production consumer of each port factory — the
  "benign stateless singletons" carve-out is gone from the code and from
  `architecture.md` §3 Layer 4.
- The `viewmodels/` public surface is what the facades consume: the shell derives
  and the VM types. Sub-derives and in-file element types are implementation.
- `knip --production` is wired into `npm run lint` after the baseline reached
  zero findings, per the plan's ordering rule.
- `knip.json`: knip 6 shape (`"entry": ["src/main.ts!"]`, `"project":
  ["src/**/*.{ts,svelte}!"]`). The plan's draft used a nested `production` key
  from an older knip; the installed major's actual schema governs. `ignoreExportsUsedInFile`
  stays off; the ignore list starts empty.

## Deliberate behaviour changes

Exactly one, human-approved (see Decision): the banner `puzzle: null` arm
deletion — production-unreachable, observable behaviour unchanged. Test-count
accounting: 1446 → 1443 (−1 the singleton pin, −2 the banner null-arm pins; the
plan's quoted 1442 is an earlier era's figure, not a regression). Every other
change is unexport/delete/rewire with assertions migrated, meanings preserved —
the "(defensive)" pin family survives intact, now asserted through the shell.

## Files

- `package.json` (knip devDep, lint wiring), `package-lock.json`, `knip.json` (new)
- `src/main.ts`; `src/ports/{localStorage,download,filePick,urlLoad,rng}Port.ts`
- `src/app/state/intents.ts`, `src/domain/chain/ChainIndex.ts`,
  `src/player/state/state.ts`
- `src/ui/bindings/{builderFacade,playerFacade,filePickActions}.ts`
- `src/ui/bindings/viewmodels/{builderVM,playerVM,toastVM,anagramVM,gridVM}.ts`
- `test/ports/rngPort.test.ts`,
  `test/ui/bindings/viewmodels/{builderVM,playerVM,toastVM}.test.ts`,
  `test/ui/bindings/filePickActions.test.ts`
- `llmworkspace/architecture.md` (§3 Layer 4 ports row, §3 Layer 2 naming rule +
  viewmodels row, §3 Layer 5, §3 chain row, §4 new "Production-dead exports"
  paragraph, §12 scripts, §13 file map)

## Verification

Run by the lead after both Senior dispatches landed, on the final tree:

- `npm run typecheck` — svelte-check 0 errors, 0 warnings
- `npm run test` — 98 files, 1443 tests, all passing
- `npm run lint` (wired form: eslint + madge + knip) — clean, exit 0
- `npx knip --production` — zero findings, exit 0 (baseline was 24)
- `npm run ci` (the full gate, 2026-12-04) — lint (wired form) + typecheck + 1443
  unit tests + single-file build + 9 e2e journeys, all green. The e2e run is the
  behaviour-preservation proof for the round's one production rewiring (`main.ts`
  port minting): boot, both autosave-reload journeys (`StoragePort`), URL import
  (`UrlLoadPort`), export download (`DownloadPort`) all pass against the built
  artifact.
- Closure walk: grep for each of the 24 old encodings (singleton exports, exported
  sub-derive/type keywords) — none remain; the only surviving textual references
  to port module names are comments naming the modules (which still exist), and
  `lastImportReject` field accesses on state (the field is not the type).
- Accounting closed: 24 findings → 0 migrated + 0 sanctioned; net exports removed:
  5 singletons + 8 functions + 10 type keywords + 1 re-export line.

## Consequence

The `Grid.blank` failure class is now mechanically detected: an export of
`src/**` consumed only by tests (or by nobody) fails `npm run lint`. The escape
hatch is the `knip.json` ignore list with a reason, currently empty. Doc
amendments make `architecture.md` the authoritative spec for the rule (§4).

## Not addressed

| Site | Reason | Landing site |
|---|---|---|
| — | — | — |

(None. Every inventory site S1–S24 was migrated; no deferrals, no sanctioned
exceptions.)
