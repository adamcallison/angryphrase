import { describe, expect, it } from 'vitest';
import { manifestForChannel } from '../../tools/chromeAppPlugin';

// A minimal base shaped like the real manifest source
// (src/chrome-app/manifest.webmanifest), whose name is "angryphrase" — so
// the derived channel identities are "<base name> <segment>"
// (architecture.md §1, channel round).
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

describe('manifestForChannel', () => {
  it('manifestForChannel: an empty channel (main build) returns the base content unchanged', () => {
    expect(manifestForChannel(base, '')).toEqual(base);
  });

  it('manifestForChannel: a channel suffixes the name and short_name — dev yields "angryphrase dev"', () => {
    const manifest = manifestForChannel(base, 'dev');
    expect(manifest.name).toBe('angryphrase dev');
    expect(manifest.short_name).toBe('angryphrase dev');
    expect(manifest.description).toBe('Build and solve cryptic-style crossword puzzles.');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#ffffff');
    expect(manifest.background_color).toBe('#ffffff');
    expect(manifest.icons).toEqual(base.icons);
  });

  it('manifestForChannel: a second channel derives its own identity — newpuzzles yields "angryphrase newpuzzles"', () => {
    const manifest = manifestForChannel(base, 'newpuzzles');
    expect(manifest.name).toBe('angryphrase newpuzzles');
    expect(manifest.short_name).toBe('angryphrase newpuzzles');
  });

  it('manifestForChannel: a non-segment channel (dots, slashes, uppercase) returns the base unchanged', () => {
    // The deploy workflow's guard never produces these, but the plugin is
    // also the dev-server and local-build seam, so anything that is not a
    // plain lowercase segment gets the base rather than a derived identity.
    expect(manifestForChannel(base, '../evil')).toEqual(base);
    expect(manifestForChannel(base, 'a.b')).toEqual(base);
    expect(manifestForChannel(base, 'Dev')).toEqual(base);
  });

  it('manifestForChannel: the base is never mutated', () => {
    const baseBefore = structuredClone(base);
    manifestForChannel(base, 'dev');
    expect(base).toEqual(baseBefore);
  });
});
