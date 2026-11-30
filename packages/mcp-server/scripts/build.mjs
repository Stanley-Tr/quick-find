import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');

await build({
  entryPoints: [path.join(pkgRoot, 'src', 'cli.ts')],
  outfile: path.join(pkgRoot, 'dist', 'index.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  sourcemap: true,
  // Keep native better-sqlite3 external so Windows packaging reuses the
  // Electron-compiled ABI binary via ELECTRON_RUN_AS_NODE=1 and NODE_PATH.
  external: ['better-sqlite3'],
  banner: {
    js: '#!/usr/bin/env node',
  },
});
