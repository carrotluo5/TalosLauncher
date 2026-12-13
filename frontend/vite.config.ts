import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const props = readFileSync(new URL('../Directory.Build.props', import.meta.url), 'utf8');
const version = props.match(/<Version>\s*(\d+\.\d+\.\d+)\s*<\/Version>/)?.[1];
if (!version) throw new Error('Expected a stable X.Y.Z version in Directory.Build.props');

export default defineConfig({
  base: './',
  define: { __TALOS_VERSION__: JSON.stringify(version) },
  plugins: [react(), tailwindcss()],
  build: {
    outDir: '../src/TalosLauncher.Host/wwwroot',
    emptyOutDir: true,
    assetsDir: 'assets',
  },
});
