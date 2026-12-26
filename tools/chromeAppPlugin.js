import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chromeAppDir = path.join(repoRoot, 'src', 'chrome-app');

/**
 * The channel-aware chrome-app manifest transform.
 *
 * Only the `/dev/` build sets `APP_BUILD_CHANNEL`; the channel arrives here
 * as an option, never via `process.env` (vite.config.ts is the one env
 * reader). The overlay is a shallow spread onto the base — one owner per
 * field, so a non-dev channel is the base content unchanged and a future
 * channel is a conscious change, not a silent dev tint.
 *
 * @param {Record<string, unknown>} base - the parsed base manifest content.
 * @param {Record<string, unknown>} overlay - the parsed dev overlay content.
 * @param {string} channel - the build channel, `'development'` for `/dev/`.
 * @returns {Record<string, unknown>} the manifest content to emit.
 */
export function manifestForChannel(base, overlay, channel) {
  if (channel === 'development') {
    return { ...base, ...overlay };
  }
  return base;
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
 * @param {{ channel: string }} options - the build channel, read from the
 *   environment by the caller (vite.config.ts).
 * @returns {import('vite').Plugin}
 */
export function chromeAppPlugin({ channel }) {
  const base = readManifestSource('manifest.webmanifest');
  const overlay = readManifestSource('manifest.dev.json');

  return {
    name: 'chrome-app-manifest',
    generateBundle() {
      const manifest = manifestForChannel(base, overlay, channel);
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
