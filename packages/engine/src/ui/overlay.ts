import './ui.css';
import type { QualitySetting, SettingsStore } from '../settings';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Prevents page scroll / pinch-zoom / bounce, esp. on iOS Safari. */
export function lockPage() {
  document.documentElement.classList.add('eng-locked');
  const stop = (e: Event) => { if (e.cancelable) e.preventDefault(); };
  // iOS ignores user-scalable=no for pinch; these block it.
  document.addEventListener('gesturestart', stop, { passive: false });
  document.addEventListener('gesturechange', stop, { passive: false });
  document.addEventListener('touchmove', (e) => {
    const t = e.target as HTMLElement | null;
    if (t?.closest('.eng-settings, .lil-gui')) return; // allow scrolling menus
    stop(e);
  }, { passive: false });
  // Double-tap zoom is already blocked by `touch-action: none` (see ui.css).
  // Never preventDefault on touchend here: on iOS that cancels the tap's click.
}

export class UIRoot {
  readonly root = el('div', 'eng-ui');
  constructor(parent: HTMLElement = document.body) {
    parent.appendChild(this.root);
  }
}

export class LoadingScreen {
  readonly el: HTMLDivElement;
  private bar: HTMLDivElement;
  private pct: HTMLDivElement;
  private status: HTMLParagraphElement;
  private enterBtn: HTMLButtonElement;
  private hint: HTMLParagraphElement;

  constructor(parent: HTMLElement, title: string, subtitle: string) {
    this.el = el('div', 'eng-screen solid');
    const card = el('div', 'eng-card');
    card.append(el('h1', '', escape(title)));
    this.status = el('p', '', escape(subtitle));
    const prog = el('div', 'eng-progress');
    this.bar = el('div');
    prog.append(this.bar);
    this.pct = el('div', 'eng-percent', '0%');
    this.enterBtn = el('button', 'eng-btn');
    this.enterBtn.type = 'button';
    this.enterBtn.hidden = true;
    this.hint = el('p', 'eng-hint');
    this.hint.hidden = true;
    card.append(this.status, prog, this.pct, this.enterBtn, this.hint);
    this.el.append(card);
    this.el.setAttribute('role', 'status');
    parent.append(this.el);
  }

  setProgress(loaded: number, total: number | null) {
    if (total && total > 0) {
      const p = Math.max(0, Math.min(100, (loaded / total) * 100));
      this.bar.style.width = `${p.toFixed(1)}%`;
      this.pct.textContent = `${Math.floor(p)}%  ·  ${(loaded / 1048576).toFixed(1)} of ${(total / 1048576).toFixed(1)} MB`;
    } else {
      this.pct.textContent = `${(loaded / 1048576).toFixed(1)} MB`;
    }
  }

  setStatus(text: string) {
    this.status.textContent = text;
  }

  /** Shows the enter button and resolves when it is pressed. */
  waitForEnter(label: string, hint: string): Promise<void> {
    this.bar.style.width = '100%';
    this.pct.textContent = '100%';
    this.enterBtn.textContent = label;
    this.enterBtn.hidden = false;
    this.hint.textContent = hint;
    this.hint.hidden = !hint;
    this.el.classList.remove('solid');
    this.el.classList.add('entering');
    this.enterBtn.focus({ preventScroll: true });
    return new Promise((resolve) => {
      // The whole screen is the tap target; the button is only the visible cue.
      // Listen to every way a tap/click can arrive - some devices drop one kind.
      const types = ['pointerup', 'touchend', 'mouseup', 'click', 'keydown'] as const;
      let done = false;
      const go = (e: Event) => {
        if (done) return;
        if (e.type === 'keydown' && !['Enter', ' ', 'Spacebar'].includes((e as KeyboardEvent).key)) return;
        if (e.type === 'mouseup' && (e as MouseEvent).button !== 0) return;
        done = true;
        for (const t of types) (t === 'keydown' ? window : this.el).removeEventListener(t, go);
        // Hide immediately so the tap can't hit the overlay again.
        this.hide();
        resolve();
      };
      for (const t of types) (t === 'keydown' ? window : this.el).addEventListener(t, go);
    });
  }

  show() { this.el.classList.remove('hidden'); this.enterBtn.hidden = true; this.hint.hidden = true; this.bar.style.width = '0%'; }
  hide() { this.el.classList.add('hidden'); this.el.classList.remove('entering'); }
}

export class PauseScreen {
  readonly el: HTMLDivElement;
  onResume?: () => void;
  constructor(parent: HTMLElement, text: string) {
    this.el = el('div', 'eng-screen hidden');
    const card = el('div', 'eng-card');
    card.append(el('h1', '', 'Paused'), el('p', '', escape(text)));
    const b = el('button', 'eng-btn', 'Resume');
    b.type = 'button';
    card.append(b);
    this.el.append(card);
    this.el.addEventListener('click', (e) => { e.preventDefault(); this.onResume?.(); });
    parent.append(this.el);
  }
  show() { this.el.classList.remove('hidden'); }
  hide() { this.el.classList.add('hidden'); }
  get visible() { return !this.el.classList.contains('hidden'); }
}

export function showError(parent: HTMLElement, title: string, message: string, detail?: string, retry?: () => void) {
  parent.querySelectorAll('.eng-screen').forEach((s) => s.classList.add('hidden'));
  const screen = el('div', 'eng-screen solid eng-error');
  screen.setAttribute('role', 'alert');
  const card = el('div', 'eng-card');
  card.append(el('h1', '', escape(title)), el('p', '', escape(message)));
  if (retry) {
    const b = el('button', 'eng-btn', 'Try again');
    b.type = 'button';
    b.addEventListener('click', retry);
    card.append(b);
  }
  if (detail) {
    const d = el('details');
    d.append(el('summary', '', 'Technical details'), el('pre', '', escape(detail)));
    d.querySelector('pre')!.style.whiteSpace = 'pre-wrap';
    card.append(d);
  }
  screen.append(card);
  parent.append(screen);
}

export class Toast {
  private el = el('div', 'eng-toast hidden');
  private t = 0;
  constructor(parent: HTMLElement) { parent.append(this.el); }
  show(text: string, ms = 2600) {
    this.el.textContent = text;
    this.el.classList.remove('hidden');
    clearTimeout(this.t);
    this.t = window.setTimeout(() => this.el.classList.add('hidden'), ms);
  }
}

const GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
const PHONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/><path d="M3 8c-1 2.5-1 5.5 0 8M21 8c1 2.5 1 5.5 0 8"/></svg>';

export interface HudOptions {
  gyro: boolean;
  onGyro?: () => void;
  onOpenSettings?: (open: boolean) => void;
}

export class Hud {
  readonly el = el('div', 'eng-hud');
  readonly gyroBtn?: HTMLButtonElement;
  readonly settingsBtn: HTMLButtonElement;
  constructor(parent: HTMLElement, opts: HudOptions) {
    if (opts.gyro) {
      this.gyroBtn = el('button', 'eng-icon-btn', PHONE);
      this.gyroBtn.type = 'button';
      this.gyroBtn.setAttribute('aria-label', 'Look by moving your phone');
      this.gyroBtn.setAttribute('aria-pressed', 'false');
      this.gyroBtn.addEventListener('click', (e) => { e.stopPropagation(); opts.onGyro?.(); });
      this.el.append(this.gyroBtn);
    }
    this.settingsBtn = el('button', 'eng-icon-btn', GEAR);
    this.settingsBtn.type = 'button';
    this.settingsBtn.setAttribute('aria-label', 'Settings');
    this.settingsBtn.setAttribute('aria-expanded', 'false');
    this.el.append(this.settingsBtn);
    this.el.hidden = true;
    parent.append(this.el);
  }
  setGyro(on: boolean) {
    this.gyroBtn?.setAttribute('aria-pressed', String(on));
  }
}

export class SettingsMenu {
  readonly el = el('div', 'eng-settings');
  onChangeOpen?: (open: boolean) => void;

  constructor(parent: HTMLElement, store: SettingsStore, button: HTMLButtonElement) {
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Settings');
    const s = store.get();
    this.el.innerHTML = `
      <h2>Settings</h2>
      <div class="eng-row"><label for="eng-q">Quality</label>
        <select id="eng-q"><option value="auto">Auto</option><option value="low">Low</option><option value="high">High</option></select></div>
      <div class="eng-row"><label for="eng-sens">Look sensitivity</label><input id="eng-sens" type="range" min="0.2" max="3" step="0.1"></div>
      <div class="eng-row"><label for="eng-inv">Invert Y</label><input id="eng-inv" type="checkbox"></div>
      <div class="eng-row"><label for="eng-fx">Effects (bloom, vignette)</label><input id="eng-fx" type="checkbox"></div>
      <p class="eng-note">Auto picks a lighter version on phones. Changing quality may reload the scan.</p>`;
    const q = this.el.querySelector<HTMLSelectElement>('#eng-q')!;
    const sens = this.el.querySelector<HTMLInputElement>('#eng-sens')!;
    const inv = this.el.querySelector<HTMLInputElement>('#eng-inv')!;
    const fx = this.el.querySelector<HTMLInputElement>('#eng-fx')!;
    q.value = s.quality; sens.value = String(s.lookSensitivity); inv.checked = s.invertY; fx.checked = s.effects;
    q.addEventListener('change', () => store.set({ quality: q.value as QualitySetting }));
    sens.addEventListener('input', () => store.set({ lookSensitivity: Number(sens.value) }));
    inv.addEventListener('change', () => store.set({ invertY: inv.checked }));
    fx.addEventListener('change', () => store.set({ effects: fx.checked }));
    // keep clicks inside the menu from reaching the game
    for (const t of ['pointerdown', 'click', 'mousedown', 'touchstart']) this.el.addEventListener(t, (e) => e.stopPropagation());
    button.addEventListener('click', (e) => { e.stopPropagation(); this.toggle(); });
    button.addEventListener('pointerdown', (e) => e.stopPropagation());
    parent.append(this.el);
    this.button = button;
  }
  private button: HTMLButtonElement;

  get open() { return !this.el.hidden; }
  toggle(open = !this.open) {
    this.el.hidden = !open;
    this.button.setAttribute('aria-expanded', String(open));
    this.onChangeOpen?.(open);
  }
}

export class FpsCounter {
  private el = el('div', 'eng-fps');
  private frames = 0;
  private acc = 0;
  extra: () => string = () => '';
  constructor(parent: HTMLElement) { parent.append(this.el); }
  tick(dt: number) {
    this.frames++;
    this.acc += dt;
    if (this.acc >= 0.5) {
      const fps = this.frames / this.acc;
      this.el.textContent = `${fps.toFixed(0)} fps  ${(1000 / fps).toFixed(1)} ms\n${this.extra()}`;
      this.frames = 0;
      this.acc = 0;
    }
  }
  dispose() { this.el.remove(); }
}
