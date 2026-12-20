import { expect, test } from '@playwright/test';

// The URL contract's single owner: every journey here pins how location.hash
// and the route relate, against the production artifact. Screen identity is
// asserted through the screen's h2 — the accessible name of each route.

test('routing: boots to the landing page with no hash', async ({ page }) => {
  await page.goto('/');

  await expect(
    page.getByRole('heading', { level: 2, name: 'What would you like to do?', exact: true })
  ).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test('routing: a deep link boots straight into the builder', async ({ page }) => {
  await page.goto('/#/build');

  await expect(
    page.getByRole('heading', { level: 2, name: 'Build a puzzle', exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'What would you like to do?', exact: true })
  ).toHaveCount(0);
});

test('routing: a deep link boots straight into the player', async ({ page }) => {
  await page.goto('/#/play');

  await expect(
    page.getByRole('heading', { level: 2, name: 'Import a puzzle to start solving', exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'What would you like to do?', exact: true })
  ).toHaveCount(0);
});

test('routing: in-app navigation writes the hash; Back and Forward walk it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Build', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Build a puzzle', exact: true })
  ).toBeVisible();
  await expect(page).toHaveURL(/\/#\/build$/);

  await page.goBack();
  await expect(
    page.getByRole('heading', { level: 2, name: 'What would you like to do?', exact: true })
  ).toBeVisible();
  await expect(page).toHaveURL(/\/$/);

  await page.goForward();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Build a puzzle', exact: true })
  ).toBeVisible();
  await expect(page).toHaveURL(/\/#\/build$/);
});

test('routing: the route persists across reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Build', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Build a puzzle', exact: true })
  ).toBeVisible();

  // The hash-driven boot dispatch runs before mount, so the builder renders
  // on first paint — the landing page never shows.
  await page.reload();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Build a puzzle', exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'What would you like to do?', exact: true })
  ).toHaveCount(0);
  await expect(page).toHaveURL(/\/#\/build$/);
});

test('routing: an unrecognized hash stays on the landing page', async ({ page }) => {
  await page.goto('/#/garbage');

  await expect(
    page.getByRole('heading', { level: 2, name: 'What would you like to do?', exact: true })
  ).toBeVisible();
  await expect(page).toHaveURL(/\/#\/garbage$/);
});

test('routing: an uncommitted builder draft does not survive a reload (accepted, architecture.md §7 Drafts)', async ({ page }) => {
  await page.goto('/#/build');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Build a puzzle', exact: true })
  ).toBeVisible();

  // fill() focuses without blurring, so the title draft stays uncommitted.
  // The reload is the one history verb that keeps it so: a Back walk commits
  // the focused draft first (the browser blurs on the history jump, and
  // Chromium even fires change when a focused dirty input is detached by the
  // route unmount). Unload commits nothing, so the draft dies uncommitted.
  await page.getByLabel('Title').fill('Draft');

  await page.reload();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Build a puzzle', exact: true })
  ).toBeVisible();
  // The mid-edit draft was component-local and died with the page — the
  // human-approved behaviour this journey pins as intentional.
  await expect(page.getByLabel('Title')).toHaveValue('');
});

test('routing: the header icon returns to the landing page', async ({ page }) => {
  await page.goto('/#/build');

  await page.getByRole('button', { name: 'Back to landing page' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'What would you like to do?', exact: true })
  ).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});
