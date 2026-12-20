# Builder Symmetry Enforcement — Design

Working material — not part of the live doc set (`architecture.md` + `future_considerations.md`).
Date: 2026-12-14. Status: **approved for implementation — D1 (all-black guard), version 3, the
six-kind basis, and the §10 aria-pressed ride-along confirmed by the human, 2026-12-20;
dispatching in §11 order.**

---

## 1. Scope

The Builder gains symmetry enforcement for design-mode cell toggling:

- Six selectable symmetries: **180° rotational**, **90° rotational**, **mirror across the
  horizontal center line** (top↔bottom), **mirror across the vertical center line**
  (left↔right), **mirror across the top-left→bottom-right diagonal**, **mirror across the
  top-right→bottom-left (anti-)diagonal**.
- Activating 90° implies 180° (a theorem of the closure, surfaced in the UI — §4).
- Changing the filledness of a cell in design mode automatically applies the same change to
  every cell related to the clicked cell by the active symmetries.
- The multi-cell change is **atomic with respect to the future undo implementation** (§7).
- The active selection is gated (like grid resizing, but stricter — §2), defaults to **none**,
  and **persists both in the builder `localStorage` snapshot and in the incomplete export
  format** (§8).

Non-goals: retroactive enforcement on an existing pattern; symmetry applied to letters,
markers, or anything outside design-mode cell toggling; new toolbar layout work beyond one
button row.

## 2. Decisions on record

From the human, this round:

| # | Decision |
|---|---|
| D1 | Guard for *changing* the active set: the user questioned allowing carved whites ("I don't know how it would be possible…"). Resolved to the **all-black-grid guard** — every cell must be black. Stricter than resizing's `BuilderState.isBlank` (which ignores black/white cells). **Confirmed by the human, 2026-12-20.** Rationale: a symmetry change never rewrites the grid, so the loose guard is mechanically possible but yields a half-old/half-symmetric pattern; the strict guard matches the mental model "pick the symmetry, then carve". |
| D2 | Default active set on fresh/reset/imported-complete builders: **none**. |
| D3 | Persistence: **both** `localStorage` and the incomplete export format — one mechanism: the field rides the incomplete puzzle shape, and the builder snapshot embeds that shape (§8). |
| D4 | "Horizontal mirror" = mirror **across the horizontal center line**: `(r, c) → (n−1−r, c)` (top↔bottom flip), matching the axis-naming reading of the diagonal kind. |
| D5 | Basis set: **six kinds — every reflection of the square's symmetry group is nameable** (amended 2026-12-20 by the human, overriding the lead's four-kind recommendation: vertical-only and anti-diagonal-only patterns are wanted). The expressibility table is §4. |
| D6 | Implications are **surfaced in full, not case-by-case** (2026-12-20, generalising the human's 90°⇒180° requirement after their non-orthogonality question): `effective` = the generated group's named kinds (every implied button reads pressed); a control is **locked** iff toggling it would not change the generated group. See §4 (inventory of which selections imply what) and §9. |

From the pre-decided record (`future_considerations.md` "Undo" + "Format versioning"):

- Undo operates on committed intents; **one dispatch = one undo step**. Atomicity is achieved
  by keeping the multi-cell change inside a single `toggle-design-cell` dispatch (§7).
- A format version that *changes fields* takes a **parallel-parser shape**. Adding the
  `symmetries` field is a field change → **version 3** (§8).

## 3. The symmetry abstraction — `src/domain/grid/Symmetry.ts`

New module, Layer 0 (`domain/grid/`, beside `Grid`/`WordTopology`). Pure, framework-free,
imports only sibling domain modules (`Row`, `Col`, `GridSize`, `CellKey` for dedupe keys).
No `domain/brand` import — it mints coordinates through `Row.of` / `Col.of` only.

```ts
export type SymmetryKind =
  | 'rot-180'
  | 'rot-90'
  | 'mirror-horizontal'
  | 'mirror-vertical'
  | 'mirror-diagonal'
  | 'mirror-anti-diagonal';

// Minimal cell extent — structurally { row: Row; col: Col }, so CellCoord
// satisfies it with no cast (the WordGeometry/WordExtent idiom).
export type CellExtent = { row: Row; col: Col };

export const Symmetry: {
  isKind(value: unknown): value is SymmetryKind;   // the parser's validation predicate
  effective(active: readonly SymmetryKind[]): SymmetryKind[];
  apply(kind: SymmetryKind, size: GridSize, cells: readonly CellExtent[]): CellExtent[];
  closure(active: readonly SymmetryKind[], size: GridSize, cells: readonly CellExtent[]): CellExtent[];
};
```

Contracts:

- **`isKind`** — total over `unknown`; true iff the value is one of the six literals. The
  single external gate: `domain/format/v1.ts` validates the persisted field through it.
- **`effective(active)`** — the implication owner, generalised (2026-12-20): returns **every
  named kind contained in the group generated by the selection** — the closure of the six
  coordinate maps under composition, to a fixpoint of at most 8 maps, reporting which of the
  six named symmetries that generated group contains. Order-insensitive in, canonical order
  out (`['rot-180', 'rot-90', 'mirror-horizontal', 'mirror-vertical', 'mirror-diagonal',
  'mirror-anti-diagonal']`). The 90°⇒180° rule is the simplest instance: the group generated
  by {90°} contains 180°. Other instances: perpendicular mirror pairs (`h+v`,
  `diagonal+anti-diagonal`, `rot-180+h`) generate each other's fourth reflection; 45°-offset
  mirror pairs (e.g. `h+diagonal`) generate a 90° rotation and hence the **full group** —
  two mirror clicks can enforce all eight symmetries, including reflections never selected.
  `effective` exists so the UI's pressed-state is honest about *what will be enforced* and so
  the implication rule has one owner; it is also what `closure` applies (below), so the
  enforcement and the display can never disagree.
- **`apply(kind, size, cells)`** — **monotone**: returns the input collection ∪ the image
  collection, deduped through `cellKey` (`domain/grid/CellKey.ts`, the single owner of the
  two-part key format). Coordinate maps (`n = Number(size)`):
  - `rot-180`: `(r, c) → (n−1−r, n−1−c)`
  - `rot-90`: `(r, c) → (n−1−c, r)` — the direction choice is immaterial: the *closure* under
    either 90° form is the same set (they are inverses); document, don't parameterise.
  - `mirror-horizontal`: `(r, c) → (n−1−r, c)` (D4)
  - `mirror-vertical`: `(r, c) → (r, n−1−c)` (left↔right flip)
  - `mirror-diagonal`: `(r, c) → (c, r)` (transpose across the TL→BR diagonal)
  - `mirror-anti-diagonal`: `(r, c) → (n−1−c, n−1−r)` (across the TR→BL anti-diagonal)
  - Image coordinates are minted via `Row.of` / `Col.of` — always in range for a square grid
    of the given size, so `of`'s throw-is-a-bug contract holds.
- **`closure(active, size, cells)`** — the enforcement-site primitive: the least fixpoint of
  applying each kind of **`effective(active)`** (the implication is applied here, so no caller
  can forget it) repeatedly over the growing set until no new cell appears. Termination is
  trivial: the set grows monotonically and is bounded by the grid's cell count; for a single
  seed cell the orbit is at most 8 (the order of the square's symmetry group). Includes the
  input cells. `closure([], …)` returns the input unchanged — the no-symmetry default is
  behaviour-identical to today's toggle by construction.

Why `GridSize` and not `Grid` as the parameter: only `n` feeds the coordinate maps — minimal
input, the same reasoning as `WordGeometry`'s minimal word extent.

**Deliberate: not on `CellCoord`.** `CellCoord`'s only minter is `Grid.tryCoord`
(architecture.md §2) and `Symmetry` may not import `domain/brand`. `CellExtent` is the
structural escape: `CellCoord` (the intent payload type) satisfies it with no cast, and the
reducer's downstream writes (`Grid.updateCells`) take plain `Row`/`Col` anyway — no re-mint
ever needed on this path.

## 4. Expressible patterns (why the basis is six)

The active set is a *selection vocabulary*, not a generator list. With all four reflections
plus both rotations nameable, **every subgroup of the square's symmetry group is directly
expressible** — no pattern style requires dragging an unwanted symmetry along:

| Goal pattern | How |
|---|---|
| none | (empty set) |
| 180° only | activate `rot-180` |
| 90° (⊇ 180°) | activate `rot-90` |
| horizontal-mirror only | activate `mirror-horizontal` |
| vertical-mirror only | activate `mirror-vertical` |
| TL→BR diagonal only | activate `mirror-diagonal` |
| TR→BL anti-diagonal only | activate `mirror-anti-diagonal` |
| both diagonals (+ 180° falls out) | activate `mirror-diagonal` + `mirror-anti-diagonal` — composition across the two diagonals *is* the 180° rotation |
| horizontal + vertical (+ 180° falls out) | activate both — their composition is 180° |
| horizontal + 180° (⇒ vertical too) | activate `mirror-horizontal` + `rot-180` — 180°∘horizontal *is* the vertical mirror |
| full (all 8) | activate `rot-90` + any one mirror, **or any two mirrors whose axes meet at 45°** (e.g. `mirror-horizontal` + `mirror-diagonal`) |

Every row is a *selection → generated group* fact. The selection is never the whole story:
the enforced pattern is always the group generated by the selection, and three selection
shapes generate more than they name — perpendicular mirror pairs (and rotation+mirror pairs)
gain the fourth rectangle reflection; 45°-offset mirror pairs gain a 90° rotation and with
it the entire group. **This is surfaced, not hidden:** the VM lights every implied button as
pressed and locks every control whose toggle would not change the generated group (§9), so a
user who clicks `horizontal + diagonal` sees all six buttons go pressed, the four unclicked
ones locked — the UI tells them their two clicks already enforce everything. Recorded as the
generalisation of the human's own 90°⇒180° requirement; no selection combination can express
a non-group.

Generator-redundancy, kept on record: as *generators* the six are heavily redundant (any two
distinct reflections generate the rotations; `rot-90` + one mirror generates everything).
The buttons exist despite that redundancy because the basis is a naming vocabulary, and
each single-reflection pattern — including vertical-only and anti-diagonal-only — is a
legitimate user goal (human decision D5, 2026-12-20).

## 5. State model — `src/builder/state/state.ts`

`BuilderState` gains one field:

```ts
symmetries: SymmetryKind[];   // the raw user selection — NOT the effective set
```

- **Raw, not effective.** If state stored the effective set, deselecting 90° could not know
  whether 180° was independently chosen. The raw set is the ground truth; `Symmetry.effective`
  derives the enforced set, so state can never hold a non-normalised *enforcement* view by
  construction. Array order is semantically irrelevant (both `effective` and `closure` are
  order-insensitive); serialisation writes the stored order.
- `BuilderState.blank(size, key)` mints `symmetries: []` (D2). `AppState.blank` and builder
  reset flow through it — no other minter.
- The field is Builder-session configuration, the same class as `mode`/`displacedClues`, and
  is **not** part of `Puzzle`. `BuilderState.isBlank` does not consult it (configuration is
  not work).

## 6. Intents & reducers

### New intent (`builder/state/intents.ts`)

```ts
| { target: 'builder'; kind: 'set-symmetries'; symmetries: SymmetryKind[] }
```

Full-set dumb write, the `set-marker` shape (facade computes the toggle, reducer guards and
writes). The kinds are trusted internal data — the only minter is the facade's fixed button
set, so no validation layer exists on this path (the external gate is the file parser, §8).

### `handleSetSymmetries` (`builder/state/internal/designMode.ts`)

Mirrors `handleChangeGridSize`'s guard family:

- `state.mode !== 'design'` → state unchanged (defensive; mirrors the resize handler).
- `!Grid.isAllBlack(state.puzzle.grid)` → state unchanged (D1).
- Otherwise `{ ...state, symmetries: intent.symmetries }`. Cursor and sub-mode are untouched
  — unlike a resize, this changes nothing about the canvas.

`Grid.isAllBlack(g): boolean` is added to `domain/grid/Grid.ts` (`g.every(row =>
row.every(c => c.black))`) — the predicate is the inverse of the `Grid.black(size)` mint and
belongs to the grid-accessor owner. All-black implies no letters, words, or chains, so it is
strictly stronger than `isBlank`; it is the whole guard, no `isBlank` conjunction needed.

### `handleToggleDesignCell` — the orbit expansion

Same handler, same intent kind, same payload (a single `CellCoord` — the *clicked* cell). New
body shape:

1. Read the clicked cell; `targetBlack = !currentCell.black`; `newCell = targetBlack ?
   Cell.black() : Cell.white()` — identical per-cell semantics to today.
2. `orbit = Symmetry.closure(state.symmetries, state.puzzle.gridSize, [intent.cell])` — the
   clicked cell is in the orbit; `symmetries: []` degenerates to today's single-cell toggle
   byte-for-byte.
3. **Mirror-the-change, not per-cell toggle:** every orbit cell is set to `newCell`'s
   filledness — the change is replicated, related cells do not flip independently. Per-cell
   toggling is rejected (§12) because it *breaks* the invariant "cells related by the active
   symmetries have equal filledness" instead of restoring it.
4. **Already-matching cells are skipped:** an orbit cell whose current filledness equals the
   target keeps its object untouched. This filter is load-bearing twice over —
   `Cell.setMarker`'s "markers on standalone words' cells are user data" rule extends to this
   path (a white orbit cell keeps its letters and markers; only filledness is symmetry's
   business), and untouched rows keep their reference in `Grid.updateCells`' structural
   sharing. Cells that *do* change get the fresh `Cell.white()`/`Cell.black()` — content
   erased, exactly the existing single-cell toggle semantics.
5. One `Grid.updateCells` with the filtered updates (the clicked cell always differs, so the
   list is never empty), then the existing `WordDerivation.derive` + `reconcileWords` +
   `Numbering`/`ChainValidation` safety net, once, then `cursor: null`. No other line of the
   handler's contract changes.

**Invariant to protect in review:** the expansion lives entirely inside the reducer. Nothing
may implement it as a facade-side loop of per-cell intents, and no per-cell intent kind may
appear — either would shatter the undo atomicity (§7) and multiply the reconciliation passes.

## 7. Atomicity with respect to undo

The pre-decided undo model (`future_considerations.md` "Undo") is snapshot-per-dispatch:
reducers are not reversible, but a stored past state pops on undo, and **every dispatch is one
undo step** ("grid undo is per-keystroke… one step = one keystroke holds… since every dispatch
is one step").

The symmetry expansion needs no new machinery because it *is* one dispatch: one
`toggle-design-cell` intent → one reducer pass → one next state whose grid differs in up to 8
cells → one future snapshot → one undo step rewinding all of them together. The
`reconcileWords` toasts (destroyed/survived words) are emitted once per dispatch, so they
cannot multiply either.

Two consequences recorded for the eventual undo round:

- The undo pre-decision list gains one line: *design-mode toggles under active symmetries are
  one step, however many cells moved — the multi-cell write is one intent by design
  (2026-12-14, this document).*
- Nothing about the drafts interplay changes: the symmetry buttons are not a draft site.

## 8. File format & persistence

The active selection rides the **incomplete puzzle shape** — the `displacedClues` precedent:
a Builder-only concept, persisted as a top-level field of incomplete files, absent from
complete files. Both persistence surfaces are then one mechanism, because the builder
`localStorage` snapshot already embeds `serializeIncompleteShape` output.

### Version 3 (per the recorded parallel-parser pre-decision)

`domain/format/v1.ts`:

- `parsePuzzleShape` accepts `version ∈ {1, 2, 3}`. Versions 1/2 parse exactly as today (their
  unknown-field rejection continues to reject a `symmetries` key — old versions never wrote
  one). The v3 branch is its own parse path sharing the existing sub-validators
  (`validateGrid`, `validateWords`, chain/clue checks) — the "parallel-parser shape" the
  format-versioning pre-decision requires, not conditionals threaded through the v2 path.
- **v3 incomplete:** `symmetries` is a **required** array (matching `displacedClues`, which is
  required on incomplete; the app always writes it, possibly `[]`). Validation: array; every
  element passes `Symmetry.isKind`; no duplicates (strict, the displacedClues-id precedent);
  empty array valid. Failures read in the module's existing diagnostic voice, e.g.
  `symmetries is malformed.` / `Duplicate symmetry kind: "rot-180".`
- **v3 complete:** must **not** include `symmetries` (the mirrored displacedClues rule, same
  message shape: "Complete puzzles must not include symmetries.").
- `serializeIncompleteShape` gains the field and the parameter:
  `serializeIncompleteShape(p, displacedClues, symmetries: readonly SymmetryKind[])`.
  `serializeCompleteShape` is signature-unchanged. Both write `version: 3` — uniform current
  version, so "the app writes v3" stays one sentence. Byte cost: the version literal on
  complete exports changes; nothing semantic.
- Parse result gains `symmetries: SymmetryKind[]` on the ok branch — parsed values for
  incomplete, `[]` for complete (the `displacedClues: []` convention for the absent side).
  Consumers ignore it where irrelevant (every Player path).

`domain/format/v1Json.ts`: `serializeIncomplete(p, displacedClues, symmetries)` passes the new
parameter through.

### Call sites (complete inventory, grepped)

| Site | Change |
|---|---|
| `builder/state/internal/importExport.ts` — `handleExportIncomplete` | passes `state.symmetries` to `serializeIncomplete` |
| `builder/state/internal/importExport.ts` — `executeImport` | restores `symmetries: result.symmetries` into the new BuilderState (incomplete files carry it; a complete import yields `[]`) |
| `ui/bindings/persistenceCodec.ts` — `serializeBuilderSnapshot` / `parseBuilderSnapshot` | passes `state.symmetries` in; `BuilderSnapshot` gains `symmetries: SymmetryKind[]` read from the parse result. The wrapper's own shape (`version: 1, kind, puzzle, mode`) is untouched — the field lives inside the embedded puzzle |
| `ui/bindings/boot.ts` — snapshot restore | `symmetries: snapshot.symmetries` on the restored builder |

Backward compatibility: old snapshots embed v2 incomplete puzzles → the v2 path returns
`symmetries: []` → default D2. Old exported files likewise. No wrapper version bump, no
migration code. The seven `puzzles/*.json` samples stay v2 and keep parsing (pinned by the
existing suite).

### Why not extend v2 in place

Rejected (§12): the pre-decision in `future_considerations.md` is that a field-changing
version takes a parallel parser, and the only reader ever skewed from the writer is a stale
browser tab; the strict unknown-field rule would otherwise silently whitelist a v2 that means
two different schemas depending on build age.

## 9. Bindings & UI

### View-model (`ui/bindings/viewmodels/builderVM.ts`)

`BuilderToolbarVM` gains:

```ts
symmetry: {
  active: SymmetryKind[];    // Symmetry.effective(state.symmetries) — the generated group's named kinds; drives pressed-state
  canChange: boolean;        // Grid.isAllBlack(state.puzzle.grid) — the D1 gate
  locked: SymmetryKind[];    // kinds whose toggle would not change the generated group — drives per-control disable
};
```

`active` is the *effective* set, so implied symmetries honestly read pressed: under 90° the
180° button is lit; under `horizontal + diagonal` all six are lit. `locked` is the
generalised implication lock: `k ∈ locked ⟺ k ∈ Symmetry.effective(raw \ {k})` — one rule
covering both directions (you cannot remove a kind the rest of the selection still
generates, and you cannot add a kind the selection already generates). Under `rot-90` alone
only 180° is locked; under `horizontal + diagonal` the four unclicked kinds are locked while
the two clicked ones stay freely removable (removing either genuinely shrinks the group).
`canChange` deliberately mirrors the existing `canChangeGridSize` derivation shape (gate
fact only, no mode term — the reducer's mode guard is the backstop, the same split the
grid-size control already has; the inherited quirk — enabled-looking controls that dead-click
in fill mode — is noted, not widened).

### Facade (`ui/bindings/builderFacade.ts`)

`BuilderToolbarActions` gains `toggleSymmetry(kind: SymmetryKind): void`. The `set-marker`
idiom: read the raw selection from `appStore.getBuilder().symmetries`; if the kind is locked
— `kind ∈ Symmetry.effective(raw \ {kind})`, the same predicate the VM renders — return
without dispatching (the control is disabled; this is the defensive backstop); otherwise
add if absent / remove if present and dispatch `{ kind: 'set-symmetries', symmetries: next }`.
Insertion order preserved; order is semantically irrelevant (§5).

### Component (`ui/builder/BuilderToolbar.svelte`)

One new row after `GridSizeControl`, the marker-button pattern: a component-local list
`[{ kind, label }]` with labels `180°` / `90°` / `Horizontal mirror` / `Vertical mirror` /
`Diagonal mirror` / `Anti-diagonal mirror`
(component-local chrome, the `markerButtons` precedent); `btn-sm` pressed/unpressed via the
effective set; `disabled={!vm.symmetry.canChange || vm.symmetry.locked.includes(b.kind)}` —
presentational branching on VM facts, nothing more. The
disabled-with-non-empty-grid hint reuses the `GridSizeControl` copy shape ("Disabled — clear
the grid first.") and renders **once at row level, only when `!vm.symmetry.canChange`** — a
locked button on a changeable grid carries no hint (its pressed+disabled state is
self-explanatory per D6, and "clear the grid" would be a lie for a lock). Each button carries
`aria-pressed={active}` — see §10.

### A11y note

The symmetry buttons announce their pressed state via `aria-pressed` (new code should not
inherit the colour-only gap). Focus/ring conventions: standard `.btn` recipe, nothing new.

## 10. Approved ride-along (human, 2026-12-20)

`BuilderToolbar.svelte` is already in this change's inventory, and its four marker buttons +
two mode buttons are pressed-state toggles signalled by colour only — the same gap the new
symmetry buttons would widen. **Approved: add `aria-pressed` to those six existing buttons in
the same file, in Task 8.** Value sources — the same VM facts the colour classes already
branch on: marker buttons `aria-pressed={vm.markerFlags[axis] === separator}`; Design
button `aria-pressed={vm.mode === 'design'}`; Fill button `aria-pressed={vm.mode === 'fill'}`.
Nothing else changes: no logic, no visible text, no styling. Safety proof: attribute-only —
e2e locators match by accessible *name*, which `aria-pressed` does not alter, so the existing
unit/e2e suites must pass without a single edit; that unchanged-pass is the verification.

## 11. Task decomposition (dispatch order)

Each task lists its files and the concrete test cases. **Per-task verification:**
`npx vitest run <paths>` + `npx eslint <paths>` + `npm run typecheck`. The full
`npm run lint` (which includes `knip --production`) and `npm run ci` run **only at
integration, after Task 8** — intermediate task states deliberately contain exports whose
consumers land in later tasks (`isKind`'s consumer is Task 5's parser; `effective`'s are
Tasks 3/4/8), so knip is legitimately red mid-sequence and must not be run per task.
All tasks run under the standing constraints: architecture.md §2/§4 rules verbatim
(brand-ban, layer matrix, no non-null assertions, `noUncheckedIndexedAccess` — no indexed
access without a guard), named types exactly as specced here, no exports beyond the spec
(knip gates production-dead exports — at integration).

**Task 1 — `domain/grid/Symmetry.ts` + `test/domain/grid/Symmetry.test.ts`.** No dependencies.
Tests: each of the six kinds' coordinate maps on a fixed size; `apply` is monotone (input
included) and dedupes; `effective` is the generated group's named kinds — `['rot-90']` →
`{rot-180, rot-90}`, a single mirror → itself alone, `['mirror-horizontal','mirror-vertical']`
→ the 4-element set with `rot-180`, `['mirror-horizontal','mirror-diagonal']` → all six,
`['mirror-diagonal','mirror-anti-diagonal']` → 4-element with `rot-180`,
`['rot-180','mirror-horizontal']` → 4-element with `mirror-vertical`; canonical order out;
`closure` on the empty set returns input; single-cell orbits for each single kind (incl.
odd-grid centre self-image under `rot-180`/`rot-90`, diagonal/anti-diagonal fixed points);
`mirror-horizontal`+`mirror-vertical` yields the 4-cell orbit (with the 180° images falling
out of the closure); `mirror-diagonal`+`mirror-anti-diagonal` likewise yields the 4-cell
orbit; `rot-90`+`mirror-horizontal` yields the full 8-cell orbit; `mirror-horizontal`+
`mirror-diagonal` likewise yields the full 8-cell orbit (the 45°-pair group-generation
theorem); `rot-90` alone already yields the 180° image (the implication theorem);
`closure` applies `effective` (raw `['mirror-horizontal','mirror-diagonal']` behaves as the
full six-kind group).

**Task 2 — `Grid.isAllBlack` + cases in `test/domain/grid/Grid.test.ts`.** No dependencies.
Tests: true for `Grid.black(size)`; false for one white cell; false for a letterless grid
with a single white cell (the `isBlank`-divergence pin).

**Task 3 — state + intent + guard.** `builder/state/state.ts`, `intents.ts`, `reducer.ts`,
`internal/designMode.ts` (`handleSetSymmetries` only); tests in
`test/builder/state/state.test.ts`, `reducer.test.ts`, `internal/designMode.test.ts`.
Tests: blank mints `[]`; `set-symmetries` writes the set on design-mode + all-black; no-ops
in fill mode; no-ops when any cell is white; cursor/subMode untouched on success.
The new `BuilderState` field breaks compile at every test fixture that constructs the state
as an object literal — each gains `symmetries: []` mechanically (compile-error-driven); the
production minters need nothing (`BuilderState.blank` covers `AppState.blank` and builder
reset; `boot.ts`'s literal is Task 6's).

**Task 4 — toggle orbit expansion.** `internal/designMode.ts` (`handleToggleDesignCell`
only); tests in `internal/designMode.test.ts`. Tests: empty active set → single-cell toggle
(parity with pre-change behaviour — same grid, same events); `rot-180` click sets the partner
to the clicked cell's new filledness both directions (black→white and white→black); an orbit
cell already in the target state is untouched (letter/marker survive); a changed orbit cell's
content is erased (parity with single-cell semantics); `rot-90` click produces the 4-cell
orbit; reconciliation events emitted exactly once for a multi-cell orbit that destroys a
word; the undo-atomicity shape (one intent → one state, no per-cell intents — pinned by the
handler's structure and asserted by the event count).

Tasks 3 and 4 share `designMode.ts` — **serialise them** (same Senior session or strictly
ordered dispatches).

**Task 5 — format v3.** `domain/format/v1.ts`, `v1Json.ts`; tests in
`test/domain/format/v1.test.ts`. Tests: v3 incomplete round-trips `symmetries` (order
preserved); missing `symmetries` on v3 incomplete fails; unknown kind fails; duplicate kind
fails; `symmetries` on v3 complete fails; `symmetries` on a v1/v2 file fails as unknown
top-level field; `serializeCompleteShape` writes version 3 and omits the field; a sample
v2 file still parses (existing suite covers; re-run); the v1/v2 *rejection* tests are
otherwise unchanged and green — that is the behaviour-preservation proof for this task.
**Anticipated test edits (named, so they are not confused with the preservation proof):**
`it('serializeIncomplete writes version 2')` (v1.test.ts) pins the writer's version and
moves to 3; `it('serializeIncomplete produces exactly the field set specified in
architecture.md §10 …')` gains `symmetries` in its expected field set (the architecture.md
§10 amendment that licenses it is Task 10, same change-set); and the new required third
parameter breaks compile at every test caller of `serializeIncomplete` /
`serializeIncompleteShape` — ~20 sites across `v1.test.ts`, `persistenceCodec.test.ts`,
`persistenceScheduler.test.ts`, `importExport.test.ts` — updated mechanically
(compile-error-driven), passing `[]` or the fixture's selection. One caller needs care, not
mechanics: `persistenceCodec.test.ts`'s `vi.spyOn(v1, 'serializeIncompleteShape')` mock —
its mock implementation must pass the new `symmetries` argument through faithfully, or the
mock silently pins the old two-field shape.

**Task 6 — snapshot + boot.** `ui/bindings/persistenceCodec.ts`, `boot.ts`; tests in
`test/ui/bindings/persistenceCodec.test.ts` and `test/ui/bindings/boot.test.ts`.
Tests: snapshot round-trip carries the selection; an
old-shape blob (v2 embedded puzzle, no field) restores `[]`; boot restore wires the field.
Note for that file pair: their existing `version` references pin the *wrapper* version (1)
or use `version: 2` only inside wrong-version rejection fixtures — both stay valid as-is;
only expected-output pins on the embedded puzzle's version would move (none were found —
verified by grep, 2026-12-20).

**Task 7 — import/export.** `builder/state/internal/importExport.ts`; tests in
`test/builder/state/internal/importExport.test.ts` (extend existing). Tests: exported
incomplete content carries the stored selection; incomplete import restores it; complete
import yields `[]`.

Tasks 6 and 7 depend on Task 5; they are file-disjoint — may run in parallel.

**Task 8 — bindings & UI.** `viewmodels/builderVM.ts`, `builderFacade.ts`,
`ui/builder/BuilderToolbar.svelte`; tests in `test/ui/bindings/builderFacade.test.ts` (VM
derivation + facade toggle semantics). Tests: VM `active` is the generated group (180°
pressed under 90°; all six pressed under `horizontal + diagonal`); `canChange` is the
all-black fact; `locked` follows the generalised rule (only 180° locked under `rot-90`
alone; the four unclicked kinds locked under `horizontal + diagonal`; a lone selected kind
never locked); `toggleSymmetry` add/remove computes the raw next set; toggling a locked kind
is a no-op (no dispatch — e.g. removing `rot-180` under `rot-90`, adding `mirror-vertical`
under `horizontal + diagonal`). **This task also lands the §10 ride-along:** `aria-pressed`
on the four marker buttons and the two mode buttons (value sources in §10). No new unit
tests are possible for it (no component harness exists); its verification is that every
existing suite passes without a single edit, and the component's full wiring — symmetry row
and pressed states — is e2e-pinned (Task 9).

**Task 9 — e2e.** Extend `e2e/builder`: in the design-mode journey, click the "180°" button,
click cell (0, 0) — labelled "Row 0, column 0, blocked"; the default blank builder grid is
15×15 (`GridSize.DEFAULT`), so assert cell (14, 14) — the 180° partner — reads `empty`
(labels only, zero `data-testid`, per §12 of the architecture doc). Assert the pressed and
disabled states through the locator system (`getByRole('button', …)` with `pressed` /
`disabled` — these ride the `aria-pressed` and `disabled` attributes Task 8 lands): the 90°
button reads pressed and the 180° button reads pressed+disabled once 90° is on. Fold a
reload assertion into the existing autosave journey: the 180° button still reads pressed
after reload. Runs: `npm run test:e2e` (needs the production build; local one-time
`npx playwright install chromium`).

**Task 10 — doc amendments (lead-owned, not dispatched).** `architecture.md`: §3 Layer 0
grid-row entry (`Symmetry`), §7 BuilderState shape + `BuilderIntent` kind list, §8 builder
snapshot note, §10 format section (v3 + sample-file note), §11 `BuilderToolbar` row;
`future_considerations.md`: the undo pre-decision line from §7 above. Then this document's
status line flips to "implemented" with the resolution summary.

## 12. Rejected alternatives (on record)

| Alternative | Why rejected |
|---|---|
| Loose guard (`isBlank`, the resize guard) | Mechanically possible (a symmetry change rewrites nothing) but admits a half-old/half-symmetric pattern; the human's reading of "empty" is the all-black canvas. **Rejected by the human, 2026-12-20 — the all-black guard stands** (had it been chosen, the only change would have been the predicate in `canChange` and the reducer guard). |
| Per-cell toggle semantics (each related cell flips its own state) | Breaks the symmetry invariant instead of restoring it whenever the current pattern is not already symmetric; also destroys data on already-matching cells. Mirror-the-change is the only semantics under which "cells related by the active symmetries have equal filledness" is a maintained invariant. |
| Storing the effective set in state | Deselecting 90° could not know whether 180° was independently chosen; the implication rule would live at the write site instead of one deriving function. |
| Extending v2 in place (optional field, no version bump) | Contradicts the recorded format-versioning pre-decision ("a future v3 that does change fields should take a parallel-parser shape"); the only reader/writer skew is a stale tab, and strict unknown-field rejection would then mean two schemas under one version number. |
| `toggle-symmetry { kind }` granular intent, reducer computes the set | Defensible, but the house precedent for state-dependent toggles is facade-computed (`set-marker`: "toggle semantics in the facade, reducer is dumb write"). Full-set dumb write also makes the persisted value exactly what the user chose, visible in one place. |
| Buttons show the raw selection only (lighting only the 90°⇒180° special case) | Inconsistent with the human's own 90°⇒180° requirement once the six-kind basis is admitted: perpendicular and 45°-offset mirror pairs generate unselected symmetries, and a UI that leaves those unlit shows a *selection*, not the pattern that will be enforced. Generalised 2026-12-20: `effective` = the generated group's named kinds (all implied buttons pressed), and the lock rule `k ∈ effective(raw \ {k})` covers remove-implied and add-already-implied in one predicate (§9). |
| Restricting selections to "independent" sets (disallowing non-orthogonal combinations) | Fights the requested semantics ("active symmetries can then be applied one after another") and shrinks the expressible vocabulary below the six-kind basis the human chose; the composition consequences are surfaced instead (§4). |
| Both diagonals (or six kinds) in the basis | Considered and recommended by the lead (generator-redundant; the two extra single-reflection styles are rare in practice); **overridden by the human, 2026-12-20** — vertical-only and anti-diagonal-only are wanted, so the basis is six (D5). Kept here as the honest record of the rejected recommendation. |
| Symmetry applied to markers or letters | Out of scope by request ("changing the filledness of a cell"); markers are user data, explicitly untouched by the skip filter. |

## 13. Lead re-audit (2026-12-20, pre-dispatch)

Re-verified against the code, not memory. Conclusion: **no reinvention, no boundary weakening,
no architectural damage; three residuals declared below, none structural.**

Reuses confirmed: coordinate maps are new (no reflection math exists in `src/`), but dedupe
goes through `cellKey` with the established keyed-`Set` idiom (`ChainCells`,
`WordTopology.partOfRunCells`); the cell parameter is the `WordGeometry`/`WordExtent`
minimal-extent idiom, not a new brand; the bulk write is `Grid.updateCells`, not a `setCell`
loop; `Grid.isAllBlack` has no existing counterpart (`Puzzle.isBlank` ignores black/white;
`whiteGrid` is a test-only fixture); the intent is the `set-marker` facade-toggle idiom;
persistence rides `serializeIncompleteShape` the displacedClues way (no new blob or wrapper
field); format v3 reuses the displacedClues field pattern and the existing sub-validators.
No new toast reasons, events, or state surface beyond one field + one intent kind.

Boundaries confirmed: `Symmetry.ts` is Layer 0, imports only `Row`/`Col`/`GridSize`/`CellKey`,
never `domain/brand` (verified: `intBrand('Row', 0)` carries no max, so image minting through
`Row.of`/`Col.of` cannot throw), acyclic (`format`'s import of it runs the same direction as
its existing grid/word/chain imports). `tools/boundaries.js` needs no edit (Symmetry is not a
brand owner). The facade's raw-state read is the established `setMarker`/`clickCell` pattern;
no raw getter reaches a component. The Player is untouched throughout.

Residuals, declared:

1. The `canChange` gate omits mode, replicating the pre-existing `canChangeGridSize` quirk
   (fill-mode blank grid can present an enabled-looking dead control). The honest fix forces a
   copy decision on the disabled hint, so it is recorded (§9), not smuggled in.
2. `effective`'s composition fixpoint is the most algorithmically dense code `domain/grid`
   will hold; bounded at 8 maps, unit-pinned, and deliberately **not** abstracted into a
   generic transform/group framework.
3. Implied-but-unclicked buttons render pressed+disabled (D6) — first-time surprising, the
   honest rendering of group semantics, documented in §4.

Also checked clean: state purity (`symmetries` is config, the `mode` class — headless
consumer test passes), drafts rule (instant commit), undo pre-decisions (one dispatch, one
step), structural sharing (the skip filter preserves untouched row references, supporting the
planned incremental VM derivation), copy-home (no new interaction copy below the VM layer),
knip (all new exports consumed by Tasks 5/8; the full gate runs at integration).

## 14. Verification (whole change)

- `npm run ci` (lint incl. `madge` + `knip --production`, `svelte-check`, vitest, build,
  Playwright) — the single gate definition.
- Behaviour-preservation spot checks: the no-symmetry toggle parity test (Task 4) and the
  unchanged v1/v2 rejection suite (Task 5) are the proofs that default-state behaviour did
  not move; both must pass without editing any pre-existing test.
