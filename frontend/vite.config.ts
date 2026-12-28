import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
  resolve: {
    alias: {
      '@launcher-kit/ui': fileURLToPath(new URL('../shared/launcher-kit/ui/src', import.meta.url)),
      react: fileURLToPath(new URL('./node_modules/react', import.meta.url)),
      'react-dom': fileURLToPath(new URL('./node_modules/react-dom', import.meta.url)),
      'framer-motion': fileURLToPath(new URL('./node_modules/framer-motion', import.meta.url)),
      'lucide-react': fileURLToPath(new URL('./node_modules/lucide-react', import.meta.url)),
    },
  },
  server: {
    fs: {
      allow: ['..'],
    },
  },
  build: {
    outDir: '../src/TalosLauncher.Host/wwwroot',
    emptyOutDir: true,
    assetsDir: 'assets',
  },
});
