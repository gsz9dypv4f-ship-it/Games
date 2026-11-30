import { defineConfig } from 'vite';

// BASE_PATH is set by the GitHub Pages workflow ("/Games/chaos-clash/").
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  build: { target: 'es2022', outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1600 },
  server: { host: true },
  preview: { host: true, port: 4174, strictPort: true },
});
