// "Add to Home Screen": the game as a full-screen app on iPhone and Chromebook.
//
// - Chrome / ChromeOS / Android fire `beforeinstallprompt`; we keep it and offer an
//   "Install" button once (and always in Settings).
// - iPhone Safari has no prompt: a one-time card shows Share -> Add to Home Screen.
// - Shown at most once, after the player's first finished battle (never on first launch,
//   never mid-battle, never inside the home-screen app). Settings keeps a way back to it.
import { button, el } from './dom';

const KEY = 'chaos-clash.installHint.v1';
type Deferred = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: Deferred | null = null;

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

/** running as the installed app (home screen / desktop app window) */
export function isInstalled(): boolean {
  const mm = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches;
  return mm('(display-mode: standalone)') || mm('(display-mode: fullscreen)') || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

/** iPhone / iPad (iPadOS reports a Mac with touch) */
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** call once at start-up */
export function initInstall() {
  if (isInstalled()) document.documentElement.classList.add('cc-app');
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as Deferred; });
  addEventListener('appinstalled', () => { deferred = null; write(KEY, 'installed'); });
}

/** can we offer anything at all here? */
export const canOfferInstall = () => !isInstalled() && (!!deferred || isIOS());

/** The friendly one-time hint (after a finished battle). Tests see it only with ?installhint. */
export function maybeShowInstallHint(parent: HTMLElement, sound: (n: 'click' | 'pick') => void) {
  const forced = /[?&]installhint\b/.test(location.search);
  if (!forced && (navigator.webdriver || read(KEY))) return;
  if (!canOfferInstall() && !forced) return;
  write(KEY, 'shown');
  showInstallGuide(parent, sound);
}

/** The guide itself (also opened from Settings). */
export function showInstallGuide(parent: HTMLElement, sound: (n: 'click' | 'pick') => void) {
  parent.querySelector('.cc-install')?.remove();
  const root = el('div', 'cc-install');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Add Chaos Clash to your Home Screen');
  const box = el('div', 'box');
  box.append(el('div', 'appicon', `<img src="${import.meta.env.BASE_URL}app/icon-192.png" alt="">`));
  box.append(el('h2', '', 'Play full screen!'));
  const close = () => { root.classList.add('out'); setTimeout(() => root.remove(), 250); };
  if (deferred) {
    box.append(el('p', '', 'Install Chaos Clash as an app: it opens full screen from your shelf or home screen, like a real game.'));
    const row = el('div', 'cc-row');
    row.append(button('Not now', 'grey', () => { sound('click'); close(); }));
    row.append(button('Install', 'green', async () => {
      sound('pick');
      const d = deferred; deferred = null;
      close();
      if (d) { await d.prompt(); await d.userChoice.catch(() => undefined); }
    }));
    box.append(row);
  } else {
    box.append(el('p', '', 'Add Chaos Clash to your Home Screen to play full screen, with its own icon.'));
    const steps = el('ol', 'steps');
    steps.innerHTML = `<li><span class="ic share" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3v12M7 8l5-5 5 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 11H5v9h14v-9h-1" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span>Tap <b>Share</b> in Safari's toolbar</span></li>
      <li><span class="ic plus" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></span><span>Choose <b>Add to Home Screen</b></span></li>
      <li><span class="ic ok" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span>Tap <b>Add</b>, then open it from your Home Screen</span></li>`;
    box.append(steps);
    const row = el('div', 'cc-row');
    row.append(button('Got it', 'green', () => { sound('click'); close(); }));
    box.append(row);
  }
  root.append(box);
  root.addEventListener('click', (e) => { if (e.target === root) close(); });
  parent.append(root);
}
