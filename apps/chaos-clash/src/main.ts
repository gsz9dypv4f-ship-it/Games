import { registerOfflineCache, setUpdateBusy } from './swUpdate';
import { localReplay, recordHistory } from './matchHistory';
// Chaos Clash - Phase 2 (visual overhaul): battle vs bot.
import './preview'; // first: the preview copy keeps its own save (no-op in the live game)
import './ui/style.css';
import './ui/enamel.css';
import { mountMenuBackdrop } from './ui/menuBackdrop';
import './ui/accessibility.css';
import { applyAccessibility, hapticTap } from './accessibility';
import './ui/battleWarmup.css';
import './ui/publicQueue.css';
import { openPublic2v2 } from './ui/publicQueuePanel';
import { api, apiBase } from './online/account';
import { detectCapabilities, Loop, UnsupportedError } from '@games/engine';
import { MOD_BY_ID, isEvolutionId, seatTeam, ARENAS, exportCode, importCode, COSMETICS, equippedEmotes, towerSkinFor, summaryFromSim, hashCode, SECRET_CODES, type CodeReward, arenaIndex, Bot, CARD_IDS, cardLevel, deckLevels, makeBotOpponent, Rng, towerLevel, type BotPreset, type Profile } from '@games/chaos-core';
import { loadProfile, saveProfile } from './profile';
import { tutorialPracticeRecord } from '@games/chaos-core';
import { audio } from './audio';
import { Match, ME } from './game/match';
import { benchmark, decide, saveBackend, storedBackend, urlBackend, webgpuAvailable, type StoredBackend } from './render/backend';
import { renderPortraits, renderSpin, renderTurnaroundMain } from './render/portraits';
import { ARENA_PROPS, loadProps, propStore } from './render/props';
import { renderUiIcons, type UiIcons } from './render/icons3d';
import { useIcons3d } from './ui/icons';
import { useChests3d } from './ui/economyUi';
import type { PerfOverlay } from './ui/perfOverlay';
import { buildSunnyWorld } from './render/sunny';
import { loadSunnyBake, sunnyTexTier } from './render/sunnyBaked';
import { arenaBakeTier, keepArenaBake, loadArenaBake } from './render/arenaBaked';
import { View, type Quality } from './render/view';
import { autoStartTier, tierBelow } from './render/tiers';
import { toWorld, viewer, type World } from './render/coords';
import { primeFootprintsWhenIdle } from './render/unitSize';
import { activeBattleScans, installBaseScans, loadScans, scanStore, scansWanted, warmFrontierScans } from './render/scans';
import { FRONTIER_MODEL_IDS } from './models';
import { OnlineFlow } from './online/flow';
import { relayUrl } from './online/connection';
import { identityAfterBattle, identityOnLaunch } from './ui/identity';
import { Social, type FriendsList, type Invite } from './online/social';
import { fetchTop, flushRanked, makeRecord, startRanked } from './online/ranked';
import { progressSync } from './online/progressSync';
import { battleDone, claimPendingCards, finishPractice, quitBattle, tutorialDone } from './progressOps';
import { openInvitePicker, showInvite } from './ui/friends';
import { toast } from './ui/economyUi';
import type { MatchStart, LockstepClient } from '@games/chaos-online';
import type { Connection } from './online/connection';
import { loadSettings, saveSettings, type Settings } from './settings';
import { allArt, cardArt, clearCardArt, hasAllArt, setCardArt, setPaintedArt } from './ui/art';
import { artKey, loadCachedArt, loadCachedIcons, saveCachedArt, saveCachedIcons } from './ui/artCache';
import { loadPaintedArt, PAINTED } from './render/paintedArt';
import { ASTRA_CARDS } from './ui/astraArt';
import { loadRewardPictures } from './render/rewardPictures';
import { renderCardArt } from './render/cardArt';
import { initInstall, maybeShowInstallHint } from './ui/install';
import { Menus } from './ui/menus';
import type { TournamentMode } from './ui/tournamentPanel';

/** test / tooling hooks on window (automated browsers or ?debug only) */
const TEST_HOOKS = navigator.webdriver === true || new URLSearchParams(location.search).has('debug');
/** ask for a name#tag once (browser tests opt in with ?askname so the menus stay clear for them) */
const ASK_NAME = navigator.webdriver !== true || new URLSearchParams(location.search).has('askname');

declare global {
  interface Window {
    __chaos?: {
      screen: () => string | null;
      /** TEST HOOK: every chaos upgrade [id, tier] (UI screenshots stage offers of each tier) */
      mods?: () => Array<[string, string]>;
      match: () => Match | null;
      fastForward: (seconds: number) => void;
      audioReady?: () => boolean;
      autopilot?: (preset: BotPreset) => void;
      backend: () => string;
      quality: () => Quality;
      scene?: () => import('three/webgpu').Scene;
      view?: () => View;
      viewAs?: (team: 0 | 1) => void;
      closeup?: (x: number | null, y?: number, dist?: number) => void;
      artReady: () => boolean;
      backendInfo?: () => { backend: string; note: string; stored: unknown };
      profile?: () => Profile;
      refresh?: () => void;
      menus?: () => Menus;
      perf?: () => { fps: number; cpuMs: number; updateMs: number; worstMs: number; frames: number; pixelRatio: number; drawCalls: number; triangles: number; adaptive: { level: number; bloom: boolean; shadows: boolean; steps: number } };
      setAdaptive?: (on: boolean) => void;
      dropCardArt?: () => void;
      perfReset?: () => void;
      addTestCode?: (code: string, reward: CodeReward) => void;
      saveCode?: () => string;
      loadSaveCode?: (code: string) => boolean;
      sync?: () => Promise<unknown>;
      syncInfo?: () => unknown;
      sceneBreakdown?: () => Record<string, number>;
      online?: () => OnlineFlow;
      friends?: () => FriendsList;
      /** how many render pipelines / shader programs exist (first-appearance compile checks) */
      shaders?: () => { pipelines: number; programs: number };
      scansReady?: () => number;
      cardArtOf?: (id: string) => string | null;
      scanPortraits?: () => boolean;
      scanSkins?: () => Record<string, { bones: number; clips: string[]; rows: number; heightK?: number }>;
      screenOf?: (x: number, y: number) => { x: number; y: number };
      error?: string;
      frames: number;
    };
  }
}


/**
 * Page lock tuned for iPhone Safari:
 *  - pinch-zoom is blocked everywhere (iOS ignores user-scalable=no)
 *  - double-tap zoom is blocked by `touch-action: manipulation` (CSS)
 *  - during a battle every touch-move is cancelled (no page scroll / bounce / zoom)
 *  - in menus, touch-moves inside a scrolling area are left alone so it scrolls
 *    with normal momentum; anywhere else they're cancelled so the page never bounces
 * (The shared engine's lockPage() cancelled ALL touch-moves, which froze every menu.)
 */
function lockForGame(inBattle: () => boolean) {
  document.documentElement.classList.add('cc-locked');
  const stop = (e: Event) => { if (e.cancelable) e.preventDefault(); };
  document.addEventListener('gesturestart', stop, { passive: false });
  document.addEventListener('gesturechange', stop, { passive: false });
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1) { stop(e); return; } // pinch
    const t = e.target as HTMLElement | null;
    if (inBattle() || t?.closest('.cc-battle, .cc-canvas')) { stop(e); return; }
    // the menus' scroll areas (always, as before) and anything else that can scroll right now
    if (t?.closest('input[type=range], .cc-page, .cc-modes-list, .cc-sheet .box, .cc-results, .cc-roadbody, .cc-duelbody, .cc-online, .cc-coderewards .box, .cc-install .box') || insideScroller(t)) return;
    stop(e);
  }, { passive: false });
}

/** Is this touch inside something that can scroll up or down right now (any sheet, page,
 *  list or popup with overflow-y auto/scroll and more content than fits)? Then the browser
 *  gets the touch-move and scrolls it with normal momentum; elsewhere it's cancelled so the
 *  page itself never bounces. Generic on purpose: a new popup scrolls without being listed. */
export function insideScroller(t: HTMLElement | null): boolean {
  for (let el = t; el && el !== document.body; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight + 1) continue;
    const oy = getComputedStyle(el).overflowY;
    if (oy === 'auto' || oy === 'scroll') return true;
  }
  return false;
}

async function main() {
  // the offline cache; after an update this waits for the new version's cache (src/swUpdate.ts)
  await Promise.race([registerOfflineCache(), new Promise((r) => setTimeout(r, 10_000))]);
  initInstall();
  const root = document.createElement('div');
  root.className = 'cc-root';
  document.body.appendChild(root);
  const phone = document.createElement('div');
  phone.className = 'cc-phone';
  root.appendChild(phone);
  // the menus' arena-world backdrop (behind the phone column; Menus picks the arena + shows it)
  mountMenuBackdrop(root);
  // the loading screen is already on screen (index.html paints it before any script arrives);
  // the bar follows the real start-up steps
  const loading = document.getElementById('cc-boot') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'cc-boot' }));
  const progress = (f: number, msg?: string) => {
    const pct = Math.round(f * 100);
    const bar = loading.querySelector<HTMLElement>('.bar i');
    if (bar) bar.style.width = `${pct}%`;
    const label = loading.querySelector('.bar b');
    if (label) label.textContent = `${pct}%`;
    loading.setAttribute('aria-valuenow', String(pct));
    const m = loading.querySelector('.msg');
    if (m && msg) m.textContent = msg;
  };
  progress(0.25, 'Getting your progress...');
  const ui = document.createElement('div');
  ui.className = 'cc-ui';

  const settings = loadSettings();
  // progress (coins, gems, cards, chests, trophies): its own versioned save, migrated from the old one
  const { profile } = loadProfile();
  // the relay keeps the real copy of cards / levels / coins / gems; changes are queued and synced
  progressSync.init(profile, () => saveProfile(profile));
  // ?devgod: a stand-in GOD card (tests the model-file / realistic / GOD-moment pipeline)
  if (new URLSearchParams(location.search).has('devgod')) { try { const { registerDevGod } = await import('./dev/devGod'); await registerDevGod(profile); } catch (err) { console.warn('devgod failed', err); } }
  // unlocks saved from secret codes for cards that have arrived since (e.g. a GOD card added in an update)
  const arrived = claimPendingCards(profile);
  if (arrived.length) saveProfile(profile);
  let inBattle = false;
  /** friends see "In battle" while one is running; an invite that arrives then waits for the menu */
  let pendingInvite: Invite | null = null;
  const setInBattle = (on: boolean) => {
    inBattle = on;
    social.setBattle(on);
    if (!on && pendingInvite) { const inv = pendingInvite; pendingInvite = null; if (Date.now() - inv.at < 120_000) setTimeout(() => showInvite(menus, inv, () => online.join(inv.code, inv.team)), 1200); }
  };
  lockForGame(() => inBattle);
  setUpdateBusy(() => inBattle);
  const caps = detectCapabilities();
  // Auto: Chromebooks and weak machines start on Low, phones and tablets on Medium, other
  // computers on High; in battle Auto then drops a tier if the frame rate keeps dipping
  // (remembered on this device) - see view.onTierDown below
  const AUTO_KEY = 'chaos-clash.autoTier.v1';
  const autoStart = (): Quality => {
    let stored: string | null = null;
    try { stored = localStorage.getItem(AUTO_KEY); } catch { /* private mode */ }
    return autoStartTier({ stored, userAgent: navigator.userAgent, isMobile: caps.isMobile, lowPower: caps.lowPower });
  };
  const quality = (): Quality => (settings.quality === 'auto' ? autoStart() : settings.quality);
  const worldOf = (q: Quality): 'low' | 'high' => (q === 'low' ? 'low' : 'high');
  audio.setSound(settings.sound);
  audio.setMusic(settings.music);
  audio.setVolume(settings.volume);
  audio.setMusicVolume(settings.musicVolume);
  audio.setVoiceVolume(settings.voiceVolume);
  applyAccessibility(settings);

  // graphics backend: ?backend= override, else this device's remembered choice,
  // else WebGPU where available (benchmarked against WebGL from the menu, below)
  const forced = urlBackend();
  const remembered = forced ? null : storedBackend();
  let backendNote = forced ? `forced by ?backend=${forced}` : remembered ? `remembered: ${remembered.reason}` : 'not benchmarked yet';
  progress(0.3, 'Starting the 3D engine...');
  const view = new View(quality());
  view.onTierDown = () => {
    if (settings.quality !== 'auto' || view.quality === 'low') return;
    const next = tierBelow(view.quality);
    try { localStorage.setItem(AUTO_KEY, next); } catch { /* private mode */ }
    view.setQuality(next); // the arena's own detail follows on the next rebuild
  };
  await view.init(phone, (forced ?? remembered?.choice) === 'webgl');
  if (!forced && !remembered && view.backend !== 'webgpu') { backendNote = 'no WebGPU in this browser'; saveBackend({ choice: 'webgl', reason: 'no WebGPU in this browser' }); }
  // if iOS drops the main graphics context, say so and offer a clean reload
  const lostBox = () => {
    if (phone.querySelector('.cc-lost')) return;
    const d = document.createElement('div');
    d.className = 'cc-lost';
    d.textContent = 'Graphics were paused by the phone. Tap to reload.';
    d.addEventListener('click', () => location.reload());
    phone.appendChild(d);
  };
  view.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lostBox(); });
  // a WebGPU crash: switch to WebGL right away (same scene, same look), and
  // remember to use WebGL on this device from now on
  let recovering = false;
  const watchDevice = () => {
    (view.renderer as unknown as { onDeviceLost?: () => void }).onDeviceLost = () => {
      if (view.backend !== 'webgpu' || recovering) { lostBox(); return; }
      recovering = true;
      if (!forced) saveBackend({ choice: 'webgl', reason: 'WebGPU device was lost, switched to WebGL' });
      backendNote = 'WebGPU device lost: switched to WebGL';
      view.switchBackend(true).then(() => { recovering = false; watchDevice(); if (!artReady || !hasAllArt(CARD_IDS)) void loadArt(); }, () => lostBox());
    };
  };
  watchDevice();
  progress(0.5, 'Building the arena...');
  phone.appendChild(ui);
  let worldQuality = worldOf(quality());
  let starting = false;
  let match: Match | null = null;
  // Dev-only optics trial, not a game-rule or HUD change.
  const sunnyCameraLabRequested = import.meta.env.DEV
    && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
    && new URLSearchParams(location.search).has('sunnyCameraLab');
  let sunnyCameraLabMatch: Match | null = null;
  let sunnyCameraLabHud: ResizeObserver | null = null;
  const clearSunnyCameraLab = () => {
    sunnyCameraLabMatch = null;
    sunnyCameraLabHud?.disconnect();
    sunnyCameraLabHud = null;
  };
  let menuCanvasWork: Promise<unknown> | null = null;
  const menuGraphicsBlocked = () => starting || !!match || inBattle;
  // Background thumbnails can borrow the main renderer. Set the starting
  // flag before waiting for the current borrower, and let no new one start.
  async function drawInMenu<T>(task: () => Promise<T>): Promise<T> {
    while (menuGraphicsBlocked() || menuCanvasWork) {
      if (menuCanvasWork) await menuCanvasWork.catch(() => undefined);
      else await new Promise<void>(resolve => setTimeout(resolve, 150));
    }
    const work = Promise.resolve().then(task);
    menuCanvasWork = work;
    try { return await work; }
    finally { if (menuCanvasWork === work) menuCanvasWork = null; }
  }

  // the battle arena is only needed once a battle starts: built right after the menu shows
  let world: World | null = null;
  let worldArena = '';
  // The existing trophy arena selection also chooses the presentation assets.
  const currentArena = () => ARENAS[arenaIndex(profile.trophies)].id;
  const dropWorld = () => {
    world?.group.removeFromParent();
    world?.dispose?.();
    world = null;
  };
  const ensureWorld = () => {
    const arena = currentArena();
    const tier = view.quality;
    const baked = arena === 'sunny' ? sunnyTexTier(tier) : arenaBakeTier(arena, tier);
    if (arena === 'sunny' && baked !== tier) {
      void loadSunnyBake(tier, view.renderer).then(() => {
        if (!menuGraphicsBlocked() && currentArena() === arena && view.quality === tier && sunnyTexTier(tier) === tier) ensureWorld();
      });
    }
    const key = `${arena}|${viewer.team}|${propStore.arena ? 'props' : ''}|${baked ? `baked-${tier}-${baked}` : ''}`;
    if (world && worldArena !== key) dropWorld();
    keepArenaBake(arena); // detach the previous world before releasing its shared textures
    if (arena !== 'sunny' && baked !== tier) {
      void loadArenaBake(arena, tier, view.renderer).then((loaded) => {
        // Never swap an arena part-way through a match or when a request completes for an old selection.
        if (loaded && !menuGraphicsBlocked() && currentArena() === arena && view.quality === tier) ensureWorld();
      });
    }
    if (!world) { world = buildSunnyWorld(view.scene, worldQuality, view.renderer, arena, propStore.arena); worldArena = key; view.fitFog(); }
    return world;
  };
  view.setShadows = (on) => world?.setShadows?.(on);
  progress(0.7, 'Setting up the menu...');
  view.resize(phone.clientWidth || 390, phone.clientHeight || 700); // real canvas size before drawing portraits
  let artReady = false;
  // card portraits are rendered from the 3D models with the main renderer, after the menu is up
  // (pictures from an earlier start of this same version are reused: no rendering at all)
  let cachedScanArt = false;
  const artLevel = () => (worldQuality === 'high' ? 'high' : 'low');
  // Astra's finished card art covers every card: no portraits to render from the models
  setPaintedArt(ASTRA_CARDS);
  const allPainted = hasAllArt(CARD_IDS);
  const loadArt = async () => {
    if (allPainted) { artReady = true; menus.refreshArt(); return; }
    const cached = await loadCachedArt(artKey(artLevel()));
    if (cached && CARD_IDS.every((id) => cached.art[id])) {
      setCardArt(cached.art);
      cachedScanArt = cached.scans;
    } else {
      try { setCardArt(await drawInMenu(() => renderPortraits(view.renderer))); } catch (err) { console.warn('main-renderer portraits failed', err); }
      // fallback (separate small WebGL renderer, loaded only if needed)
      if (!hasAllArt(CARD_IDS)) { try { setCardArt(await drawInMenu(async () => renderCardArt())); } catch (err) { console.warn('card art failed', err); } }
      if (hasAllArt(CARD_IDS)) void saveCachedArt({ key: artKey(artLevel()), scans: false, art: allArt() });
    }
    artReady = true;
    menus.refreshArt();
  };

  const battleWarmup = document.createElement('div');
  battleWarmup.className = 'cc-battle-warmup';
  battleWarmup.hidden = true;
  battleWarmup.setAttribute('role', 'status');
  const warmLabel = document.createElement('strong');
  warmLabel.textContent = 'Getting the arena ready…';
  battleWarmup.append(warmLabel);
  ui.append(battleWarmup);
  let frames = 0;
  const resize = () => {
    view.bottomInset = match ? match.hud.trayFraction() : 0.05;
    // the opponent / timer boxes may overlap the empty grass behind the enemy main tower
    // like the reference, the field runs up under the opponent name / timer (they float over the far fence)
    // ...but on short, wide screens (laptops, Chromebooks) the camera is limited by height and
    // the enemy king's health bar would slide under those boxes, so keep it just below them.
    view.topInset = match ? Math.max(0.006, match.hud.topFraction()) : 0.05;
    const lab = sunnyCameraLabRequested && !!match && match === sunnyCameraLabMatch && !match.hud.root.hidden
      && window.matchMedia('(max-width: 600px) and (orientation: portrait)').matches;
    if (lab && match) {
      // Card faces can populate after first resize. Measure the settled HUD.
      const phoneRect = phone.getBoundingClientRect();
      const panel = match.hud.root.querySelector('.cc-panel');
      const top = match.hud.root.querySelector('.cc-btop');
      if (!sunnyCameraLabHud) {
        sunnyCameraLabHud = new ResizeObserver(resize);
        for (const node of [panel, top]) if (node) sunnyCameraLabHud.observe(node);
      }
      if (panel && top && phoneRect.height > 0) {
        view.bottomInset = Math.max(view.bottomInset, (phoneRect.bottom - panel.getBoundingClientRect().top + 6) / phoneRect.height);
        view.topInset = Math.max(view.topInset, (top.getBoundingClientRect().bottom - phoneRect.top + 4) / phoneRect.height);
      }
    } else if (sunnyCameraLabHud) {
      sunnyCameraLabHud.disconnect();
      sunnyCameraLabHud = null;
    }
    view.resize(phone.clientWidth, phone.clientHeight, lab);
  };
  const warmBattle = (m: Match) => {
    // Leaving the menu's small diorama first keeps the draw-buffer size used
    // by compilation identical to the one used when play becomes visible.
    view.leaveSlot();
    resize();
    battleWarmup.hidden = false;
    const at = performance.now();
    void m.warm.finally(() => {
      if (match !== m) return;
      performance.measure('cc-preparing-battle', { start: at });
      battleWarmup.hidden = true;
    });
  };
  new ResizeObserver(resize).observe(phone);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  // first tap anywhere unlocks audio (browser rule)
  const unlock = () => { audio.unlock(); if (settings.music) audio.startMusic(); };
  window.addEventListener('pointerdown', unlock, { once: false, capture: true });

  let tournamentMode: TournamentMode = 'regular';
  async function openTournament(from?: HTMLElement, room?: string) {
    const { TournamentPanel } = await import('./ui/tournamentPanel');
    if (match || online.screen !== 'off' || (from && from.closest('[aria-hidden=true]'))) return;
    const panel = new TournamentPanel(profile, {
      play: (ticket) => { menus.closeSheet(); online.joinTournament(ticket.room); },
      claim: async () => { await progressSync.sync(); saveProfile(profile); menus.refreshAll(); },
      track: (mode) => { tournamentMode = mode; },
    }, () => {
      menus.closeSheet();
      if (from?.isConnected) from.focus({ preventScroll: true });
    }, tournamentMode, room);
    menus.openSheet(panel.root, 'Tournaments');
    panel.root.querySelector<HTMLButtonElement>('.cc-aw-tour-head button')?.focus({ preventScroll: true });
    await panel.load();
    saveProfile(profile);
  }

  async function openSeasonPass(from:HTMLElement) {
    const [{SeasonPanel},{seasonPassApi}]=await Promise.all([import('./ui/seasonPanel'),import('./online/seasonPass')]);
    if (match || online.screen !== 'off' || from.closest('[aria-hidden=true]')) return;
    const close=()=>{menus.closeSheet();if(from.isConnected)from.focus({preventScroll:true});};
    const panel=new SeasonPanel(seasonPassApi(profile),()=>{
      menus.closeSheet();menus.go('battle');
    },close);
    menus.openSheet(panel.root,'Season Pass');
    await panel.load();
  }

  let lookingForEvolution=false, checkedEvolution=false;
  async function checkEvolutions() {
    if(lookingForEvolution||checkedEvolution)return;
    const base=apiBase();
    if(!base)return;
    lookingForEvolution=true;
    try{
      const response=await fetch(base+'/health',{signal:AbortSignal.timeout(3500)});
      if(!response.ok)return;
      const relay=await response.json();
      checkedEvolution=true;
      if(relay.features?.evolutions===true)menus.enableEvolutions();
    }catch{/* Offline: no unlock actions enter the deck UI. */}
    finally{lookingForEvolution=false;}
  }
  async function openEvolutions(from:HTMLElement) {
    const {EvolutionPanel}=await import('./ui/evolutionPanel');
    if(match||online.screen!=='off'||!from.isConnected||from.closest('[aria-hidden=true]'))return;
    const close=()=>{menus.closeSheet();if(from.isConnected)from.focus({preventScroll:true});};
    const panel=new EvolutionPanel(profile,close);
    menus.openSheet(panel.root,'Evolutions');
    panel.root.querySelector<HTMLButtonElement>('.cc-evo-head button')?.focus({preventScroll:true});
    await panel.load();
  }

  const social = new Social(() => profile);
  const menus = new Menus(ui, settings, profile, {
    saveProfile: () => saveProfile(profile),
    startPractice: () => void startMatch(true),
    evolutions:(from)=>void openEvolutions(from),
    // card info pages: the card's model turning (rendered between menu frames, no battle running)
    spin: async id => {
      if(menuGraphicsBlocked())return [];
      if(FRONTIER_MODEL_IDS.has(id))await warmFrontierScans(view.quality==='high'?'high':'low',[id],FRONTIER_MODEL_IDS);
      return menuGraphicsBlocked()?[]:drawInMenu(() => renderSpin(view.renderer,id));
    },
    mastery: (id) => match || online.screen!=='off' ? undefined :
      import('./online/cardMastery').then(({cardMasteryModel})=>cardMasteryModel(profile,id)),
    click: () => { audio.play('click'); hapticTap(); },
    tab: () => audio.play('tab'),
    settingsChanged: (s: Settings) => {
      saveSettings(s);
      audio.setSound(s.sound);
      audio.setMusic(s.music);
      audio.setVolume(s.volume);
      audio.setMusicVolume(s.musicVolume);
      audio.setVoiceVolume(s.voiceVolume);
      applyAccessibility(s);
      if ((s.models !== 'classic') !== scanStore.enabled) {
        // detailed <-> classic units: next battle uses them; redraw the card pictures now
        scanStore.enabled = s.models !== 'classic';
        const scansReady = scanStore.enabled && !scanStore.scans?.size
          ? loadScans(worldQuality === 'high' ? 'high' : 'low').then(m=>installBaseScans(worldQuality === 'high' ? 'high' : 'low',m)).catch(() => undefined)
          : Promise.resolve();
        if (!allPainted) void scansReady.then(() => drawInMenu(() => renderPortraits(view.renderer))).then((a) => { setCardArt(a); menus.refreshArt(); }).catch(() => undefined);
      }
      if (s.music && s.sound) audio.startMusic();
      const q = quality();
      view.setQuality(q);
      if (worldOf(q) !== worldQuality && !match) {
        // rebuild the arena for the new graphics tier
        dropWorld();
        worldQuality = worldOf(q);
        ensureWorld();
      } else if (!match) ensureWorld(); // (the baked Sunny Park: Medium <-> High changes its textures and shadows)
    },
    start: () => void startMatch(),
    chaosEvents: { create:(rules,bot)=>online.createEvent(rules,bot), join:(code)=>online.join(code),
      tournaments:(from)=>void openTournament(from), seasonPass:(from)=>void openSeasonPass(from) },
    online: {
      available: () => OnlineFlow.available(),
      create: (equal: boolean) => online.create(equal),
      join: (code: string) => online.join(code),
      create2v2: () => online.create(true, undefined, 4),
      public2v2: () => openPublic2v2(ui, async () => {
        const base = apiBase();
        if (!base) return false;
        const reply = await fetch(`${base}/health`, { signal: AbortSignal.timeout(4000) });
        if (!reply.ok) return false;
        const health = await reply.json() as { features?: { public2v2?: boolean } };
        return health.features?.public2v2 === true;
      }, async (op, ticket) => {
        if (op === 'enter') await progressSync.sync();
        return api(profile, 'public-2v2', { op, ticket });
      }, (code, release) => online.joinPublic(code, release)),
    },
    replaceProfile: (p: Profile) => { for (const k of Object.keys(profile)) delete (profile as unknown as Record<string, unknown>)[k]; Object.assign(profile, p); saveProfile(profile); progressSync.reset(); },
    sound: (n) => audio.play(n),
  });

  // ---- online 1v1 with a friend ----
  const testSpeed = (() => {
    // TEST HOOK: ?simspeed=N runs online battles faster, only against a local test server
    const n = Number(new URLSearchParams(location.search).get('simspeed'));
    return n > 0 && /^ws:\/\/(localhost|127\.0\.0\.1)/.test(relayUrl() ?? '') ? Math.min(n, 8) : 1;
  })();
  const online = new OnlineFlow({
    parent: ui,
    onHistory: (owner, entry) => recordHistory(owner, entry),
    onTournamentBack: (weekly, room) => { tournamentMode = weekly ? 'weekly' : 'regular'; menus.go('chaos'); void openTournament(undefined, room); },
    // a verified online 1v1 moved my trophies on the server: show it and pick up the new numbers
    onTrophies: (change) => {
      toast(ui, change ? `${change > 0 ? '+' : ''}${change} trophies` : 'Draw: trophies unchanged', change > 0 ? 'good' : undefined);
      void progressSync.sync().then(() => { saveProfile(profile); loadTop(true); });
    },
    me: () => ({ name: profile.name, deck: profile.deck.slice(), levels: deckLevels(profile), towerLevel: towerLevel(profile), trophies: profile.trophies, account: profile.account ? { id: profile.account.id, key: profile.account.key } : undefined }),
    prepareBattleArt: start => {void warmFrontierScans(view.quality==='high'?'high':'low',start.options.decks.flat(),FRONTIER_MODEL_IDS);},
    startBattle: (start: MatchStart, lock: LockstepClient, conn: Connection, onEnd: () => void) => {
      match?.dispose();
      clearSunnyCameraLab();
      // (2v2: seats 0 + 2 are one team, 1 + 3 the other; `you` is my seat)
      const you = start.you, mine = seatTeam(you), them = mine === 0 ? 1 : 0;
      const two = start.names.length === 4;
      const teamName = (t: number) => (two ? start.names.filter((_, i) => seatTeam(i) === t).join(' & ') : start.names[t]);
      // the second team sees the arena from their own end, in blue
      viewer.team = mine;
      view.setFlipped(mine === 1);
      ensureWorld();
      menus.show(null);
      const tl = start.options.towerLevels ?? [1, 1];
      const lv = start.options.levels ?? [{}, {}];
      match = new Match(view, ui, {
        deck: start.options.decks[you], botDeck: start.options.decks[them], seed: start.options.seed, quality: worldQuality,
        names: [teamName(mine), teamName(them)], levels: [tl[mine], tl[them]], cardLevels: [lv[you] ?? {}, lv[them] ?? {}],
        trophies: [profile.trophies, 0],
        muted: !settings.sound,
        towerSkin: towerSkinFor(profile, ARENAS.findIndex((a) => a.id === currentArena()))?.colors ?? null,
        cardBack: profile.cosmetics.cardBack === 'back.classic' ? null : COSMETICS.find((c) => c.id === profile.cosmetics.cardBack)?.colors ?? null,
        cardBackId: profile.cosmetics.cardBack,
        emotes: equippedEmotes(profile),
        toggleMute: () => { settings.sound = !settings.sound; saveSettings(settings); audio.setSound(settings.sound); return !settings.sound; },
        onQuit: () => online.leave(), // leaving an online match hands the win to your friend
        onEnd: () => onEnd(),
        masteryStars:start.masteryStars,
        online: { lock, emote: (id) => conn.send({ type: 'emote', id }), speed: testSpeed },
      });
      if (start.options.event) match.hud.setOpponentTag(`Level ${tl[them]} · ${start.bots?.[them] ? 'Event Bot' : 'Event Duel'}`);
      if (two) match.hud.seatNames = start.names;
      setInBattle(true);
      audio.setTrack('battle');
      warmBattle(match);
      return match;
    },
    endBattle: () => {
      setInBattle(false);
      match?.dispose();
      match = null;
      battleWarmup.hidden = true;
      viewer.team = 0;
      view.setFlipped(false);
      audio.setTrack('menu');
      resize();
    },
    showMenus: () => { menus.show('main'); resize(); },
    sound: (n) => audio.play(n),
    toast: (text) => toast(ui, text),
  });

  const rng = new Rng((Date.now() ^ 0x9e3779b9) >>> 0);
  async function startMatch(wantsPractice = false) {
    if (starting) return;
    starting = true;
    const ownModels=profile.deck.filter(c=>FRONTIER_MODEL_IDS.has(c));
    if(ownModels.length&&scansWanted()){
      battleWarmup.hidden = false;
      warmLabel.textContent = 'Preparing your troops…';
    }
    if (menuCanvasWork) await menuCanvasWork.catch(() => undefined);
    match?.dispose();
    match = null;
    clearSunnyCameraLab();
    // Prefer the lightweight baked scene even when the player taps as soon as
    // Home opens. The ongoing prefetch is shared; an asset fault can't gate play.
    const arena = currentArena();
    const tier = view.quality;
    const ready = arena === 'sunny' ? sunnyTexTier(tier) : arenaBakeTier(arena, tier);
    if (!ready) {
      menus.menu.setAttribute('aria-busy', 'true');
      const artwork = arena === 'sunny' ? loadSunnyBake(tier, view.renderer) : loadArenaBake(arena, tier, view.renderer);
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([artwork.catch(() => undefined), new Promise<void>((resolve) => { timeout = setTimeout(resolve, 1_500); })]);
      } finally {
        clearTimeout(timeout);
        menus.menu.removeAttribute('aria-busy');
      }
    }
    // Build once, with the baked scene if ready, before requesting selected models.
    ensureWorld();
    menus.show(null);
    // first battle (tutorial): a soft bot with level 1 cards; after that the bot's skill,
    // deck, card levels and towers all come from your trophies (see botTiers.ts)
    const tutorial = profile.tutorial === 'battle';
    const practice = tutorial && wantsPractice;
    // the server picks the seed (and the bot's strength) so the result can count on the
    // leaderboard; without an answer the battle is simply unverified
    const ranked = tutorial ? null : await startRanked(profile);
    const seed = ranked?.seed ?? rng.nextU32();
    const practiceDone = () => {
      if (!match?.practiceComplete) return;
      const result = finishPractice(tutorialPracticeRecord(seed, match.sim.log));
      saveProfile(profile);
      endToMenu(false);
      if (result.ok) toast(ui, 'Practice complete! Open your starter chest.', 'good');
      else toast(ui, 'Could not save practice. Try again or start a regular Battle.');
    };
    const botTrophies = ranked?.botTrophies ?? profile.trophies;
    const bot = makeBotOpponent(botTrophies, seed, { tutorial });
    const names: [string, string] = [profile.name, bot.name];
    // The tutorial changes the opponent and rewards, not the player’s saved loadout.
    const deck = profile.deck.slice();
    const wanted=[...deck,...bot.deck].filter(c=>FRONTIER_MODEL_IDS.has(c));
    if(wanted.length&&scansWanted()){
      let timeout:ReturnType<typeof setTimeout>|undefined;
      try {await Promise.race([warmFrontierScans(view.quality==='high'?'high':'low',wanted,FRONTIER_MODEL_IDS),new Promise<void>(ok=>{timeout=setTimeout(ok,wanted.includes('lidLarcenists') || wanted.length > 4 ? 5500 : 3800);})]);}
      finally {clearTimeout(timeout);}
    }
    warmLabel.textContent = 'Getting the arena ready…';
    starting = false;
    const myLevels = Object.fromEntries(deck.map((c) => [c, cardLevel(profile, c)]));
    const lvl = towerLevel(profile);
    const evo = isEvolutionId(ranked?.evolution) && deck.includes(ranked.evolution) ? ranked.evolution : undefined;
    const historyId = 'local:'+seed+':'+Date.now();
    const historyOwner = profile.account?.id;
    match = new Match(view, ui, {
      deck,
      botDeck: bot.deck,
      evolution: evo,
      botSkill: bot.skill,
      masteryStars:ranked?.masteryStars?[ranked.masteryStars]:undefined,
      seed,
      quality: worldQuality,
      names,
      levels: [lvl, bot.playerLevel],
      cardLevels: [myLevels, bot.levels],
      trophies: [profile.trophies, bot.trophies],
      muted: !settings.sound,
      towerSkin: towerSkinFor(profile, ARENAS.findIndex((a) => a.id === currentArena()))?.colors ?? null,
      cardBack: profile.cosmetics.cardBack === 'back.classic' ? null : COSMETICS.find((c) => c.id === profile.cosmetics.cardBack)?.colors ?? null,
      cardBackId: profile.cosmetics.cardBack,
      emotes: equippedEmotes(profile),
      toggleMute: () => {
        settings.sound = !settings.sound;
        saveSettings(settings);
        audio.setSound(settings.sound);
        return !settings.sound;
      },
      onQuit: () => {
        // leaving counts as a loss
        recordHistory(historyOwner, {id:historyId,when:Date.now(),opponent:bot.name,result:'loss',source:'local',verified:false,team:ME});
        if (tutorial) tutorialDone({ result: 'loss', crowns: 0, elixir: 0, chaosPicks: 0, deployed: {} });
        else quitBattle(ranked?.match);
        saveProfile(profile);
        endToMenu();
      },
      onEnd: (result, sim) => {
        const when = Date.now();
        recordHistory(historyOwner, {
          id: historyId, when, opponent: bot.name,
          result: result.winner === null ? 'draw' : result.winner === ME ? 'win' : 'loss',
          source: 'local', verified: false, team: ME,
          replay: localReplay(sim, { seed, decks: [deck,bot.deck], levels: [myLevels,bot.levels], towerLevels: [lvl,bot.playerLevel], ...(evo ? {evolutions:[evo,null]} : {}) }),
        });
        // results take over the screen: hide the in-match HUD
        clearSunnyCameraLab();
        if (match) match.hud.root.hidden = true;
        setInBattle(false);
        // the summary is read the same way the server reads it when it re-runs the battle
        const summary = { ...summaryFromSim(sim, match?.deployed ?? {}, ME) };
        // every bot battle is recorded (the player's moves) so the server can check it, now or
        // later if the phone is offline; a server-seeded one also counts on the leaderboard
        const rec = makeRecord(ranked ?? { match: '', seed, botTrophies }, deck, myLevels, lvl, sim);
        const rewards = tutorial ? tutorialDone(summary) : rec ? battleDone(rec, ranked?.match, summary) : quitBattle(ranked?.match)!;
        saveProfile(profile);
        menus.showResults(result, sim, ME, names, rewards, () => void startMatch(), () => endToMenu());
      },
      // Practice never runs ranked progression or match-history hooks.
      ...(practice ? {
        practice: { finish: practiceDone },
        onQuit: () => endToMenu(false),
        onEnd: () => queueMicrotask(() => {
          if (match?.practiceComplete) practiceDone();
          else { endToMenu(false); toast(ui, 'Try practice again, or jump into Battle.'); }
        }),
      } : {}),
    });
    sunnyCameraLabMatch = sunnyCameraLabRequested && arena === 'sunny' && !tutorial && !ranked ? match : null;
    setInBattle(true);
    audio.setTrack('battle');
    warmBattle(match);
  }
  function endToMenu(postBattlePrompts = true) {
    setInBattle(false);
    audio.setTrack('menu');
    match?.dispose();
    match = null;
    clearSunnyCameraLab();
    battleWarmup.hidden = true;
    menus.show('main');
    resize();
    ensureWorld(); // prefetch a newly unlocked arena while the menu is up
    // Don't put unrelated name/install prompts in front of the first practice chest.
    if (postBattlePrompts) {
      identityAfterBattle(menus, ASK_NAME);
      setTimeout(() => maybeShowInstallHint(menus.overlayParent, (n) => audio.play(n)), 900);
    }
  }

  menus.show('main');
  resize();
  // friends: live presence + invites (once the player has a name#tag)
  menus.social = social;
  social.onChange(() => menus.refreshFriends());
  social.onInvite = (inv) => { if (inBattle) pendingInvite = inv; else showInvite(menus, inv, () => online.join(inv.code, inv.team)); };
  menus.has2v2 = true;
  menus.inviteFriend = (f, mode) => {
    // a new room (2v2: a lobby, the friend joins as a teammate) and an invite into it
    online.create(true, (code) => { void social.invite(f.id, mode, code, mode === '2v2' ? 0 : undefined).then((r) => toast(ui, r.message, r.ok ? 'good' : undefined)); }, mode === '2v2' ? 4 : 2);
  };
  online.inviteFriends = (code) => { if (social.ready) { void social.refresh(); openInvitePicker(menus, social, code); } else toast(ui, 'Pick a name first to invite friends.'); };
  // the leaderboard: on launch, after a verified battle, and when the Friends tab opens (at most every 20 s)
  let topAt = 0;
  const loadTop = (force = false) => {
    if (!OnlineFlow.available() || (!force && Date.now() - topAt < 20_000)) return;
    topAt = Date.now();
    void fetchTop(profile).then((t) => { if (t) { menus.top = t; saveProfile(profile); menus.refreshFriends(); } });
  };
  menus.onTab = (t) => { if (t === 'friends') loadTop(); if(t==='cards')void checkEvolutions(); };
  // after each sync: the server's numbers are on screen; say what it changed
  progressSync.onSynced = (info) => {
    if (info.status === 'local') return;
    if (info.migrated && info.cut.length) toast(ui, 'Your progress is now saved on the server (a few impossible numbers were fixed).');
    if (info.rejected) toast(ui, info.rejected > 1 ? `${info.rejected} changes couldn't be confirmed by the server and were undone.` : "A change couldn't be confirmed by the server and was undone.");
    if (info.vtrophiesChange) { toast(ui, `Leaderboard: ${info.vtrophiesChange > 0 ? '+' : ''}${info.vtrophiesChange} trophies (verified)`, info.vtrophiesChange > 0 ? 'good' : undefined); loadTop(true); }
    if (!match) menus.refreshAll();
  };
  void identityOnLaunch(menus, ASK_NAME).then(() => { social.start(); void progressSync.sync(); return flushRanked(profile); }).then(() => { saveProfile(profile); loadTop(true); });
  // back from a reload in the middle of an online match: rejoin it
  online.resumeSaved();
  // chest timers / quest reset / badges tick while the menu is up
  setInterval(() => menus.tick(), 1000);
  // ---- Update D: load EVERYTHING up front, behind the loading screen ----
  // The scanned troops, the arena scenery, the card pictures, the 3D icons and the sounds all
  // arrive before the menu shows, so nothing pops in later (first visit: up to ~30 s; later
  // visits come from the phone's cache, see public/sw.js). Each piece loads once (the same
  // promise is reused); if the network is very slow the screen gives up waiting after 40 s and
  // the rest keeps loading in the background, as before.
  const bootParams = new URLSearchParams(location.search);
  const scanLevel: 'high' | 'low' = worldQuality === 'high' ? 'high' : 'low';
  // the scanned troops are only downloaded when the player picked them (Settings > Units > Scanned)
  const wantScans = bootParams.get('models') !== 'classic' && settings.models !== 'classic';
  scanStore.enabled = wantScans;
  const once = <T,>(f: () => Promise<T>) => { let p: Promise<T> | null = null; return () => (p ??= f()); };
  const artOnce = once(loadArt);
  const propsOnce = once(() => {
    const arena = currentArena();
    const baked = arena === 'sunny' ? loadSunnyBake(view.quality, view.renderer) : loadArenaBake(arena, view.quality, view.renderer);
    return Promise.all([loadProps(ARENA_PROPS).then((p) => { propStore.arena = p; }), baked]).then(() => {});
  });
  const scansOnce = once(() => (wantScans ? loadScans(scanLevel).then(m=>installBaseScans(scanLevel,m)) : Promise.resolve()));
  const audioOnce = once(() => audio.prefetch());
  /** card pictures drawn from the scanned models (borrows the main canvas: only while no battle runs) */
  const portraitsOnce = once(async () => {
    await scansOnce();
    if (!wantScans || !scanStore.scans?.size || allPainted) return;
    while (match || !artReady) await new Promise((r) => setTimeout(r, match ? 2000 : 300));
    if (cachedScanArt) { scanStore.portraits = true; return; } // already drawn from these models last time
    try {
      setCardArt(await drawInMenu(() => renderPortraits(view.renderer))); scanStore.portraits = true; menus.refreshArt();
      void saveCachedArt({ key: artKey(scanLevel), scans: true, art: allArt() });
    } catch (err) { console.warn('scan portraits failed', err); }
  });
  /** 3D-lit coin / gem / trophy / crown / chest pictures from the Tripo props */
  const iconsOnce = once(async () => {
    while (match) await new Promise((r) => setTimeout(r, 3000));
    try {
      const key = artKey('icons');
      const cached = await loadCachedIcons<UiIcons>(key);
      const i = cached ?? await loadRewardPictures() ?? await drawInMenu(() => renderUiIcons(view.renderer));
      if (!cached) void saveCachedIcons(key, i);
      useIcons3d(i); useChests3d(i.chest); if (!match) menus.refreshIcons();
    } catch (err) { console.warn('3D icons failed', err); }
  });
  const preloadAll = !navigator.webdriver || bootParams.has('preload');
  const tasks: Array<[string, () => Promise<unknown>]> = [
    ['Drawing the cards...', artOnce],
    ['Downloading the troops...', scansOnce],
    ['Downloading the arena...', propsOnce],
    ['Downloading the sounds...', audioOnce],
    ['Painting the card pictures...', portraitsOnce],
    ['Polishing the icons...', iconsOnce],
    ['Building the arena...', () => drawInMenu(async () => { ensureWorld(); await view.warmUp(); })],
  ];
  if (preloadAll) {
    const t0 = performance.now();
    let done = 0;
    const step = (msg: string) => progress(0.72 + 0.27 * (done / tasks.length), msg);
    step(tasks[0][0]);
    // downloads in parallel; the drawing steps (they share the one canvas) one after another
    for (const [, f] of tasks.slice(1, 4)) void f().catch(() => undefined);
    const all = (async () => {
      for (const [msg, f] of tasks) {
        step(msg);
        const ts = performance.now();
        try { await f(); } catch (err) { console.warn(msg, err); }
        performance.measure(`cc-load: ${msg}`, { start: ts });
        done++;
        step(msg);
      }
    })();
    await Promise.race([all, new Promise((r) => setTimeout(r, 40_000))]);
    performance.measure('cc-preload', { start: t0 });
  }
  progress(1, 'Ready!');
  // fade out once the fonts are in (at most 1.5 s more), so the menu never shows a font swap
  await Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1500))]);
  loading.classList.add('hidden');
  setTimeout(() => loading.remove(), 450);
  (window as unknown as { __ccTips?: { stop(): void } }).__ccTips?.stop();
  performance.mark('cc-menu-visible');
  // anything not loaded yet (automated tests, or a very slow network) loads in the background,
  // one piece per idle moment
  const idle = (f: () => void, ms = 60) => setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(() => f(), { timeout: 800 }) : f()), ms);
  idle(() => { void artOnce().then(() => idle(() => { if (!menuGraphicsBlocked()) ensureWorld(); primeFootprintsWhenIdle(idle); })); });
  idle(() => void iconsOnce(), 2500);
  // painted card pictures (assets-src/cards), if any were added
  if (Object.keys(PAINTED).length) void loadPaintedArt().then((p) => { setPaintedArt(p); menus.refreshArt(); });
  // the Tripo bridges and scenery (~0.8 MB): when they arrive, the arena is rebuilt with them
  // while the menu is up (a battle already running keeps its arena)
  idle(() => { void propsOnce().then(() => { idle(() => { if (!menuGraphicsBlocked()) ensureWorld(); }); }); }, 1500);
  // the scanned 3D models: battles use them once ready, the code-built models until then
  if (wantScans) idle(() => { void portraitsOnce().catch((err) => console.warn('scanned models unavailable', err)); });
  idle(() => void audioOnce(), 3000);

  // first visit with WebGPU available: measure both backends on a busy battle
  // (while the player is in the menu), keep the faster, remember it
  let benchInfo: StoredBackend | null = remembered;
  let benchRunning = false;
  const runBench = async () => {
    if (forced || remembered || menuGraphicsBlocked() || view.backend !== 'webgpu' || !(await webgpuAvailable()) || menuGraphicsBlocked()) return;
    const busy = () => menuGraphicsBlocked() || document.hidden;
    const w = phone.clientWidth, h = phone.clientHeight, q = quality();
    benchRunning = true;
    view.leaveSlot();
    const gpu = await benchmark('webgpu', q, w, h, 1.6, busy, { view, world: ensureWorld() });
    benchRunning = false;
    resize();
    if (gpu.error === 'aborted') return;
    const gl = await benchmark('webgl', q, w, h, 1.6, busy);
    if (gl.error === 'aborted') return;
    const d = decide(gpu, gl);
    saveBackend({ ...d, webgpu: gpu, webgl: gl });
    benchInfo = { ...d, webgpu: gpu, webgl: gl, at: Date.now(), ua: navigator.userAgent };
    backendNote = `benchmarked: ${d.reason}`;
    if (d.choice === 'webgl' && !inBattle) await view.switchBackend(true);
  };
  const params = new URLSearchParams(location.search);
  if (!navigator.webdriver || params.has('bench')) setTimeout(() => { void runBench(); }, params.has('bench') ? 300 : 2500);

  // frame timing (read by the frame-rate test): JS time spent per frame
  const perf = { frames: 0, cpuMs: 0, updateMs: 0, worstMs: 0, start: performance.now() };
  // ?perf: the frame-time / draw-call overlay (its code only loads when asked for)
  let overlay: PerfOverlay | null = null;
  if (params.has('perf')) void import('./ui/perfOverlay').then(({ PerfOverlay }) => { overlay = new PerfOverlay(root, {
    backend: () => view.backend,
    backendNote: () => backendNote,
    drawCalls: () => view.stats.drawCalls,
    triangles: () => view.stats.triangles,
    pixelRatio: () => view.renderer.getPixelRatio(),
    adaptive: () => view.adaptive.level,
    units: () => match ? match.sim.entities.filter((e) => e.alive && e.kind !== 'tower').length : 0,
  }); });
  // frame-rate caps (battery and heat): never above 60, even on 120 Hz phones
  // (menus were at 30 for a night; the owner chose smooth 60 there too)
  const BATTLE_FPS = 60, MENU_FPS = 60;
  const loop = new Loop((dt, time) => {
    // warmUp draws its own deliberately primed frames; don't submit a
    // competing live render or run the simulation while it does so.
    if (benchRunning || match?.preparing) return;
    const t0 = performance.now();
    if (world && (match || !menus.coversScreen)) world.update(dt, time);
    if (match) match.frame(dt, time);
    else if (!menus.coversScreen) view.menuCamera(time);
    const t1 = performance.now();
    if (world && (match || !menus.coversScreen)) view.render(dt, match?.shake ?? 0);
    const ms = performance.now() - t0;
    overlay?.frame(ms);
    perf.frames++; perf.cpuMs += ms; perf.updateMs += t1 - t0; perf.worstMs = Math.max(perf.worstMs, ms);
    frames++;
    if (window.__chaos) window.__chaos.frames = frames;
  }, () => (match ? BATTLE_FPS : MENU_FPS));
  loop.start();

  // Test / tooling hooks: only for automated browsers (Playwright sets navigator.webdriver)
  // or with ?debug. Players never get them.
  if (TEST_HOOKS) {
    // test helper: screen position of an arena tile
    (window as unknown as { __chaosProject: (x: number, y: number) => { x: number; y: number } }).__chaosProject = (x, y) => {
      const v = toWorld(x, y, 0).project(view.camera);
      const r = view.renderer.domElement.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };

    // test hook: model turnarounds for the concept comparison sheet
    (window as unknown as { __chaosArt: unknown }).__chaosArt = { turnaround: (k: string, s?: number) => renderTurnaroundMain(view.renderer, k as never, s) };

    window.__chaos = {
      // TEST HOOK: a made-up secret code (the real ones are never written down in tests)
      addTestCode: (code: string, reward: CodeReward) => { SECRET_CODES.push({ salt: 'e2e', hash: hashCode(code, 'e2e'), reward }); },
      screen: () => (match && menus.current === null ? (match.preparing ? 'loading' : 'match') : menus.current),
      mods: () => Object.values(MOD_BY_ID).map((m) => [m.id, m.rarity]),
      match: () => match,
      fastForward: (s) => match?.fastForward(s),
      audioReady: () => audio.ready,
      autopilot: (d: BotPreset) => { if (match) match.autopilot = new Bot(match.me, d, 4242); },
      online: () => online,
      friends: () => social.list,
      shaders: () => {
        const p = (view.renderer as unknown as { _pipelines?: { caches: Map<unknown, unknown>; programs: { vertex: Map<unknown, unknown>; fragment: Map<unknown, unknown>; compute: Map<unknown, unknown> } } })._pipelines;
        return { pipelines: p?.caches.size ?? -1, programs: p ? p.programs.vertex.size + p.programs.fragment.size : -1 };
      },
      scansReady: () => activeBattleScans()?.size ?? 0,
      scanPortraits: () => scanStore.portraits,
      // TEST HOOK: the artist's rigged models and their baked clips
      scanSkins: () => Object.fromEntries([...(activeBattleScans() ?? new Map()).entries()].filter(([, s]) => s.skin).map(([k, s]) => [k, { bones: s.skin!.bones, clips: Object.keys(s.skin!.anim.clips), rows: s.skin!.tex.image.height, heightK: s.heightK }])),
      cardArtOf: (id: string) => cardArt(id as never) ?? null,
      // TEST HOOK: where an arena point is on the page (to tap it like a player would)
      screenOf: (x: number, y: number) => {
        const v = toWorld(x, y, 0).project(view.camera);
        const r = view.renderer.domElement.getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
      },
      backend: () => view.backend,
      // TEST HOOK: the view (camera matrices for the baked arena's off-screen culling, tools/)
      view: () => view,
      // TEST HOOK: see the arena from the second player's end (online player 2's view) in a bot battle
      viewAs: (team: 0 | 1) => { viewer.team = team; view.setFlipped(team === 1); if (!match) ensureWorld(); },
      // TEST HOOK: the 3D scene (draw-call breakdowns in the graphics measurements)
      scene: () => view.scene,
      // TEST HOOK: close-up camera on an arena point (troop close-up screenshots)
      closeup: (x: number | null, y = 0, dist = 14) => view.closeup(x === null ? null : toWorld(x, y, 0), dist),
      quality: () => view.quality,
      artReady: () => artReady && hasAllArt(CARD_IDS),
      backendInfo: () => ({ backend: view.backend, note: backendNote, stored: benchInfo }),
      // progress: read / change the live profile, then redraw (tests and screenshots)
      profile: () => profile,
      refresh: () => { saveProfile(profile); menus.refreshAll(); },
      saveCode: () => exportCode(profile),
      loadSaveCode: (code: string) => { const r = importCode(code, profile.seed); if (r.ok) { for (const k of Object.keys(profile)) delete (profile as unknown as Record<string, unknown>)[k]; Object.assign(profile, r.profile); saveProfile(profile); progressSync.reset(); } return r.ok; },
      sync: () => progressSync.sync(),
      syncInfo: () => progressSync.info(),
      menus: () => menus,
      perf: () => ({ fps: (perf.frames * 1000) / (performance.now() - perf.start), cpuMs: perf.cpuMs / Math.max(1, perf.frames), updateMs: perf.updateMs / Math.max(1, perf.frames), worstMs: perf.worstMs, frames: perf.frames, pixelRatio: view.renderer.getPixelRatio(), drawCalls: view.stats.drawCalls, triangles: view.stats.triangles, adaptive: { ...view.adaptive } }),
      setAdaptive: (on: boolean) => { view.adaptiveOn = on; },
      dropCardArt: () => clearCardArt(),
      // draw-call budget per scene group (which part of the scene costs the most)
      sceneBreakdown: () => {
        const out: Record<string, number> = {};
        for (const top of view.scene.children) {
          let n = 0;
          top.traverseVisible((o) => { if ((o as { isMesh?: boolean; isLine?: boolean; isPoints?: boolean; isSprite?: boolean }).isMesh || (o as { isSprite?: boolean }).isSprite || (o as { isPoints?: boolean }).isPoints || (o as { isLine?: boolean }).isLine) n++; });
          const m = top as { isMesh?: boolean; geometry?: { type?: string; attributes?: { position?: { count: number } } }; material?: { type?: string; name?: string } | Array<unknown>; count?: number };
          const k = top.name || (m.isMesh ? `Mesh:${m.geometry?.type}:${Array.isArray(m.material) ? 'multi' : m.material?.name || m.material?.type}${m.count !== undefined ? ':inst' : ''}` : `${top.type}(${top.children.length})`);
          if (n) out[k] = (out[k] ?? 0) + n;
        }
        return out;
      },
          perfReset: () => { perf.frames = 0; perf.cpuMs = 0; perf.updateMs = 0; perf.worstMs = 0; perf.start = performance.now(); },
      frames: 0,
    };
  }
}

function fail(err: unknown) {
  console.error(err);
  const msg = err instanceof UnsupportedError ? err.message : 'Something went wrong starting the game.';
  const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  document.body.innerHTML = `<div style="position:fixed;inset:0;display:grid;place-items:center;background:#3f6fd8;color:#fff;font:16px system-ui;padding:24px;text-align:center" role="alert"><div><h1>Chaos Clash can't start</h1><p>${msg}</p><p style="opacity:.8;font-size:13px">${detail.replace(/[<>&]/g, '')}</p><button onclick="location.reload()" style="font-size:18px;padding:12px 24px;border-radius:14px;border:3px solid #17203a;background:#ffcf33;color:#17203a;font-weight:800">Try again</button></div></div>`;
  if (TEST_HOOKS) window.__chaos = { ...(window.__chaos ?? { screen: () => null, match: () => null, fastForward: () => undefined, backend: () => '', quality: () => 'low' as Quality, artReady: () => false, frames: 0 }), error: detail };
}

main().catch(fail);
