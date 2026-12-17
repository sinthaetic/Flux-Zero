import { load } from '../storage';
import type { StringKey } from '../strings';

/**
 * Medaljtider per bana, räknade på bästa varvet. Utgångspunkten är ett varv av en datorförare på svår nivå
 * med standardskeppet och utan hemliga vägar; medaljerna är andelar av den tiden.
 */
export type LapMedal = 'flux' | 'gold' | 'silver' | 'bronze' | 'none';
export const LAP_MEDALS: Exclude<LapMedal, 'none'>[] = ['flux', 'gold', 'silver', 'bronze'];

const REF_MS: Record<string, number> = {
  neon: 41336, sun: 34653, dusk: 38003, cyber: 36067, abyss: 70945, cryo: 74044, mecha: 61089, kaiten: 52465,
};
const K: Record<Exclude<LapMedal, 'none'>, number> = { flux: 0.87, gold: 0.95, silver: 1.07, bronze: 1.25 };

export const MEDAL_ICONS: Record<LapMedal, string> = { flux: '💠', gold: '🥇', silver: '🥈', bronze: '🥉', none: '' };
export const MEDAL_NAMES: Record<LapMedal, StringKey> = { flux: 'medalFlux', gold: 'medalGold', silver: 'medalSilver', bronze: 'medalBronze', none: 'medalNone' };

/** Gränstid för en medalj (avrundad uppåt till tiondelar, så att visad tid räcker). */
export function medalMs(track: string, m: Exclude<LapMedal, 'none'>): number {
  const ref = REF_MS[track];
  return ref ? Math.ceil((ref * K[m]) / 100) * 100 : 0;
}

export function lapMedal(track: string, ms: number): LapMedal {
  if (!isFinite(ms) || !REF_MS[track]) return 'none';
  for (const m of LAP_MEDALS) if (ms <= medalMs(track, m)) return m;
  return 'none';
}

/** Nästa medalj att jaga, eller null när alla är tagna. */
export function nextMedal(track: string, ms: number): { medal: Exclude<LapMedal, 'none'>; ms: number } | null {
  if (!REF_MS[track]) return null;
  const have = lapMedal(track, ms);
  const i = have === 'none' ? LAP_MEDALS.length : LAP_MEDALS.indexOf(have);
  if (i === 0) return null;
  const m = LAP_MEDALS[i - 1];
  return { medal: m, ms: medalMs(track, m) };
}

export const rank = (m: LapMedal): number => (m === 'none' ? 0 : LAP_MEDALS.length - LAP_MEDALS.indexOf(m));

export const bestKeyFor = (track: string): string => (track === 'neon' ? 'best' : `best.${track}`);
export const bestFor = (track: string): number => load<number>(bestKeyFor(track), Infinity) ?? Infinity;
