/**
 * ALL användartext finns här (engelska + svenska). Lägg till ett språk genom att kopiera `en`,
 * översätta värdena och registrera det i `dictionaries`. Standard: telefonens språk, annars engelska.
 */
const sv = {
  appName: 'FLUX ZERO',
  tagline: 'Antigravitationsracing',
  documentTitle: 'FLUX ZERO – Antigravitationsracing',

  // Meny
  start: 'Starta',
  leaderboard: 'Topplista',
  help: 'Hjälp',
  settings: 'Inställningar',
  back: 'Tillbaka',
  close: 'Stäng',
  bestLapLabel: 'Ditt bästa varv',
  noTime: '–:––.––',
  menuHint: 'Tryck Starta för att aktivera lutningsstyrning och ljud',

  // Inbyggd webbläsare
  inappTitle: 'Öppna i Safari/Chrome för bästa upplevelse',
  inappIos: 'Tryck på ••• eller delaknappen och välj ”Öppna i Safari”.',
  inappAndroid: 'Tryck på ⋮ och välj ”Öppna i Chrome”.',
  inappGeneric: 'Öppna länken i din vanliga webbläsare.',
  copyLink: 'Kopiera länk',
  linkCopied: 'Länk kopierad',
  continueAnyway: 'Fortsätt ändå',

  // Liggande läge
  rotateTitle: 'Vrid telefonen',
  rotateBody: 'FLUX ZERO spelas i liggande läge.',

  // Introguide / hjälp
  guideTitle: 'Så kommer du igång',
  stepOf: 'Steg {n} av {total}',
  next: 'Nästa',
  skip: 'Hoppa över',
  doneGuide: 'Klart, kör!',
  step1Title: 'Lägg till på hemskärmen',
  step1Ios: 'iPhone: tryck Dela → Lägg till på hemskärmen',
  step1Android: 'Android: tryck på menyn ⋮ → Installera app',
  step1Note: 'Då startar spelet i helskärm, utan adressfält.',
  installApp: 'Installera appen',
  step2Title: 'Håll telefonen liggande och lås rotationen',
  step2Body:
    'Håll telefonen i liggande läge. Lås skärmrotationen i kontrollcentret / snabbinställningarna så att bilden inte vänder sig när du lutar.',
  step3Title: 'Tryck Starta',
  step3Body: 'Vrid telefonen som en ratt för att styra. Tryck BOOST för extra fart och BROMS i skarpa kurvor – gula plattor på banan ger gratis boost.',
  helpControlsTitle: 'Styrning',
  helpTilt: 'Lutning: vrid telefonen som en ratt',
  helpButtons: 'Knappar: ◀ ▶ på skärmen',
  helpKeyboard: 'Tangentbord: ← → eller A D, mellanslag = boost, ↓ eller S = broms, Esc = paus',
  showGuide: 'Visa introguiden igen',

  // Kalibrering
  calibrateTitle: 'Kalibrera',
  calibrateBtn: 'Håll telefonen som du vill, tryck här',
  calibrateAgain: 'Kalibrera om',

  // Spel-HUD
  lap: 'Varv',
  lapOf: '{n}/{total}',
  best: 'Bäst',
  time: 'Tid',
  kmh: 'km/h',
  boost: 'BOOST',
  brake: 'BROMS',
  pause: 'Paus',
  steerLeft: 'Vänster',
  steerRight: 'Höger',
  go: 'KÖR!',
  lastLap: 'SISTA VARVET',
  newBestLap: 'NYTT BÄSTA VARV',
  lapTime: 'Varv {n}',

  // Paus
  paused: 'Pausad',
  resume: 'Fortsätt',
  restart: 'Starta om',
  toMenu: 'Meny',

  // Resultat
  finished: 'Målgång!',
  totalTime: 'Total tid',
  bestLap: 'Bästa varv',
  newRecord: 'Nytt personbästa!',
  topTen: 'Du är på topplistan!',
  enterInitials: 'Skriv tre bokstäver',
  initialsPlaceholder: 'AAA',
  save: 'Spara',
  saved: 'Sparat på topplistan',
  playAgain: 'Kör igen',
  share: 'Dela',

  // Topplista
  lbTitle: 'Topplista',
  lbSubtitle: 'Bästa varvtid',
  lbEmpty: 'Inga tider ännu. Bli först!',
  lbYou: 'du',

  // Delning
  shareTitle: 'FLUX ZERO',
  shareText: 'Jag körde banan på {time}. Slå det!',
  shareCopied: 'Text och länk kopierade',
  shareFailed: 'Kunde inte dela',

  // Inställningar
  settingsTitle: 'Inställningar',
  music: 'Musik',
  sfx: 'Ljud',
  control: 'Styrning',
  controlTilt: 'Lutning',
  controlButtons: 'Knappar',
  sensitivity: 'Känslighet',
  invertTilt: 'Vänd lutningen',
  on: 'På',
  off: 'Av',
  position: 'Plats',
  difficulty: 'Svårighet',
  diffEasy: 'Lätt',
  diffNormal: 'Normal',
  diffHard: 'Svår',
  quality: 'Grafik',
  qualityAuto: 'Auto',
  qualityHigh: 'Hög',
  qualityLow: 'Låg',

  // Sensorer
  gyroDenied: 'Lutningsstyrning nekades – använder knappar istället.',
  gyroMissing: 'Ingen lutningssensor hittades – använder knappar istället.',
  ship: 'Skepp',
  shipVektor: 'Vektor',
  shipKestrel: 'Kestrel',
  shipBastion: 'Bastion',
  shipShard: 'Shard',
  roleVektor: 'Allroundern – balanserad på alla banor',
  roleKestrel: 'Nålen – extrem topfart, lätt att prejas',
  roleBastion: 'Pansarbilen – tung, stabil och svår att knuffa ur banan',
  roleShard: 'Dragstern – rusar iväg och svänger vasst, men sårbar',
  statSpeed: 'Topfart',
  statAccel: 'Acceleration',
  statHandling: 'Styrning',
  statShield: 'Skrov',
  shipSelect: 'Välj skepp',
  select: 'Välj',
  selected: 'Vald',
  prev: 'Föregående',
  knockedOut: 'Utprejad!',
  fellOff: 'Föll av banan!',
  respawn: 'Tillbaka i loppet',
  track: 'Bana',
  trackNeon: 'Neonstaden',
  trackSun: 'Solkusten',
  trackNeonSub: 'Natt · hopp, hål & kikaner',
  trackSunSub: 'Dag · tunnel, hopp & hårnålar',
  language: 'Språk',
  langAuto: 'Auto',
} as const;

export type StringKey = keyof typeof sv;
type Dictionary = Record<StringKey, string>;

const en: Dictionary = {
  appName: 'FLUX ZERO',
  tagline: 'Anti-gravity racing',
  documentTitle: 'FLUX ZERO – Anti-gravity racing',
  start: 'Start',
  leaderboard: 'Leaderboard',
  help: 'Help',
  settings: 'Settings',
  back: 'Back',
  close: 'Close',
  bestLapLabel: 'Your best lap',
  noTime: '–:––.––',
  menuHint: 'Press Start to enable tilt steering and sound',
  inappTitle: 'Open in Safari/Chrome for the best experience',
  inappIos: 'Tap ••• or the share button and choose “Open in Safari”.',
  inappAndroid: 'Tap ⋮ and choose “Open in Chrome”.',
  inappGeneric: 'Open the link in your regular browser.',
  copyLink: 'Copy link',
  linkCopied: 'Link copied',
  continueAnyway: 'Continue anyway',
  rotateTitle: 'Rotate your phone',
  rotateBody: 'FLUX ZERO is played in landscape mode.',
  guideTitle: 'Getting started',
  stepOf: 'Step {n} of {total}',
  next: 'Next',
  skip: 'Skip',
  doneGuide: 'Done, let’s race!',
  step1Title: 'Add to home screen',
  step1Ios: 'iPhone: tap Share → Add to Home Screen',
  step1Android: 'Android: tap the ⋮ menu → Install app',
  step1Note: 'The game then launches full screen, without the address bar.',
  installApp: 'Install app',
  step2Title: 'Hold your phone in landscape and lock rotation',
  step2Body: 'Hold your phone in landscape. Lock screen rotation in Control Center / quick settings so the picture doesn’t flip when you tilt.',
  step3Title: 'Press Start',
  step3Body: 'Turn your phone like a steering wheel to steer. Tap BOOST for extra speed and BRAKE in sharp corners – yellow pads on the track give free boost.',
  helpControlsTitle: 'Controls',
  helpTilt: 'Tilt: turn your phone like a steering wheel',
  helpButtons: 'Buttons: ◀ ▶ on screen',
  helpKeyboard: 'Keyboard: ← → or A D, space = boost, ↓ or S = brake, Esc = pause',
  showGuide: 'Show the intro guide again',
  calibrateTitle: 'Calibrate',
  calibrateBtn: 'Hold your phone the way you like, tap here',
  calibrateAgain: 'Recalibrate',
  lap: 'Lap',
  lapOf: '{n}/{total}',
  best: 'Best',
  time: 'Time',
  kmh: 'km/h',
  boost: 'BOOST',
  brake: 'BRAKE',
  pause: 'Pause',
  steerLeft: 'Left',
  steerRight: 'Right',
  go: 'GO!',
  lastLap: 'FINAL LAP',
  newBestLap: 'NEW BEST LAP',
  lapTime: 'Lap {n}',
  paused: 'Paused',
  resume: 'Resume',
  restart: 'Restart',
  toMenu: 'Menu',
  finished: 'Finish!',
  totalTime: 'Total time',
  bestLap: 'Best lap',
  newRecord: 'New personal best!',
  topTen: 'You made the leaderboard!',
  enterInitials: 'Enter three letters',
  initialsPlaceholder: 'AAA',
  save: 'Save',
  saved: 'Saved to the leaderboard',
  playAgain: 'Race again',
  share: 'Share',
  lbTitle: 'Leaderboard',
  lbSubtitle: 'Best lap time',
  lbEmpty: 'No times yet. Be the first!',
  lbYou: 'you',
  shareTitle: 'FLUX ZERO',
  shareText: 'I drove the track in {time}. Beat that!',
  shareCopied: 'Text and link copied',
  shareFailed: 'Couldn’t share',
  settingsTitle: 'Settings',
  music: 'Music',
  sfx: 'Sound',
  control: 'Controls',
  controlTilt: 'Tilt',
  controlButtons: 'Buttons',
  sensitivity: 'Sensitivity',
  invertTilt: 'Invert tilt',
  on: 'On',
  off: 'Off',
  position: 'Position',
  difficulty: 'Difficulty',
  diffEasy: 'Easy',
  diffNormal: 'Normal',
  diffHard: 'Hard',
  quality: 'Graphics',
  qualityAuto: 'Auto',
  qualityHigh: 'High',
  qualityLow: 'Low',
  ship: 'Ship',
  shipVektor: 'Vektor',
  shipKestrel: 'Kestrel',
  shipBastion: 'Bastion',
  shipShard: 'Shard',
  roleVektor: 'All-rounder – balanced on every track',
  roleKestrel: 'The needle – extreme top speed, easy to shove off',
  roleBastion: 'The tank – heavy, stable, hard to knock off the road',
  roleShard: 'The dragster – launches fast and turns sharp, but fragile',
  statSpeed: 'Top speed',
  statAccel: 'Acceleration',
  statHandling: 'Handling',
  statShield: 'Hull',
  shipSelect: 'Choose ship',
  select: 'Select',
  selected: 'Selected',
  prev: 'Previous',
  knockedOut: 'Knocked out!',
  fellOff: 'Fell off the track!',
  respawn: 'Back in the race',
  track: 'Track',
  trackNeon: 'Neon City',
  trackSun: 'Sun Coast',
  trackNeonSub: 'Night · jumps, gaps & chicanes',
  trackSunSub: 'Day · tunnel, jumps & hairpins',
  language: 'Language',
  langAuto: 'Auto',
  gyroDenied: 'Tilt steering was denied – using buttons instead.',
  gyroMissing: 'No tilt sensor found – using buttons instead.',
};

export type Lang = 'en' | 'sv';
export const LANGS: Array<[Lang | 'auto', string]> = [['auto', ''], ['en', 'English'], ['sv', 'Svenska']];
const dictionaries: Record<Lang, Dictionary> = { en, sv };
let current: Dictionary = en;

/** Väljer språk: sparat val > telefonens språk (svenska → sv) > engelska. */
export function detectLang(saved: string | null): Lang {
  if (saved === 'en' || saved === 'sv') return saved;
  const prefs = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const l of prefs) {
    const code = l.toLowerCase().slice(0, 2);
    if (code in dictionaries) return code as Lang;
  }
  return 'en';
}

export function setLang(lang: Lang): void {
  current = dictionaries[lang];
  document.documentElement.lang = lang;
}

/** Hämta text, med {platshållare}. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  let s: string = current[key];
  if (vars) for (const k in vars) s = s.split(`{${k}}`).join(String(vars[k]));
  return s;
}
