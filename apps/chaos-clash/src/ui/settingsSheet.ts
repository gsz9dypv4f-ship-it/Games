// The Settings sheet (sound, music, quality, models, name, save code, ...).
import { canEquipEmote, cosmeticById, equippedEmotes, exportCode, importCode } from '@games/chaos-core';
import { redeemCode, equipEmotes } from '../progressOps';
import { rememberPreviewUnlock } from '../dev/previewUnlocks';
import { progressSync } from '../online/progressSync';
import { type Settings } from '../settings';
import { toast } from './economyUi';
import { showCodeRewards } from './codeRewards';
import { hapticTap, supportsIPhoneVibration } from '../accessibility';
import { button, el } from './dom';
import { canOfferInstall, showInstallGuide } from './install';
import { cosmeticsControls } from './cosmetics';
import { EMOTES } from './emotes';
import type { Menus } from './menus';
import { openNameSheet } from './identity';
import { hasName } from '../online/account';
import { kitIcon } from './kit';
import { MODEL_CREDITS_PANEL_ID, modelCreditsPane } from './modelCreditsPane';
import { LATEST_RELEASE } from './releaseNotes';

/** Keep Play and Save in their existing sheet, with a dedicated cosmetic collection pane. */
export function openSettings(m: Menus) {
  const opener = document.activeElement;
  const box = el('div', 'box cc-settings aw-secondary-settings');
  const close = () => {
    m.closeSheet();
    if (opener instanceof HTMLElement && opener.isConnected && !box.contains(opener)) opener.focus({ preventScroll: true });
  };
  const head = el('div', 'cc-shdr', `<span class="badge">${kitIcon('gear')}</span>`);
  head.appendChild(el('h2', '', 'Settings'));
  const x = el('button', 'cc-xbtn', kitIcon('close'));
  x.type = 'button';
  x.setAttribute('aria-label', 'Exit settings');
  x.addEventListener('click', close);
  head.appendChild(x);
  box.appendChild(head);
  const tabs = el('div', 'cc-stabs cc-stabs-cosmetics');
  tabs.setAttribute('role', 'navigation');
  tabs.setAttribute('aria-label', 'Settings sections');
  const general = el('div', 'cc-settings-group');
  general.id = 'cc-general-settings-panel';
  const cosmeticPane = el('section', 'cc-settings-group cc-cosmetic-pane');
  cosmeticPane.id = 'cc-cosmetic-settings-panel';
  cosmeticPane.setAttribute('aria-labelledby', 'cc-cosmetic-settings-heading');
  cosmeticPane.hidden = true;
  const cosmeticHead = el('div', 'cc-scard');
  const heading = el('h3', 'cc-cosmetic-heading', 'Cosmetics');
  heading.id = 'cc-cosmetic-settings-heading';
  heading.tabIndex = -1;
  const secs: HTMLElement[] = [];
  let generalScroll = 0;
  let generalTab = 'play';
  const section = (id: string, icon: string, title: string, sub = '', parent: HTMLElement = general) => {
    const c = el('section', 'cc-scard', `<div class="sh"><span class="badge">${icon}</span><b>${title}</b></div>${sub ? `<small class="ss">${sub}</small>` : ''}`);
    c.dataset.sec = id;
    if (parent === general) secs.push(c);
    parent.appendChild(c);
    return c;
  };
  const mark = (id: string) => { for (const t of tabs.children) t.setAttribute('aria-current', String((t as HTMLElement).dataset.sec === id)); };
  const showGeneral = () => { cosmeticPane.hidden = true; general.hidden = false; };
  let creditsScroll = 0;
  let credits: ReturnType<typeof modelCreditsPane> | undefined;
  const closeCredits = () => {
    if (!credits) return;
    m.cb.click();
    credits.pane.hidden = true;
    tabs.hidden = general.hidden = false;
    box.scrollTop = creditsScroll;
    creditsButton.focus({ preventScroll: true });
  };
  const openCredits = () => {
    m.cb.click();
    creditsScroll = box.scrollTop;
    if (!credits) {
      credits = modelCreditsPane(closeCredits);
      box.insertBefore(credits.pane, done);
    }
    tabs.hidden = general.hidden = true;
    credits.pane.hidden = false;
    box.scrollTop = 0;
    credits.heading.focus({ preventScroll: true });
  };
  const creditsButton = button('Credits', 'small blue cc-settings-credits-btn', openCredits);
  creditsButton.setAttribute('aria-controls', MODEL_CREDITS_PANEL_ID);
  const back = () => {
    showGeneral();
    box.scrollTop = generalScroll;
    mark(generalTab);
    tabs.querySelector<HTMLElement>('[data-sec="cosmetics"]')?.focus({ preventScroll: true });
  };
  const tabFor = (id: string, label: string) => {
    const t = el('button', 'cc-stab', label);
    t.type = 'button';
    t.dataset.sec = id;
    t.setAttribute('aria-label', `${label} settings`);
    const cosmetic = id === 'cosmetics' || id === 'emotes';
    t.setAttribute('aria-controls', cosmetic ? cosmeticPane.id : general.id);
    t.addEventListener('click', (event) => {
      m.cb.click();
      if (cosmetic) {
        if (!general.hidden) { generalScroll = box.scrollTop; generalTab = tabs.querySelector<HTMLElement>('[aria-current="true"]')?.dataset.sec ?? 'play'; }
        general.hidden = true;
        cosmeticPane.hidden = false;
        if (id === 'emotes') {
          const target = cosmeticPane.querySelector<HTMLElement>('[data-sec="emotes"]');
          target?.scrollIntoView({ block: 'start', behavior: 'instant' });
          if (!event.detail) target?.focus({ preventScroll: true });
        } else {
          box.scrollTop = 0;
          if (!event.detail) heading.focus({ preventScroll: true });
        }
      } else {
        showGeneral();
        secs.find((c) => c.dataset.sec === (id === 'play' ? 'player' : id))?.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
      mark(id);
    });
    tabs.appendChild(t);
  };
  tabFor('play', 'Play'); tabFor('cosmetics', 'Cosmetics'); tabFor('emotes', 'Emotes'); tabFor('save', 'Save');
  cosmeticHead.append(heading, button('Back to settings', 'small blue', back));
  cosmeticPane.append(cosmeticHead, cosmeticsControls(m));
  box.append(tabs, general, cosmeticPane);
  mark('play');
  box.addEventListener('keydown', (event) => {
    const creditsOpen = Boolean(credits && !credits.pane.hidden);
    if (event.key !== 'Escape' || (cosmeticPane.hidden && !creditsOpen)) return;
    event.preventDefault();
    event.stopPropagation();
    if (creditsOpen) closeCredits();
    else back();
  });
  box.addEventListener('scroll', () => {
    if (general.hidden) return;
    const top = box.getBoundingClientRect().top + 110;
    let cur = 'play';
    for (const c of secs) if (c.getBoundingClientRect().top <= top) cur = c.dataset.sec!;
    mark(cur === 'save' || cur === 'code' || cur === 'install' ? 'save' : 'play');
  }, { passive: true });
  // who you are online: name#tag
  const player = section('player', kitIcon('friends'), 'Player');
  const who = el('div', 'cc-setting cc-whoami', `<b>${m.p.name.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)}${m.p.account?.tag ? `<span class="tag">#${m.p.account.tag}</span>` : ''}</b><small>Name used in battle</small>`);
  who.appendChild(button(hasName(m.p) ? 'Change name' : 'Choose a name', 'small blue', () => { m.cb.click(); openNameSheet(m); }));
  player.appendChild(who);
  const release = el('details', 'cc-scard cc-release-note');
  release.append(el('summary', '', "What's new"));
  const releaseHeading = el('h3');
  releaseHeading.textContent = LATEST_RELEASE.heading;
  const releaseList = el('ul');
  for (const text of LATEST_RELEASE.bullets) {
    const li = el('li');
    li.textContent = text;
    releaseList.appendChild(li);
  }
  release.append(releaseHeading, releaseList);
  general.appendChild(release);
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
  note('Use scanned or cartoon models. Tower skins and card backs are in Cosmetics.');
  into.appendChild(creditsButton);
  // battle emotes: pick 4 of 8
  const emo = section('emotes', kitIcon('spark'), 'Battle emotes', 'Choose reactions for the battle bubble.', cosmeticPane);
  emo.tabIndex = -1;
  emo.classList.add('cc-emotepick');
  const count = el('div', 'cc-emocount');
  const grid = el('div', 'grid');
  const chosen = () => equippedEmotes(m.p);
  const emoteStatus = el('small', 'cc-snote');
  emoteStatus.setAttribute('role', 'status');
  const drawEmotes = () => {
    grid.innerHTML = '';
    count.innerHTML = `<b>${chosen().length} selected</b><span><i style="width:${(chosen().length / 4) * 100}%"></i></span>`;
    for (const em of EMOTES) {
      const on = chosen().includes(em.id);
      const b = el('button', `em ${on ? 'on' : ''}`, `${em.svg}<span>${em.text}</span>`);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(on));
      const earned = canEquipEmote(m.p, em.id);
      const item = cosmeticById(em.id);
      b.setAttribute('aria-label', `Emote ${em.text}${earned ? '' : ' (locked)'}`);
      if (!earned) { b.setAttribute('aria-disabled', 'true'); b.classList.add('locked'); }
      b.dataset.emote = em.id;
      b.addEventListener('click', () => {
        if (!earned) {
          emoteStatus.textContent = item?.chestKinds
            ? 'Open a Gold Chest at 180 verified trophies or claim the Overload achievement at 400.'
            : 'Claim Yeti Cheer at 90 verified trophies on the Trophy Road.';
          return;
        }
        const c = chosen().slice();
        if (on) { if (c.length <= 1) return; c.splice(c.indexOf(em.id), 1); } else { if (c.length >= 4) c.shift(); c.push(em.id); }
        const r = equipEmotes(c);
        if (!r.ok) { emoteStatus.textContent = r.reason; return; }
        emoteStatus.textContent = on ? `${em.text} removed.` : `${em.text} equipped.`;
        m.save();
        m.cb.click();
        drawEmotes();
        [...grid.querySelectorAll('button')].find((e) => e.dataset.emote === em.id)?.focus({ preventScroll: true });
      });
      grid.appendChild(b);
    }
  };
  drawEmotes();
  emo.append(count, grid, emoteStatus, el('div', 'cc-snote2', '<b>Tap to toggle a favourite.</b><small>The game uses the active four in battle.</small>'));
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
    rememberPreviewUnlock(r);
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
  const done = el('div', 'cc-row cc-sdone');
  done.appendChild(button('Done', 'sun', close));
  box.appendChild(done);
  m.openSheet(box, 'Settings');
}
