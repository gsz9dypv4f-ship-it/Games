// Start / stop the relay on the local Cloudflare runtime (wrangler dev) for tests.
import { spawn, type ChildProcess } from 'node:child_process';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface LocalRelay { url: string; port: number; stop(): void }

export async function startLocalRelay(port: number, vars: Record<string, string | number> = {}): Promise<LocalRelay> {
  const cwd = fileURLToPath(new URL('..', import.meta.url));
  rmSync(new URL(`../.wrangler/test-${port}`, import.meta.url), { recursive: true, force: true }); // start empty
  const args = ['wrangler', 'dev', '--local', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', `.wrangler/test-${port}`];
  for (const [k, v] of Object.entries(vars)) args.push('--var', `${k}:${v}`);
  const child: ChildProcess = spawn('npx', args, { cwd, detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout!.on('data', (d) => { out += d; });
  child.stderr!.on('data', (d) => { out += d; });
  const stop = () => { try { process.kill(-child.pid!, 'SIGTERM'); } catch { /* gone */ } };
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(`${url}/health`); if (r.ok) return { url, port, stop }; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 500));
    if (child.exitCode !== null) break;
  }
  stop();
  throw new Error(`relay did not start:\n${out}`);
}
