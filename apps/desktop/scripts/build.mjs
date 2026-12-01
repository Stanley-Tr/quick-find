import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');

await Promise.all([
  build({
    entryPoints: [path.join(pkgRoot, 'src', 'main', 'index.ts')],
    outfile: path.join(pkgRoot, 'dist', 'main', 'index.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    sourcemap: true,
    external: ['electron', 'better-sqlite3'],
  }),
  build({
    entryPoints: [path.join(pkgRoot, 'src', 'preload', 'index.ts')],
    outfile: path.join(pkgRoot, 'dist', 'preload', 'index.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    sourcemap: true,
    external: ['electron'],
  }),
]);
