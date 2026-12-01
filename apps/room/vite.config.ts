import { defineConfig } from 'vite';

// BASE_PATH is set by the GitHub Pages workflow (e.g. "/Games/room/").
// Locally and in tests the app is served from "/".
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    // the big libraries in their own files: they rarely change, so browsers keep them cached across updates.
    // Spark (the Gaussian-splat renderer) ships its WebAssembly inside its module, so its chunk alone is
    // ~2.7 MB and can't be split further; the limit is set just above it.
    chunkSizeWarningLimit: 2800,
    rollupOptions: {
      output: {
        manualChunks: (id) => (id.includes('node_modules/three/') ? 'three' : id.includes('node_modules/@sparkjsdev/') ? 'spark' : id.includes('node_modules/postprocessing/') ? 'postprocessing' : undefined),
      },
    },
  },
  server: { host: true },
  preview: { host: true, port: 4173, strictPort: true },
});
