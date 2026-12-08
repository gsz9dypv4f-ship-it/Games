import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
const path=(rel:string)=>fileURLToPath(new URL(rel,import.meta.url));
export default defineConfig({root:path('./'),publicDir:false,server:{host:'127.0.0.1',fs:{allow:[path('../../')]}}});
