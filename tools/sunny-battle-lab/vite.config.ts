import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
const fromHere=(path:string)=>fileURLToPath(new URL(path,import.meta.url));
export default defineConfig({
  root:fromHere('./'),
  publicDir: false,
  server:{host:'127.0.0.1',fs:{allow:[fromHere('../../')]}},
});
