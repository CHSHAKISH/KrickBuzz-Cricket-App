import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';

const COMPRESSIBLE = /\.(js|css|html|svg|json|webmanifest)$/;

/** What the app needs to open without a network. */
const OFFLINE = /\.(js|css|html|svg|png|woff2|webmanifest)$/;

/**
 * Writes the service worker with the list of built files. Its version is a fingerprint of
 * their content, so phones fetch the app again exactly when something has changed.
 */
async function writeServiceWorker(root: string, outDir: string): Promise<void> {
  const names = (await readdir(outDir, { recursive: true }))
    .filter((name) => OFFLINE.test(name))
    .sort();
  const hash = createHash('sha256');
  for (const name of names) hash.update(name).update(await readFile(join(outDir, name)));
  const files = names
    .map((name) => `/${name.split(sep).join('/')}`)
    .map((path) => (path === '/index.html' ? '/' : path));
  const code = await readFile(join(root, 'service-worker.js'), 'utf8');
  const version = hash.digest('hex').slice(0, 12);
  await writeFile(
    join(outDir, 'sw.js'),
    `const VERSION = '${version}';\nconst FILES = ${JSON.stringify(files)};\n${code}`,
  );
}

/** Compresses once here, at the best setting, because the free server has very little CPU. */
async function compress(outDir: string): Promise<void> {
  const files = await readdir(outDir, { recursive: true });
  await Promise.all(
    files
      .filter((file) => COMPRESSIBLE.test(file))
      .map(async (file) => {
        const path = join(outDir, file);
        const content = await readFile(path);
        const params = { [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY };
        const [br, gz] = await Promise.all([
          promisify(brotliCompress)(content, { params }),
          promisify(gzip)(content, { level: 9 }),
        ]);
        if (br.length < content.length) await writeFile(`${path}.br`, br);
        if (gz.length < content.length) await writeFile(`${path}.gz`, gz);
      }),
  );
}

function finishBuild(): Plugin {
  let root = '';
  let outDir = '';
  return {
    name: 'finish-build',
    apply: 'build',
    configResolved: (config) => {
      ({ root } = config);
      outDir = join(config.root, config.build.outDir);
    },
    closeBundle: async () => {
      await writeServiceWorker(root, outDir);
      await compress(outDir);
    },
  };
}

const API = 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), finishBuild()],
  // Reads workspace packages from source, so a change there shows up at once.
  resolve: { conditions: ['@krikbuzz/source', ...defaultClientConditions] },
  build: { target: 'es2022', assetsInlineLimit: 0 },
  server: { proxy: { '/api': API, '/ws': { target: API, ws: true } } },
});
