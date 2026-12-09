/** m:ss.cc */
export function fmtTime(ms: number): string {
  if (!isFinite(ms) || ms <= 0) return '0:00.00';
  const total = Math.floor(ms / 10);
  const cs = total % 100;
  const s = Math.floor(total / 100) % 60;
  const m = Math.floor(total / 6000);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}
