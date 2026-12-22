const ua = navigator.userAgent;

export const isIOS =
  /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isAndroid = /Android/i.test(ua);
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
/** TV-läge: Android/Google TV-webbläsare, vår TV-app (adressen har ?tv) eller enhet utan pekare. */
export const isTV =
  /CrKey|Android TV|GoogleTV|SMART-TV|SmartTV|AFT[A-Z]|BRAVIA|Tizen|Web0S|HbbTV|Large Screen/i.test(ua) ||
  new URLSearchParams(location.search).has('tv') ||
  matchMedia('(pointer: none)').matches;
export const isStandalone =
  matchMedia('(display-mode: standalone)').matches ||
  matchMedia('(display-mode: fullscreen)').matches ||
  (navigator as unknown as { standalone?: boolean }).standalone === true;

/** Känner igen inbyggda webbläsare (Instagram, Snapchat, Facebook, TikTok …). */
export function detectInAppBrowser(): string | null {
  if (isTV) return null; // vår egen TV-app är en WebView – inget att varna för
  const m = ua.match(/Instagram|FBAN|FBAV|FB_IAB|Snapchat|TikTok|musical_ly|BytedanceWebview|LinkedInApp|Pinterest|Twitter|\bLine\//i);
  if (m) return m[0];
  if (/; wv\)/.test(ua)) return 'webview';
  return null;
}

/** Webbläsare där guidens vanliga hemskärmsinstruktion (Safari på iPhone, Chrome på Android) inte stämmer. */
export const isOtherIosBrowser = isIOS && (/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|Ddg\/|Brave/i.test(ua) || 'brave' in navigator);
export const isOtherAndroidBrowser = isAndroid && (/SamsungBrowser|Firefox|OPR|EdgA|YaBrowser|DuckDuckGo|Ddg\/|MiuiBrowser|UCBrowser/i.test(ua) || 'brave' in navigator);

/** Safari från iOS 26 gömmer Dela bakom ••• bredvid adressfältet (systemversionen i UA är fryst, Version/ stämmer). */
export const safariDots = isIOS && !isOtherIosBrowser && Number(ua.match(/Version\/(\d+)/)?.[1] ?? 0) >= 26;

/** Skärmvinkel 0/90/180/270 (hanterar äldre iOS). */
export function screenAngle(): number {
  const a = screen.orientation?.angle;
  if (typeof a === 'number') return a;
  const w = (window as unknown as { orientation?: number }).orientation;
  return typeof w === 'number' ? (w + 360) % 360 : 0;
}
