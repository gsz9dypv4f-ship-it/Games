import { defineConfig } from 'vite';

// BASE_PATH is set by the GitHub Pages workflow ("/Games/chaos-clash/").
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  build: {
    target: 'es2022', outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1600,
    // the 3D engine in its own file: it rarely changes, so phones keep it cached across game updates
    rollupOptions: { output: { manualChunks: (id) => (id.includes('node_modules/three/') && !id.includes('/exporters/') ? 'three' : undefined) } },
  },
  server: { host: true },
  preview: { host: true, port: 4174, strictPort: true },
});
