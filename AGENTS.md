# AGENTS.md

## Overview

Client-only web app (Svelte 5 runes + TypeScript, single-file Vite build) for building and solving cryptic crosswords. No backend; persistence is `localStorage` plus file export/import. Node ≥ 22 (`.nvmrc`).

## Commands

- Full gate: `npm run ci` (lint → typecheck → unit → build → e2e)
- Lint: `npm run lint` — eslint (incl. the layer boundary matrix) + `madge --circular` + `knip --production`
- Typecheck: `npm run typecheck` (svelte-check)
- Unit tests: `npm run test`; one file: `npx vitest run test/domain/format/v1.test.ts`
- E2e: `npm run test:e2e` — needs a one-time `npx playwright install chromium`; runs against the built artifact (`build && preview`), never the dev server
- Dev: `npm run dev`; build: `npm run build` (single-file `dist/index.html` + PWA sidecars from `src/chrome-app/`)

## The llmworkspace doc set

`llmworkspace/architecture.md` and `llmworkspace/future_considerations.md` are the **live doc set**; everything else under `llmworkspace/` (including `archive/`) is ephemeral working material — audits, findings lists, design scratch.

- **Never reference ephemeral docs from code, comments, test names, or the live docs** — not by path, filename, or finding/identifier numbers (no "the F5 audit", no "per <archived doc>"). Cite repo symbols/paths or named sections of the live doc set instead. The same applies to retired vocabularies (`FR-*`/`NFR-*`).
- `architecture.md` describes the system **as built** and moves with the code: work that changes architecture, rules, or recorded decisions amends the relevant section in the same change. Read the section covering your change before starting.
- A repo rule never silently widens an assigned unit's stated scope. When the two conflict — the rule above says a change must amend `architecture.md`, but the unit's file list excludes it — surface the conflict to whoever issued the unit; don't resolve it by editing outside the stated scope. Edits beyond that scope sit outside the review the unit will get.
- Archiving a document that a live artefact still cites is a breaking change to the doc set — re-home the citation in the same commit.

## Code conventions

Mechanical rules (layer matrix, banned non-null assertions, brand types, Svelte-only-in-bindings) are ESLint-enforced from `tools/boundaries.js` — don't fight them, and route any exception through that spec plus a doc amendment, never an inline disable. The non-mechanical ones:

- Pick the architecturally clean change over the minimum-diff one — the repo optimises for change-cost-next, not lines-saved-now. If the clean fix is genuinely disproportionate, surface the trade-off to the human rather than silently shipping the workaround.
- A rendering concept shared by two components has one owner: when a second component would render the same markup or class encoding an existing component already renders (grid-cell content, separator decor, focus compositions), extract the shared piece into `src/ui/shared/` and have both consume it — the second site never re-derives the strings or markup by copy. Site-specific layout mechanics (container sizing, borders, wrap guards) stay at the site.
- Reducers are pure: `(state, intent, deps) → { state, events }`; side effects exist only as `DomainEvent` data performed by the store. Toasts and modals are state, never imperative calls.
- User-facing copy lives in `ui/bindings/viewmodels/` (render tables); domain and state layers export structured facts.
- Builder-session state splits by class: `mode` is device-local (builder-snapshot wrapper only); the symmetry selection deliberately crosses incomplete files in the v5 `builder` section. Decide which class a new field belongs to before placing it (architecture.md §10).
- A new cross-slice persistence/notification rule lands in `src/ui/bindings/dispatchPolicies.ts` as a factory plus a registration entry — not as another inline block in the store's dispatch loop.
- Puzzle-format changes bump the version and keep old versions readable: a field-adding version forks a parallel parse path sharing the sub-validators; a field-retiring version rejoins the legacy path (see `future_considerations.md` "Format versioning").
- Bundled puzzles: drop a complete puzzle JSON into `src/assets/included_puzzles/`; it joins the bundle at the next build (invalid files are skipped with a warning, never crash boot).
- Commits: lowercase, short one-line messages. Agents don't commit or push by default — only when the human explicitly asks.

## Gotchas

- E2e locators are the accessible tree only (`getByRole`/`getByLabel`, zero `data-testid`); assertions are behaviour-only (text, names, enabled/disabled, download bytes) — never classes or layout.
- Branches under `channel/*` deploy preview channels to `/<segment>/` (e.g. `channel/dev` → `/dev/`) **ungated** (build only; the test gate runs on `main`). Run `npm run ci` locally before pushing there — the pipeline will not catch failures. The branch name is the whole channel definition — no registry file, no workflow edit.
- `index.html`'s two inline `<head>` scripts are deliberate (pre-paint theme + service-worker registration). The theme script's blob validation must stay in lockstep with `parseAppSettings` — `test/ui/bindings/prePaintTheme.test.ts` pins them equal by executing the shipped script bytes, so change both together.
- Tests mirror `src/` under `test/`, one file per source module; build-time globals (`__APP_COMMIT_HASH__` etc.) are ambient-declared in `src/vite-env.d.ts`.
