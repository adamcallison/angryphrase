import { describe, expect, it } from 'vitest';
import { manifestForChannel } from '../../tools/chromeAppPlugin';

// A minimal base/overlay pair shaped like the real manifest sources
// (src/chrome-app/manifest.webmanifest and manifest.dev.json): the real
// overlay is names-only — the dev identity is the name, the logo unshifted —
// but this fixture's overlay also carries an icons override, to pin the
// wholesale-replacement semantics of the shallow spread (an overlay array
// replaces the base's, never concatenates) — architecture.md §1, channel
// round.
const base = {
  name: 'angryphrase',
  short_name: 'angryphrase',
  description: 'Build and solve cryptic-style crossword puzzles.',
  start_url: './',
  scope: './',
  display: 'standalone',
  theme_color: '#ffffff',
  background_color: '#ffffff',
  icons: [
    { src: './icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: './icon-512.png', sizes: '512x512', type: 'image/png' }
  ]
};

const overlay = {
  name: 'angryphrase dev',
  short_name: 'angryphrase dev',
  icons: [
    { src: './icon-192-dev.png', sizes: '192x192', type: 'image/png' },
    { src: './icon-512-dev.png', sizes: '512x512', type: 'image/png' }
  ]
};

describe('manifestForChannel', () => {
  it('manifestForChannel: empty channel returns the base content unchanged', () => {
    expect(manifestForChannel(base, overlay, '')).toEqual(base);
  });

  it('manifestForChannel: development channel applies the overlay — overlay fields win, base fields retained', () => {
    const manifest = manifestForChannel(base, overlay, 'development');
    expect(manifest.name).toBe('angryphrase dev');
    expect(manifest.short_name).toBe('angryphrase dev');
    expect(manifest.icons).toEqual(overlay.icons);
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.theme_color).toBe('#ffffff');
    expect(manifest.background_color).toBe('#ffffff');
    expect(manifest.description).toBe('Build and solve cryptic-style crossword puzzles.');
  });

  it('manifestForChannel: neither input is mutated', () => {
    const baseBefore = structuredClone(base);
    const overlayBefore = structuredClone(overlay);
    manifestForChannel(base, overlay, 'development');
    expect(base).toEqual(baseBefore);
    expect(overlay).toEqual(overlayBefore);
  });

  it('manifestForChannel: icons are replaced wholesale, not concatenated', () => {
    const manifest = manifestForChannel(base, overlay, 'development');
    expect(manifest.icons).toHaveLength(2);
    expect(manifest.icons).toEqual(overlay.icons);
  });

  it('manifestForChannel: a channel other than development returns the base', () => {
    // A future channel is a conscious change, not a silent dev tint.
    const manifest = manifestForChannel(base, overlay, 'canary');
    expect(manifest).toEqual(base);
    expect(manifest.icons).toEqual(base.icons);
  });
});
