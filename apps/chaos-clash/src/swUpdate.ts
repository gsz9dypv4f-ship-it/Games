// The offline cache (sw/sw.js) and app updates.
//
// Why this exists (home-screen app stuck on old models): the cache keeper (service worker)
// stores models, card art and sounds under each file's content hash, but the game asks for
// them by plain name (models/phoenix.high.glb). On the first launch after an update the OLD
// keeper is still in charge: it answers the new page's requests from its own list, i.e. with
// the old files. The new keeper only takes over a moment later. On iPhone the home-screen app
// is usually resumed rather than restarted, so it could stay on old models (and the old Rex
// stand-in) for a long time.
//
// Now:
//  - every build stamps its version into the page (<meta name="cc-build">, vite.config.ts) and
//    into the keeper; at launch, if the keeper in charge is from another version, the game waits
//    (up to a few seconds) for the new one before loading any model or picture;
//  - when the app comes back to the foreground it checks for an update; if a new version took
//    over, the game reloads itself at the next calm moment (not mid-battle). Progress is saved
//    on the phone and the server as it happens, so a reload loses nothing;
//  - the new keeper deletes every cached file that isn't part of the new version (sw.js).

const WAIT_FOR_NEW_KEEPER_MS = 8000;
const ASK_TIMEOUT_MS = 1500;

/** This page's build version (null in dev, where the placeholder isn't replaced). */
export function pageBuild(doc: Document = document): string | null {
  const v = doc.querySelector('meta[name="cc-build"]')?.getAttribute('content') ?? '';
  return /^[0-9a-f]{6,}$/.test(v) ? v : null;
}

/** Must the launch wait for a newer keeper before loading files? */
export function keeperIsStale(page: string | null, keeper: string | null, hadKeeper: boolean): boolean {
  return hadKeeper && page !== null && keeper !== page;
}

function askVersion(sw: ServiceWorker): Promise<string | null> {
  return new Promise((resolve) => {
    const done = (v: string | null) => { navigator.serviceWorker.removeEventListener('message', onMsg); clearTimeout(t); resolve(v); };
    const onMsg = (e: MessageEvent) => { const d = e.data as { type?: string; version?: string } | null; if (d?.type === 'sw-version') done(d.version ?? null); };
    const t = setTimeout(() => done(null), ASK_TIMEOUT_MS);
    navigator.serviceWorker.addEventListener('message', onMsg);
    try { sw.postMessage('version'); } catch { done(null); }
  });
}

function nextController(ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const t = setTimeout(() => { navigator.serviceWorker.removeEventListener('controllerchange', on); resolve(false); }, ms);
    const on = () => { clearTimeout(t); navigator.serviceWorker.removeEventListener('controllerchange', on); resolve(true); };
    navigator.serviceWorker.addEventListener('controllerchange', on);
  });
}

let busy: () => boolean = () => false;
/** The game tells us when a reload would interrupt something (a battle). */
export function setUpdateBusy(fn: () => boolean) { busy = fn; }

/**
 * Register the offline cache. Resolves when it's safe to load models and pictures: right away
 * normally, or once the new version's keeper is in charge after an update.
 */
export async function registerOfflineCache(): Promise<void> {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  if (navigator.webdriver && !new URLSearchParams(location.search).has('sw')) return;
  const sw = navigator.serviceWorker;
  const build = pageBuild();
  const before = sw.controller;
  let reg: ServiceWorkerRegistration;
  try {
    reg = await sw.register(`${import.meta.env.BASE_URL}sw.js`);
  } catch (err) { console.warn('offline cache unavailable', err); return; }
  const check = () => { reg.update().catch(() => { /* offline */ }); };
  check();

  // later updates while the app stays open (or is resumed from the background on iPhone)
  let reloadPending = false;
  /** this launch had to go on with an older keeper still in charge (it never handed over in time) */
  let servedStale = false;
  const reloadWhenCalm = () => {
    if (reloadPending) return;
    reloadPending = true;
    const tryNow = () => { if (!busy()) location.reload(); else setTimeout(tryNow, 3000); };
    tryNow();
  };
  sw.addEventListener('controllerchange', () => {
    const now = sw.controller;
    if (!now || !build) return;
    void askVersion(now).then((v) => {
      // a newer version took over while open, or ours finally did after this launch had to start
      // on old files: reload once (sessionStorage guards against a loop if something is off)
      if (!v || (v === build && !servedStale)) return;
      try { if (sessionStorage.getItem('cc-sw-reloaded') === v) return; sessionStorage.setItem('cc-sw-reloaded', v); } catch { /* private mode */ }
      reloadWhenCalm();
    });
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });

  if (!before) return; // first install: nothing old to be served
  const keeper = await askVersion(before);
  if (!keeperIsStale(build, keeper, true)) return;
  // an older keeper is in charge: the new one installs and takes over by itself (skipWaiting +
  // clients.claim in sw.js); wait for that so no old model or card picture is handed out
  if (!(await nextController(WAIT_FOR_NEW_KEEPER_MS))) servedStale = true;
}
