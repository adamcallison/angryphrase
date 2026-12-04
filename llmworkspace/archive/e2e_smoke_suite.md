# E2E Smoke Suite — Design (pre-UI-overhaul safety net)

Working material per architecture.md §14 — not part of the live doc set. When the
suite lands, §12 of `architecture.md` gains a short "E2E smoke suite" paragraph
(lead's job, in the same change-set).

## 1. Purpose & scope

A small Playwright suite that pins the **wiring between state and DOM** — the one
layer the existing unit suite cannot see — before the UI overhaul rewrites the
components. Logic (domain, reducers, ports) is already pinned by ~30 unit test
files; this suite must not re-pin it. It exists so the overhaul can restructure
`ui/**` freely with a fast, honest signal that user-visible journeys still work.

**Non-goals (deliberate, revisit after the overhaul):**

- No visual/screenshot baselines — the current design is being thrown away;
  multi-viewport screenshot baselines belong *after* the new design lands.
- No layout/class/CSS assertions anywhere, ever (policy §3).
- No per-component DOM tests — those churn with the rewrite.
- Chromium only. WebKit/Firefox join with the post-overhaul visual work.
- No exhaustive flow coverage — 9 journeys, each independently skippable.

## 2. Selector & assertion policy

**Accessible tree only.** The component inventory (architecture.md §11) already
mints rich accessible names; the suite needs **zero `data-testid` attributes**.
This is a deliberate decision: the earlier idea of a `data-testid` convention is
retired — testids would add a second naming system that the overhaul would have
to maintain, while the accessible names are load-bearing for real users anyway
and therefore *should* be what the tests pin.

| Site | Locator |
|---|---|
| Grid cell (r,c) — 0-based coordinates; the accessible name is **1-based** (`Row {r+1}, column {c+1}` — `gridVM.ts` mints display indices) | `getByRole('gridcell', { name: /Row {r+1}, column {c+1}, / })` — clicks land on the nested cell button; the trailing comma guards column-length collisions on larger grids |
| Cell letter assertion | `.toHaveAccessibleName(/letter C/)` or `/empty/`, `/blocked/` |
| Typing into the grid | click a cell (mints typing focus), then `page.keyboard.type(...)` — the grid-first window router makes letters land regardless of focus |
| Builder clue row N | `getByLabel('Clue for N across')` / `getByLabel('Clue for N down')` — after Task 4 (§6); until then, structural: `getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Select clue N across' }) })` |
| Player clue row | `getByRole('option', { name: /Feline pet/ })` — name is `N. clue (pattern)` |
| Toolbar/landing/modal buttons | `getByRole('button', { name: '<visible text>' })`, scoped `getByRole('dialog')` where text collides (Import) |
| Labelled inputs | `getByLabel('Title')`, `getByLabel('Author')`, `getByLabel('Grid size:')`, `getByLabel('Your attempt:')`; URL input `#puzzle-url` |
| Toast | `getByText('<exact toastCopy sentence>')` |
| File import | `page.waitForEvent('filechooser')` + `chooser.setFiles(path)` — `filePickPort` appends a real `<input type="file">` to the DOM, so the chooser event fires |
| Export | `page.waitForEvent('download')`, then `download.suggestedFilename()` and `download.saveAs(...)` + `JSON.parse` of the saved file |

**Assertion discipline:** behaviour only — text content, accessible names,
button enabled/disabled, download bytes, localStorage presence. Never classes,
geometry, or style. A restyle must pass through this suite untouched; if one
breaks, it is a real regression (often an a11y one), not friction.

**Flakiness rules:** no sleeps. Persistence journeys rely on the `pagehide` →
scheduler `flush()` teardown (that is the wiring under test — see §5 B2/P3).
Toast assertions happen well inside the 3500 ms ttl. Autosave debounce is 400 ms
but no journey waits for it.

**Isolation:** Playwright's default per-test browser context gives each journey
fresh `localStorage`. No fixtures, no seed state, no shared setup. Each journey
re-does its own (small) setup steps.

## 3. Infrastructure decisions

- **Dir:** `e2e/` at repo root (`test/` mirrors `src/` for unit tests; e2e is
  not per-module, so it does not live there). Files: `e2e/landing.spec.ts`,
  `e2e/builder.spec.ts`, `e2e/player.spec.ts`, `e2e/fixtures/e2e-fixture-puzzle.json`.
  **Not** `puzzles/` — that directory is "unreferenced by code" by its own
  definition (architecture.md §10); a test fixture is referenced.
- **Dependency:** `@playwright/test` (devDependency) + `npx playwright install chromium`.
- **Config:** `playwright.config.ts` at root. `use.baseURL:
  'http://localhost:4173'` (J1's `page.goto('/')` and P4's URL need it);
  `webServer: { command: 'npm run
  build && npm run preview -- --port 4173 --strictPort', url:
  'http://localhost:4173/', reuseExistingServer: !process.env.CI }` — tests run
  against the true production artifact (single-file build), not the dev server.
  (baseURL was missing from the first draft of this doc; found during Task 1.)
- **Script:** `"test:e2e": "playwright test"` in package.json. `npm run ci` is
  unchanged; the suite enters CI as a separate `deploy.yml` step (D2, §8).
- **tsconfig.json:** add `"e2e/**/*"` and `"playwright.config.ts"` to `include`
  so `npm run typecheck` covers the suite.
- **ESLint:** no boundary impact — `tools/boundaries.js` layers are `src/`-scoped;
  e2e files get the base TS rules. No config change expected (verify `npm run lint`).
- **Vitest config:** check `vitest.config.ts` excludes `e2e/` (it includes
  `test/` by pattern; `vitest run` must not pick up Playwright specs).

## 4. The fixture puzzle

One purpose-built complete puzzle, `version: 2`, `type: 'complete'` — a 3×3
all-white grid. Small enough to solve in nine keystrokes; every answer is a real
word; down answers coincide with across answers so the letter matrix is one
memorable 3×3 block.

Letters (row-major):

```
C A T        across: 1A CAT, 4A ARE, 5A TEN
A R E        down:   1D CAT, 2D ARE, 3D TEN
T E N
```

(Word numbers follow `Numbering.assign`'s row-major start-cell scan: cells
(0,0)=1, (0,1)=2, (0,2)=3, (1,0)=4, (2,0)=5 start words.)

Fields:

- `key`: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa` (valid UUID-v4 literal, fixed
  for determinism — player progress is stored per key).
- `title`: `E2E Fixture Puzzle`; `author`: `Playwright`.
- `gridSize`: 3. Every cell: `black: false`, the letter above as `puzzleLetter`,
  all four marker booleans `false`.
- `words` (6 entries, `nextWord: null` everywhere, no `number` field — the
  parser rejects it and numbering is re-derived):

| start | direction | answer | clue |
|---|---|---|---|
| (0,0) | across | CAT | `Feline pet` |
| (1,0) | across | ARE | `Form of 'to be'` |
| (2,0) | across | TEN | `Number after nine` |
| (0,0) | down | CAT | `Also a feline` |
| (0,1) | down | ARE | `What we ___ here` |
| (0,2) | down | TEN | `Bowling pin count` |

- No `displacedClues` field (complete files must not carry one).

Emit the JSON by hand from this table. The strict parser is the verifier: if
the fixture is malformed, every player journey fails loudly with the parser's
own error list, so fixture correctness is self-checking.

## 5. Journeys

### J1 — Landing and navigation (`e2e/landing.spec.ts`)

1. Load `/` → `h1` "angryphrase" and `h2` "What would you like to do?" visible;
   buttons "Build" and "Play".
2. Click "Build" → `h2` "Build a puzzle" appears.
3. Reload → route is not persisted (boot always lands on landing) → "What
   would you like to do?" again.
4. Click "Play" → `h2` "Import a puzzle to start solving".

### B1 — Builder: build a complete 3×3 and export it (`e2e/builder.spec.ts`)

1. Build → assert `h2` "Build a puzzle"; "Export Complete" is **disabled**
   (blank grid, completeness gate).
2. **Invalid grid size toast:** `getByLabel('Grid size:')` fill `99` + blur →
   toast `Grid size must be a whole number between 2 and 25.` visible; input
   restored to `15` (the default).
3. Fill `3` + blur → grid is 3×3: `getByRole('gridcell')` count 9.
4. **Design-mode toggle:** default mode is design (`BuilderState.blank`).
   Click cell (1,1) → accessible name contains `blocked`; click again → name
   contains `empty` (net-zero; covers `toggle-design-cell` + reconciliation).
5. Click "Fill" → fill mode.
6. Click cell (0,0); type `CAT`. Click (1,0); type `ARE`. Click (2,0); type
   `TEN`. After each word assert one of its cells (`toHaveAccessibleName(/letter C/)` etc.).
7. `getByLabel('Title')` fill `E2E Fixture Puzzle` + blur; `getByLabel('Author')`
   fill `Playwright` + blur.
8. Fill all six clue inputs (numbers 1/4/5 across, 1/2/3 down) with the §4 clue
   strings, blurring each (blur commits the draft).
9. Assert "Export Complete" is **enabled**; click it → download.
   `suggestedFilename()` matches `/^puzzle-[0-9a-f]{8}-complete\.json$/`;
   saved file parses as JSON with `type: 'complete'`, `gridSize: 3`, title
   `E2E Fixture Puzzle`, row-0 letters `C,A,T`, and 6 words.

### B2 — Builder: autosave survives reload (teardown flush) (`e2e/builder.spec.ts`)

1. Build → resize to 3 → "Fill" → click (0,0) → type `CAT` → set title
   `Persisted`.
2. **Immediately** reload (no wait — the `pagehide` flush is the wiring under
   test) → landing → click "Build".
3. Assert cell (0,0) `letter C`, title input value `Persisted`. (Builder
   snapshot restored by `boot.ts`; cursor/subMode reset is not asserted —
   smoke scope.)

### B3 — Builder: export incomplete, re-import over content via confirm modal (`e2e/builder.spec.ts`)

1. Build → resize to 3 → "Fill" → type `CAT` at (0,0) → title `Import round trip`.
2. Click "Export Incomplete" → download; filename matches
   `/^puzzle-[0-9a-f]{8}-incomplete\.json$/`; save the file.
3. Type `ARE` at (1,0) — current builder now differs from the exported file.
4. Click toolbar "Import" → `filechooser` → set the saved file → **confirm modal
   appears** (`getByRole('dialog')` with title `Import puzzle?` — the builder is
   non-blank, so the guard fires). Click the dialog's "Import" button.
5. Assert cell (0,2) `letter T` (from the file) and cell (1,0) `empty` (the
   typed `ARE` was replaced) and title `Import round trip`.

### P1 — Player: import, solve, check (`e2e/player.spec.ts`)

1. Play → `h2` "Import a puzzle to start solving" → click "Pick a puzzle JSON
   file" → `filechooser` → set the §4 fixture.
2. Solving phase: `h2` `E2E Fixture Puzzle`; `getByText('Feline pet')` visible
   (active-clue banner / clue panel).
3. Click (0,0) → type `CAT`; click (1,0) → type `ARE`; click (2,0) → type `TEN`.
4. Click "Check" → text `Puzzle solved!` visible.

### P2 — Player: wrong letter, check, clear errors (`e2e/player.spec.ts`)

1. Import fixture (as P1). Click (0,0) → type `CAT` (correct). Click (1,0) →
   type `QRE` (one wrong letter at (1,0)).
2. Click "Check" → text `Some letters are incorrect and some cells are empty.`
   visible, with count spans `(1 incorrect)` and `(3 empty)`.
3. Click "Clear Errors" (now enabled) → cell (1,0) name contains `empty`;
   cell (1,1) still `letter R`.

### P3 — Player: progress persists across reload (teardown flush) (`e2e/player.spec.ts`)

1. Import fixture → type `CAT` at (0,0).
2. **Immediately** reload → Play → import the same fixture file again (same
   test, same `localStorage`).
3. Assert cell (0,0) `letter C` (per-key player progress restored via
   `load-player-progress` → `apply-loaded-progress`).

### P4 — Player: URL import (`e2e/player.spec.ts`)

1. `page.route('**/e2e-puzzle.json', …)` fulfilling with the fixture file's
   bytes (`contentType: 'application/json'`).
2. Play → fill `#puzzle-url` with `http://localhost:4173/e2e-puzzle.json` →
   click "Load from URL".
3. Assert solving phase: `h2` `E2E Fixture Puzzle` (same-origin URL, so the
   browser's CORS rules are not the thing under test — the `urlLoadPort` →
   `import-puzzle` path is).

### P5 — Player: anagram helper round trip (`e2e/player.spec.ts`)

1. Import fixture → click (0,0) (cursor on 1A CAT) → click "Anagram Helper"
   (now enabled).
2. Dialog visible; `getByLabel('Your attempt:')` → type `CAT` → text
   `Entered: 3 / 3` visible.
3. Click "Scramble" → dialog still open, `Entered: 3 / 3` still visible (the
   scrambled arrangement is RNG-dependent and is **not** asserted).
4. Press Escape → dialog gone (grid still shows typed state if any).

## 6. Prerequisite change in `src/` — the clue-input aria-label (Task 4)

The Builder clue inputs have no accessible name (no `aria-label`, no
`<label>` — `BuilderCluePanel.svelte`'s clue `<input>`), a genuine WCAG
failure independent of this suite, and the one place the accessible-tree
locator policy needs a fix instead of a workaround. **D1 resolved 2026-12-04
(human decision): fix it first, before the builder journeys are written.**

Design: a VM-minted `aria-label` on each clue input, following the
`selectLabel` precedent exactly (`cluePanelVM.ts` derives the string;
`BuilderCluePanel.svelte` renders it and computes nothing). Suggested form
`Clue for N across` / `Clue for N down`; the §2 locator table uses it once
landed. ~10 lines across `ClueEntryVM` (one new field), `cluePanelVM.ts`
(one template literal), `BuilderCluePanel.svelte` (one attribute). The
structural `listitem`-filter locator stays in this doc only as the documented
fallback.

## 7. Task decomposition (for dispatch)

Wave 1 (parallel — no file overlap):
- **Task 1 — Harness + fixture + J1.** `@playwright/test` install,
  `playwright.config.ts`, tsconfig `include` additions, `test:e2e` script,
  vitest-exclusion check, `e2e/fixtures/e2e-fixture-puzzle.json`, and
  `e2e/landing.spec.ts` (J1). J1 doubles as the harness's own smoke test.
  Verify: `npm run test:e2e`, `npm run typecheck`, `npm run lint`, `npm run test`.
- **Task 4 — Clue-input aria-label (D1).** The §6 change. Verify:
  `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`
  (component change, so the build runs too). No unit test added — the label is
  display copy whose consumer is the e2e locator; the existing component
  contract (VM-minted copy, no logic in components) is the review check.

Wave 2 (parallel, after Wave 1):
- **Task 2 — Builder journeys.** `e2e/builder.spec.ts` (B1, B2, B3), using the
  Task-4 label locator. Depends on Tasks 1 + 4. Verify:
  `npm run test:e2e -- builder.spec.ts`.
- **Task 3 — Player journeys.** `e2e/player.spec.ts` (P1–P5). Depends on
  Task 1 only; independent of Task 2. Verify: `npm run test:e2e -- player.spec.ts`.

Wave 3 (after Wave 2 is green):
- **Task 5 — CI wiring (D2).** `deploy.yml`: after `npm run ci`, before the
  Pages deploy — `npx playwright install chromium --with-deps` +
  `npm run test:e2e`, so Pages never ships with broken wiring. Verify: push to
  main and watch the workflow; locally, `npm run test:e2e` suffices as the
  gate the workflow will run.

After Task 5: the lead amends `architecture.md` §12 with the suite's paragraph
and records the resolution; this document then retires to `llmworkspace/archive/`.

## 8. Decisions (resolved 2026-12-04, human)

- **D1 — Builder clue-input aria-label: fix now.** Task 4, dispatched in Wave 1
  so the builder journeys are written against `getByLabel` from the start.
  Rationale: real WCAG failure; tiny change with an exact in-repo precedent
  (`selectLabel`); leaving it would make the overhaul inherit both the defect
  and the structural locator.
- **D2 — wire `test:e2e` into CI: yes.** Task 5, a separate `deploy.yml` step
  after `npm run ci` and before the Pages deploy. A few CI minutes per push;
  without it the suite is advisory only.

## 9. Verification commands

```bash
npm run test:e2e                     # the suite (builds + previews first, via webServer)
npm run test:e2e -- --headed         # debugging form
npm run typecheck                    # must stay green (tsconfig now includes e2e/)
npm run lint                         # must stay green (no boundary impact expected)
npm run test                         # unit suite untouched by this change
npm run ci                           # unchanged pipeline, still green
```
