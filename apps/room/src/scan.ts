import type { CoverConfig, WalkGridData } from '@games/engine';

/** Shape of public/scans/<name>/scan.json (written by scripts/process-splat.mjs). */
export interface ScanConfig {
  name: string;
  files: {
    desktop: { url: string; bytes: number };
    mobile: { url: string; bytes: number };
  };
  transform: {
    position: [number, number, number];
    rotationDeg: [number, number, number];
    scale: number;
    /** optional world-space fine-tune: [pitch, yaw, roll] degrees */
    adjustDeg?: [number, number, number];
  };
  room: { min: [number, number, number]; max: [number, number, number] };
  camera: { eyeHeight: number; radius: number; inset: number; spawn: [number, number]; yawDeg: number; fov: number };
  collision: WalkGridData & { mode: 'grid' | 'box' };
  /** optional stand-ins for unscanned areas */
  cover?: CoverConfig & {
    fog?: { enabled: boolean; center: [number, number]; dir: [number, number]; amount: number; color: string } | null;
  } | null;
  [key: string]: unknown;
}

export function scanBaseUrl(name: string): string {
  return `${import.meta.env.BASE_URL}scans/${encodeURIComponent(name)}/`;
}

export async function fetchScanConfig(name: string): Promise<ScanConfig> {
  const url = scanBaseUrl(name) + 'scan.json';
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load ${url} (HTTP ${res.status}). Does the scan "${name}" exist?`);
  const cfg = (await res.json()) as ScanConfig;
  if (!cfg.files?.desktop || !cfg.transform || !cfg.room) throw new Error(`${url} is missing required fields`);
  return cfg;
}
