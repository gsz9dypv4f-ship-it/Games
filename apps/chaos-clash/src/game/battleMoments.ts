// Match presentation only. All crowns, phase changes and accepted upgrades come from the sim.
import { el } from '../ui/dom';
import { kitUrl } from '../ui/kit';
import './battleMoments.css';

type Tone = 'ally' | 'rival' | 'chaos' | 'sudden' | 'gold' | 'draw';
type Place = { x: number; y: number };
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const momentResultDelay = (king: boolean, reduce: boolean) => reduce ? 0.35 : king ? 1.55 : 1.13;
export function momentCount(delta: number, elapsed: number, reduce: boolean) {
  const t = reduce ? 1 : Math.min(1, Math.max(0, elapsed) / 560);
  const count = Math.round(delta * (1 - (1 - t) ** 3));
  return { text: `${count >= 0 ? '+' : '-'}${Math.abs(count)}`, done: t === 1 };
}

const crown = () => {
  const img = document.createElement('img');
  img.src = kitUrl('img/crown.webp');
  img.alt = '';
  return img;
};

export class BattleMoments {
  private layer: HTMLElement;
  private detail: HTMLElement;
  private live: HTMLElement;
  private dismiss?: number;
  private punchAge = 99;
  private punchPower = 0;
  private sequence = 0;
  private rank = 0;
  private skip?: HTMLButtonElement;
  private cueTimers = new Set<number>();
  private motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  get reducedMotion() { return this.motion.matches; }

  constructor(private host: HTMLElement) {
    this.layer = el('div', 'cc-moment-layer');
    this.detail = el('div', 'cc-moment-details');
    this.live = el('div', 'cc-moment-status');
    this.live.setAttribute('role', 'status');
    this.live.setAttribute('aria-atomic', 'true');
    this.layer.append(this.detail, this.live);
    host.append(this.layer);
  }

  update(dt: number) { this.punchAge += dt; }
  get shake() { return this.reducedMotion ? 0 : this.punchPower * Math.max(0, 1 - this.punchAge / 0.23) ** 2; }

  private reveal(label: string, title: string, note: string, tone: Tone, icon: 'crown' | string, priority: number, ms: number) {
    if (priority < this.rank) return;
    const seq = ++this.sequence;
    this.rank = priority;
    window.clearTimeout(this.dismiss);
    this.live.textContent = [label, title, note].filter(Boolean).join('. ');
    const plaque = el('div', `cc-moment-plaque ${tone}`);
    plaque.setAttribute('aria-hidden', 'true');
    const crest = el('div', 'cc-moment-crest');
    if (icon === 'crown') crest.append(crown()); else crest.textContent = icon;
    const text = el('div', 'cc-moment-copy');
    text.append(el('small', '', label), el('b', '', title));
    if (note) text.append(el('span', '', note));
    plaque.append(crest, text);
    this.detail.replaceChildren(plaque);
    this.dismiss = window.setTimeout(() => {
      if (this.sequence !== seq) return;
      this.rank = 0;
      this.detail.replaceChildren();
    }, ms);
  }

  private cue(fn: () => void, delay: number) {
    const id = window.setTimeout(() => {
      this.cueTimers.delete(id);
      if (this.layer.isConnected) fn();
    }, delay);
    this.cueTimers.add(id);
  }

  tower(king: boolean, lost: boolean, at: Place, scoreSound: () => void) {
    const tone = lost ? 'rival' : 'ally';
    this.cue(scoreSound, king ? 380 : 290);
    this.punchAge = 0;
    this.punchPower = king ? 2.5 : 1.5;
    this.reveal(king ? 'Final strike' : lost ? 'Rival scores' : 'Crown scored',
      king ? (lost ? 'Your king fell' : 'Enemy king fell') : (lost ? 'Tower lost' : 'Tower down'),
      lost ? (king ? 'Rival takes the match' : 'Crown to the rival') : (king ? 'Three crowns' : 'Crown to your side'),
      tone, 'crown', king ? 4 : 2, king ? 900 : 1100);
    if (king && at.y < 33 && this.rank === 4) this.detail.firstElementChild?.classList.add('clears-king');
    if (this.reducedMotion) return;
    const clamped = { x: Math.max(8, Math.min(90, at.x)), y: Math.max(12, Math.min(76, at.y)) };
    const stage = this.host.getBoundingClientRect();
    const score = this.host.querySelector(`.cc-crownpill.${lost ? 'red' : 'blue'}`)?.getBoundingClientRect();
    const burst = el('div', `cc-moment-tower ${tone}${king ? ' king' : ''}`);
    burst.setAttribute('aria-hidden', 'true');
    burst.style.left = `${clamped.x}%`;
    burst.style.top = `${clamped.y}%`;
    const ring = el('i', 'burst-ring');
    const token = el('div', 'score-token');
    token.append(crown(), el('b', '', king ? '3' : '+1'));
    const dx = score && stage.width ? score.left + score.width / 2 - stage.left - stage.width * clamped.x / 100 : 90;
    const dy = score && stage.height ? score.top + score.height / 2 - stage.top - stage.height * clamped.y / 100 : -58;
    token.style.setProperty('--dx', `${dx}px`);
    token.style.setProperty('--dy', `${dy}px`);
    burst.append(ring, token);
    this.layer.append(burst);
    burst.addEventListener('animationend', (e) => { if (e.target === burst) burst.remove(); });
  }

  phase(overtime: boolean) {
    this.reveal(overtime ? 'Sudden death' : 'Battle phase', overtime ? 'Overtime!' : 'Double elixir!',
      overtime ? 'Break the king tower to win' : 'Elixir refills twice as fast', overtime ? 'sudden' : 'chaos',
      overtime ? '!' : '×2', 2, 1510);
  }

  unstoppable(name: string, card: string, source: 'you' | 'ally' | 'enemy') {
    const label = source === 'you' ? 'You unleashed' : source === 'ally' ? 'Ally unleashed' : 'Enemy unleashed';
    this.reveal(label, 'Unstoppable!', `${card} · ${name}`, 'gold', 'crown', 3, 1590);
  }

  result(kind: 'win' | 'lose' | 'draw', crowns: readonly [number, number], skip: () => void) {
    const tone = kind === 'win' ? 'gold' : kind === 'lose' ? 'rival' : 'draw';
    const previousKing = this.rank === 4;
    const show = () => {
      if (!this.layer.isConnected) return;
      this.reveal('Match complete', kind === 'win' ? 'Victory!' : kind === 'lose' ? 'Defeat' : 'Draw',
        `${crowns[0]} : ${crowns[1]}`, tone, 'crown', 5, 1240);
    };
    if (previousKing && !this.reducedMotion) this.cue(show, 470); else show();
    this.skip?.remove();
    this.skip = el('button', 'cc-moment-skip', 'Skip animation');
    this.skip.type = 'button';
    this.skip.addEventListener('click', skip, { once: true });
    if (!this.reducedMotion) this.layer.append(this.skip);
    return momentResultDelay(previousKing, this.reducedMotion);
  }

  dispose() {
    window.clearTimeout(this.dismiss);
    for (const id of this.cueTimers) window.clearTimeout(id);
    this.cueTimers.clear();
    this.layer.remove();
  }
}

// Never animate the value exposed to assistive technology; count-up is visual only.
// The actual trophy delta survives tab switching, reduced motion and immediate dismissal.
export function decorateBattleResults(root: HTMLElement, kind: 'win' | 'lose' | 'draw', trophies: number | null, celebrate = true) {
  root.classList.add('cc-moment-results');
  if (reduced()) return;
  if (kind === 'win' && celebrate) {
    const stars = el('div', 'cc-moment-confetti');
    stars.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 12; i++) {
      const piece = el('i');
      piece.style.setProperty('--x', `${8 + i * 7.6}%`);
      piece.style.setProperty('--i', String(i % 5));
      stars.append(piece);
    }
    root.prepend(stars);
    stars.addEventListener('animationend', (e) => { if (e.target === stars) stars.remove(); });
  }
  const slot = root.querySelector<HTMLElement>('.cc-rewards .tro, .note.tro');
  const value = slot?.querySelector('b');
  if (!slot || !value || !trophies) return;
  const still = el('span', 'cc-moment-status', momentCount(trophies, 0, true).text);
  value.setAttribute('aria-hidden', 'true');
  slot.append(still);
  const start = performance.now();
  const count = (now: number) => {
    if (!value.isConnected || root.hidden || !root.contains(value)) return;
    const n = momentCount(trophies, now - start, reduced());
    value.textContent = n.text;
    if (!n.done) requestAnimationFrame(count);
  };
  requestAnimationFrame(count);
}
