import { LAPS } from '../config';
import { t, LANGS, type StringKey } from '../strings';
import { SHIPS, type ShipDef } from '../game/shipmodels';
import { TRACKS } from '../game/tracks';
import { Track, type TrackDef } from '../game/track';
import type { ItemId } from '../game/items';
import { fmtTime } from '../data/format';
import { currentLevel, titleFor, ENGINE_COLORS, colorPick, type XpAward } from '../game/progress';
import { bestFor, lapMedal, nextMedal, MEDAL_ICONS, MEDAL_NAMES, type LapMedal } from '../game/medals';
import type { ScoreEntry } from '../data/leaderboard';
import { Minimap } from './minimap';
import { SHIP_SPECIAL } from '../game/specials';

/** Skeppets namn för topplistan (tomt för gamla tider utan skepp). */
const shipLabel = (id?: string | null): string => {
  const d = id ? SHIPS.find((x) => x.id === id) : undefined;
  return d ? t(d.nameKey) : '';
};
const diffLabel = (d: string): string => (d === 'easy' ? t('diffEasy') : d === 'hard' ? t('diffHard') : d === 'normal' ? t('diffNormal') : '');
import { detectInAppBrowser, isAndroid, isIOS, isOtherAndroidBrowser, isOtherIosBrowser, isStandalone, isTouch, isTV, safariDots } from '../env';

export interface Actions {
  start(): void;
  daily(): void;
  dailyShare(): void;
  openLeaderboard(kind?: 'track' | 'daily'): void;
  openHelp(): void;
  sendFeedback(text: string, mood: string): Promise<string>;
  openSettings(): void;
  closeScreen(): void; // tillbaka till föregående (meny/paus)
  guideDone(): void;
  installApp(): void;
  addHome(): void;
  calibrateDone(): void;
  pause(): void;
  resume(): void;
  restart(): void;
  nextTrack(): void;
  recalibrate(): void;
  toMenu(): void;
  share(): void;
  openShips(): void;
  shipStep(dir: number): void;
  saveScore(name: string): void;
  setting(key: 'haptics' | 'ghost' | 'music' | 'sfx' | 'invert' | 'control' | 'sens' | 'quality' | 'weather' | 'lang' | 'ship' | 'diff' | 'track' | 'engineColor', value: string | number | boolean): void;
  copyLink(): void;
  dismissInApp(): void;
}

export interface SettingsState {
  music: boolean;
  sfx: boolean;
  invert: boolean;
  ghost: boolean;
  haptics: boolean;
  hapticsAvailable: boolean;
  control: 'tilt' | 'buttons';
  tiltAvailable: boolean;
  sens: number;
  quality: 'auto' | 'high' | 'low' | 'ultra';
  weather: 'auto' | 'off' | 'rain';
  lang: string;
  canChangeLang: boolean;
  ship: string;
  diff: string;
}

export interface DailyInfo {
  date: string;
  trackName: string;
  shipName: string;
  rule: string;
  weather: string;
  bestMs: number | null;
  medalIcon: string;
  rankText: string;
  streak: number;
}

export interface ChallengeResultData {
  totalMs: number;
  name: string; // sparade initialer (förifyllda)
  bestMs: number;
  newBest: boolean;
  streak: number;
  info: DailyInfo;
}

export interface ResultData {
  totalMs: number;
  laps: number[];
  bestMs: number;
  newPersonalBest: boolean;
  qualifies: boolean;
  /** Ens tid på topplistan när den nya inte slår den. */
  standing?: number;
  place: number;
  nextTrackName: string;
  /** Medalj för loppets bästa varv, och om den är bättre än den man hade på banan. */
  medal: LapMedal;
  newMedal: boolean;
  next: { medal: LapMedal; ms: number } | null;
  xp: XpAward;
}

function levelChip(): string {
  const l = currentLevel();
  return `<div class="lvl"><b>${t('levelShort', { n: l.level })}</b><span>${t(titleFor(l.level))}</span><i class="xpbar"><i style="width:${Math.round((l.into / l.need) * 100)}%"></i></i></div>`;
}

const hexCss = (h: number | 'rainbow' | null, fallback: number): string =>
  h === 'rainbow' ? 'conic-gradient(#ff2bd6,#ffc21f,#b6ff2a,#19e6ff,#9a5cff,#ff2bd6)' : `#${(h ?? fallback).toString(16).padStart(6, '0')}`;

function xpStrip(x: XpAward): string {
  const a = x.after;
  const up = a.level > x.before.level;
  const from = up ? 0 : Math.round((x.before.into / x.before.need) * 100);
  const to = Math.round((a.into / a.need) * 100);
  const parts = x.parts.map((p) => `${t(p.key)} +${p.xp}`).join(' · ');
  const unl = x.unlocked
    .map((u) => (u.kind === 'color' ? t('unlockColor', { name: t(u.c.key) }) : t('unlockTitle', { name: t(u.key) })))
    .map((txt) => `<li>${txt}</li>`)
    .join('');
  return `<div class="xp-strip">
      <div class="xp-top"><b>${up ? `<em class="chip">${t('levelUp', { n: a.level })}</em>` : t('levelShort', { n: a.level })}</b><span>${parts}</span><b class="xp-gain">+${x.gain} XP</b></div>
      <i class="xpbar big"><i style="--from:${from}%;--to:${to}%"></i></i>
      ${unl ? `<ul class="unl">${unl}</ul>` : ''}
    </div>`;
}

function medalBadge(m: LapMedal): string {
  return m === 'none' ? '' : `<i class="tp-medal" title="${t(MEDAL_NAMES[m])}">${MEDAL_ICONS[m]}</i>`;
}

function nextLine(n: { medal: LapMedal; ms: number } | null, hasTime: boolean): string {
  if (!n) return hasTime ? ` · <span class="nm">${t('allMedals')}</span>` : '';
  return ` · <span class="nm">${t('nextMedal', { medal: MEDAL_ICONS[n.medal], time: fmtTime(n.ms) })}</span>`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

/** Eget ordmärke: kantiga, avfasade bokstäver ritade som linjer (ingen font). */
const GLYPHS: Record<string, string> = {
  F: 'M5 60V5H38M5 31H28',
  L: 'M5 5V60H38',
  U: 'M5 5V48L17 60H26L38 48V5',
  X: 'M5 5L38 60M38 5L5 60',
  Z: 'M5 5H38L5 60H38',
  E: 'M38 5H5V60H38M5 32H30',
  R: 'M5 60V5H29L38 14V25L29 34H5M21 34L38 60',
  O: 'M16 5H27L38 16V49L27 60H16L5 49V16Z',
};
function wordmark(): string {
  const place = (word: string, x0: number, grad: string) =>
    [...word]
      .map((ch, i) => `<path d="${GLYPHS[ch]}" transform="translate(${x0 + i * 52} 10)" stroke="url(#${grad})"/>`)
      .join('');
  return `<svg class="wordmark" viewBox="0 0 490 84" role="img" aria-label="${t('appName')}">
    <defs>
      <linearGradient id="wm1" x1="0" x2="1"><stop offset="0" stop-color="#e8fbff"/><stop offset="1" stop-color="#19e6ff"/></linearGradient>
      <linearGradient id="wm2" x1="0" x2="1"><stop offset="0" stop-color="#ff7ae6"/><stop offset="1" stop-color="#ff2bd6"/></linearGradient>
    </defs>
    <g fill="none" stroke-width="10" stroke-linejoin="miter" stroke-linecap="butt" transform="skewX(-12) translate(14 0)">
      ${place('FLUX', 0, 'wm1')}${place('ZERO', 240, 'wm2')}
    </g>
  </svg>`;
}

const outlineCache = new Map<string, string>();
/** Liten kartbild av banan (sedd ovanifrån) som SVG. */
function trackOutline(def: TrackDef): string {
  let svg = outlineCache.get(def.id);
  if (svg) return svg;
  const tr = new Track(def);
  const N = 72;
  const pts: Array<[number, number]> = [];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < N; i++) {
    const k = Math.floor((i / N) * tr.n) * 3;
    const x = tr.pos[k], z = tr.pos[k + 2];
    pts.push([x, z]);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  const W = 64, H = 40, m = 4;
  const sc = Math.min((W - 2 * m) / (x1 - x0), (H - 2 * m) / (z1 - z0));
  const ox = (W - (x1 - x0) * sc) / 2, oy = (H - (z1 - z0) * sc) / 2;
  const P = pts.map(([x, z]) => [ox + (x - x0) * sc, oy + (z - z0) * sc]);
  const d = P.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('') + 'Z';
  svg = `<svg class="tmap" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}" class="g"/><path d="${d}" class="l"/><circle cx="${P[0][0].toFixed(1)}" cy="${P[0][1].toFixed(1)}" r="2.2"/></svg>`;
  outlineCache.set(def.id, svg);
  return svg;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Mobilwebbläsare där spelet går att lägga på hemskärmen (inte redan öppnat som app, inte inuti Facebook m.fl.). */
export const canAddToHome = isTouch && !isTV && !isStandalone && (isIOS || isAndroid) && !detectInAppBrowser();

export class UI {
  readonly boostBtn: HTMLButtonElement;
  readonly brakeBtn: HTMLButtonElement;
  readonly itemBtn: HTMLButtonElement;
  get specialBtn(): HTMLElement {
    return this.fields.special;
  }
  readonly leftBtn: HTMLButtonElement;
  readonly rightBtn: HTMLButtonElement;
  private hud = el('div', 'hud hidden');
  private screen = el('div', 'screen-host');
  private bannerEl = el('div', 'banner');
  private toastEl = el('div', 'toast');
  private inapp = el('div', 'inapp hidden');
  private rotate = el('div', 'rotate');
  private fields!: Record<string, HTMLElement>;
  private cache: Record<string, string> = {};
  private bannerTimer = 0;
  private toastTimer = 0;
  private currentScreen = '';

  constructor(root: HTMLElement, private a: Actions) {
    root.append(this.hud, this.bannerEl, this.screen, this.inapp, this.toastEl, this.rotate);
    this.hud.innerHTML = `
      <div class="hud-tl panel">
        <div class="kv"><span>${t('lap')}</span><b data-f="lap">1/${LAPS}</b></div>
        <div class="kv"><span>${t('time')}</span><b data-f="total">0:00.00</b></div>
        <div class="kv"><span>${t('position')}</span><b data-f="place">1/8</b></div>
      </div>
      <div class="hud-tc panel">
        <b class="big" data-f="lapTime">0:00.00</b>
        <span class="sub">${t('best')} <i data-f="best">${t('noTime')}</i></span>
        <span class="sub ghost-delta" data-f="ghost"></span>
      </div>
      <button class="icon-btn hud-pause" data-f="pause" aria-label="${t('pause')}"><svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></button>
      <div class="hud-speed">
        <div class="spd"><b data-f="spd">0</b><span>${t('kmh')}</span></div>
        <div class="bar"><i data-f="bar"></i></div>
      </div>
      <div class="steer" data-f="steer">
        <button class="pad-btn" data-f="left" aria-label="${t('steerLeft')}"><svg viewBox="0 0 24 24"><path d="M15 4 7 12l8 8"/></svg></button>
        <button class="pad-btn" data-f="right" aria-label="${t('steerRight')}"><svg viewBox="0 0 24 24"><path d="m9 4 8 8-8 8"/></svg></button>
      </div>
      <div class="missile-warn" data-f="mwarn"><div class="mw-tag"><svg viewBox="0 0 24 24"><path d="M12 2 23 21H1zM11 9v6h2V9zm0 8v2h2v-2z" fill-rule="evenodd"/></svg><span>${t('missileWarn')}</span></div></div>
      <button class="brake-btn" data-f="brake"><span>${t('brake')}</span></button>
      <button class="item-btn" data-f="item" disabled><i data-f="itemIco"></i><span data-f="itemName">${t('item')}</span></button>
      <button class="special-btn" data-f="special" style="--p:0"><span data-f="spName">${t('special')}</span></button>
      <button class="boost-btn" data-f="boost" style="--p:100"><span>${t('boost')}</span></button>`;
    this.hud.append(this.minimap.canvas);
    this.fields = {};
    this.hud.querySelectorAll<HTMLElement>('[data-f]').forEach((e) => (this.fields[e.dataset.f!] = e));
    this.boostBtn = this.fields.boost as HTMLButtonElement;
    this.brakeBtn = this.fields.brake as HTMLButtonElement;
    this.itemBtn = this.fields.item as HTMLButtonElement;
    this.leftBtn = this.fields.left as HTMLButtonElement;
    this.rightBtn = this.fields.right as HTMLButtonElement;
    this.fields.pause.addEventListener('click', () => a.pause());
    this.bannerEl.setAttribute('role', 'status');
    this.bannerEl.setAttribute('aria-live', 'polite');
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && ['leaderboard', 'help', 'settings', 'ships'].includes(this.currentScreen)) a.closeScreen();
      if (this.currentScreen === 'ships' && e.code === 'ArrowRight') a.shipStep(1);
      if (this.currentScreen === 'ships' && e.code === 'ArrowLeft') a.shipStep(-1);
    });
    if (detectInAppBrowser() && isTouch) {
      // Facebook m.fl. låser sin webbläsare i stående läge: förklara hur man öppnar spelet i en vanlig webbläsare
      const browser = isAndroid ? 'Chrome' : 'Safari';
      this.rotate.classList.add('inapp');
      this.rotate.innerHTML = `<b>${t('rotInAppTitle', { browser })}</b><span>${t('rotInAppBody')}</span>
        <p class="you">${t(isAndroid ? 'rotInAppAndroid' : 'rotInAppIos')}</p>
        <span class="muted">${t('rotInAppCopy', { browser })}</span>
        <button class="btn primary" data-act="copy">${t('copyLink')}</button>`;
      this.rotate.querySelector('[data-act=copy]')!.addEventListener('click', () => this.a.copyLink());
    } else this.rotate.innerHTML = `<div class="rot-ico"></div><b>${t('rotateTitle')}</b><span>${t('rotateBody')}</span>
        <p class="rot-lock"><b>${t('rotLockTitle')}</b>${t(isAndroid ? 'rotLockAndroid' : 'rotLockIos')}</p>`;
  }

  /** Hjälp mot rotationslåset i rutan ”Vrid telefonen”. */
  showRotateLock(on: boolean): void {
    this.rotate.classList.toggle('locked', on);
  }

  // ---------- HUD ----------
  showHud(v: boolean): void {
    this.hud.classList.toggle('hidden', !v);
  }
  showSteerButtons(v: boolean): void {
    this.fields.steer.style.display = v ? '' : 'none';
  }
  private set(k: string, v: string): void {
    if (this.cache[k] !== v) {
      this.cache[k] = v;
      this.fields[k].textContent = v;
    }
  }
  readonly minimap = new Minimap();
  /** Specialknappen: namn, laddning 0–1, aktiv/nackdel. */
  setSpecial(name: string, charge: number, active: boolean, after: boolean): void {
    const el = this.fields.special;
    if (this.cache.spName !== name) {
      this.cache.spName = name;
      this.fields.spName.textContent = name;
      el.classList.toggle('long', name.length > 9);
    }
    const p = String(Math.round(charge * 100));
    if (this.cache.spP !== p) {
      this.cache.spP = p;
      el.style.setProperty('--p', p);
    }
    const st = active ? 'on' : after ? 'after' : charge >= 1 ? 'ready' : '';
    if (this.cache.spSt !== st) {
      this.cache.spSt = st;
      el.classList.toggle('ready', st === 'ready');
      el.classList.toggle('on', st === 'on');
      el.classList.toggle('after', st === 'after');
    }
  }

  /** Missilvarning: `eta` sekunder kvar (null = ingen), `side` -1..1 var den kommer ifrån. */
  setMissileWarn(eta: number | null, side = 0, seek = false): void {
    const el = this.fields.mwarn;
    if (eta === null) {
      if (this.cache.mw !== '0') { this.cache.mw = '0'; el.classList.remove('on'); }
      return;
    }
    const mk = seek ? '2' : '1';
    if (this.cache.mw !== mk) {
      this.cache.mw = mk;
      el.classList.add('on');
      el.classList.toggle('seek', seek);
      el.querySelector('span')!.textContent = t(seek ? 'seekerWarn' : 'missileWarn');
    }
    el.style.setProperty('--x', `${Math.max(-1, Math.min(1, side)) * 18}vw`);
    el.style.setProperty('--k', String(Math.max(0, Math.min(1, 1 - eta / 3))));
  }

  updateHud(d: { lap: number; laps?: number; total: number; lapMs: number; bestMs: number; kmh: number; speed01: number; energy: number; boosting: boolean; place: number; item: ItemId | null; ghostDelta?: number | null }): void {
    const itemKey = d.item ?? '';
    if (this.cache.item !== itemKey) {
      this.cache.item = itemKey;
      this.itemBtn.disabled = !d.item;
      this.itemBtn.dataset.item = itemKey;
      this.fields.itemName.textContent = d.item ? t(('item_' + d.item) as 'item_missile') : t('item');
    }
    this.set('place', `${d.place}/8`);
    this.set('lap', t('lapOf', { n: d.lap, total: d.laps ?? LAPS }));
    this.set('total', fmtTime(d.total));
    this.set('lapTime', fmtTime(d.lapMs));
    this.set('best', isFinite(d.bestMs) ? fmtTime(d.bestMs) : t('noTime'));
    const gd = d.ghostDelta;
    if (gd === null || gd === undefined) {
      this.set('ghost', '');
    } else {
      const sec = gd / 1000;
      this.set('ghost', `${t('ghostShort')} ${sec <= 0 ? '−' : '+'}${Math.abs(sec).toFixed(2)}`);
      this.fields.ghost.classList.toggle('ahead', gd <= 0);
      this.fields.ghost.classList.toggle('behind', gd > 0);
    }
    this.set('spd', String(Math.round(d.kmh)));
    const w = `${Math.round(Math.min(1, d.speed01) * 100)}%`;
    if (this.cache.bar !== w) {
      this.cache.bar = w;
      this.fields.bar.style.width = w;
      this.fields.bar.classList.toggle('hot', d.speed01 > 0.7);
    }
    const p = String(Math.round(d.energy * 100));
    if (this.cache.p !== p) {
      this.cache.p = p;
      this.fields.boost.style.setProperty('--p', p);
    }
    const b = d.boosting ? '1' : '0';
    if (this.cache.b !== b) {
      this.cache.b = b;
      this.fields.boost.classList.toggle('active', d.boosting);
    }
  }

  // ---------- Överlägg ----------
  banner(text: string, kind = ''): void {
    clearTimeout(this.bannerTimer);
    this.bannerEl.className = 'banner';
    void this.bannerEl.offsetWidth; // starta om animation
    this.bannerEl.className = `banner show ${kind}`;
    this.bannerEl.textContent = text;
    this.bannerTimer = window.setTimeout(() => (this.bannerEl.className = 'banner'), 1700);
  }
  /** Målgångssekvens: rutiga band, stort "MÅL!" och placering innan resultatet visas. */
  finishSplash(place: number, ms = 2400): void {
    const d = el('div', 'finish-splash');
    d.innerHTML = `<i class="chk top"></i><i class="chk bot"></i><b>${t('finishBig')}</b><span>${t('finishPlace', { n: place })}</span>`;
    this.hud.parentElement?.append(d);
    window.setTimeout(() => d.remove(), ms);
  }
  countdown(text: string): void {
    clearTimeout(this.bannerTimer);
    this.bannerEl.className = 'banner';
    void this.bannerEl.offsetWidth;
    this.bannerEl.className = 'banner show count';
    this.bannerEl.textContent = text;
    this.bannerTimer = window.setTimeout(() => (this.bannerEl.className = 'banner'), 950);
  }
  toast(text: string): void {
    clearTimeout(this.toastTimer);
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 2600);
  }

  showInApp(app: string): void {
    const hint = isIOS ? t('inappIos') : isAndroid ? t('inappAndroid') : t('inappGeneric');
    this.inapp.classList.remove('hidden');
    this.inapp.innerHTML = `<div><b>${t('inappTitle')}</b><span>${hint}</span><small hidden>${esc(app)}</small></div>
      <button class="btn small" data-act="copy">${t('copyLink')}</button>
      <button class="btn small ghost" data-act="x">${t('continueAnyway')}</button>`;
    this.inapp.querySelector('[data-act=copy]')!.addEventListener('click', () => this.a.copyLink());
    this.inapp.querySelector('[data-act=x]')!.addEventListener('click', () => {
      this.inapp.classList.add('hidden');
      this.a.dismissInApp();
    });
  }

  get current(): string {
    return this.currentScreen;
  }

  hideScreen(): void {
    this.currentScreen = '';
    this.screen.innerHTML = '';
  }

  private open(name: string, cls: string, html: string): HTMLElement {
    this.currentScreen = name;
    const s = el('div', `screen ${cls}`, html);
    if (cls.includes('modal') || cls.includes('calibrate')) {
      s.setAttribute('role', 'dialog');
      s.setAttribute('aria-modal', 'true');
      s.setAttribute('aria-label', name);
    }
    this.screen.replaceChildren(s);
    // flytta fokus in i dialogen (tangentbord/skärmläsare); inte på touch-meny för att undvika fokusring
    s.querySelector<HTMLElement>('.btn.primary, .cal-btn, button')?.focus({ preventScroll: true });
    return s;
  }

  // ---------- Skärmar ----------
  showMenu(bestMs: number, trackId = 'neon', daily?: DailyInfo): void {
    const s = this.open(
      'menu',
      'menu',
      `<div class="menu-main">
         <h1 class="logo">${wordmark()}</h1>
         <p class="tag">${t('tagline')}</p>
         ${levelChip()}
         <div class="track-pick" role="group" aria-label="${t('track')}">
           ${TRACKS.map((k) => `<button class="tp ${k.id === trackId ? 'on' : ''}" data-track="${k.id}" aria-pressed="${k.id === trackId}">${trackOutline(k)}<em><b>${t(k.nameKey)}</b><span>${t(k.subKey)}</span></em>${medalBadge(lapMedal(k.id, bestFor(k.id)))}</button>`).join('')}
         </div>
         ${daily ? dailyCard(daily) : ''}
         <button class="btn primary big" data-act="start">${t('start')}</button>
         <div class="row">
           ${canAddToHome ? `<button class="btn inst-btn" data-act="addhome">${t('instBtn')}</button>` : ''}
           <button class="btn" data-act="ships">${t('ship')}</button>
           <button class="btn" data-act="lb">${t('leaderboard')}</button>
           <button class="btn" data-act="share">${t('share')}</button>
           <button class="btn" data-act="help">${t('help')}</button>
           <button class="btn" data-act="feedback">${t('feedback')}</button>
           <button class="btn settings-btn" data-act="settings"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6a.5.5 0 0 0 .1-.6l-2-3.5a.5.5 0 0 0-.6-.2l-2.5 1a7.4 7.4 0 0 0-1.7-1l-.4-2.6a.5.5 0 0 0-.5-.4h-4a.5.5 0 0 0-.5.4l-.4 2.6c-.6.2-1.2.6-1.7 1l-2.5-1a.5.5 0 0 0-.6.2l-2 3.5a.5.5 0 0 0 .1.6L4.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6a.5.5 0 0 0-.1.6l2 3.5c.1.2.4.3.6.2l2.5-1c.5.4 1.1.8 1.7 1l.4 2.6c0 .2.2.4.5.4h4c.3 0 .5-.2.5-.4l.4-2.6c.6-.2 1.2-.6 1.7-1l2.5 1c.2.1.5 0 .6-.2l2-3.5a.5.5 0 0 0-.1-.6L19.4 13ZM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"/></svg><span>${t('settings')}</span></button>
         </div>
         <div class="best">${t('bestLapLabel')}: <b>${isFinite(bestMs) ? fmtTime(bestMs) : t('noTime')}</b> ${MEDAL_ICONS[lapMedal(trackId, bestMs)]}${nextLine(nextMedal(trackId, bestMs), isFinite(bestMs))}</div>
       </div>`,
    );
    this.wire(s);
    s.querySelectorAll<HTMLButtonElement>('.tp').forEach((b) => b.addEventListener('click', () => this.a.setting('track', b.dataset.track!)));
    s.querySelector('[data-act=addhome]')?.addEventListener('click', () => this.a.addHome());
    this.fitMenu(s);
  }

  /** Krymper menyn så den ryms i höjd (TV, små telefoner i liggande läge). */
  private fitMenu(s: HTMLElement): void {
    const main = s.querySelector<HTMLElement>('.menu-main');
    if (!main) return;
    const fit = () => {
      if (!main.isConnected) return;
      main.style.zoom = '';
      const cs = getComputedStyle(s);
      const avail = s.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const need = main.scrollHeight;
      if (need > avail && avail > 0) main.style.zoom = String(Math.max(0.45, (avail / need) * 0.97));
    };
    fit();
    requestAnimationFrame(fit);
    // layouten kan ändras efter första målningen (typsnitt laddas, fullskärm, adressfält) – mät om då
    const timers = [60, 250, 700, 1500].map((ms) => window.setTimeout(fit, ms));
    void document.fonts?.ready.then(fit);
    const ro = new ResizeObserver(fit);
    ro.observe(s);
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', fit);
    new MutationObserver(() => {
      if (main.isConnected) return;
      timers.forEach(clearTimeout);
      ro.disconnect();
      window.removeEventListener('resize', fit);
      window.removeEventListener('orientationchange', fit);
    }).observe(this.screen, { childList: true });
  }

  showChallengeResult(d: ChallengeResultData): void {
    const s = this.open(
      'results',
      'modal',
      `<div class="card wide results daily-res">
         <header><h2>${t('dailyTitle')}</h2>${d.newBest ? `<span class="chip">${t('dailyNew')}</span>` : ''}</header>
         <div class="res-cols">
           <div>
             <div class="medal-big" data-f="medal">🏁<span data-f="medalName">${t('dailyLoading')}</span></div>
             <div class="kv big"><span>${t('totalTime')}</span><b>${fmtTime(d.totalMs)}</b></div>
             <div class="kv big accent"><span>${t('dailyBest')}</span><b>${fmtTime(d.bestMs)}</b></div>
             <div class="kv big"><span>${t('dailyRank')}</span><b data-f="rank">–</b></div>
           </div>
           <div class="name-box">
             <p class="muted">${esc(d.info.trackName)} · ${esc(d.info.shipName)}</p>
             <p class="muted">${esc(d.info.rule)} · ${esc(d.info.weather)}</p>
             <label>${d.name ? t('dailyNameSent') : t('enterInitials')}</label>
             <form data-act="form"><input name="n" maxlength="3" value="${esc(d.name)}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${t('initialsPlaceholder')}" inputmode="text" />
             <button class="btn primary" type="submit">${t('save')}</button></form>
             <p class="saved hidden" data-f="saved">${t('saved')}</p>
             <ol class="daily-top" data-f="top"></ol>
             <p class="chip alt">${d.streak === 1 ? t('dailyStreak1') : t('dailyStreak', { n: d.streak })}</p>
           </div>
         </div>
         <footer>
           <button class="btn" data-act="dailyShare">${t('share')}</button>
           <button class="btn" data-act="menu">${t('toMenu')}</button>
           <button class="btn primary" data-act="restart">${t('dailyRetry')}</button>
         </footer>
       </div>`,
    );
    this.wire(s);
    this.wireNameForm(s);
    const btns = [...s.querySelectorAll<HTMLButtonElement>('footer .btn')];
    btns.forEach((b) => (b.disabled = true));
    window.setTimeout(() => btns.forEach((b) => (b.disabled = false)), 1500);
  }

  /** Fyller i placering, medalj och dagens bästa i resultatrutan (null = ingen anslutning). */
  setChallengeStanding(st: { rankText: string; medalIcon: string; medalName: string } | null, top: ScoreEntry[], myTs?: number): void {
    const root = document.querySelector('.daily-res');
    if (!root) return;
    const set = (f: string, html: string) => {
      const e = root.querySelector(`[data-f=${f}]`);
      if (e) e.innerHTML = html;
    };
    if (st) {
      set('medal', `${st.medalIcon}<span data-f="medalName">${esc(st.medalName)}</span>`);
      set('rank', esc(st.rankText));
    } else set('medalName', t('dailyOffline'));
    set(
      'top',
      top
        .slice(0, 5)
        .map((e, i) => `<li class="${e.ts === myTs ? 'me' : ''}"><i>${i + 1}</i><b>${esc(e.name)}</b><span>${fmtTime(e.ms)}</span></li>`)
        .join(''),
    );
  }

  showLeaderboard(entries: ScoreEntry[], highlightTs?: number, trackName?: string, source?: 'global' | 'local', kind: 'track' | 'daily' = 'track'): void {
    const row = (e: ScoreEntry | undefined, i: number) =>
      `<li class="${e && e.ts === highlightTs ? 'me' : ''}"><i>${i + 1}</i><b>${e ? esc(e.name) : '–––'}</b><small class="lb-ship">${e ? esc(shipLabel(e.ship)) : ''}${e && e.diff ? `<abbr class="lb-diff lb-diff-${esc(e.diff)}">${esc(diffLabel(e.diff))}</abbr>` : ''}</small><span>${e ? fmtTime(e.ms) : t('noTime')}</span>${e && e.ts === highlightTs ? `<em>${t('lbYou')}</em>` : ''}</li>`;
    const list = Array.from({ length: 10 }, (_, i) => row(entries[i], i));
    const s = this.open(
      'leaderboard',
      'modal',
      `<div class="card wide">
         <header><h2>${t('lbTitle')}</h2><span class="lb-tabs"><button class="chip ${kind === 'track' ? 'on' : ''}" data-act="lbTrack">${t('lbTabTrack')}</button><button class="chip ${kind === 'daily' ? 'on' : ''}" data-act="lbDaily">${t('lbTabDaily')}</button></span><span>${trackName ? `<b class="lb-track">${esc(trackName)}</b> · ` : ''}${kind === 'daily' ? '' : t('lbSubtitle')}${source ? `${kind === 'daily' ? '' : ' · '}<em class="lb-src ${source}">${t(source === 'global' ? 'lbGlobal' : 'lbLocal')}</em>` : ''}</span></header>
         <div class="lb-cols"><ol>${list.slice(0, 5).join('')}</ol><ol start="6">${list.slice(5).join('')}</ol></div>
         ${entries.length ? '' : `<p class="muted center">${t('lbEmpty')}</p>`}
         <footer><button class="btn primary" data-act="close">${t('close')}</button></footer>
       </div>`,
    );
    this.wire(s);
  }

  showGuide(opts: { first: boolean; canInstall: boolean }): void {
    let step = 0;
    const total = 3;
    const render = () => {
      const body = [
        `<h2>${t('step1Title')}</h2>
         ${detectInAppBrowser() ? `<p class="you">${t('step1InApp')}</p>` : ''}
         <p class="${isIOS ? 'you' : ''}">${t(isOtherIosBrowser ? 'step1IosOther' : 'step1Ios')}</p>
         <p class="${isAndroid ? 'you' : ''}">${t(isOtherAndroidBrowser ? 'step1AndroidOther' : 'step1Android')}</p>
         <p class="muted">${t('step1Note')}</p>
         ${opts.canInstall ? `<button class="btn" data-act="install">${t('installApp')}</button>` : ''}`,
        `<h2>${t('step2Title')}</h2><p>${t('step2Body')}</p><div class="rot-ico inline"></div>`,
        `<h2>${t('step3Title')}</h2><p>${t('step3Body')}</p>`,
      ][step];
      const last = step === total - 1;
      const s = this.open(
        'guide',
        'modal',
        `<div class="card">
           <header><span class="step-no">${step + 1}</span><span class="muted">${t('stepOf', { n: step + 1, total })}</span></header>
           <div class="guide-body">${body}</div>
           <div class="dots">${Array.from({ length: total }, (_, i) => `<i class="${i === step ? 'on' : ''}"></i>`).join('')}</div>
           <footer>
             ${opts.first && !last ? `<button class="btn ghost" data-act="skip">${t('skip')}</button>` : '<span></span>'}
             <button class="btn primary" data-act="next">${last ? t('doneGuide') : t('next')}</button>
           </footer>
         </div>`,
      );
      s.querySelector('[data-act=next]')!.addEventListener('click', () => {
        if (last) this.a.guideDone();
        else {
          step++;
          render();
        }
      });
      s.querySelector('[data-act=skip]')?.addEventListener('click', () => this.a.guideDone());
      s.querySelector('[data-act=install]')?.addEventListener('click', () => this.a.installApp());
    };
    render();
  }

  /** Så lägger man spelet på hemskärmen, steg för steg med bilder. Fungerar stående och liggande. */
  private inst: HTMLElement | null = null;
  private instDone: () => void = () => undefined;
  get installOpen(): boolean {
    return !!this.inst;
  }
  showInstall(oneTap: boolean, done: () => void): void {
    this.inst?.remove();
    this.instDone = done;
    const ico = {
      dots: '<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>',
      menu: '<circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/>',
      share: '<path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2"/>',
      add: '<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="M12 8v8M8 12h8"/>',
    };
    const pic = (k: keyof typeof ico) => `<svg class="${k === 'dots' || k === 'menu' ? 'fill' : ''}" viewBox="0 0 24 24" aria-hidden="true">${ico[k]}</svg>`;
    const appIcon = `<img src="${import.meta.env.BASE_URL}icons/icon-192.png" alt="" width="44" height="44" />`;
    const steps: [string, string][] = isAndroid
      ? [[pic('menu'), t('instMenu')], [pic('add'), t('instAddAndroid')]]
      : [...(safariDots ? [[pic('dots'), t('instDots')] as [string, string]] : []), [pic('share'), t(isOtherIosBrowser ? 'instShareOther' : 'instShare')], [pic('add'), t('instAdd')]];
    steps.push([appIcon, t('instOpen')]);
    const el = document.createElement('div');
    el.className = 'inst';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', t('instTitle'));
    el.innerHTML = `<div class="inst-in">
        <div class="inst-top"><h2>${t('instTitle')}</h2><p>${t('instBody')}</p></div>
        ${oneTap ? '' : `<ol>${steps.map(([p, x]) => `<li><span class="inst-ico">${p}</span><span>${x}</span></li>`).join('')}</ol>`}
        ${!oneTap && (isOtherIosBrowser || isOtherAndroidBrowser) ? `<div class="inst-other"><p>${t('instOther', { browser: isAndroid ? 'Chrome' : 'Safari' })}</p><button class="btn small" data-act="copy">${t('copyLink')}</button></div>` : ''}
        <div class="inst-foot">${oneTap ? `<button class="btn primary big" data-act="go">${t('instGo')}</button>` : ''}<button class="btn" data-act="skip">${t('instSkip')}</button></div>
      </div>`;
    el.querySelector('[data-act=skip]')!.addEventListener('click', () => this.closeInstall());
    el.querySelector('[data-act=copy]')?.addEventListener('click', () => this.a.copyLink());
    el.querySelector('[data-act=go]')?.addEventListener('click', () => this.a.installApp());
    this.screen.parentElement!.appendChild(el);
    this.inst = el;
  }
  /** Chrome på Android kan bli redo för installation med ett tryck medan guiden är öppen. */
  refreshInstall(oneTap: boolean): void {
    if (this.inst) this.showInstall(oneTap, this.instDone);
  }
  closeInstall(): void {
    if (!this.inst) return;
    this.inst.remove();
    this.inst = null;
    this.instDone();
  }

  /** Nya spelare på mobil: hur man styr, sedan menyn. */
  showHowTo(): void {
    const s = this.open(
      'guide',
      'modal',
      `<div class="card">
         <h2>${t('howTitle')}</h2>
         <ul class="howto"><li>${t('howTilt')}</li><li>${t('howBoost')}</li><li>${t('howBrake')}</li></ul>
         <footer><span></span><button class="btn primary" data-act="next">${t('howNext')}</button></footer>
       </div>`,
    );
    s.querySelector('[data-act=next]')!.addEventListener('click', () => this.a.guideDone());
  }

  showHelp(canInstall: boolean): void {
    const s = this.open(
      'help',
      'modal',
      `<div class="card wide">
         <header><h2>${t('help')}</h2></header>
         <div class="help-cols">
           <div><h3>${t('helpControlsTitle')}</h3>
             <ul><li>${t('helpTilt')}</li><li>${t('helpButtons')}</li><li>${t('helpKeyboard')}</li></ul></div>
           <div><h3>${t('guideTitle')}</h3>
             <ul><li><b>1.</b> ${t('step1Title')}<br><small>${t('step1Ios')}<br>${t('step1Android')}</small></li>
             <li><b>2.</b> ${t('step2Title')}</li><li><b>3.</b> ${t('step3Title')}</li></ul></div>
         </div>
         <footer>
           <button class="btn" data-act="guide">${t('showGuide')}</button>
           ${canInstall ? `<button class="btn" data-act="install">${t('installApp')}</button>` : ''}
           <button class="btn primary" data-act="close">${t('close')}</button>
         </footer>
       </div>`,
    );
    this.wire(s);
    s.querySelector('[data-act=guide]')!.addEventListener('click', () => this.showGuide({ first: false, canInstall }));
  }

  /** Feedback: ett snabbt omdöme och en rad text, skickas anonymt. */
  showFeedback(): void {
    const s = this.open(
      'feedback',
      'modal',
      `<div class="card feedback">
         <header><h2>${t('feedbackTitle')}</h2><button class="btn icon x" data-act="close" aria-label="${t('close')}">✕</button></header>
         <p class="fb-lead">${t('feedbackLead')}</p>
         <div class="seg fb-mood">${[['good', t('fbGood')], ['ok', t('fbOk')], ['bad', t('fbBad')]].map(([v, l]) => `<button data-mood="${v}">${l}</button>`).join('')}</div>
         <textarea maxlength="500" rows="4" placeholder="${t('feedbackPlaceholder')}"></textarea>
         <small class="fb-note">${t('feedbackNote')}</small>
         <footer><button class="btn ghost" data-act="close">${t('close')}</button><button class="btn primary" data-f="send" disabled>${t('feedbackSend')}</button></footer>
       </div>`,
    );
    this.wire(s);
    let mood = '';
    const ta = s.querySelector('textarea')!;
    const send = s.querySelector<HTMLButtonElement>('[data-f=send]')!;
    const upd = () => (send.disabled = !(ta.value.trim().length > 0 || mood));
    s.querySelectorAll<HTMLButtonElement>('[data-mood]').forEach((b) =>
      b.addEventListener('click', () => {
        mood = mood === b.dataset.mood ? '' : b.dataset.mood!;
        s.querySelectorAll('[data-mood]').forEach((x) => x.classList.toggle('on', (x as HTMLElement).dataset.mood === mood));
        upd();
      }),
    );
    ta.addEventListener('input', upd);
    // tangenterna i textrutan ska inte styra spelet
    ta.addEventListener('keydown', (e) => e.stopPropagation());
    send.addEventListener('click', async () => {
      send.disabled = true;
      ta.blur();
      const res = await this.a.sendFeedback(ta.value.trim(), mood);
      if (res === 'ok') {
        this.toast(t('feedbackThanks'));
        this.a.closeScreen();
        return;
      }
      const msg: Record<string, Parameters<typeof t>[0]> = {
        link: 'fbNoLinks', contact: 'fbNoLinks', 'rate limit': 'fbTooMany', 'too fast': 'fbTooFast', duplicate: 'fbDuplicate', busy: 'fbTooFast',
      };
      this.toast(t(msg[res] ?? 'feedbackFailed'));
      send.disabled = false;
    });
  }

  showSettings(st: SettingsState): void {
    const seg = (key: string, opts: Array<[string, string]>, cur: string, disabled?: string, cls = '') =>
      `<div class="seg ${cls}">${opts
        .map(([v, label]) => `<button class="${v === cur ? 'on' : ''}" data-k="${key}" data-v="${v}" ${disabled === v ? 'disabled' : ''}>${label}</button>`)
        .join('')}</div>`;
    const onoff = (key: string, on: boolean) => seg(key, [['1', t('on')], ['0', t('off')]], on ? '1' : '0');
    const s = this.open(
      'settings',
      'modal',
      `<div class="card wide settings">
         <header><h2>${t('settingsTitle')}</h2><button class="btn icon x" data-act="close" aria-label="${t('close')}">✕</button></header>
         <div class="set-grid">
           <label>${t('music')}</label>${onoff('music', st.music)}
           <label>${t('sfx')}</label>${onoff('sfx', st.sfx)}
           <label>${t('control')}</label>${seg('control', [['tilt', t('controlTilt')], ['buttons', t('controlButtons')]], st.control, st.tiltAvailable ? undefined : 'tilt')}
           <label>${t('invertTilt')}</label>${onoff('invert', st.invert)}
           <label>${t('ghost')}</label>${onoff('ghost', st.ghost)}
           ${st.hapticsAvailable ? `<label>${t('haptics')}</label>${onoff('haptics', st.haptics)}` : ''}
           <label class="full">${t('sensitivity')}</label><div class="sens-wrap full"><input type="range" min="0.5" max="2.6" step="0.1" value="${st.sens}" data-k="sens" /><output class="sens-val">${st.sens.toFixed(1)}</output><button type="button" class="btn sens-reset">${t('sensDefault')} 1.1</button></div>
           ${st.canChangeLang ? `<label class="full">${t('language')}</label>${seg('lang', LANGS.map(([v, l]) => [v, l || t('langAuto')] as [string, string]), st.lang, undefined, 'full')}` : ''}
           <label>${t('difficulty')}</label>${seg('diff', [['easy', t('diffEasy')], ['normal', t('diffNormal')], ['hard', t('diffHard')]], st.diff)}
           <label class="full">${t('quality')}</label>${seg('quality', [['low', t('qualityLow')], ['auto', t('qualityAuto')], ['high', t('qualityHigh')], ['ultra', t('qualityUltra')]], st.quality, undefined, 'full')}
           <small class="set-hint">${t('qualityHint')}</small>
           <label class="full">${t('weather')}</label>${seg('weather', [['auto', t('weatherAuto')], ['off', t('weatherOff')], ['rain', t('weatherRain')]], st.weather, undefined, 'full')}
         </div>
         <footer><button class="btn primary" data-act="close">${t('close')}</button></footer>
       </div>`,
    );
    this.wire(s);
    s.querySelectorAll<HTMLButtonElement>('.seg button').forEach((b) =>
      b.addEventListener('click', () => {
        const key = b.dataset.k as 'haptics' | 'ghost' | 'music' | 'sfx' | 'invert' | 'control' | 'quality' | 'weather' | 'lang' | 'ship' | 'diff';
        const v = b.dataset.v!;
        b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
        this.a.setting(key, key === 'music' || key === 'sfx' || key === 'invert' || key === 'ghost' || key === 'haptics' ? v === '1' : v);
      }),
    );
    const rng = s.querySelector<HTMLInputElement>('input[type=range]')!;
    const val = s.querySelector<HTMLOutputElement>('.sens-val')!;
    rng.addEventListener('input', () => {
      val.textContent = parseFloat(rng.value).toFixed(1);
      this.a.setting('sens', parseFloat(rng.value));
    });
    s.querySelector<HTMLButtonElement>('.sens-reset')!.addEventListener('click', () => {
      rng.value = '1.1';
      val.textContent = '1.1';
      this.a.setting('sens', 1.1);
    });
  }

  showCalibrate(): void {
    const s = this.open(
      'calibrate',
      'calibrate',
      `<button class="cal-btn" data-act="cal"><span class="rot-ico inline"></span><b>${t('calibrateBtn')}</b></button>`,
    );
    s.querySelector('[data-act=cal]')!.addEventListener('click', () => this.a.calibrateDone());
  }

  showPause(canCalibrate: boolean): void {
    const s = this.open(
      'pause',
      'modal',
      `<div class="card narrow">
         <header><h2>${t('paused')}</h2></header>
         <div class="stack">
           <button class="btn primary" data-act="resume">${t('resume')}</button>
           ${canCalibrate ? `<button class="btn" data-act="recal">${t('calibrateAgain')}</button>` : ''}
           <button class="btn" data-act="settings">${t('settings')}</button>
           <button class="btn" data-act="restart">${t('restart')}</button>
           <button class="btn ghost" data-act="menu">${t('toMenu')}</button>
         </div>
       </div>`,
    );
    this.wire(s);
  }

  showShips(def: ShipDef, index: number): void {
    const stats: Array<[string, number]> = [
      [t('statSpeed'), def.stats.speed],
      [t('statAccel'), def.stats.accel],
      [t('statHandling'), def.stats.handling],
      [t('statShield'), def.stats.shield],
    ];
    const bars = stats
      .map(
        ([l, v], i) =>
          `<li><span>${l}</span><div class="bar" role="meter" aria-valuemin="1" aria-valuemax="10" aria-valuenow="${v}" aria-label="${l}"><i style="--v:${v / 10};--d:${i * 70}ms"></i></div><b>${v}</b></li>`,
      )
      .join('');
    const dots = SHIPS.map((_, i) => `<i class="${i === index ? 'on' : ''}"></i>`).join('');
    const s = this.open(
      'ships',
      'ships',
      `<div class="ss-panel">
         <span class="ss-kicker">${t('shipSelect')} · ${index + 1}/${SHIPS.length}</span>
         <h2 class="ss-name">${t(def.nameKey)}</h2>
         <p class="ss-role">${t(def.roleKey)}</p>
         <ul class="ss-stats">${bars}</ul>
         <p class="ss-special"><b>${t('special')}: ${t(('sp_' + SHIP_SPECIAL[def.id]) as StringKey)}</b> ${t(('spd_' + SHIP_SPECIAL[def.id]) as StringKey)}</p>
         <div class="ss-colors" role="group" aria-label="${t('engineColor')}"><span>${t('engineColor')}</span>${ENGINE_COLORS.map((c) => {
           const lock = c.level > currentLevel().level;
           const on = colorPick().id === c.id;
           return `<button class="sw ${on ? 'on' : ''} ${lock ? 'lock' : ''}" data-color="${c.id}" style="--c:${hexCss(c.hex, def.glow)}" title="${lock ? t('lockedAt', { n: c.level }) : t(c.key)}" aria-label="${t(c.key)}${lock ? ` (${t('lockedAt', { n: c.level })})` : ''}" ${lock ? 'aria-disabled="true"' : ''}>${lock ? c.level : ''}</button>`;
         }).join('')}</div>
         <ul class="ss-traits"><li class="pro">${t(('pro' + def.id[0].toUpperCase() + def.id.slice(1)) as StringKey)}</li><li class="con">${t(('con' + def.id[0].toUpperCase() + def.id.slice(1)) as StringKey)}</li></ul>
         <div class="ss-nav">
           <button class="btn icon" data-act="prev" aria-label="${t('prev')}"><svg viewBox="0 0 24 24"><path d="M15 5l-8 7 8 7-1.6 1.8L4 12l9.4-8.8z"/></svg></button>
           <div class="ss-dots" aria-hidden="true">${dots}</div>
           <button class="btn icon" data-act="next" aria-label="${t('next')}"><svg viewBox="0 0 24 24"><path d="M9 5l8 7-8 7 1.6 1.8L20 12 10.6 3.2z"/></svg></button>
         </div>
         <div class="row"><button class="btn" data-act="close">${t('back')}</button><button class="btn primary" data-act="close">${t('select')}</button></div>
       </div>`,
    );
    this.wire(s);
    s.querySelectorAll<HTMLButtonElement>('.sw').forEach((b) =>
      b.addEventListener('click', () => {
        if (b.classList.contains('lock')) return this.toast(b.title);
        s.querySelectorAll('.sw').forEach((o) => o.classList.toggle('on', o === b));
        this.a.setting('engineColor', b.dataset.color!);
      }),
    );
    let x0 = 0;
    s.addEventListener('touchstart', (e) => (x0 = e.touches[0].clientX), { passive: true });
    s.addEventListener(
      'touchend',
      (e) => {
        const dx = e.changedTouches[0].clientX - x0;
        if (Math.abs(dx) > 50) this.a.shipStep(dx < 0 ? 1 : -1);
      },
      { passive: true },
    );
  }

  showResults(d: ResultData): void {
    const laps = d.laps
      .map((ms, i) => `<li class="${ms === d.bestMs ? 'best' : ''}"><span>${t('lapTime', { n: i + 1 })}</span><b>${fmtTime(ms)}</b></li>`)
      .join('');
    const s = this.open(
      'results',
      'modal',
      `<div class="card wide results">
         <header><h2>${t('finished')}</h2>${d.newPersonalBest ? `<span class="chip">${t('newRecord')}</span>` : ''}</header>
         <div class="res-cols">
           <div>
             <div class="kv big accent"><span>${t('position')}</span><b>${d.place}/8</b></div>
             <div class="kv big"><span>${t('totalTime')}</span><b>${fmtTime(d.totalMs)}</b></div>
             <div class="kv big accent"><span>${t('bestLap')}</span><b>${fmtTime(d.bestMs)}</b></div>
             <div class="kv big medal-row"><span>${t('lapMedal')}</span><b>${d.medal === 'none' ? t('medalNone') : `${MEDAL_ICONS[d.medal]} ${t(MEDAL_NAMES[d.medal])}`}${d.newMedal ? ` <em class="chip">${t('newMedal')}</em>` : ''}</b></div>
             ${d.next ? `<p class="next-medal">${t('nextMedal', { medal: `${MEDAL_ICONS[d.next.medal]} ${t(MEDAL_NAMES[d.next.medal])}`, time: fmtTime(d.next.ms) })}</p>` : ''}
             <ul class="laps">${laps}</ul>
           </div>
           <div class="name-box">
             ${
               d.qualifies
                 ? `<p class="chip alt">${t('topTen')}</p><label>${t('enterInitials')}</label>
                    <form data-act="form"><input name="n" maxlength="3" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${t('initialsPlaceholder')}" inputmode="text" />
                    <button class="btn primary" type="submit">${t('save')}</button></form>`
                 : d.standing !== undefined
                   ? `<p class="stands">${t('bestStands', { time: fmtTime(d.standing) })}</p>`
                   : ''
             }
             <p class="saved hidden" data-f="saved">${t('saved')}</p>
           </div>
         </div>
         ${xpStrip(d.xp)}
         <footer>
           <button class="btn" data-act="share">${t('share')}</button>
           <button class="btn" data-act="menu">${t('toMenu')}</button>
           <button class="btn" data-act="restart">${t('playAgain')}</button>
           <button class="btn primary" data-act="nextTrack">${t('nextTrack')}: ${d.nextTrackName}</button>
         </footer>
       </div>`,
    );
    this.wire(s);
    // skydd mot misstryck (boostknappen ligger där "Spela igen" hamnar): knapparna är låsta en kort stund
    const foot = s.querySelector<HTMLElement>('footer');
    if (foot) {
      const btns = [...foot.querySelectorAll<HTMLButtonElement>('.btn')];
      btns.forEach((b) => {
        b.disabled = true;
        b.classList.add('cool');
      });
      window.setTimeout(() => {
        btns.forEach((b) => {
          b.disabled = false;
          b.classList.remove('cool');
        });
      }, 1800);
      // topplisteplats: första trycket på "Spela igen"/"Meny" varnar, det andra hoppar över
      let saved = !d.qualifies;
      let armed = false;
      foot.addEventListener(
        'click',
        (e) => {
          const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
          if (saved || (act !== 'restart' && act !== 'menu' && act !== 'nextTrack')) return;
          if (!armed) {
            e.stopPropagation();
            armed = true;
            this.toast(t('saveFirst'));
            window.setTimeout(() => (armed = false), 3500);
          }
        },
        true,
      );
      s.addEventListener('fz-saved', () => (saved = true));
    }
    this.wireNameForm(s);
  }

  /** Initialformuläret i resultatrutorna: sparar utan att sidan laddas om. */
  private wireNameForm(s: HTMLElement): void {
    const form = s.querySelector<HTMLFormElement>('form');
    if (!form) return;
    const input = form.querySelector('input')!;
    input.addEventListener('input', () => (input.value = input.value.toUpperCase().replace(/[^A-Z0-9ÅÄÖ]/g, '').slice(0, 3)));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      input.blur();
      const name = input.value.padEnd(3, 'A').slice(0, 3);
      this.a.saveScore(name);
      form.classList.add('hidden');
      s.querySelector('[data-f=saved]')?.classList.remove('hidden');
      s.dispatchEvent(new Event('fz-saved'));
    });
  }

  private wire(root: HTMLElement): void {
    const map: Record<string, () => void> = {
      start: () => this.a.start(),
      daily: () => this.a.daily(),
      dailyShare: () => this.a.dailyShare(),
      lb: () => this.a.openLeaderboard(),
      lbTrack: () => this.a.openLeaderboard('track'),
      lbDaily: () => this.a.openLeaderboard('daily'),
      help: () => this.a.openHelp(),
      feedback: () => this.showFeedback(),
      settings: () => this.a.openSettings(),
      close: () => this.a.closeScreen(),
      resume: () => this.a.resume(),
      restart: () => this.a.restart(),
      nextTrack: () => this.a.nextTrack(),
      recal: () => this.a.recalibrate(),
      menu: () => this.a.toMenu(),
      share: () => this.a.share(),
      ships: () => this.a.openShips(),
      prev: () => this.a.shipStep(-1),
      next: () => this.a.shipStep(1),
    };
    root.querySelectorAll<HTMLElement>('[data-act]').forEach((b) => {
      const fn = map[b.dataset.act!];
      if (fn) b.addEventListener('click', fn);
    });
    root.querySelector('[data-act=install]')?.addEventListener('click', () => this.a.installApp());
  }
}

function dailyCard(d: DailyInfo): string {
  return `<button class="daily" data-act="daily">
    <span class="d-head"><b>${t('dailyTitle')}</b><i>${d.date}</i></span>
    <span class="d-body">${esc(d.trackName)} · ${esc(d.shipName)}</span>
    <span class="d-rule">${esc(d.rule)} · ${esc(d.weather)}</span>
    <span class="d-foot">${d.bestMs !== null ? `${d.medalIcon} ${fmtTime(d.bestMs)}${d.rankText ? ` · ${d.rankText}` : ''}` : t('dailyPlay')}${d.streak ? ` · 🔥 ${d.streak}` : ''}</span>
  </button>`;
}
