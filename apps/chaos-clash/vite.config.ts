import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Update D: writes dist/sw.js (from sw/sw.js) with every build file and a hash of its
 *  contents, so phones keep the game cached and fetch only what changed in an update. */
export function swPlugin(): Plugin {
  let outDir = 'dist';
  const fingerprinted = new Set<string>();
  return {
    name: 'chaos-clash-sw',
    apply: 'build',
    configResolved(c) { outDir = resolve(c.root, c.build.outDir); },
    generateBundle(_, bundle) {
      // Only hashed *emitted* assets are immutable. A public file with a
      // coincidentally similar name must still respect versioned cache rules.
      for (const file of Object.keys(bundle)) if (/^assets\/.+-[\w-]{8,}\.[\w]+$/.test(file)) fingerprinted.add(file);
    },
    closeBundle() {
      const assets: Record<string, string> = {};
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const full = join(dir, name);
          if (statSync(full).isDirectory()) { walk(full); continue; }
          const path = relative(outDir, full).split('\\').join('/');
          // the page is always fetched fresh; the iOS launch images are only read by the home screen
          if (path === 'index.html' || path === 'sw.js' || /^app\/splash-/.test(path)) continue;
          assets[path] = createHash('sha256').update(readFileSync(full)).digest('hex').slice(0, 12);
        }
      };
      walk(outDir);
      const version = createHash('sha256').update(JSON.stringify(assets)).digest('hex').slice(0, 12);
      const src = readFileSync(new URL('./sw/sw.js', import.meta.url), 'utf8')
        .replace('__VERSION__', version).replace('__ASSETS__', JSON.stringify(assets))
        .replace('__IMMUTABLE__', JSON.stringify([...fingerprinted].filter((file) => file in assets).sort()));
      writeFileSync(join(outDir, 'sw.js'), src);
      // stamp the page with the same version, so a launch can tell when an older offline cache
      // (from before an update) is still in charge and wait for the new one (src/swUpdate.ts)
      const page = join(outDir, 'index.html');
      try { writeFileSync(page, readFileSync(page, 'utf8').replace('__CC_BUILD__', version)); } catch { /* no page in this build */ }
    },
  };
}

// BASE_PATH is set by the GitHub Pages workflow ("/Games/chaos-clash/").
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [swPlugin()],
  build: {
    target: 'es2022', outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1600,
    // the 3D engine in its own file: it rarely changes, so phones keep it cached across game updates
    rollupOptions: { output: { manualChunks: (id) => (id.includes('node_modules/three/') && !id.includes('/exporters/') ? 'three' : undefined) } },
  },
  server: { host: true },
  preview: { host: true, port: 4174, strictPort: true },
});
