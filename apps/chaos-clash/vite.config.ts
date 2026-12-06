import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { installLocalReactorOverride } from './reactorModelSwap';

/** Update D: writes dist/sw.js (from sw/sw.js) with every build file and a hash of its
 *  contents, so phones keep the game cached and fetch only what changed in an update. */
export function swPlugin(): Plugin {
  let outDir = 'dist';
  let root = '';
  return {
    name: 'chaos-clash-sw',
    apply: 'build',
    configResolved(c) { root = c.root; outDir = join(c.root, c.build.outDir); },
    async closeBundle() {
      await installLocalReactorOverride(root, outDir);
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
        .replace('__VERSION__', version).replace('__ASSETS__', JSON.stringify(assets));
      writeFileSync(join(outDir, 'sw.js'), src);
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
