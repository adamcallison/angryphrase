import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chromeAppDir = path.join(repoRoot, 'src', 'chrome-app');

/**
 * The overlay filename a channel segment would use, or null when there is
 * none. A channel is a `channel/<name>` branch segment (`'dev'` for
 * `channel/dev`); the main/root build passes `''`. Only a plain lowercase
 * segment (`^[a-z0-9][a-z0-9-]*$`, the same conservative shape the deploy
 * workflow uses for channel branch segments) yields a filename — no `/`,
 * `..`, or dots — so no channel value can resolve outside `src/chrome-app/`.
 * A null return is the "no overlay file" answer, not an error: an overlay
 * applies when its file exists, and creating that file is the conscious
 * change a future channel makes.
 *
 * @param {string} channel - the build channel; `''` for the main build.
 * @returns {string | null} the candidate overlay filename, or null.
 */
export function overlayFileForChannel(channel) {
  return /^[a-z0-9][a-z0-9-]*$/.test(channel) ? `manifest.${channel}.json` : null;
}

/**
 * The channel-aware chrome-app manifest transform.
 *
 * The channel arrives here as an option, never via `process.env`
 * (vite.config.ts is the one env reader). An overlay applies by file
 * existence — `overlayFileForChannel` names the candidate and the plugin
 * reads it only when it exists — so a channel with no overlay file gets
 * the base manifest unchanged and a future channel is a conscious change
 * (creating the overlay file), not a silent dev tint. The merge is a
 * shallow spread onto the base — one owner per field, and arrays replace
 * wholesale, never concatenate.
 *
 * @param {Record<string, unknown>} base - the parsed base manifest content.
 * @param {Record<string, unknown> | null} overlay - the parsed overlay
 *   content, or null when the channel has no overlay file.
 * @returns {Record<string, unknown>} the manifest content to emit.
 */
export function manifestForChannel(base, overlay) {
  if (overlay === null) {
    return base;
  }
  return { ...base, ...overlay };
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
  const overlayFile = overlayFileForChannel(channel);
  const overlay =
    overlayFile !== null && fs.existsSync(path.join(chromeAppDir, overlayFile))
      ? readManifestSource(overlayFile)
      : null;

  return {
    name: 'chrome-app-manifest',
    generateBundle() {
      const manifest = manifestForChannel(base, overlay);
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
