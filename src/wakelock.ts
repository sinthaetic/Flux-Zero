import { BASE_URL } from './config';

/**
 * Håller skärmen tänd. Använder Screen Wake Lock API; saknas det (eller nekas det, t.ex. i vissa
 * hemskärmsappar på iOS) spelas en osynlig, ljudlös 2‑sekunders video i loop som reserv.
 * Måste startas från ett tryck (användargest).
 */
class WakeLock {
  private sentinel: WakeLockSentinel | null = null;
  private video: HTMLVideoElement | null = null;
  private wanted = false;

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (this.wanted && !document.hidden) void this.acquire();
    });
  }

  async enable(): Promise<void> {
    this.wanted = true;
    await this.acquire();
  }

  disable(): void {
    this.wanted = false;
    void this.sentinel?.release();
    this.sentinel = null;
    this.video?.pause();
  }

  private async acquire(): Promise<void> {
    if ('wakeLock' in navigator) {
      try {
        if (!this.sentinel || this.sentinel.released) {
          this.sentinel = await navigator.wakeLock.request('screen');
          this.sentinel.addEventListener('release', () => {
            if (this.wanted && !document.hidden) void this.acquire();
          });
        }
        // Även om API:t lyckas: kör reserven i hemskärmsläge på iOS där API:t inte alltid håller
        if (!(navigator as unknown as { standalone?: boolean }).standalone) return;
      } catch {
        /* faller igenom till videon */
      }
    }
    this.playFallback();
  }

  private playFallback(): void {
    if (!this.video) {
      const v = document.createElement('video');
      v.src = `${BASE_URL}nosleep.mp4`;
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.setAttribute('aria-hidden', 'true');
      v.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.01;pointer-events:none;';
      document.body.appendChild(v);
      this.video = v;
    }
    void this.video.play().catch(() => undefined);
  }
}

export const wakeLock = new WakeLock();
