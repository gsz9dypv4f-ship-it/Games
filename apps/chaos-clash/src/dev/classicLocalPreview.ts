import { ARENA, CARDS, ENERGY_UNIT, MOD_BY_ID, TICK_RATE, type CardId } from '@games/chaos-core';
import { ClassicLocalBattle } from './classicLocalBattle';

const root = document.querySelector<HTMLElement>('#classic-preview')!;
if (!import.meta.env.DEV || !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  root.textContent = 'Classic practice is only available on the local development server.';
} else {
  launch();
}

function launch() {
  let battle = new ClassicLocalBattle();
  let selected: CardId | null = null, lastHand = '', lastOffer = -1;
  const canvas = root.querySelector('canvas')!, ctx = canvas.getContext('2d')!;
  const hand = root.querySelector<HTMLElement>('#hand')!, overlay = root.querySelector<HTMLElement>('#offer')!;
  const choices = root.querySelector<HTMLElement>('#choices')!, clock = root.querySelector<HTMLElement>('#world-clock')!;
  const countdown = root.querySelector<HTMLOutputElement>('#choice-clock')!;
  const feedback = root.querySelector<HTMLElement>('#feedback')!;
  const status = (text: string) => { feedback.textContent = text; };
  const button = (label: string, action: () => void) => {
    const el = document.createElement('button'); el.type = 'button'; el.textContent = label;
    el.addEventListener('click', action); return el;
  };
  const render = () => {
    const { sim } = battle, offer = battle.offer;
    const barrier = sim.classicPreviewChoice;
    const w = canvas.width, h = canvas.height;
    const x = (u: number) => u * w / ARENA.width, y = (u: number) => h - u * h / ARENA.height;
    ctx.fillStyle = '#829253'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#277a9f'; ctx.fillRect(0, y(ARENA.riverMax), w, y(ARENA.riverMin) - y(ARENA.riverMax));
    for (const bridge of ARENA.bridges) {
      ctx.fillStyle = '#bc9357'; ctx.fillRect(x(bridge - 1), y(ARENA.riverMax), x(2), y(ARENA.riverMin) - y(ARENA.riverMax));
    }
    for (const e of sim.entities) if (e.alive) {
      ctx.beginPath(); ctx.arc(x(e.x), y(e.y), e.kind === 'tower' ? 15 : e.kind === 'building' ? 10 : 7, 0, 2 * Math.PI);
      ctx.fillStyle = e.team ? '#d63351' : '#2777f9'; ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(x(e.x) - 9, y(e.y) - 20, 18 * Math.max(0, e.hp / e.maxHp), 3);
    }
    for (const p of sim.projectiles) { ctx.fillStyle = '#ffef9d'; ctx.fillRect(x(p.x), y(p.y), 4, 4); }
    const seconds = Math.floor(sim.tick / TICK_RATE);
    clock.textContent = `World ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} · Elixir ${Math.floor(sim.players[0].energy / ENERGY_UNIT)}/10`;
    const nextOffer = offer?.offerId ?? -1;
    if (nextOffer !== lastOffer) {
      if (offer) {
        selected = null;
        choices.replaceChildren(...offer.options.map((m, i) => button(
          `${CARDS[m.card].name}: ${MOD_BY_ID[m.id].name} (${m.tier})`,
          () => { battle.frame(performance.now()); if (battle.choose(i)) status('Modifier selected.'); },
        )));
      } else if (lastOffer >= 0) {
        const pick = sim.events.find((event) => event.type === 'modPicked' && event.team === 0);
        status(pick?.type === 'modPicked'
          ? `Battle resumed. ${pick.auto ? 'Left choice applied' : 'Modifier applied'}: ${MOD_BY_ID[pick.modId].name}.`
          : 'Battle resumed. Tap a card, then a spot on the field.');
      }
      lastOffer = nextOffer;
    }
    overlay.hidden = !offer;
    if (offer && offer.picked === null && document.activeElement === document.body) choices.querySelector('button')?.focus({ preventScroll: true });
    if (offer) {
      countdown.textContent = `${battle.leftSeconds}s`;
      for (const el of choices.querySelectorAll('button')) el.disabled = offer.picked !== null;
    }
    const cards = sim.players[0].hand;
    const key = JSON.stringify([cards, selected, !!barrier, !!sim.result]);
    if (key !== lastHand) {
      hand.replaceChildren(...cards.map((card) => {
        const el = button(`${CARDS[card].name} · ${CARDS[card].cost}`, () => { selected = card; });
        el.setAttribute('aria-pressed', String(selected === card));
        el.disabled = !!barrier || !!sim.result;
        return el;
      }));
      lastHand = key;
    }
    if (sim.result) status(sim.result.winner === 0 ? 'Practice won.' : sim.result.winner === null ? 'Practice ended.' : 'Bot won practice.');
  };
  canvas.addEventListener('click', (event) => {
    if (!selected) return;
    const bounds = canvas.getBoundingClientRect();
    if (battle.play(selected, (event.clientX - bounds.left) / bounds.width * ARENA.width,
      (1 - (event.clientY - bounds.top) / bounds.height) * ARENA.height)) {
      selected = null; status('Card queued.');
    } else status('That card cannot be played there right now.');
  });
  root.querySelector('#restart')!.addEventListener('click', () => {
    battle = new ClassicLocalBattle(); selected = null; lastHand = ''; lastOffer = -1;
    status('Tap a card, then a spot on the field.');
  });
  const frame = (now: number) => { battle.frame(now); render(); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}
