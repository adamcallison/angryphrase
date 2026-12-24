import { expect, test, type Page } from '@playwright/test';

// The settings journeys pin theme wiring: the §8 app-settings blob, the
// index.html pre-paint script, and themeBinding's live system follow. The
// player import idiom below is player.spec.ts's, reused verbatim.
const FIXTURE_PATH = 'e2e/fixtures/e2e-fixture-puzzle.json';

// Assertion-only: the import screen is up. After a deep link to #/play it
// already is — there is no Build/Play click to make.
function expectImportScreen(page: Page) {
  return expect(
    page.getByRole('heading', { level: 2, name: 'Import a puzzle to start solving', exact: true })
  ).toBeVisible();
}

async function importFixturePuzzle(page: Page): Promise<void> {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Pick a puzzle JSON file' }).click()
  ]);
  await chooser.setFiles(FIXTURE_PATH);
  await expect(
    page.getByRole('heading', { level: 2, name: 'E2E Fixture Puzzle', exact: true })
  ).toBeVisible();
}

async function startSolvingFixturePuzzle(page: Page): Promise<void> {
  await page.goto('/#/play');
  await expectImportScreen(page);
  await importFixturePuzzle(page);
}

// architecture.md §12's one recorded class-assertion exception, on record for
// this spec: the `dark` class on <html> IS the wiring under test —
// themeBinding's single toggle — so the theme journey reads it directly.
// Every other assertion in these journeys is behaviour-only.
async function htmlHasDarkClass(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.classList.contains('dark'));
}

test('settings: dark theme applies, persists across reload, and system follows the OS', async ({ page }) => {
  await page.goto('/');

  // Playwright's default colorScheme is 'light' and the fresh context carries
  // no settings blob, so the default 'system' preference resolves light — no
  // `dark` class at boot.
  expect(await htmlHasDarkClass(page)).toBe(false);

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await expect(dialog).toBeVisible();

  const light = page.getByRole('radio', { name: 'Light', exact: true });
  const dark = page.getByRole('radio', { name: 'Dark', exact: true });
  const system = page.getByRole('radio', { name: 'System', exact: true });
  // The dialog's initial focus target (OverlayDialog's initialFocusId).
  await expect(light).toBeFocused();

  await dark.click();
  await expect(dark).toBeChecked();
  await expect.poll(() => htmlHasDarkClass(page)).toBe(true);

  // The reload promise is the only wait (§12's no-sleeps rule): the §8
  // settings blob is written synchronously at the dispatch comparison site,
  // and index.html's pre-paint script re-reads the slot before the module
  // graph runs — the class must already be there when reload resolves. A
  // single read, no polling: a late application is the regression this pins.
  await page.reload();
  expect(await htmlHasDarkClass(page)).toBe(true);

  // The persisted choice is back in the dialog: Dark reads checked.
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(dark).toBeChecked();

  await system.click();
  await expect(system).toBeChecked();
  // 'system' resolving under the still-light scheme: the class leaves now.
  await expect.poll(() => htmlHasDarkClass(page)).toBe(false);

  // The live matchMedia re-apply path: themeBinding's change listener follows
  // the emulated OS preference while the setting is 'system'.
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => htmlHasDarkClass(page)).toBe(true);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => htmlHasDarkClass(page)).toBe(false);

  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
});

test('settings: reachable and closable from the solving screen', async ({ page }) => {
  await startSolvingFixturePuzzle(page);

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await expect(dialog).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();

  // The solving screen is intact behind the closed dialog.
  await expect(page.getByRole('grid')).toBeVisible();
});
