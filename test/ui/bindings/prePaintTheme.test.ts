// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { parseAppSettings } from '../../../src/ui/bindings/persistenceCodec';
import { resolveTheme } from '../../../src/app/state/settings';

const SETTINGS_KEY = 'angryphrase:app-settings';

// The subject is the shipped script's exact bytes, extracted from index.html —
// never re-implemented here. The oracle is production code only
// (parseAppSettings + resolveTheme), so this suite pins the two validators of
// 'angryphrase:app-settings' equal: the inline pre-paint script and the codec
// cannot drift apart silently.
// Resolved from the vitest root (the repo root) rather than import.meta.url,
// which is not a file: URL in the vitest module pipeline.
const html = readFileSync('index.html', 'utf-8');
const scriptBlocks = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
  .map((match) => match[1] ?? '')
  .filter((body) => body.includes(SETTINGS_KEY));
const shippedScript = scriptBlocks.at(0) ?? '';

// jsdom does not usefully implement matchMedia, so every outcome is stubbed.
// 'throws' and 'unavailable' both map to sysDark === false in the oracle —
// the guarded read resolves light, themeBinding's documented stance.
type MatchMediaOutcome = 'system-dark' | 'system-light' | 'throws' | 'unavailable';

const OUTCOMES: MatchMediaOutcome[] = ['system-dark', 'system-light', 'throws', 'unavailable'];

function stubMatchMediaOutcome(outcome: MatchMediaOutcome): void {
  switch (outcome) {
    case 'system-dark':
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      break;
    case 'system-light':
      vi.stubGlobal('matchMedia', () => ({ matches: false }));
      break;
    case 'throws':
      vi.stubGlobal('matchMedia', () => {
        throw new Error('matchMedia unreadable');
      });
      break;
    case 'unavailable':
      vi.stubGlobal('matchMedia', undefined);
      break;
  }
}

// What the production code says the pre-paint resolution should be: the blob
// parsed by the codec (null on any rejection), defaulted to 'system', resolved
// through resolveTheme. An unreadable system preference reads as light.
function oracleAppliesDark(blob: string | null, outcome: MatchMediaOutcome): boolean {
  const parsed = blob === null ? null : parseAppSettings(blob);
  const sysDark = outcome === 'system-dark';
  return resolveTheme(parsed?.theme ?? 'system', sysDark) === 'dark';
}

// jsdom's localStorage in this setup is a non-functional stub (setItem is not
// a function), so each run stubs in a minimal in-memory fake instead. The
// medium is not the property under test — validator conformance is — and a
// fresh fake per run makes the absent-key case trivially absent.
function makeInMemoryLocalStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
    key: (index) => [...map.keys()].at(index) ?? null,
    get length() {
      return map.size;
    },
  };
}

function runShippedScript(blob: string | null, outcome: MatchMediaOutcome): boolean {
  document.documentElement.classList.remove('dark');
  const storage = makeInMemoryLocalStorage();
  if (blob !== null) storage.setItem(SETTINGS_KEY, blob);
  vi.stubGlobal('localStorage', storage);
  stubMatchMediaOutcome(outcome);
  new Function(shippedScript)();
  return document.documentElement.classList.contains('dark');
}

type BlobCase = { title: string; blob: string | null };

const valid = (theme: string): string =>
  JSON.stringify({ version: 1, kind: 'app-settings', theme });

const CASES: BlobCase[] = [
  { title: 'valid light blob is accepted by both validators', blob: valid('light') },
  { title: 'valid dark blob is accepted by both validators', blob: valid('dark') },
  {
    title: 'valid system blob is accepted by both validators and defers to the system preference',
    blob: valid('system'),
  },
  {
    title: 'version-2 blob is rejected by both validators (system fallback)',
    blob: JSON.stringify({ version: 2, kind: 'app-settings', theme: 'dark' }),
  },
  {
    title: 'wrong-kind blob is rejected by both validators (system fallback)',
    blob: JSON.stringify({ version: 1, kind: 'builder-snapshot', theme: 'dark' }),
  },
  {
    title: 'version-less blob is rejected by both validators (system fallback)',
    blob: JSON.stringify({ kind: 'app-settings', theme: 'dark' }),
  },
  {
    title: 'kind-less blob is rejected by both validators (system fallback)',
    blob: JSON.stringify({ version: 1, theme: 'dark' }),
  },
  {
    title: 'invalid theme string is rejected by both validators (system fallback)',
    blob: JSON.stringify({ version: 1, kind: 'app-settings', theme: 'sepia' }),
  },
  {
    title: 'non-string theme is rejected by both validators (system fallback)',
    blob: JSON.stringify({ version: 1, kind: 'app-settings', theme: 2 }),
  },
  {
    title: 'valid blob with an extra unknown field is accepted by both validators (shared laxity)',
    blob: JSON.stringify({ version: 1, kind: 'app-settings', theme: 'dark', futureField: 'x' }),
  },
  { title: 'invalid JSON is rejected by both validators (system fallback)', blob: '{nope' },
  { title: 'JSON string blob is rejected by both validators (system fallback)', blob: '"dark"' },
  { title: 'JSON null blob is rejected by both validators (system fallback)', blob: 'null' },
  { title: 'JSON array blob is rejected by both validators (system fallback)', blob: '["dark"]' },
  { title: 'absent key resolves system in both validators', blob: null },
];

describe('pre-paint theme script conformance', () => {
  afterEach(() => {
    document.documentElement.classList.remove('dark');
    vi.unstubAllGlobals();
  });

  it('index.html carries exactly one script block referencing angryphrase:app-settings', () => {
    expect(scriptBlocks.length).toBe(1);
  });

  for (const { title, blob } of CASES) {
    it(`pre-paint script: ${title}`, () => {
      for (const outcome of OUTCOMES) {
        const applied = runShippedScript(blob, outcome);
        expect(applied, `matchMedia outcome: ${outcome}`).toBe(oracleAppliesDark(blob, outcome));
      }
    });
  }
});
