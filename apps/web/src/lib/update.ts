// Forced update: every build publishes /version.json (never cached). When the server's build differs from the one
// running, the app clears the old offline copy and reloads, so everyone is on the latest crosslah.

declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';
export const APP_COMMIT: string = typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : 'local';
/** What version.json calls this build: "1.0.2+f5bdcb7". */
export const BUILD_ID = `${APP_VERSION}+${APP_COMMIT}`;

const RETRY_MS = 2 * 60_000; // after a reload that still came back old (edge not yet updated), wait before trying again
const CHECK_MS = 5 * 60_000;
const TRIED = 'bp.update.tried';

export type Tried = { id: string; at: number } | null;

/** What to do given the running build, the server's build and the last reload attempt. */
export function updateAction(current: string, remote: string | null, tried: Tried, now: number): 'none' | 'reload' | 'wait' {
  if (!remote || remote === current) return 'none';
  if (tried && tried.id === remote && now - tried.at < RETRY_MS) return 'wait';
  return 'reload';
}

function readTried(): Tried {
  try { return JSON.parse(sessionStorage.getItem(TRIED) ?? 'null') as Tried; } catch { return null; }
}

async function remoteBuild(): Promise<string | null> {
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = (await r.json()) as { id?: unknown };
    return typeof j.id === 'string' ? j.id : null;
  } catch {
    return null; // offline: keep running what we have
  }
}

const UPDATING: Record<string, string> = {
  en: 'Updating crosslah! to the latest version…',
  ms: 'Mengemas kini crosslah! ke versi terkini…',
  zh: '正在将 crosslah! 更新到最新版本…',
  ta: 'crosslah! புதிய பதிப்புக்குப் புதுப்பிக்கப்படுகிறது…',
};

let busy = false;
let hold = () => false;
/** The app does not reload itself while this says so (feedback on its way would be lost). It checks again later. */
export const holdUpdates = (f: () => boolean) => { hold = f; };
/** Reload onto the latest build: show a short notice, drop the old offline copy and service worker cache, reload. */
export async function applyUpdate(target: string): Promise<void> {
  if (busy) return;
  busy = true;
  try { sessionStorage.setItem(TRIED, JSON.stringify({ id: target, at: Date.now() })); } catch { /* ignore */ }
  const note = document.createElement('div');
  note.className = 'updating';
  note.setAttribute('role', 'status');
  note.textContent = UPDATING[document.documentElement.lang.slice(0, 2)] ?? UPDATING.en;
  document.body.appendChild(note);
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update().catch(() => {});
    if ('caches' in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  } catch { /* reload anyway */ }
  location.reload();
}

export async function checkForUpdate(): Promise<void> {
  if (busy || hold() || document.visibilityState !== 'visible') return;
  const remote = await remoteBuild();
  if (!hold() && updateAction(BUILD_ID, remote, readTried(), Date.now()) === 'reload') await applyUpdate(remote!);
}

/** Starts the checks: on open, whenever the app comes back to the screen, and every 5 minutes while it is shown. */
export function startUpdates(): void {
  setTimeout(() => void checkForUpdate(), 3000);
  setInterval(() => void checkForUpdate(), CHECK_MS);
  document.addEventListener('visibilitychange', () => void checkForUpdate());
  // A file loaded on demand (a page, the map, the sharing geofence) failed. The failure is left to show where it
  // happened (a retry message, or sharing's error state). If it failed because a new deploy removed the old build's
  // files, load the new build; offline, or on the same build, there is nothing newer to load, so no reload.
  addEventListener('vite:preloadError', () => {
    if (hold()) return; // the regular check brings the new build once nothing would be lost
    void (async () => {
      const remote = await remoteBuild();
      if (updateAction(BUILD_ID, remote, readTried(), Date.now()) === 'reload') await applyUpdate(remote!);
    })();
  });
}
