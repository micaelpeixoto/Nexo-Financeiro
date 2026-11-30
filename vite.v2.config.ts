import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';

const root = fileURLToPath(new URL('./v2/', import.meta.url));
const nodeModules = fileURLToPath(new URL('./node_modules/', import.meta.url));

export default defineConfig({
  root,
  base: './',
  publicDir: false,
  cacheDir: fileURLToPath(new URL('./v2/.vite-cache/', import.meta.url)),
  envDir: false,
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    port: 3001,
    strictPort: true,
    fs: {allow: [root, nodeModules]},
  },
  preview: {
    host: '127.0.0.1',
    port: 3001,
    strictPort: true,
  },
});
