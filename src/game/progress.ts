import { load, save } from '../storage';
import type { StringKey } from '../strings';

/**
 * Nivåer: varje lopp ger poäng (XP) som fyller en mätare. Nya nivåer låser upp motorfärger och titlar.
 * Allt är kosmetiskt: inget påverkar farten, och inget går att köpa.
 */
export interface EngineColor { id: string; hex: number | 'rainbow' | null; level: number; key: StringKey }
export const ENGINE_COLORS: EngineColor[] = [
  { id: 'std', hex: null, level: 1, key: 'ecStd' },
  { id: 'cyan', hex: 0x19e6ff, level: 2, key: 'ecCyan' },
  { id: 'magenta', hex: 0xff2bd6, level: 3, key: 'ecMagenta' },
  { id: 'lime', hex: 0xb6ff2a, level: 4, key: 'ecLime' },
  { id: 'sol', hex: 0xffc21f, level: 6, key: 'ecSol' },
  { id: 'plasma', hex: 0x9a5cff, level: 7, key: 'ecPlasma' },
  { id: 'ember', hex: 0xff4a1a, level: 8, key: 'ecEmber' },
  { id: 'ice', hex: 0xbfe9ff, level: 9, key: 'ecIce' },
  { id: 'toxic', hex: 0x3dff6e, level: 11, key: 'ecToxic' },
  { id: 'rose', hex: 0xff6f9c, level: 12, key: 'ecRose' },
  { id: 'white', hex: 0xffffff, level: 14, key: 'ecWhite' },
  { id: 'crimson', hex: 0xff1035, level: 16, key: 'ecCrimson' },
  { id: 'rainbow', hex: 'rainbow', level: 20, key: 'ecRainbow' },
];
export const TITLES: { level: number; key: StringKey }[] = [
  { level: 1, key: 'tiRookie' },
  { level: 5, key: 'tiPilot' },
  { level: 10, key: 'tiRacer' },
  { level: 15, key: 'tiAce' },
  { level: 20, key: 'tiNeon' },
  { level: 25, key: 'tiFlux' },
  { level: 30, key: 'tiLegend' },
];

/** XP som krävs för att gå från nivå n till n + 1. */
export const xpNeed = (n: number): number => 250 + 50 * (n - 1);

export interface LevelInfo { level: number; into: number; need: number }
export function levelOf(total: number): LevelInfo {
  let level = 1;
  let rest = Math.max(0, total);
  while (rest >= xpNeed(level)) rest -= xpNeed(level++);
  return { level, into: rest, need: xpNeed(level) };
}

export const totalXp = (): number => load<number>('xp', 0) ?? 0;
export const currentLevel = (): LevelInfo => levelOf(totalXp());
export const titleFor = (level: number): StringKey => [...TITLES].reverse().find((x) => x.level <= level)!.key;

export type Unlock = { kind: 'color'; c: EngineColor } | { kind: 'title'; key: StringKey };
export function unlocksAt(level: number): Unlock[] {
  return [
    ...ENGINE_COLORS.filter((c) => c.level === level && c.level > 1).map((c) => ({ kind: 'color' as const, c })),
    ...TITLES.filter((x) => x.level === level && x.level > 1).map((x) => ({ kind: 'title' as const, key: x.key })),
  ];
}

export interface XpPart { key: StringKey; xp: number }
export interface XpAward { parts: XpPart[]; gain: number; before: LevelInfo; after: LevelInfo; unlocked: Unlock[] }

/** Lägger till XP och returnerar vad som hände (för resultatrutan). */
export function award(parts: XpPart[]): XpAward {
  const before = currentLevel();
  const gain = parts.reduce((a, p) => a + p.xp, 0);
  const total = totalXp() + gain;
  save('xp', total);
  const after = levelOf(total);
  const unlocked: Unlock[] = [];
  for (let l = before.level + 1; l <= after.level; l++) unlocked.push(...unlocksAt(l));
  return { parts, gain, before, after, unlocked };
}

/** Poäng för ett vanligt lopp. */
export function raceParts(o: { place: number; laps: number; pb: boolean; medalSteps: number }): XpPart[] {
  const parts: XpPart[] = [{ key: 'xpFinish', xp: 100 + o.laps * 10 }];
  if (o.place <= 3) parts.push({ key: 'xpPodium', xp: [60, 40, 25][o.place - 1] });
  if (o.pb) parts.push({ key: 'xpPb', xp: 40 });
  if (o.medalSteps > 0) parts.push({ key: 'xpMedal', xp: 60 * o.medalSteps });
  return parts;
}

export const colorPick = (): EngineColor => {
  const id = load<string>('engineColor', 'std');
  const c = ENGINE_COLORS.find((x) => x.id === id) ?? ENGINE_COLORS[0];
  return c.level <= currentLevel().level ? c : ENGINE_COLORS[0];
};
