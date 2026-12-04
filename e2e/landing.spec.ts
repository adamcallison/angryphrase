import { expect, test } from '@playwright/test';

test('landing: boot lands on the landing page and neither route persists across reload', async ({
  page
}) => {
  await page.goto('/');

  await expect(
    page.getByRole('heading', { level: 1, name: 'angryphrase', exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'What would you like to do?', exact: true })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Build', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Build', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Build a puzzle', exact: true })
  ).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole('heading', { level: 2, name: 'What would you like to do?', exact: true })
  ).toBeVisible();

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Import a puzzle to start solving', exact: true })
  ).toBeVisible();
});
