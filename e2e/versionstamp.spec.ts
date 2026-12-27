import { expect, test } from '@playwright/test';

test('versionstamp: visible on a phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');

  await expect(page.getByRole('contentinfo')).toBeVisible();
});

test('versionstamp: visible on the desktop viewport', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('contentinfo')).toBeVisible();
});
