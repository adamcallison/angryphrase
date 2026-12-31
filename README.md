# angryphrase

A client-only web app for building and solving cryptic-style crossword puzzles. Runs entirely in the browser, persists to `localStorage`, and ships as a **single self-contained HTML file** (all JS/CSS/favicon inlined; the only external network request is the Player's optional puzzle-URL import, issued only when you ask for it), plus a small set of **PWA sidecar files** (web-app manifest, service worker, icons) that make it installable as a Chrome app — launch plumbing only, and the HTML file works exactly the same without them. No backend, no accounts.

Two top-level experiences, connected only via puzzle JSON — exported to and imported from your file system, or (Player side) fetched from a URL you supply:

- **Builder** — design a grid (2–25 square, black cells, word separators), type answers, edit clues, link words into clue chains, and export the puzzle as JSON (incomplete or complete — complete exports are gated by a completeness check).
- **Player** — import a completed puzzle (file picker, drag-and-drop, a URL to its JSON, or one of the bundled sample puzzles shipped inside the app) and solve it with an anagram helper, check your answers, and clear errors. Progress autosaves per puzzle. URL import is subject to the browser's cross-site rules: the host serving the JSON must permit cross-site reads (same-site hosting and CORS-enabled hosts like `raw.githubusercontent.com` work; a plain web server without CORS headers will be rejected by the browser). Bundled puzzles are inlined at build time — no network request is involved.

## Use it

Hosted on GitHub Pages: **<https://adamcallison.github.io/angryphrase/>** — latest `main`. Preview channels deploy from `channel/<name>` branches and are served at `<site>/<name>/` — e.g. `channel/dev` at **<https://adamcallison.github.io/angryphrase/dev/>**; a channel's version stamp carries an amber channel label, and an installed channel appears as its own app ("angryphrase dev", "angryphrase newpuzzles" — the name is derived from the channel segment), so builds are distinguishable by the stamp inside the app and by name at the launcher level.

Everything runs locally in your browser — puzzles you build and progress you make are stored in that browser's `localStorage`, so nothing leaves your machine. To move a puzzle between devices or share it with someone, use the Builder's export (or Player's import) and pass the JSON file along.

**Install as an app (optional):** in Chrome, Edge, or another Chromium-based browser, use the install option in the address bar (or the browser's "Install page as app" menu item). The app gets its own window and taskbar/dock/launcher entry and works offline. This is the standard PWA mechanism, so it works on Windows, macOS, and Linux wherever a Chromium browser runs; Firefox doesn't support desktop PWA installs, but the site works there as a normal page. The dev-channel build installs as a separate app — "angryphrase dev", same logo — so you can keep both side by side.

Quick tour:

1. Pick **Build** or **Play** on the landing page.
2. **Build** — design the grid (click cells to toggle black squares, resize while blank), type answers and clues, link clues into chains ("See 5 Down"), then export. *Export Complete* only works once every white cell is filled and every chain-head clue is set; incomplete work exports as an `.json` file you can re-import later.
3. **Play** — import a completed puzzle file, load one from a URL, or pick a bundled sample puzzle from the import screen, and solve. Your letters autosave per puzzle; re-importing the same file restores your progress. *Check* reports how you're doing (a result banner, no cell colouring) and enables *Clear Errors*; the anagram helper scrambles the letters you've typed, and *Reset* clears your progress for that puzzle.

## Stack

Svelte 5 (runes) · TypeScript · Tailwind (build-time only) · Vite + `vite-plugin-singlefile` · Vitest. Node ≥ 22 (pinned via `.nvmrc`).

## Getting started

```bash
npm install
npm run dev        # dev server
```

All scripts:

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Production build → single-file `dist/index.html` |
| `npm run preview` | Preview the built artifact |
| `npm run test` | Vitest (pure-logic unit tests, one file per source module) |
| `npm run test:e2e` | Playwright e2e smoke suite (builds + previews the production artifact first) |
| `npm run lint` | ESLint + `madge --circular` (cycle backstop) |
| `npm run typecheck` | `svelte-check` |
| `npm run ci` | lint + typecheck + test + build + e2e — the full CI gate |

The full local gate (`npm run ci`) needs a one-time `npx playwright install chromium` before its first run.

CI (`.github/workflows/deploy.yml`): pushes to `main` run the full gate (`npm run ci`) and publish the built site to the machine-owned `site` branch, which GitHub Pages serves directly (Pages source: deploy from branch `site`). Pushes to a `channel/<name>` branch build only that channel's own slice (`npm run build` only — the test gate runs just on `main` pushes, a deliberate trade of the gate for iteration speed) and publish it to `site`'s `<name>/` directory, served at `/<name>/`; the branch name is the whole channel definition, and deleting the branch retires the channel. All `site` writers serialize on one queue, and the build job's per-ref cancel groups keep a channel push from ever cancelling a `main` run. Workflow changes must be merged into channel branches too — each branch runs its own committed copy of the workflow file.

## Architecture

Four principles shape the codebase:

1. **Thin UI** — components render view-models and invoke action bags; all logic lives in pure modules.
2. **Domain-driven** — the domain model is the centre; persistence, format, and UI are adapters at the edges. Pure functions over immutable objects.
3. **Explicit types** — precise field types; illegal states unrepresentable where feasible (range-checked branded types).
4. **No primitive obsession** — `Row`, `Col`, `Letter`, `WordLength`, etc. are branded types; plain `string`/`number` do not appear in domain signatures.

Layers (each may import only what the layer below grants it — enforced by ESLint, allowlist, path-resolved; the spec lives in `tools/boundaries.js`):

```
domain/          pure TS, zero framework imports: value objects, branded
                 types, pure functions, port interfaces
builder|player|app /state/   pure reducers: (state, intent, deps) → { state, events }
ui/bindings/     the seam: AppStore factory, experience facades,
                 view-models, persistence scheduling (only Svelte-aware module)
ui/              presentational Svelte components (VMs + action bags as props)
ports/           side-effect adapters: localStorage, download, file pick, rng
main.ts          the only composer
```

Reducers are pure and return side effects as `DomainEvent[]` data; the `AppStore` is the sole event interpreter and performer of external effects. Port implementations are swappable with test fakes (`test/fakes/`).

Full map: [`llmworkspace/architecture.md`](llmworkspace/architecture.md) — the authoritative description of the system as built, including the state model, persistence scheme, component inventory, and boundary rules. Companion: [`llmworkspace/future_considerations.md`](llmworkspace/future_considerations.md).

## Puzzle file format

JSON, `version: 5` (v1–v4 files still parse). Two types: `incomplete` (Builder work-in-progress, may also carry displaced clues) and `complete` (every white cell filled, chain-head clues set, non-head clues empty). The Builder's symmetry selection rides incomplete files in a `builder` section — it survives export/import, so an archived work-in-progress keeps its selection (v3 carried it as a top-level field; v5 moved it into the section). Parsing is strict: unknown fields, out-of-range sizes, invalid chains, and non-head clue text all fail with a human-readable error list.

Sample puzzles in [`src/assets/included_puzzles/`](src/assets/included_puzzles/) — `version: 5`, `type: 'complete'` files, matching the version the app writes (for complete puzzles the v2–v5 shapes are identical — only the version value differs). They are kept as a record of the format **and** bundled into the app: the Player's import screen offers them for play, collected at build time via Vite's `import.meta.glob` (raw text inlined into the single-file artifact — no network request). The directory lives inside `src/` — everything the artifact ships comes from `src/`. Dropping a new complete puzzle JSON into the directory adds it to the bundle automatically.

## License

Released into the public domain (Unlicense) — see [LICENSE](LICENSE).
