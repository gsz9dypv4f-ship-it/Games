// The Settings sheet (sound, music, quality, models, name, save code, ...).
import { exportCode, importCode } from '@games/chaos-core';
import { redeemCode } from '../progressOps';
import { progressSync } from '../online/progressSync';
import { type Settings } from '../settings';
import { toast } from './economyUi';
import { showCodeRewards } from './codeRewards';
import { hapticTap, supportsIPhoneVibration } from '../accessibility';
import { button, el } from './dom';
import { canOfferInstall, showInstallGuide } from './install';
import { cosmeticsControls } from './cosmetics';
import { DEFAULT_EMOTES, EMOTES } from './emotes';
import type { Menus } from './menus';
import { openNameSheet } from './identity';
import { hasName } from '../online/account';
import { kitIcon } from './kit';

/** Astra's settings target: a full-screen sheet with a header bar, Play / Emotes / Save jump tabs
 *  (one scrolling page, so every control stays reachable) and cream section cards. */
export function openSettings(m: Menus) {
  const box = el('div', 'box cc-settings');
  const head = el('div', 'cc-shdr', `<span class="badge">${kitIcon('gear')}</span>`);
  head.appendChild(el('h2', '', 'Settings'));
  const x = el('button', 'cc-xbtn', kitIcon('close'));
  x.type = 'button';
  x.setAttribute('aria-label', 'Exit settings');
  x.addEventListener('click', () => m.closeSheet());
  head.appendChild(x);
  box.appendChild(head);
  const tabs = el('div', 'cc-stabs');
  const secs: HTMLElement[] = [];
  const section = (id: string, icon: string, title: string, sub = '') => {
    const c = el('section', 'cc-scard', `<div class="sh"><span class="badge">${icon}</span><b>${title}</b></div>${sub ? `<small class="ss">${sub}</small>` : ''}`);
    c.dataset.sec = id;
    secs.push(c);
    box.appendChild(c);
    return c;
  };
  const tabFor = (id: string, label: string) => {
    const t = el('button', 'cc-stab', label);
    t.type = 'button';
    t.dataset.sec = id;
    t.setAttribute('aria-label', `${label} settings`);
    t.addEventListener('click', () => { m.cb.click(); secs.find((c) => c.dataset.sec === id)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); mark(id); });
    tabs.appendChild(t);
  };
  const mark = (id: string) => { for (const t of tabs.children) t.setAttribute('aria-current', String((t as HTMLElement).dataset.sec === id)); };
  tabFor('play', 'Play'); tabFor('emotes', 'Emotes'); tabFor('save', 'Save');
  box.appendChild(tabs);
  mark('play');
  // scroll-spy: the tab of the section at the top lights up
  box.addEventListener('scroll', () => {
    const top = box.getBoundingClientRect().top + 110;
    let cur = 'play';
    for (const c of secs) if (c.getBoundingClientRect().top <= top) cur = c.dataset.sec!;
    mark(cur === 'player' || cur === 'audio' || cur === 'graphics' ? 'play' : cur === 'code' || cur === 'install' ? 'save' : cur);
  }, { passive: true });
  // who you are online: name#tag
  const player = section('player', kitIcon('friends'), 'Player');
  const who = el('div', 'cc-setting cc-whoami', `<b>${m.p.name.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)}${m.p.account?.tag ? `<span class="tag">#${m.p.account.tag}</span>` : ''}</b><small>Name used in battle</small>`);
  who.appendChild(button(hasName(m.p) ? 'Change name' : 'Choose a name', 'small blue', () => { m.cb.click(); openNameSheet(m); }));
  player.appendChild(who);
  let into: HTMLElement = section('audio', kitIcon('spark'), 'Audio');
  const seg = (label: string, options: Array<[string, string]>, get: () => string, set: (v: string) => void, shown = label) => {
    const row = el('div', 'cc-setting', `<span>${shown}</span>`);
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
    into.appendChild(row);
  };
  const slider = (label: string, get: () => number, set: (v: number) => void, shown = label) => {
    const row = el('label', 'cc-setting slide', `<span>${shown}</span>`);
    const r = el('input');
    r.type = 'range'; r.min = '0'; r.max = '100'; r.value = String(Math.round(get() * 100));
    r.setAttribute('aria-label', label);
    const pct = el('b', 'pct', `${r.value}%`);
    const paint = () => { r.style.setProperty('--v', `${r.value}%`); pct.textContent = `${r.value}%`; };
    paint();
    r.addEventListener('input', () => { set(Number(r.value) / 100); paint(); m.cb.settingsChanged(m.s); });
    r.addEventListener('change', () => m.cb.click());
    row.append(r, pct);
    into.appendChild(row);
  };
  const note = (t: string) => into.appendChild(el('small', 'cc-snote', t));
  seg('Sound', [['on', 'On'], ['off', 'Mute']], () => (m.s.sound ? 'on' : 'off'), (v) => { m.s.sound = v === 'on'; }, 'All audio');
  slider('Volume', () => m.s.volume, (v) => { m.s.volume = v; }, 'Effects volume');
  slider('Voice volume', () => m.s.voiceVolume, (v) => { m.s.voiceVolume = v; });
  seg('Music', [['on', 'On'], ['off', 'Off']], () => (m.s.music ? 'on' : 'off'), (v) => { m.s.music = v === 'on'; });
  slider('Music volume', () => m.s.musicVolume, (v) => { m.s.musicVolume = v; });
  // Both accessibility and audio belong to the existing Play settings group.
  into = section('audio', kitIcon('gear'), 'Accessibility', 'These settings only change how the game looks and sounds on this device.');
  into.classList.add('cc-accessibility');
  into.setAttribute('aria-label', 'Accessibility');
  seg('Team colours', [['standard', 'Blue / red'], ['blue-amber', 'Blue / amber']], () => m.s.teamPalette, (v) => { m.s.teamPalette = v as Settings['teamPalette']; });
  const swatch = el('small', 'cc-snote cc-team-sample', '<i aria-hidden="true"></i><i aria-hidden="true"></i>Blue / amber replaces team paint and adds stripes to rival health bars.');
  into.appendChild(swatch);
  seg('Text size', [['standard', 'Standard'], ['large', 'Larger']], () => m.s.largeText ? 'large' : 'standard', (v) => { m.s.largeText = v === 'large'; });
  seg('Motion', [['system', 'System'], ['reduce', 'Reduced']], () => m.s.motion, (v) => { m.s.motion = v as Settings['motion']; });
  note('Reduced keeps action cues but removes screen shake and strong flashes. System follows your device.');
  if (supportsIPhoneVibration()) {
    seg('Vibration', [['off', 'Off'], ['on', 'On']], () => m.s.vibration ? 'on' : 'off', (v) => {
      m.s.vibration = v === 'on';
      if (m.s.vibration) queueMicrotask(() => hapticTap());
    });
    note('Light feedback on taps, if your browser allows it.');
  } else {
    note('Vibration is only offered on iPhone browsers that expose vibration support.');
  }
  into = section('graphics', kitIcon('gear'), 'Graphics');
  seg('Graphics', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], () => m.s.quality, (v) => { m.s.quality = v as Settings['quality']; }, 'Quality');
  note('Auto picks Low graphics on phones and older devices (simpler models, no glow, smoother).');
  seg('Units', [['scans', 'Scanned'], ['classic', 'Cartoon']], () => m.s.models, (v) => { m.s.models = v as Settings['models']; }, 'Unit look');
  note('Use scanned or cartoon models. Owned tower / card looks appear here.');
  into.appendChild(cosmeticsControls(m));
  // battle emotes: pick 4 of 8
  const emo = section('emotes', kitIcon('spark'), 'Battle emotes', 'Choose reactions for the battle bubble.');
  emo.classList.add('cc-emotepick');
  const count = el('div', 'cc-emocount');
  const grid = el('div', 'grid');
  const chosen = () => m.p.emotes ?? DEFAULT_EMOTES.slice();
  const drawEmotes = () => {
    grid.innerHTML = '';
    count.innerHTML = `<b>${chosen().length} selected</b><span><i style="width:${(chosen().length / 4) * 100}%"></i></span>`;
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
  emo.append(count, grid, el('div', 'cc-snote2', '<b>Tap to toggle a favourite.</b><small>The game uses the active four in battle.</small>'));
  // save code: move progress to another device
  const sc = section('save', kitIcon('cycle'), 'Save code', 'Carry progress to another device.');
  sc.classList.add('cc-savecode');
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
  const load = button('Load code', 'small sun', () => {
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
  // play full screen from the Home Screen / app shelf (only when that's possible here)
  // secret codes (stored hashed in the game data)
  const ec = section('code', kitIcon('target'), 'Enter code');
  ec.classList.add('cc-savecode', 'cc-entercode');
  const ci = el('input');
  ci.type = 'text';
  ci.autocomplete = 'off';
  ci.setAttribute('aria-label', 'Secret code');
  ci.placeholder = 'XXXX-XXXX-XXXX';
  ci.autocapitalize = 'characters';
  ci.spellcheck = false;
  const msg = el('div', 'cc-codemsg');
  msg.setAttribute('role', 'status');
  const cb = button('Redeem', 'small sun', () => {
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
  ec.append(ecRow, msg, el('small', 'cc-snote', 'Rewards are shown after a valid code.'));
  if (canOfferInstall()) {
    const ia = section('install', kitIcon('deck'), 'Add to Home Screen', 'Play full screen as an app.');
    ia.classList.add('cc-savecode');
    const ir = el('div', 'cc-row end');
    ir.appendChild(button('Show me how', 'small blue', () => { m.snd('click'); m.closeSheet(); showInstallGuide(m.overlayParent, (n) => m.snd(n)); }));
    ia.appendChild(ir);
  }
  const row = el('div', 'cc-row cc-sdone');
  row.appendChild(button('Done', 'sun', () => m.closeSheet()));
  box.appendChild(row);
  m.openSheet(box, 'Settings');
}
