import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'vite';

// Use the same TS/JSX transform as the UI, but never write to the host's wwwroot.
const tests = readdirSync('tests').filter((name) => name.endsWith('.test.ts'));
if (!tests.length) throw new Error('No frontend tests found');
const outDir = mkdtempSync(resolve('node_modules', '.talos-tests-'));
try {
  await build({
    configFile: false,
    logLevel: 'error',
    esbuild: { jsx: 'automatic' },
    resolve: {
      alias: {
        '@launcher-kit/ui': resolve('../shared/launcher-kit/ui/src'),
      },
    },
    build: {
      ssr: true,
      outDir,
      emptyOutDir: false,
      rollupOptions: {
        external: ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom', 'react-dom/server', 'framer-motion', 'lucide-react'],
        input: tests.map((file) => resolve('tests', file)),
        output: { entryFileNames: '[name].mjs' },
      },
    },
  });
  const files = tests.map((file) => join(outDir, file.replace(/\.ts$/, '.mjs')));
  const run = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
