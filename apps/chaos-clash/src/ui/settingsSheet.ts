// The Settings sheet (sound, music, quality, models, name, save code, ...).
import { COSMETICS, exportCode, importCode } from '@games/chaos-core';
import { redeemCode } from '../progressOps';
import { progressSync } from '../online/progressSync';
import { type Settings } from '../settings';
import { toast } from './economyUi';
import { showCodeRewards } from './codeRewards';
import { button, el } from './dom';
import { canOfferInstall, showInstallGuide } from './install';
import { DEFAULT_EMOTES, EMOTES } from './emotes';
import type { Menus } from './menus';
import { openNameSheet } from './identity';
import { hasName } from '../online/account';

export function openSettings(m: Menus) {
  const box = el('div', 'box');
  box.appendChild(el('h2', '', 'Settings'));
  // who you are online: name#tag
  const who = el('div', 'cc-setting cc-whoami', `<span>Player</span><b>${m.p.name.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)}${m.p.account?.tag ? `<span class="tag">#${m.p.account.tag}</span>` : ''}</b>`);
  who.appendChild(button(hasName(m.p) ? 'Change name' : 'Choose a name', 'small blue', () => { m.cb.click(); openNameSheet(m); }));
  box.appendChild(who);
  const seg = (label: string, options: Array<[string, string]>, get: () => string, set: (v: string) => void) => {
    const row = el('div', 'cc-setting', `<span>${label}</span>`);
    const g = el('div', 'cc-seg');
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', label);
    for (const [v, l] of options) {
      const b = el('button', '', l);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(get() === v));
      b.addEventListener('click', () => {
        m.cb.click();
        set(v);
        for (const x of g.children) x.setAttribute('aria-pressed', String(x === b));
        m.cb.settingsChanged(m.s);
      });
      g.appendChild(b);
    }
    row.appendChild(g);
    box.appendChild(row);
  };
  const slider = (label: string, get: () => number, set: (v: number) => void) => {
    const row = el('label', 'cc-setting', `<span>${label}</span>`);
    const r = el('input');
    r.type = 'range'; r.min = '0'; r.max = '100'; r.value = String(Math.round(get() * 100));
    r.setAttribute('aria-label', label);
    r.addEventListener('input', () => { set(Number(r.value) / 100); m.cb.settingsChanged(m.s); });
    r.addEventListener('change', () => m.cb.click());
    row.appendChild(r);
    box.appendChild(row);
  };
  seg('Sound', [['on', 'On'], ['off', 'Mute']], () => (m.s.sound ? 'on' : 'off'), (v) => { m.s.sound = v === 'on'; });
  slider('Volume', () => m.s.volume, (v) => { m.s.volume = v; });
  seg('Music', [['on', 'On'], ['off', 'Off']], () => (m.s.music ? 'on' : 'off'), (v) => { m.s.music = v === 'on'; });
  slider('Music volume', () => m.s.musicVolume, (v) => { m.s.musicVolume = v; });
  seg('Graphics', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], () => m.s.quality, (v) => { m.s.quality = v as Settings['quality']; });
  seg('Units', [['scans', 'Detailed'], ['classic', 'Classic']], () => m.s.models, (v) => { m.s.models = v as Settings['models']; });
  // cosmetics from the trophy road
  for (const kind of ['towerSkin', 'cardBack'] as const) {
    const owned = COSMETICS.filter((c) => c.kind === kind && m.p.cosmetics.owned.includes(c.id));
    if (owned.length < 2) continue;
    seg(kind === 'towerSkin' ? 'Tower skin' : 'Card back', owned.map((c) => [c.id, c.name] as [string, string]),
      () => (kind === 'towerSkin' ? m.p.cosmetics.towerSkin : m.p.cosmetics.cardBack),
      (v) => { if (kind === 'towerSkin') m.p.cosmetics.towerSkin = v; else m.p.cosmetics.cardBack = v; m.save(); });
  }
  // battle emotes: pick 4 of 8
  const emo = el('div', 'cc-savecode cc-emotepick');
  emo.innerHTML = '<b>Battle emotes</b><small>Pick 4 for the chat bubble in battle.</small>';
  const grid = el('div', 'grid');
  const chosen = () => m.p.emotes ?? DEFAULT_EMOTES.slice();
  const drawEmotes = () => {
    grid.innerHTML = '';
    for (const em of EMOTES) {
      const on = chosen().includes(em.id);
      const b = el('button', `em ${on ? 'on' : ''}`, `${em.svg}<span>${em.text}</span>`);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', `Emote ${em.text}`);
      b.addEventListener('click', () => {
        const c = chosen().slice();
        if (on) { if (c.length <= 1) return; c.splice(c.indexOf(em.id), 1); } else { if (c.length >= 4) c.shift(); c.push(em.id); }
        m.p.emotes = c;
        m.save();
        m.cb.click();
        drawEmotes();
      });
      grid.appendChild(b);
    }
  };
  drawEmotes();
  emo.appendChild(grid);
  box.appendChild(emo);
  // save code: move progress to another device
  const sc = el('div', 'cc-savecode');
  sc.innerHTML = '<b>Save code</b><small>Copy this code to carry your progress to another phone or computer.</small>';
  // where the progress lives: on the server (synced / waiting to sync) or only on this device
  const st = progressSync.info();
  const line = el('div', `cc-syncline ${st.status}`);
  line.setAttribute('role', 'status');
  line.textContent = st.status === 'local' ? 'Progress is saved on this device.'
    : st.status === 'synced' ? 'Progress saved on the server.'
    : st.waiting ? `Offline: ${st.waiting} change${st.waiting > 1 ? 's' : ''} will sync when you're back online.` : 'Connecting to the server...';
  sc.appendChild(line);
  const out = el('textarea');
  out.readOnly = true;
  out.rows = 2;
  out.setAttribute('aria-label', 'Your save code');
  const scRow = el('div', 'cc-row');
  const show = button('Show my code', 'small blue', () => {
    out.value = exportCode(m.p);
    out.hidden = false;
    out.select();
    try { void navigator.clipboard?.writeText(out.value).then(() => toast(m.overlayParent, 'Code copied!', 'good'), () => undefined); } catch { /* select + copy by hand */ }
  });
  out.hidden = true;
  const inp = el('textarea');
  inp.rows = 2;
  inp.placeholder = 'Paste a code from another device';
  inp.setAttribute('aria-label', 'Paste a save code');
  const load = button('Load code', 'small', () => {
    const r = importCode(inp.value, m.p.seed);
    if (!r.ok) { m.snd('deny'); toast(m.overlayParent, r.reason); return; }
    if (!confirm(`Replace this device's progress with the code's (${r.profile.trophies} trophies, level ${r.profile.level})?`)) return;
    m.cb.replaceProfile(r.profile);
    m.closeSheet();
    m.refreshAll();
    toast(m.overlayParent, 'Progress loaded!', 'good');
  });
  scRow.append(show, load);
  sc.append(out, inp, scRow);
  box.appendChild(sc);
  // play full screen from the Home Screen / app shelf (only when that's possible here)
  if (canOfferInstall()) {
    const ia = el('div', 'cc-savecode');
    ia.innerHTML = '<b>Add to Home Screen</b><small>Play full screen with its own icon.</small>';
    ia.appendChild(button('Show me how', 'small', () => { m.snd('click'); m.closeSheet(); showInstallGuide(m.overlayParent, (n) => m.snd(n)); }));
    box.appendChild(ia);
  }
  // secret codes (stored hashed in the game data)
  const ec = el('div', 'cc-savecode cc-entercode');
  ec.innerHTML = '<b>Enter code</b><small>Got a secret code? Type it here.</small>';
  const ci = el('input');
  ci.type = 'text';
  ci.autocomplete = 'off';
  ci.setAttribute('aria-label', 'Secret code');
  ci.placeholder = 'XXXX-XXXX-XXXX';
  ci.autocapitalize = 'characters';
  ci.spellcheck = false;
  const msg = el('div', 'cc-codemsg');
  msg.setAttribute('role', 'status');
  const cb = button('Redeem', 'small green', () => {
    const r = redeemCode(m.p, ci.value);
    m.save(); // wrong tries count towards the rate limit, even across reloads
    if (!r.ok) {
      m.snd('deny');
      msg.textContent = r.reason;
      msg.className = `cc-codemsg bad ${r.why}`;
      ci.classList.remove('shake'); void ci.offsetWidth; ci.classList.add('shake');
      return;
    }
    msg.textContent = '';
    ci.value = '';
    m.closeSheet();
    m.refreshAll();
    showCodeRewards(m.overlayParent, r.granted, (n) => m.snd(n), () => m.refreshAll());
  });
  ci.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); cb.click(); } }); // (preventDefault: the same key press must not also press the reward popup's focused button)
  const ecRow = el('div', 'cc-row');
  ecRow.append(ci, cb);
  ec.append(ecRow, msg);
  box.appendChild(ec);
  box.appendChild(el('p', '', '<small>Auto picks Low graphics on phones and older devices (simpler models, no glow, smoother).</small>'));
  const row = el('div', 'cc-row');
  row.appendChild(button('Done', 'green', () => m.closeSheet()));
  box.appendChild(row);
  m.openSheet(box, 'Settings');
}
