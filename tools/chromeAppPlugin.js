import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chromeAppDir = path.join(repoRoot, 'src', 'chrome-app');

/**
 * The channel-aware chrome-app manifest transform.
 *
 * A channel's identity is derived from its segment (human decision
 * 2026-12-28, superseding the same day's by-existence overlay and the
 * 2026-12-26 "conscious change" rule): a channel is a `channel/<name>`
 * branch segment (`'dev'` for `channel/dev`), and a plain lowercase
 * segment (`^[a-z0-9][a-z0-9-]*$`, the same conservative shape the deploy
 * workflow uses) gets `name`/`short_name` = `<base name> <segment>` with
 * every other field the base's, untouched. Anything else — `''` (the
 * main/root build) or a non-segment (unreachable from the deploy
 * workflow's guard, but this plugin is also the dev-server and
 * local-build seam) — returns the base unchanged. The base is never
 * mutated. A channel ever needing a *custom* identity beyond this
 * derivation would reintroduce an overlay — a recorded decision to take
 * then, not machinery kept for its own sake.
 *
 * @param {Record<string, unknown>} base - the parsed base manifest content.
 * @param {string} channel - the build channel; `''` for the main build.
 * @returns {Record<string, unknown>} the manifest content to emit.
 */
export function manifestForChannel(base, channel) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(channel)) {
    return base;
  }
  return {
    ...base,
    name: `${base.name} ${channel}`,
    short_name: `${base.short_name} ${channel}`
  };
}

function readManifestSource(file) {
  return JSON.parse(fs.readFileSync(path.join(chromeAppDir, file), 'utf8'));
}

/**
 * A Vite plugin owning chrome-app manifest emission. The manifest sources
 * sit outside `public/` on purpose: an emitted asset and a publicDir copy
 * of the same filename collide, and the copy wins silently — so this
 * plugin is the sole emitter. The dev server also serves the base
 * manifest at `/manifest.webmanifest` (publicDir no longer contains it).
 *
 * @param {{ channel: string }} options - the build channel, a
 *   `channel/<name>` branch segment (`''` for the main build), read from
 *   the environment by the caller (vite.config.ts).
 * @returns {import('vite').Plugin}
 */
export function chromeAppPlugin({ channel }) {
  const base = readManifestSource('manifest.webmanifest');

  return {
    name: 'chrome-app-manifest',
    generateBundle() {
      const manifest = manifestForChannel(base, channel);
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.webmanifest',
        source: JSON.stringify(manifest, null, 2)
      });
    },
    configureServer(server) {
      server.middlewares.use('/manifest.webmanifest', (_req, res) => {
        res.setHeader('Content-Type', 'application/manifest+json');
        res.end(JSON.stringify(base, null, 2));
      });
    }
  };
}
