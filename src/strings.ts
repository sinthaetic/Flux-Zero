/**
 * ALL användartext finns här. Lägg till ett språk genom att kopiera `sv`, översätta värdena
 * och registrera det i `dictionaries`. Språket väljs med setLang() (standard: svenska).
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
  quality: 'Grafik',
  qualityAuto: 'Auto',
  qualityHigh: 'Hög',
  qualityLow: 'Låg',

  // Sensorer
  gyroDenied: 'Lutningsstyrning nekades – använder knappar istället.',
  gyroMissing: 'Ingen lutningssensor hittades – använder knappar istället.',
} as const;

export type StringKey = keyof typeof sv;
type Dictionary = Record<StringKey, string>;

const dictionaries: Record<string, Dictionary> = { sv };
let current: Dictionary = sv;

export function setLang(lang: string): void {
  current = dictionaries[lang] ?? sv;
  document.documentElement.lang = lang in dictionaries ? lang : 'sv';
}

/** Hämta text, med {platshållare}. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  let s: string = current[key];
  if (vars) for (const k in vars) s = s.split(`{${k}}`).join(String(vars[k]));
  return s;
}
