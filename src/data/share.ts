import { SITE_URL } from '../config';
import { t } from '../strings';

export type ShareResult = 'shared' | 'copied' | 'failed' | 'cancelled';

export async function shareTime(timeText: string | null, custom?: string): Promise<ShareResult> {
  const text = custom ?? (timeText ? t('shareText', { time: timeText }) : t('tagline'));
  const data = { title: t('shareTitle'), text, url: SITE_URL };
  try {
    if (navigator.share) {
      await navigator.share(data);
      return 'shared';
    }
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return 'cancelled';
  }
  try {
    await navigator.clipboard.writeText(`${text} ${SITE_URL}`);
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
    return false;
  }
}
