import { load, save } from '../storage';
import { TRACKS } from './tracks';
import { SHIPS } from './shipmodels';

/** Dagens utmaning: samma för alla (UTC-datum), utan server. */
export type Rule = 'standard' | 'solo' | 'noBoost' | 'hard';
export type Medal = 'gold' | 'silver' | 'bronze' | 'none';

export interface Challenge {
  key: string; // YYYY-MM-DD (UTC)
  track: string;
  ship: string;
  weather: 'off' | 'rain';
  rule: Rule;
  laps: 1;
}

export const dateKey = (d = new Date()): string => d.toISOString().slice(0, 10);
const epochDay = (key: string): number => Math.floor(Date.parse(`${key}T00:00:00Z`) / 86400000);

function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Blandad ordning per cykel: varje bana/skepp kommer en gång per cykel, och aldrig samma två dagar i rad. */
function cycleChoice<T>(list: T[], day: number, salt: number): T {
  const n = list.length;
  const order = (c: number): T[] => {
    const rnd = mulberry32(c * 7919 + salt);
    const a = [...list];
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const c = Math.floor(day / n);
  const o = order(c);
  if (c > 0 && o[0] === order(c - 1)[n - 1]) [o[0], o[1]] = [o[1], o[0]];
  return o[((day % n) + n) % n];
}

export function challengeFor(key: string): Challenge {
  const day = epochDay(key);
  const rnd = mulberry32(day * 2654435761);
  const r = rnd();
  const rule: Rule = r < 0.34 ? 'standard' : r < 0.58 ? 'solo' : r < 0.8 ? 'noBoost' : 'hard';
  return {
    key,
    track: cycleChoice(TRACKS.map((t) => t.id as string), day, 11),
    ship: cycleChoice(SHIPS.map((s) => s.id as string), day, 29),
    weather: rnd() < 0.35 ? 'rain' : 'off',
    rule,
    laps: 1,
  };
}

/** Medalj efter placering bland dagens spelare: topp 10 % guld, 25 % silver, 50 % brons (alltid guld för plats 1). */
export function medalForRank(rank: number, total: number): Medal {
  if (rank <= Math.max(1, Math.ceil(total * 0.1))) return 'gold';
  if (rank <= Math.ceil(total * 0.25)) return 'silver';
  if (rank <= Math.ceil(total * 0.5)) return 'bronze';
  return 'none';
}
export const MEDAL_ICON: Record<Medal, string> = { gold: '🥇', silver: '🥈', bronze: '🥉', none: '🏁' };

export interface DailyStanding {
  rank: number;
  total: number;
  medal: Medal;
}
interface Progress {
  best: Record<string, number>;
  standing?: Record<string, DailyStanding>;
  streak: { last: string; n: number };
}
const load0 = (): Progress => load<Progress>('daily', { best: {}, streak: { last: '', n: 0 } });

export function dailyBest(key: string): number | null {
  return load0().best[key] ?? null;
}
export function dailyStanding(key: string): DailyStanding | null {
  return load0().standing?.[key] ?? null;
}
export function setDailyStanding(key: string, st: DailyStanding): void {
  const p = load0();
  (p.standing ??= {})[key] = st;
  for (const k of Object.keys(p.standing).sort().slice(0, -40)) delete p.standing[k];
  save('daily', p);
}
export function dailyStreak(today: string): number {
  const p = load0().streak;
  if (!p.last) return 0;
  const gap = epochDay(today) - epochDay(p.last);
  return gap <= 1 ? p.n : 0;
}

/** Registrerar ett klarat försök. Returnerar bästa tid för dagen och aktuell serie. */
export function recordDaily(key: string, ms: number): { best: number; streak: number; newBest: boolean } {
  const p = load0();
  const prev = p.best[key];
  const newBest = prev === undefined || ms < prev;
  if (newBest) p.best[key] = ms;
  // behåll bara senaste 40 dagarna
  const keys = Object.keys(p.best).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 40))) delete p.best[k];
  const gap = p.streak.last ? epochDay(key) - epochDay(p.streak.last) : Infinity;
  if (gap === 1) p.streak = { last: key, n: p.streak.n + 1 };
  else if (gap > 1) p.streak = { last: key, n: 1 };
  else if (gap === 0) p.streak = { last: key, n: Math.max(1, p.streak.n) };
  save('daily', p);
  return { best: p.best[key], streak: p.streak.n, newBest };
}
