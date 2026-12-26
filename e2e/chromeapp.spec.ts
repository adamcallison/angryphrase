import { expect, test } from '@playwright/test';

// The chrome-app journey pins the §1 sidecar wiring: the manifest link in
// the head, the sidecars served from dist/ root, and a registration that
// actually lands against the preview server. The sidecars have no
// accessible surface, so this spec is request/head-level — the recorded
// §12 exception (same standing as the settings journey's dark-class
// read), not the accessible-tree locator rule.
test('chromeapp: sidecars served, manifest linked, app boots with the worker registered', async ({ page }) => {
  await page.goto('/');

  // Head-level: exactly one manifest link, carrying the channel-relative
  // href (the §1 no-absolute-paths rule).
  const manifestLink = page.locator('link[rel="manifest"]');
  await expect(manifestLink).toHaveCount(1);
  await expect(manifestLink).toHaveAttribute('href', './manifest.webmanifest');

  // The manifest is served and carries the required fields, both icons
  // included with correct sizes.
  const manifestRes = await page.request.get('/manifest.webmanifest');
  expect(manifestRes.status()).toBe(200);
  const manifest = (await manifestRes.json()) as {
    name: string;
    display: string;
    start_url: string;
    icons: { src: string; sizes: string; type: string }[];
  };
  expect(manifest.name).toBe('angryphrase');
  expect(manifest.display).toBe('standalone');
  expect(manifest.start_url).toBe('./');
  expect(manifest.icons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ src: './icon-192.png', sizes: '192x192', type: 'image/png' }),
      expect.objectContaining({ src: './icon-512.png', sizes: '512x512', type: 'image/png' })
    ])
  );

  // The worker is served as non-empty JavaScript.
  const swRes = await page.request.get('/sw.js');
  expect(swRes.status()).toBe(200);
  expect(swRes.headers()['content-type']).toContain('javascript');
  expect((await swRes.text()).length).toBeGreaterThan(0);

  // Both icons are served as PNG.
  for (const icon of ['/icon-192.png', '/icon-512.png']) {
    const iconRes = await page.request.get(icon);
    expect(iconRes.status()).toBe(200);
    expect(iconRes.headers()['content-type']).toBe('image/png');
  }

  // Registration actually succeeds on the preview server. Bounded poll:
  // the registration is fired from the window load handler, so it lands
  // shortly after goto resolves.
  await expect
    .poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration()) != null))
    .toBe(true);

  // The app booted normally alongside the launch plumbing.
  await expect(
    page.getByRole('heading', { level: 1, name: 'angryphrase', exact: true })
  ).toBeVisible();
});
