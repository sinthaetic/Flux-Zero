import { PREVIEW as PREVIEW_SFX } from './game/preview';
import '@fontsource/orbitron/latin-700.css';
import '@fontsource/orbitron/latin-900.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-700.css';
import './style.css';

import { setLang, detectLang, t, type Lang } from './strings';
import { LAPS, BASE_URL } from './config';
import { challengeFor, dateKey, dailyBest, dailyStreak, recordDaily, medalForRank, dailyStanding, setDailyStanding, MEDAL_ICON, type Challenge, type Medal } from './game/daily';
import { load, save } from './storage';
import { detectInAppBrowser, isTouch, isTV } from './env';
import { PadNav } from './gamepad';
import { buzz, setHaptics, hapticsOn, hapticsSupported } from './haptics';
import { Game, Quality } from './game/game';
import type { WeatherMode } from './game/weather';
import { trackDef, TRACKS } from './game/tracks';
import type { Difficulty } from './game/ai';
import { BASE_SPEED } from './game/ship';
import { Input, ControlMode } from './input';
import { AudioEngine, SFX_CANDIDATES, type SfxSlot } from './audio/audio';
import { Music } from './audio/music';
import { UI, Actions, SettingsState } from './ui/ui';
import { createStore, setLeaderboardTrack } from './data/leaderboard';
import { fmtTime } from './data/format';
import { shareTime, copyLink } from './data/share';
import { wakeLock } from './wakelock';
import { SHIPS, loadShipGlbs, type ShipId } from './game/shipmodels';

const langPref = load<Lang | 'auto'>('lang', 'auto');
setLang(detectLang(langPref === 'auto' ? null : langPref));
document.title = t('documentTitle');

const canvas = document.getElementById('game') as HTMLCanvasElement;
const root = document.getElementById('ui') as HTMLElement;

let trackId = load<string>('track', 'neon');
const game = new Game(canvas, trackDef(trackId));
void loadShipGlbs(import.meta.env.BASE_URL).then((ok) => ok && game.refreshShipModels());
trackId = game.track.def.id;
setLeaderboardTrack(trackId);
const bestKey = () => (trackId === 'neon' ? 'best' : `best.${trackId}`);
const input = new Input();
const audio = new AudioEngine();
const music = new Music(audio);
const store = createStore();

let bestLapMs = load<number>(bestKey(), Infinity) ?? Infinity;
if (bestLapMs === null) bestLapMs = Infinity;
let controlPref = load<ControlMode | 'auto'>('control', 'auto');
let quality = load<Quality>('quality', isTV ? 'low' : 'auto'); // TV-dongles är svaga: börja lågt
let weather = load<WeatherMode>('weather', 'auto');
let diff = load<Difficulty>('diff', 'normal');
let shipId = load<ShipId>('ship', 'vektor');
const shipDef = (id: string) => SHIPS.find((s) => s.id === id) ?? SHIPS[0];
let started = false; // Starta har tryckts minst en gång (ljud/sensorer upplåsta)
let lastResult: { bestMs: number } | null = null;
let installEvt: (Event & { prompt: () => Promise<void> }) | null = null;
let returnTo: 'menu' | 'pause' | 'guide' = 'menu';
let lastScoreTs = 0;
let challenge: Challenge | null = null; // dagens utmaning pågår (tills man går till menyn)
let lastChallengeShare = '';
let pendingDaily = false; // dagens utmaning ställs in först efter att sensortillståndet begärts (iOS kräver det direkt i tryck-händelsen)
const activeShip = () => (challenge ? challenge.ship : shipId);

game.setQuality(quality);
game.setDifficulty(diff);
game.ship.setModel(shipDef(shipId));
game.bestLapMs = bestLapMs;
game.controls = { steer: (dt) => input.steer(dt), boost: () => input.boost(), brake: () => input.brake(), item: () => input.item() };

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvt = e as typeof installEvt;
});

// ---------- UI-åtgärder ----------
const settingsState = (): SettingsState => ({
  music: audio.musicOn,
  sfx: audio.sfxOn,
  invert: input.invert,
  ghost: game.ghostOn,
  haptics: hapticsOn(),
  hapticsAvailable: hapticsSupported,
  control: controlPref === 'buttons' || !isTouch ? 'buttons' : 'tilt',
  tiltAvailable: isTouch,
  sens: input.sensitivity,
  quality,
  weather,
  lang: langPref,
  ship: shipId,
  diff,
  canChangeLang: ui.current !== 'pause',
});

const actions: Actions = {
  start: () => void onStart(),
  daily: () => {
    pendingDaily = true;
    void onStart();
  },
  dailyShare: async () => {
    const r = await shareTime(null, lastChallengeShare);
    if (r === 'copied') ui.toast(t('shareCopied'));
    else if (r === 'failed') ui.toast(t('shareFailed'));
  },
  openLeaderboard: (kind) => void openLeaderboard(kind),
  openHelp: () => {
    returnTo = 'menu';
    ui.showHelp(!!installEvt);
  },
  openSettings: () => {
    returnTo = ui.current === 'pause' ? 'pause' : 'menu';
    ui.showSettings(settingsState());
  },
  openShips: () => {
    returnTo = 'menu';
    game.setShowcase(true);
    ui.showShips(shipDef(shipId), SHIPS.findIndex((s) => s.id === shipId));
  },
  shipStep: (dir) => {
    const i = SHIPS.findIndex((s) => s.id === shipId);
    const n = SHIPS[(i + dir + SHIPS.length) % SHIPS.length];
    shipId = n.id;
    save('ship', shipId);
    game.ship.setModel(n);
    game.popShip();
    audio.beep(false);
    ui.showShips(n, SHIPS.indexOf(n));
  },
  closeScreen: () => {
    game.setShowcase(false);
    if (game.state === 'paused' || returnTo === 'pause') ui.showPause(input.mode === 'tilt');
    else showMenu();
  },
  guideDone: () => {
    save('guideSeen', true);
    showMenu();
  },
  installApp: () => {
    void installEvt?.prompt();
    installEvt = null;
  },
  calibrateDone: () => {
    input.calibrate();
    ui.hideScreen();
    if (game.state === 'paused') {
      game.resume();
    } else {
      game.beginCountdown();
      ui.showHud(true);
    }
  },
  pause: () => pauseGame(),
  resume: () => {
    ui.hideScreen();
    game.resume();
    audio.resume();
  },
  restart: () => {
    ui.hideScreen();
    startRace();
  },
  nextTrack: () => {
    trackId = nextTrackDef().id;
    save('track', trackId);
    setLeaderboardTrack(trackId);
    game.loadTrack(trackDef(trackId));
    bestLapMs = load<number>(bestKey(), Infinity) ?? Infinity;
    game.bestLapMs = bestLapMs;
    ui.hideScreen();
    startRace();
  },
  recalibrate: () => ui.showCalibrate(),
  toMenu: () => {
    endChallenge();
    audio.stopEngine();
    music.play('menu');
    game.toMenu();
    ui.showHud(false);
    showMenu();
  },
  share: async () => {
    const r = await shareTime(lastResult ? fmtTime(lastResult.bestMs) : isFinite(bestLapMs) ? fmtTime(bestLapMs) : null);
    if (r === 'copied') ui.toast(t('shareCopied'));
    else if (r === 'failed') ui.toast(t('shareFailed'));
  },
  saveScore: (name) => {
    save('initials', name);
    if (challenge) {
      void submitDaily(challenge, name);
      return;
    }
    if (!lastResult) return;
    lastScoreTs = Date.now();
    void store.submit({ name, ms: lastResult.bestMs, ts: lastScoreTs });
    save('initials', name);
  },
  setting: (key, v) => {
    switch (key) {
      case 'music': audio.setMusic(v as boolean); break;
      case 'sfx': audio.setSfx(v as boolean); break;
      case 'invert': input.setInvert(v as boolean); break;
      case 'ghost': game.setGhostOn(v as boolean); break;
      case 'haptics': setHaptics(v as boolean); break;
      case 'sens': input.setSensitivity(v as number); break;
      case 'control':
        controlPref = v as ControlMode;
        save('control', controlPref);
        applyControlMode();
        if (controlPref !== 'buttons' && isTouch && !input.gyroOk) {
          // klick = användargest, så iOS kan fråga om tillstånd direkt
          void input.requestGyro().then((r) => {
            applyControlMode();
            if (r !== 'granted') ui.toast(r === 'denied' ? t('gyroDenied') : t('gyroMissing'));
          });
        }
        break;
      case 'ship':
        shipId = v as ShipId;
        save('ship', shipId);
        game.ship.setModel(shipDef(shipId));
        break;
      case 'lang':
        save('lang', v);
        location.reload();
        break;
      case 'track':
        trackId = v as string;
        save('track', trackId);
        setLeaderboardTrack(trackId);
        game.loadTrack(trackDef(trackId));
        bestLapMs = load<number>(bestKey(), Infinity) ?? Infinity;
        game.bestLapMs = bestLapMs;
        showMenu();
        break;
      case 'diff':
        diff = v as Difficulty;
        save('diff', diff);
        game.setDifficulty(diff);
        break;
      case 'weather':
        weather = v as WeatherMode;
        game.setWeatherMode(weather);
        break;
      case 'quality':
        quality = v as Quality;
        save('quality', quality);
        game.setQuality(quality);
        break;
    }
  },
  copyLink: async () => ui.toast((await copyLink()) ? t('linkCopied') : t('shareFailed')),
  dismissInApp: () => undefined,
};

const ui = new UI(root, actions);
input.bindButtons(ui.leftBtn, ui.rightBtn, ui.boostBtn, ui.brakeBtn);
input.bindItem(ui.itemBtn);
// --- handkontroll + TV-läge ---
if (isTV) document.documentElement.classList.add('tv');
const padNav = new PadNav(root.querySelector<HTMLElement>('.screen-host')!);
input.menuNav = (b) => padNav.press(b);
const padHint = document.createElement('div');
padHint.className = 'pad-hint hidden';
root.append(padHint);
function setPadMode(v: boolean): void {
  document.documentElement.classList.toggle('padmode', v);
  padNav.on = v;
  if (!v) padNav.clear();
  else padNav.focusDefault();
}
input.pads.onActive = setPadMode;
window.addEventListener('pointerdown', (e) => {
  // pekskärm eller mus tar över igen
  if (e.pointerType === 'touch' && document.documentElement.classList.contains('padmode')) {
    input.pads.active = false;
    setPadMode(false);
  }
});
let hintSince = 0;
let hintMenu = true;
setInterval(() => {
  const pm = document.documentElement.classList.contains('padmode');
  const menu = !!root.querySelector('.screen-host')?.firstElementChild;
  if (menu !== hintMenu) { hintMenu = menu; hintSince = performance.now(); }
  // under körning visas knapptipsen bara de första sekunderna
  const on = pm && (menu || performance.now() - hintSince < 9000);
  padHint.classList.toggle('hidden', !on);
  if (!on) return;
  const txt = t(menu ? 'padHintMenu' : 'padHintRace');
  if (padHint.textContent !== txt) padHint.textContent = txt;
}, 300);
input.onPause = () => {
  if (game.state === 'racing') pauseGame();
  else if (game.state === 'paused' && ui.current === 'pause') actions.resume();
};

function applyControlMode(): void {
  const wantTilt = controlPref === 'tilt' || (controlPref === 'auto' && isTouch);
  input.mode = wantTilt && input.gyroOk ? 'tilt' : 'buttons';
  ui.showSteerButtons(isTouch && input.mode === 'buttons');
}

const RULE_KEY = { standard: 'ruleStandard', solo: 'ruleSolo', noBoost: 'ruleNoBoost', hard: 'ruleHard' } as const;
const MEDAL_KEY: Record<Medal, 'medalGold' | 'medalSilver' | 'medalBronze' | 'medalNone'> = { gold: 'medalGold', silver: 'medalSilver', bronze: 'medalBronze', none: 'medalNone' };

function buildInfo(c: Challenge) {
  const td = trackDef(c.track);
  const best = dailyBest(c.key);
  const st = best !== null ? dailyStanding(c.key) : null;
  const medal: Medal = st ? st.medal : 'none';
  const snow = c.weather === 'rain' && td.theme === 'ice';
  return {
    date: c.key,
    trackName: t(td.nameKey),
    shipName: t(shipDef(c.ship).nameKey),
    rule: t(RULE_KEY[c.rule]),
    weather: t(c.weather === 'rain' ? (snow ? 'weatherSnow' : 'weatherRain') : 'weatherOff'),
    bestMs: best,
    medalIcon: MEDAL_ICON[medal],
    rankText: st ? t('dailyRankOf', { rank: st.rank, total: st.total }) : '',
    streak: dailyStreak(c.key),
  };
}

function showMenu(): void {
  ui.showMenu(bestLapMs, trackId, buildInfo(challengeFor(dateKey())));
}

/** Ställer in spelet för dagens utmaning (påverkar inga sparade inställningar). */
function beginChallenge(): void {
  const c = challengeFor(dateKey());
  challenge = c;
  game.challengeMode = true;
  game.loadTrack(trackDef(c.track));
  game.ship.setModel(shipDef(c.ship));
  game.laps = c.laps;
  game.noBoost = c.rule === 'noBoost';
  game.setDifficulty(c.rule === 'hard' ? 'hard' : 'normal');
  game.setRivalsOn(c.rule !== 'solo');
  game.weather.setMode(c.weather);
  game.bestLapMs = Infinity;
}

/** Tillbaka till vanliga inställningar efter en utmaning. */
function endChallenge(): void {
  if (!challenge) return;
  challenge = null;
  game.challengeMode = false;
  game.laps = LAPS;
  game.noBoost = false;
  game.setDifficulty(diff);
  game.setRivalsOn(true);
  game.weather.setMode(weather);
  game.ship.setModel(shipDef(shipId));
  game.loadTrack(trackDef(trackId));
  bestLapMs = load<number>(bestKey(), Infinity) ?? Infinity;
  game.bestLapMs = bestLapMs;
}

async function openLeaderboard(kind: 'track' | 'daily' = 'track'): Promise<void> {
  if (kind === 'daily') {
    const c = challengeFor(dateKey());
    const top = await store.dailyTop(c.key, 10);
    ui.showLeaderboard(top, undefined, `${t(trackDef(c.track).nameKey)} · ${t(shipDef(c.ship).nameKey)}`, store.source, 'daily');
    return;
  }
  const top = await store.top(10);
  ui.showLeaderboard(top, lastScoreTs || undefined, t(trackDef(trackId).nameKey), store.source, 'track');
}

function pauseGame(): void {
  if (game.state !== 'racing') return;
  game.pause();
  input.releaseAll();
  ui.showPause(input.mode === 'tilt');
}

/** Banor som är upplåsta (alla tills upplåsningar införs). */
const isTrackUnlocked = (_id: string): boolean => true;

/** Nästa upplåsta bana efter den aktuella (hoppar över låsta; samma bana om inga andra finns). */
function nextTrackDef(): (typeof TRACKS)[number] {
  const i = TRACKS.findIndex((x) => x.id === trackId);
  for (let k = 1; k <= TRACKS.length; k++) {
    const d = TRACKS[(i + k) % TRACKS.length];
    if (isTrackUnlocked(d.id)) return d;
  }
  return TRACKS[i];
}

function startRace(): void {
  game.beginCountdown();
  ui.showHud(true);
  audio.startEngine(activeShip());
  music.play('menu');
}

async function onStart(): Promise<void> {
  // OBS: ordningen är viktig – iOS kräver att sensortillståndet begärs direkt i tryck-händelsen.
  const wantTilt = controlPref !== 'buttons' && isTouch;
  const gyro = wantTilt && !input.gyroOk ? input.requestGyro() : Promise.resolve(input.gyroOk ? 'granted' : 'unavailable');
  if (pendingDaily) {
    pendingDaily = false;
    beginChallenge();
  }
  void wakeLock.enable(); // hindra att skärmen dimmar/släcks (kräver användargest)
  audio.unlock();
  music.preload();
  void music.play('menu');
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen && isTouch) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
      await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')?.catch(() => undefined);
    }
  } catch {
    /* ej stödd – ignorera */
  }
  const res = await gyro;
  if (wantTilt && res !== 'granted') ui.toast(res === 'denied' ? t('gyroDenied') : t('gyroMissing'));
  started = true;
  applyControlMode();
  audio.startEngine(activeShip());
  if (input.mode === 'tilt') {
    ui.showCalibrate();
    game.state = 'menu';
  } else {
    ui.hideScreen();
    game.beginCountdown();
    ui.showHud(true);
  }
}

// ---------- Spelhändelser ----------
game.events = {
  countdown: (n) => {
    ui.countdown(String(n));
    audio.beep(false);
    buzz(10);
  },
  go: () => {
    ui.countdown(t('go'));
    audio.beep(true);
    buzz(45);
    music.play('race');
  },
  lap: (n, ms, isBest) => {
    audio.lapSfx();
    buzz([20, 40, 20]);
    if (n >= game.laps) return; // målgångssekvensen tar över
    if (isBest) ui.banner(`${t('newBestLap')}  ${fmtTime(ms)}`, 'gold');
    else if (n < game.laps) ui.banner(`${t('lapTime', { n })}  ${fmtTime(ms)}`);
  },
  lastLap: () => {
    ui.banner(t('lastLap'), 'hot');
    music.play('lastlap', 0.8);
  },
  hitWall: () => {
    audio.impactSfx(1);
    buzz(45);
  },
  knockout: () => {
    audio.explodeSfx(1.1);
    buzz([90, 40, 140]);
    ui.banner(t('knockedOut'), 'hot');
  },
  land: () => {
    audio.landSfx();
    buzz(30);
  },
  itemGot: () => {
    audio.pickupSfx();
    buzz(12);
  },
  itemUsed: (id) => {
    audio.fireSfx(id);
    buzz(22);
  },
  itemHit: (id) => {
    audio.hitSfx(id);
    buzz([60, 30, 90]);
    ui.banner(t(id === 'missile' ? 'hitMissile' : id === 'mine' ? 'hitMine' : 'hitPulse'), 'hot');
  },
  itemScored: (id) => {
    audio.hitSfx(id);
    ui.banner(t(id === 'missile' ? 'scoreMissile' : id === 'mine' ? 'scoreMine' : 'scorePulse'), 'gold');
  },
  route: (onSide, fk) => {
    ui.banner(t(onSide ? fk.sideKey : fk.mainKey), onSide ? 'gold' : undefined);
  },
  fell: () => {
    audio.impactSfx(0.8);
    ui.banner(t('fellOff'), 'hot');
  },
  respawn: () => {
    audio.boostSfx();
    ui.banner(t('respawn'));
  },
  boost: () => {
    audio.boostSfx();
    buzz([14, 30, 28]);
  },
  bump: () => {
    audio.impactSfx(0.6);
    buzz(22);
  },
  finish: (total, laps, place) => void (challenge ? onChallengeFinish(challenge, total) : onFinish(total, laps, place)),
};

async function onChallengeFinish(c: Challenge, total: number): Promise<void> {
  const rec = recordDaily(c.key, total);
  const name = load<string>('initials', '') ?? '';
  const info = buildInfo(c);
  lastChallengeShare = t('dailyShare', { date: c.key, track: info.trackName, ship: info.shipName, time: fmtTime(rec.best), medal: '' }) + (rec.streak > 1 ? ` 🔥${rec.streak}` : '');
  input.releaseAll();
  audio.finishSfx();
  buzz([30, 60, 30, 60, 90]);
  ui.finishSplash(game.finalPlace);
  await new Promise((r) => setTimeout(r, 2300));
  if (game.state !== 'finished') return;
  music.play(rec.newBest ? 'record' : 'menu');
  if (rec.newBest) setTimeout(() => audio.recordSfx(), 900);
  ui.showHud(false);
  ui.showChallengeResult({ totalMs: total, name, bestMs: rec.best, newBest: rec.newBest, streak: rec.streak, info });
  if (name) void submitDaily(c, name);
}

/** Skickar dagens bästa tid, hämtar placering och dagens topp 5 och visar dem i resultatrutan. */
async function submitDaily(c: Challenge, name: string): Promise<void> {
  const best = dailyBest(c.key);
  if (best === null) return;
  const ts = Date.now();
  await store.dailySubmit(c.key, { name, ms: best, ts });
  const [rank, top] = await Promise.all([store.dailyRank(c.key, best), store.dailyTop(c.key, 5)]);
  if (store.source === 'local') {
    ui.setChallengeStanding(null, top, ts);
    return;
  }
  const medal = medalForRank(rank.rank, rank.total);
  setDailyStanding(c.key, { rank: rank.rank, total: rank.total, medal });
  const rankText = t('dailyRankOf', { rank: rank.rank, total: rank.total });
  const info = buildInfo(c);
  lastChallengeShare = t('dailyShare', { date: c.key, track: info.trackName, ship: info.shipName, time: fmtTime(best), medal: `${MEDAL_ICON[medal]} ${rankText}` }) + (dailyStreak(c.key) > 1 ? ` 🔥${dailyStreak(c.key)}` : '');
  ui.setChallengeStanding({ rankText, medalIcon: MEDAL_ICON[medal], medalName: t(MEDAL_KEY[medal]) }, top, ts);
}

async function onFinish(total: number, laps: number[], place: number): Promise<void> {
  const best = Math.min(...laps);
  const pb = best < bestLapMs;
  if (pb) {
    bestLapMs = best;
    game.bestLapMs = best;
    save(bestKey(), best);
  }
  const qualifies = await store.qualifies(best);
  lastResult = { bestMs: best };
  input.releaseAll();
  audio.finishSfx();
  buzz([30, 60, 30, 60, 90]);
  ui.finishSplash(place);
  await new Promise((r) => setTimeout(r, 2300));
  if (game.state !== 'finished') return; // spelaren hann lämna loppet
  if (pb || qualifies) {
    setTimeout(() => audio.recordSfx(), 900);
    music.play('record', 0.4);
  } else music.play('menu');
  ui.showHud(false);
  ui.showResults({ totalMs: total, laps, bestMs: best, newPersonalBest: pb, qualifies, place, nextTrackName: t(nextTrackDef().nameKey) });
}
music.onEnded = (n) => {
  if (n === 'record') music.play('menu');
};

// ---------- HUD-loop & ljud ----------
game.weather.onThunder = (delay, power) => audio.thunder(delay, power);
let hudTick = 0;
game.onFrame = () => {
  const s = game.ship;
  audio.setRain(game.weather.visible);
  const active = game.state === 'racing' || game.state === 'countdown' || game.state === 'paused';
  if (game.state === 'racing' || game.state === 'finished') {
    audio.setEngine(s.speed / BASE_SPEED, s.boostK, s.thrust, s.braking);
  }
  if (!active) return;
  // TV-dongel: uppdatera HUD/karta var tredje bildruta (sparar mycket DOM- och canvasarbete)
  if (isTV && hudTick++ % 3) return;
  const best = Math.min(bestLapMs, ...game.lapTimes);
  ui.minimap.update(game.track, s, game.rivals.map((r) => r.ship));
  ui.updateHud({
    lap: game.lapNumber,
    laps: game.laps,
    total: game.totalMs,
    lapMs: game.currentLapMs,
    bestMs: best,
    kmh: game.speedKmh,
    speed01: s.speed / 235,
    energy: s.energy,
    boosting: s.boosting,
    place: game.place,
    item: s.item,
    ghostDelta: game.ghostDelta,
  });
};

// ---------- Livscykel ----------
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pauseGame();
    audio.suspend();
  } else if (started) audio.resume();
});
window.matchMedia('(orientation: portrait)').addEventListener('change', (e) => {
  if (e.matches && isTouch) pauseGame();
});
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
document.addEventListener(
  'touchmove',
  (e) => {
    if ((e.target as HTMLElement).closest?.('input[type=range], .screen.menu, .card')) return; // låt reglage gå att dra
    e.preventDefault();
  },
  { passive: false },
);
document.addEventListener('contextmenu', (e) => e.preventDefault());

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register(`${BASE_URL}sw.js`).catch(() => undefined));
}

// ---------- Start ----------
const inApp = detectInAppBrowser();
if (inApp) ui.showInApp(inApp);
applyControlMode();
game.toMenu();
game.start();
if (!load<boolean>('guideSeen', false)) ui.showGuide({ first: true, canInstall: false });
else showMenu();

// Felsökning/test (påverkar inte spelet)
(window as unknown as { __fz: unknown }).__fz = { game, input, music, audio, SHIPS, trackDef };

// förhandsversion: ljudpanel för att provlyssna effekterna
if (PREVIEW_SFX) {
  const btn = document.createElement('button');
  btn.textContent = '🔊 Ljud';
  btn.style.cssText = 'position:fixed;left:max(10px,env(safe-area-inset-left));bottom:10px;z-index:9999;font:600 13px system-ui;padding:8px 12px;border-radius:10px;border:1px solid #3ff;background:#0a1220cc;color:#bff;';
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;left:max(10px,env(safe-area-inset-left));bottom:52px;z-index:9999;display:none;grid-template-columns:repeat(3,auto);gap:6px;padding:10px;border-radius:12px;background:#0a1220ee;border:1px solid #3ff4;';
  const list: [string, () => void][] = [
    ['Missil skjuts', () => audio.fireSfx('missile')], ['Missilträff', () => audio.hitSfx('missile')], ['Puls skjuts', () => audio.fireSfx('pulse')],
    ['Pulsträff', () => audio.hitSfx('pulse')], ['Mina släpps', () => audio.fireSfx('mine')], ['Minträff', () => audio.hitSfx('mine')],
    ['Sköld', () => audio.fireSfx('shield')], ['Väggkrock', () => audio.impactSfx(1)], ['Knuff', () => audio.impactSfx(0.6)],
    ['Landning', () => audio.landSfx()], ['Utslagen', () => audio.explodeSfx(1.1)], ['Boost', () => audio.boostSfx()],
    ['Plock', () => audio.pickupSfx()], ['Nedräkn.', () => audio.beep(false)], ['Start', () => audio.beep(true)],
    ['Varv', () => audio.lapSfx()], ['Mål', () => audio.finishSfx()], ['Rekord', () => audio.recordSfx()],
  ];
  for (const [label, fn] of list) {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'font:500 12px system-ui;padding:8px 6px;border-radius:8px;border:1px solid #3ff6;background:#102030;color:#dff;';
    b.onclick = (e) => { e.stopPropagation(); audio.unlock(); fn(); };
    panel.appendChild(b);
  }
  // jämförelse: genererat ljud ("Nu") mot färdiga CC0-ljud A, B, C, D – det tryckta blir valt
  const cmp = document.createElement('div');
  cmp.style.cssText = 'grid-column:1/-1;display:grid;grid-template-columns:auto repeat(5,34px);gap:5px;align-items:center;margin-top:8px;padding-top:8px;border-top:1px solid #3ff4;font:600 12px system-ui;color:#bff;';
  const head = document.createElement('div');
  head.style.cssText = 'grid-column:1/-1;font:500 11px system-ui;color:#9cd;';
  head.textContent = 'Jämför: tryck för att höra – det du trycker blir valt i spelet';
  cmp.appendChild(head);
  const slots: [SfxSlot, string, () => void][] = [
    ['boost', 'Boost', () => audio.boostSfx()], ['wall', 'Krock', () => audio.impactSfx(1)],
    ['pulseFire', 'Puls skott', () => audio.fireSfx('pulse')], ['pulseHit', 'Pulsträff', () => audio.hitSfx('pulse')],
    ['missileFire', 'Missil skott', () => audio.fireSfx('missile')], ['missileHit', 'Missilträff', () => audio.hitSfx('missile')],
    ['mineHit', 'Minträff', () => audio.hitSfx('mine')], ['shield', 'Sköld', () => audio.fireSfx('shield')],
  ];
  for (const [slot, label, synth] of slots) {
    const l = document.createElement('div');
    l.textContent = label;
    cmp.appendChild(l);
    const btns: HTMLButtonElement[] = [];
    const mark = () => btns.forEach((b, i) => {
      const on = i === 0 ? !audio.sfxPick[slot] : audio.sfxPick[slot] === SFX_CANDIDATES[slot][i - 1];
      b.style.background = on ? '#1fa8b8' : '#102030';
      b.style.color = on ? '#001' : '#dff';
    });
    const opts = ['Nu', ...SFX_CANDIDATES[slot].map((_, i) => 'ABCD'[i])];
    opts.forEach((o, i) => {
      const b = document.createElement('button');
      b.textContent = o;
      b.style.cssText = 'font:600 12px system-ui;padding:7px 0;border-radius:7px;border:1px solid #3ff6;';
      b.onclick = (e) => {
        e.stopPropagation();
        audio.unlock();
        if (i === 0) { audio.setSfxPick(slot, null); synth(); }
        else { const n = SFX_CANDIDATES[slot][i - 1]; audio.setSfxPick(slot, n); void audio.auditionSample(slot, n); }
        mark();
      };
      btns.push(b);
      cmp.appendChild(b);
    });
    for (let k = opts.length; k < 5; k++) cmp.appendChild(document.createElement('div'));
    mark();
  }
  panel.appendChild(cmp);
  panel.style.maxHeight = 'calc(100vh - 70px)';
  panel.style.overflowY = 'auto';
  btn.onclick = (e) => { e.stopPropagation(); audio.unlock(); panel.style.display = panel.style.display === 'grid' ? 'none' : 'grid'; };
  document.body.append(panel, btn);
}
