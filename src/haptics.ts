import { load, save } from './storage';

/** Vibration (Android/Chrome). iPhone stöder inte webbvibration – där görs ingenting. */
export const hapticsSupported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
let on = load<boolean>('haptics', true);
let last = 0;

export const hapticsOn = (): boolean => on;
export function setHaptics(v: boolean): void {
  on = v;
  save('haptics', v);
  if (v) buzz(25);
}

/** Korta stötar; minst 50 ms mellan anropen så de inte flyter ihop. */
export function buzz(pattern: number | number[]): void {
  if (!on || !hapticsSupported) return;
  const now = performance.now();
  if (now - last < 50) return;
  last = now;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* ignorera */
  }
}
