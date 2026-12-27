import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// Grid-cell accessible names are 1-based: 'Row {r + 1}, column {c + 1}, <content>'.
// The trailing ', ' guards column-length collisions for larger grids.
function cell(page: Page, row: number, col: number) {
  return page.getByRole('gridcell', {
    name: new RegExp(`Row ${row + 1}, column ${col + 1}, `)
  });
}

test('builder: build a complete 3×3 and export it', async ({ page }, testInfo) => {
  await page.goto('/#/build');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Build a puzzle', exact: true })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export Complete', exact: true })).toBeDisabled();

  // Out-of-range size is rejected with a toast; the input restores the default 15.
  const gridSize = page.getByLabel('Grid size:');
  await gridSize.fill('99');
  await gridSize.blur();
  await expect(
    page.getByText('Grid size must be a whole number between 2 and 25.', { exact: true })
  ).toBeVisible();
  await expect(gridSize).toHaveValue('15');

  await gridSize.fill('3');
  await gridSize.blur();
  await expect(page.getByRole('gridcell')).toHaveCount(9);

  // Default mode is design and the fresh grid is all-black: a click carves a
  // white cell out of the canvas, a second click restores the black.
  await expect(cell(page, 1, 1)).toHaveAccessibleName(/blocked/);
  await cell(page, 1, 1).click();
  await expect(cell(page, 1, 1)).toHaveAccessibleName(/empty/);
  await cell(page, 1, 1).click();
  await expect(cell(page, 1, 1)).toHaveAccessibleName(/blocked/);

  // Fill-mode typing needs white cells in runs, so carve the whole grid white.
  // The dance above left cell (1,1) black again, so its single loop click is a
  // third toggle and lands on white like every other cell.
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      await cell(page, r, c).click();
    }
  }

  await page.getByRole('button', { name: 'Fill', exact: true }).click();

  await cell(page, 0, 0).click();
  await page.keyboard.type('CAT');
  await expect(cell(page, 0, 0)).toHaveAccessibleName(/letter C/);
  await cell(page, 1, 0).click();
  await page.keyboard.type('ARE');
  await expect(cell(page, 1, 2)).toHaveAccessibleName(/letter E/);
  await cell(page, 2, 0).click();
  await page.keyboard.type('TEN');
  await expect(cell(page, 2, 2)).toHaveAccessibleName(/letter N/);

  const title = page.getByLabel('Title');
  await title.fill('E2E Fixture Puzzle');
  await title.blur();
  const author = page.getByLabel('Author');
  await author.fill('Playwright');
  await author.blur();

  const clues: [string, string][] = [
    ['Clue for 1 across', 'Feline pet'],
    ['Clue for 4 across', "Form of 'to be'"],
    ['Clue for 5 across', 'Number after nine'],
    ['Clue for 1 down', 'Also a feline'],
    ['Clue for 2 down', 'What we ___ here'],
    ['Clue for 3 down', 'Bowling pin count']
  ];
  for (const [label, clue] of clues) {
    const input = page.getByLabel(label, { exact: true });
    await input.fill(clue);
    await input.blur();
  }

  const exportComplete = page.getByRole('button', { name: 'Export Complete', exact: true });
  await expect(exportComplete).toBeEnabled();
  const downloadPromise = page.waitForEvent('download');
  await exportComplete.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^puzzle-[0-9a-f]{8}-complete\.json$/);

  const savedPath = testInfo.outputPath('complete.json');
  await download.saveAs(savedPath);
  const exported = JSON.parse(readFileSync(savedPath, 'utf8')) as {
    type: string;
    gridSize: number;
    title: string;
    grid: { puzzleLetter: string | null }[][];
    words: unknown[];
  };
  expect(exported.type).toBe('complete');
  expect(exported.gridSize).toBe(3);
  expect(exported.title).toBe('E2E Fixture Puzzle');
  expect(exported.grid[0]?.map((c) => c.puzzleLetter)).toEqual(['C', 'A', 'T']);
  expect(exported.words).toHaveLength(6);
});

test('builder: autosave survives reload via pagehide flush', async ({ page }) => {
  await page.goto('/#/build');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Build a puzzle', exact: true })
  ).toBeVisible();

  const gridSize = page.getByLabel('Grid size:');
  await gridSize.fill('3');
  await gridSize.blur();
  await expect(page.getByRole('gridcell')).toHaveCount(9);

  // The fresh 3×3 is all-black: carve every cell white in design mode so Fill
  // mode has clickable, typeable runs.
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      await cell(page, r, c).click();
    }
  }

  await page.getByRole('button', { name: 'Fill', exact: true }).click();
  await cell(page, 0, 0).click();
  await page.keyboard.type('CAT');
  await expect(cell(page, 0, 0)).toHaveAccessibleName(/letter C/);
  const title = page.getByLabel('Title');
  await title.fill('Persisted');
  await title.blur();

  // No wait: the pagehide flush is the wiring under test. The reload keeps
  // the #/build hash, so the builder is up directly — no navigation needed.
  await page.reload();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Build a puzzle', exact: true })
  ).toBeVisible();
  await expect(cell(page, 0, 0)).toHaveAccessibleName(/letter C/);
  await expect(page.getByLabel('Title')).toHaveValue('Persisted');
});

test('builder: symmetry enforcement persists and locks', async ({ page }) => {
  await page.goto('/#/build');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Build a puzzle', exact: true })
  ).toBeVisible();

  // The fresh 15×15 canvas is all-black, so the symmetry gate is open. Turn
  // on 180°, then pin the orbit expansion to accessible names only: one
  // design-mode click on (0,0) turns its 180° partner (14,14) white too.
  await page.getByRole('button', { name: '180°', exact: true }).click();
  await expect(page.getByRole('button', { name: '180°', exact: true, pressed: true })).toBeVisible();

  await cell(page, 0, 0).click();
  await expect(cell(page, 0, 0)).toHaveAccessibleName(/empty/);
  await expect(cell(page, 14, 14)).toHaveAccessibleName(/empty/);

  // Whites exist, so the all-black gate closes: 90° is disabled and the row
  // explains why. Blankness ignores carved whites, so the grid-size control's
  // copy-identical hint stays hidden — this row renders the only match.
  await expect(page.getByRole('button', { name: '90°', exact: true })).toBeDisabled();
  await expect(page.getByText('Disabled — clear the grid first.', { exact: true })).toBeVisible();

  // The reset guard fires only on non-blank content, and blankness ignores
  // carved whites — one typed letter makes the guarded flow real. A lone
  // white cell is in no run and takes no cursor, so first give (0,0) an
  // across neighbour: the 180° orbit carves (0,1) and (14,13) together.
  await cell(page, 0, 1).click();
  await expect(cell(page, 0, 1)).toHaveAccessibleName(/empty/);
  await page.getByRole('button', { name: 'Fill', exact: true }).click();
  await cell(page, 0, 0).click();
  await page.keyboard.type('A');
  await expect(cell(page, 0, 0)).toHaveAccessibleName(/letter A/);

  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Reset builder?' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Reset', exact: true }).click();

  // Fresh canvas: all-black again with no active symmetry.
  await expect(cell(page, 0, 0)).toHaveAccessibleName(/blocked/);
  await expect(cell(page, 14, 14)).toHaveAccessibleName(/blocked/);
  await expect(page.getByRole('button', { name: '180°', exact: true, pressed: false })).toBeVisible();

  // 90° implies 180°: both read pressed, but the implied 180° control is
  // locked — removing it would not change the generated group.
  await page.getByRole('button', { name: '90°', exact: true }).click();
  await expect(page.getByRole('button', { name: '90°', exact: true, pressed: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: '180°', exact: true, pressed: true })).toBeDisabled();

  // No wait: the pagehide flush is the persistence wiring under test. The
  // selection rides the builder-snapshot wrapper (format v4 moved it out of
  // the embedded puzzle), so the pressed/locked pair survives the reload.
  await page.reload();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Build a puzzle', exact: true })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: '90°', exact: true, pressed: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '180°', exact: true, pressed: true })).toBeDisabled();
});

test('builder: export incomplete, re-import over content via confirm modal', async (
  { page },
  testInfo
) => {
  await page.goto('/#/build');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Build a puzzle', exact: true })
  ).toBeVisible();

  const gridSize = page.getByLabel('Grid size:');
  await gridSize.fill('3');
  await gridSize.blur();
  await expect(page.getByRole('gridcell')).toHaveCount(9);

  // The fresh 3×3 is all-black: carve every cell white in design mode so Fill
  // mode has clickable, typeable runs.
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      await cell(page, r, c).click();
    }
  }

  await page.getByRole('button', { name: 'Fill', exact: true }).click();
  await cell(page, 0, 0).click();
  await page.keyboard.type('CAT');
  const title = page.getByLabel('Title');
  await title.fill('Import round trip');
  await title.blur();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Incomplete', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^puzzle-[0-9a-f]{8}-incomplete\.json$/);
  const savedPath = testInfo.outputPath('incomplete.json');
  await download.saveAs(savedPath);

  // Diverge the builder from the exported snapshot before re-importing it.
  await cell(page, 1, 0).click();
  await page.keyboard.type('ARE');
  await expect(cell(page, 1, 1)).toHaveAccessibleName(/letter R/);

  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles(savedPath);

  // The builder is non-blank, so the import-confirm guard fires.
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Import puzzle?' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();

  await expect(cell(page, 0, 2)).toHaveAccessibleName(/letter T/);
  await expect(cell(page, 1, 0)).toHaveAccessibleName(/empty/);
  await expect(page.getByLabel('Title')).toHaveValue('Import round trip');
});
