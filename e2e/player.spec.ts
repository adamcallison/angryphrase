import { expect, test, type Page } from '@playwright/test';

// Grid cells mint 1-based accessible names ("Row {r+1}, column {c+1}, …"), so
// the locators below take 0-based puzzle coordinates and translate.
const FIXTURE_PATH = 'e2e/fixtures/e2e-fixture-puzzle.json';

function cell(page: Page, row: number, col: number) {
  const name = new RegExp(`Row ${row + 1}, column ${col + 1},`);
  return page.getByRole('gridcell', { name });
}

// Assertion-only: the import screen is up. After a deep link or a reload at
// #/play it already is — there is no Build/Play click to make.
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

test('player: import, solve, check', async ({ page }) => {
  await startSolvingFixturePuzzle(page);

  await expect(page.getByText('Feline pet')).toBeVisible();

  await cell(page, 0, 0).click();
  await page.keyboard.type('CAT');
  await cell(page, 1, 0).click();
  await page.keyboard.type('ARE');
  await cell(page, 2, 0).click();
  await page.keyboard.type('TEN');

  await page.getByRole('button', { name: 'Check', exact: true }).click();
  // The toolbar mirrors the same sentence into an sr-only live region; .first()
  // is the on-screen message div, which precedes the live region in DOM order.
  await expect(page.getByText('Puzzle solved!').first()).toBeVisible();
});

test('player: wrong letter, check, clear errors', async ({ page }) => {
  await startSolvingFixturePuzzle(page);

  await cell(page, 0, 0).click();
  await page.keyboard.type('CAT');
  await cell(page, 1, 0).click();
  await page.keyboard.type('QRE');

  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(
    page.getByText('Some letters are incorrect and some cells are empty.').first()
  ).toBeVisible();
  await expect(page.getByText('(1 incorrect)').first()).toBeVisible();
  await expect(page.getByText('(3 empty)').first()).toBeVisible();

  await page.getByRole('button', { name: 'Clear Errors', exact: true }).click();
  await expect(cell(page, 1, 0)).toHaveAccessibleName(/empty/);
  await expect(cell(page, 1, 1)).toHaveAccessibleName(/letter R/);
});

test('player: reload returns directly to the solving state (pagehide flush)', async ({ page }) => {
  await startSolvingFixturePuzzle(page);

  await cell(page, 0, 0).click();
  await page.keyboard.type('CAT');

  // The pagehide flush is the wiring under test: reload immediately, no waits.
  // The reload keeps the #/play hash, and the persisted player session boots
  // straight back into the solving screen — no re-import.
  await page.reload();

  await expect(
    page.getByRole('heading', { level: 2, name: 'E2E Fixture Puzzle', exact: true })
  ).toBeVisible();
  await expect(cell(page, 0, 0)).toHaveAccessibleName(/letter C/);
});

test('player: returning to import clears the session but keeps puzzle progress', async ({ page }) => {
  await startSolvingFixturePuzzle(page);

  await cell(page, 0, 0).click();
  await page.keyboard.type('CAT');

  await page.getByRole('button', { name: 'Import New', exact: true }).click();
  await expectImportScreen(page);

  // The session pointer is gone, so the reload lands on the import screen.
  await page.reload();
  await expectImportScreen(page);

  // The keyed progress blob survived the return to import and re-attached.
  await importFixturePuzzle(page);
  await expect(cell(page, 0, 0)).toHaveAccessibleName(/letter C/);
});

test('player: URL import', async ({ page }) => {
  await page.route('**/e2e-puzzle.json', (route) =>
    route.fulfill({ path: FIXTURE_PATH, contentType: 'application/json' })
  );

  await page.goto('/#/play');
  await expectImportScreen(page);
  await page.getByLabel('…or paste a puzzle URL', { exact: true }).fill('http://localhost:4173/e2e-puzzle.json');
  await page.getByRole('button', { name: 'Load from URL' }).click();

  await expect(
    page.getByRole('heading', { level: 2, name: 'E2E Fixture Puzzle', exact: true })
  ).toBeVisible();
});

test('player: bundled puzzle chooser', async ({ page }) => {
  await page.goto('/#/play');
  await expectImportScreen(page);

  // Role-and-name pins both the select semantics and the label association
  // (the suite's precedent: the URL journey getByLabel's the same "…"
  // ellipsis). Options of a closed native select are never "visible", so
  // membership is asserted by count.
  const select = page.getByRole('combobox', { name: '…or play a bundled puzzle', exact: true });
  await expect(select.getByRole('option', { name: 'Puzzle 6', exact: true })).toHaveCount(1);
  await select.selectOption({ label: 'Puzzle 6' });

  await page.getByRole('button', { name: 'Play bundled puzzle' }).click();

  await expect(
    page.getByRole('heading', { level: 2, name: 'Puzzle 6', exact: true })
  ).toBeVisible();
  await expect(page.getByRole('grid')).toBeVisible();
});

test('player: anagram helper round trip', async ({ page }) => {
  await startSolvingFixturePuzzle(page);

  await cell(page, 0, 0).click();
  await page.getByRole('button', { name: 'Anagram Helper' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Feline pet');

  await page.getByLabel('Your attempt:').fill('CAT');
  await expect(page.getByText('Entered: 3 / 3')).toBeVisible();

  // The scrambled arrangement is RNG-dependent and is deliberately not asserted.
  await page.getByRole('button', { name: 'Scramble' }).click();
  await expect(dialog).toBeVisible();
  await expect(page.getByText('Entered: 3 / 3')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
