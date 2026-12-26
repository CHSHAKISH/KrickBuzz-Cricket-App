import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';

const COMPRESSIBLE = /\.(js|css|html|svg|json|webmanifest)$/;

/** Compresses once here, at the best setting, because the free server has very little CPU. */
function precompress(): Plugin {
  let outDir = '';
  return {
    name: 'precompress',
    apply: 'build',
    configResolved: (config) => {
      outDir = join(config.root, config.build.outDir);
    },
    closeBundle: async () => {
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
    },
  };
}

const API = 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), precompress()],
  // Reads workspace packages from source, so a change there shows up at once.
  resolve: { conditions: ['@krikbuzz/source', ...defaultClientConditions] },
  build: { target: 'es2022', assetsInlineLimit: 0 },
  server: { proxy: { '/api': API, '/ws': { target: API, ws: true } } },
});
