// Stops anything still listening on the browser-test ports (a preview server or
// local relay left over from an earlier run would otherwise answer instead of
// the fresh build; playwright.config.ts refuses to reuse them and fails loudly).
// Linux/macOS: uses `lsof`, or `fuser` when lsof is missing. Safe to run anytime.
import { execSync } from 'node:child_process';

const PORTS = [4173, 4174, 8787];
const sh = (cmd) => { try { return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };

let stopped = 0;
for (const port of PORTS) {
  const pids = (sh(`lsof -ti tcp:${port} -sTCP:LISTEN`) || sh(`fuser ${port}/tcp`)).split(/\s+/).filter((p) => /^\d+$/.test(p) && Number(p) !== process.pid);
  for (const pid of pids) {
    try { process.kill(Number(pid), 'SIGTERM'); stopped++; console.log(`stopped pid ${pid} (port ${port})`); } catch { /* already gone */ }
  }
}
if (!stopped) console.log('test ports are free');
