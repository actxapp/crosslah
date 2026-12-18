// Adding crosslah to the home screen: which way this device can do it, and when to invite (once per device).
// The only thing kept is the flag `bp.install` on this device; nothing about it is sent anywhere.

export type InstallWay = 'installed' | 'prompt' | 'ios' | 'inapp' | 'android-menu' | 'mac-safari' | 'none';

/** Browsers inside other apps (Facebook, Instagram, Line, Telegram, WeChat, TikTok, Snapchat, Android web views) cannot install. */
const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|Line\/|Telegram|MicroMessenger|TikTok|musical_ly|Snapchat|; wv\)/i;

/** touch: navigator.maxTouchPoints (an iPad in desktop mode says "Macintosh" but has touch). */
export function installWay(ua: string, o: { canPrompt: boolean; standalone: boolean; touch: number }): InstallWay {
  if (o.standalone) return 'installed';
  if (IN_APP.test(ua)) return 'inapp';
  if (o.canPrompt) return 'prompt';
  const mac = /Macintosh/.test(ua);
  if (/iPhone|iPad|iPod/.test(ua) || (mac && o.touch > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android-menu';
  const v = /Version\/(\d+)/.exec(ua);
  if (mac && v && Number(v[1]) >= 17 && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua)) return 'mac-safari';
  return 'none';
}

/** otherPopupThisVisit: the location popup showed in this visit (one popup per visit). */
export function shouldInvite(o: { asked: boolean; way: InstallWay; otherPopupThisVisit: boolean; home: boolean; ready: boolean }): boolean {
  return !o.asked && !o.otherPopupThisVisit && o.home && o.ready && o.way !== 'installed' && o.way !== 'none';
}

// ---------- the browser's own install box (Chrome, Edge, Samsung Internet) ----------
type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
let deferred: BIPEvent | null = null;
let installedNow = false;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());

/** Call once before the app mounts: the event can fire before React is ready. */
export function listenInstall() {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BIPEvent; tell(); });
  addEventListener('appinstalled', () => { deferred = null; installedNow = true; tell(); });
}
export const canPrompt = () => deferred !== null;
export const isStandalone = () =>
  installedNow || matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
export function onInstallChange(fn: () => void) { subs.add(fn); return () => { subs.delete(fn); }; }

export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const e = deferred;
  if (!e) return 'unavailable';
  deferred = null; // the event can be used once
  try {
    await e.prompt();
    const { outcome } = await e.userChoice;
    tell();
    return outcome;
  } catch {
    tell();
    return 'unavailable';
  }
}

/** This device's way right now. */
export const currentWay = () =>
  installWay(navigator.userAgent, { canPrompt: canPrompt(), standalone: isStandalone(), touch: navigator.maxTouchPoints ?? 0 });
