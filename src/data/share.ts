import { SITE_URL } from '../config';
import { t } from '../strings';

export type ShareResult = 'shared' | 'copied' | 'failed' | 'cancelled';

export async function shareTime(timeText: string | null, custom?: string): Promise<ShareResult> {
  const text = custom ?? (timeText ? t('shareText', { time: timeText }) : t('tagline'));
  const url = `${SITE_URL}?ref=share`; // delningar från spelet räknas för sig
  const data = { title: t('shareTitle'), text, url };
  try {
    if (navigator.share) {
      await navigator.share(data);
      return 'shared';
    }
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return 'cancelled';
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return 'copied';
  } catch {
    return 'failed';
  }
}

export async function copyLink(): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(location.href);
    return true;
  } catch {
    // webbläsare som nekar urklipp: äldre sättet via en markerad textruta
    const el = document.createElement('textarea');
    el.value = location.href;
    el.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px;';
    document.body.appendChild(el);
    el.select();
    el.setSelectionRange(0, el.value.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* går inte heller */ }
    el.remove();
    return ok;
  }
}
