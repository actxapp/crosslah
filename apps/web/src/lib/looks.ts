// The one list of looks (v2.0.0). index.html's first-paint script is written from it at build time (vite.config.ts), so the
// page and the app can't drift apart. Going back for everyone is one line: DEFAULT_LOOK = 'classic'.

export type LookId = 'strait' | 'gantry' | 'answer' | 'passport' | 'shophouse' | 'dial' | 'classic';
/** glass: Classic's own bar; it can't be picked for another look */
export type TabStyle = 'bar' | 'float' | 'words' | 'round' | 'glass';
/** look: whatever the look's own style is */
export type TabPref = 'look' | 'bar' | 'float' | 'words' | 'round';

/** bg, ink: [light, dark] page and text colour before the style file is in; bar: the phone's own bar above the page, where the
 *  header is not the page's colour */
export const LOOKS: Record<LookId, { bg: [string, string]; ink: [string, string]; bar?: [string, string]; tabs: TabStyle }> = {
  strait: { bg: ['#f1f5f0', '#0f2a33'], ink: ['#0b3540', '#e7f3f4'], tabs: 'float' },
  gantry: { bg: ['#dfe4e7', '#12171b'], ink: ['#14191d', '#eef2f4'], tabs: 'bar' },
  answer: { bg: ['#ffffff', '#14120a'], ink: ['#211a00', '#fff6da'], tabs: 'words' },
  passport: { bg: ['#e6dfea', '#1c1a28'], ink: ['#232746', '#f0edf6'], bar: ['#74182a', '#4f0f1c'], tabs: 'bar' },
  shophouse: { bg: ['#eaf3ee', '#0c2421'], ink: ['#0f3b35', '#eaf6f0'], tabs: 'bar' },
  dial: { bg: ['#dcdedd', '#101316'], ink: ['#1a1c1d', '#eef1f2'], tabs: 'round' },
  classic: { bg: ['#f6f8fb', '#0f1722'], ink: ['#0e1b2b', '#e8eef5'], tabs: 'glass' },
};
export const LOOK_IDS = Object.keys(LOOKS) as LookId[];
export const DEFAULT_LOOK: LookId = 'strait';
export const TAB_PREFS: TabPref[] = ['look', 'bar', 'float', 'words', 'round'];

/** a saved choice, or null for none (a word this version does not know counts as none) */
export const readLook = (raw: string | null): LookId | null => LOOK_IDS.find((x) => x === raw) ?? null;
export const readTabs = (raw: string | null): TabPref => TAB_PREFS.find((x) => x === raw) ?? 'look';
export const tabStyle = (look: LookId, pref: TabPref): TabStyle => (pref === 'look' ? LOOKS[look].tabs : pref);

type Root = { dataset: Record<string, string | undefined> };
/** puts the look, light or dark and the tab style on the page; the style files do the rest */
export function applyFrame({ look, theme, tabs }: { look: LookId; theme: 'light' | 'dark'; tabs: TabPref }, root: Root, meta: { setAttribute(k: string, v: string): void } | null) {
  root.dataset.look = look;
  root.dataset.theme = theme;
  root.dataset.tabs = tabStyle(look, tabs);
  meta?.setAttribute('content', (LOOKS[look].bar ?? LOOKS[look].bg)[theme === 'dark' ? 1 : 0]);
}

/** The body of index.html's inline script: the same as applyFrame, before anything is drawn, plus the opening screen's two colours. */
export function firstPaint(): string {
  const table = Object.fromEntries(LOOK_IDS.map((id) => [id, [...LOOKS[id].bg, ...LOOKS[id].ink, LOOKS[id].tabs, ...(LOOKS[id].bar ?? [])]]));
  return `(function () {
        var L = ${JSON.stringify(table)}, T = ${JSON.stringify(TAB_PREFS.slice(1))};
        function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
        var look = get('bp.look'), tabs = get('bp.tabs'), pref = get('bp.theme'), r = document.documentElement;
        if (!Object.keys(L).includes(look)) look = '${DEFAULT_LOOK}';
        var dark = pref === 'dark' || (pref !== 'light' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches), l = L[look], i = dark ? 1 : 0;
        r.dataset.look = look; r.dataset.theme = dark ? 'dark' : 'light'; r.dataset.tabs = T.includes(tabs) ? tabs : l[4];
        r.style.setProperty('--sp-bg', l[i]); r.style.setProperty('--sp-ink', l[i + 2]);
        document.querySelector('meta[name=theme-color]').setAttribute('content', l[i + 5] || l[i]);
      })();`;
}
