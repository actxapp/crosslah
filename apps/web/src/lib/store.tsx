import { applyFrame, readTabs, type LookId, type TabPref } from './looks';
import type { LookNow } from '../looks';
import { switcher } from '../looks/load';
import type { Pieces } from '../looks/types';
import { keptList, listPath, listStale, oneTimer } from './lists';
import { shared } from './once';
import { withPlainName } from './places';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DICTS, type Lang, type Named, type T } from './i18n';
import { phone } from './phone';
import { BUILD_ID } from './update';
import type { AdvisoriesDoc, CamerasDoc, CommunityDoc, Crossing, Direction, FxDoc, HistoryDoc, Mode, Network, RoutesDoc, Snapshot, StopsDoc, ZoneProps } from './types';

export const DATA_BASE = (import.meta.env.VITE_DATA_BASE as string | undefined) ?? '/data';

// ---------- kept on the phone (lib/phone.ts never throws) ----------
export function lsGet<V>(k: string, d: V): V {
  try {
    const v = phone.getItem(k);
    return v === null ? d : (JSON.parse(v) as V);
  } catch {
    return d;
  }
}
export const lsSet = (k: string, v: unknown) => phone.setItem(k, JSON.stringify(v));
const lsDrop = (k: string) => phone.removeItem(k);

// ---------- theme ----------
export type ThemePref = 'light' | 'dark' | 'system';
function readThemePref(): ThemePref {
  const v = phone.getItem('bp.theme');
  return v === 'light' || v === 'dark' ? v : 'system';
}
function resolveTheme(p: ThemePref): 'light' | 'dark' {
  if (p !== 'system') return p;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** saved as plain text, like the theme: index.html's script reads them before the app is there */
const rawGet = phone.getItem, rawSet = phone.setItem;

// ---------- polling while visible ----------
export async function getJson<V>(path: string): Promise<V> {
  const res = await fetch(`${DATA_BASE}/${path}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return res.json() as Promise<V>;
}
type LiveDoc = { snapshot: Snapshot | null; stops: StopsDoc | null; cameras: CamerasDoc | null; advisories: AdvisoriesDoc | null; community?: CommunityDoc | null };

/** Polls one published JSON file while the page is visible. `failed` = the last fetch failed. */
export function usePolled<V>(path: string, everyMs: number): [V | null, boolean, number] {
  const [v, setV] = useState<V | null>(() => lsGet<V | null>(`bp.cache.${path}`, null));
  const [failed, setFailed] = useState(false);
  const [polledAt, setPolledAt] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let busy = false;
    const tick = async () => {
      if (document.visibilityState === 'visible') {
        busy = true;
        try {
          const j = await getJson<V>(path);
          if (!stopped) {
            setV(j);
            setFailed(false);
            lsSet(`bp.cache.${path}`, j);
          }
        } catch {
          // keep last value; staleness is shown
          if (!stopped) setFailed(true);
        } finally {
          busy = false;
        }
      }
      if (stopped) return;
      setPolledAt(Date.now());
      timer = setTimeout(tick, everyMs);
    };
    const onVis = () => {
      // a fetch still in flight will schedule the next one itself; starting another would double the polling
      if (document.visibilityState === 'visible' && !busy) {
        clearTimeout(timer);
        void tick();
      }
    };
    void tick();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [path, everyMs]);
  return [v, failed, polledAt];
}

/** A list that rarely changes (lists.ts): kept on the phone, downloaded again only when `net`, the published version the
 *  live data names, is not the kept one. `polledAt`: when the live data last answered (0: not yet). */
function useList<V extends { v: string }>(path: string, net: string | undefined, polledAt: number): [V | null, boolean] {
  const key = `bp.list.${path}`;
  const [doc, setDoc] = useState<V | null>(() => keptList<V>(lsGet<unknown>(key, null), BUILD_ID));
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [again] = useState(() => oneTimer(() => setRetry((x) => x + 1), 30_000)); // the minute's poll asks too: never two waiting
  const asked = useRef<{ net: string | undefined; tries: number }>({ net: undefined, tries: 0 });
  const busy = useRef(false);
  const v = doc?.v;
  useEffect(() => {
    if (asked.current.net !== net) asked.current = { net, tries: 0 };
    if (busy.current || !listStale({ doc, net, answered: polledAt > 0, tries: asked.current.tries })) return;
    if (doc && document.visibilityState !== 'visible') return; // the next poll in view asks
    busy.current = true;
    asked.current.tries++;
    getJson<V>(listPath(path, net)).then(
      (j) => { busy.current = false; setDoc(j); setFailed(false); lsSet(key, { b: BUILD_ID, d: j }); lsDrop(`bp.cache.${path}`); },
      () => {
        busy.current = false;
        if (asked.current.net === net) asked.current.tries--; // only an answer with another version counts as a try
        setFailed(true);
        again();
      },
    );
  }, [path, net, polledAt, retry, v]); // eslint-disable-line react-hooks/exhaustive-deps -- v stands for doc: the same version again waits for the next poll
  return [doc, failed];
}

export function useHistory(journey: string) {
  const [h, setH] = useState<HistoryDoc | null>(null);
  const got = useRef('');
  // the file is rebuilt at 5 past and the old copy may be served for 10 more minutes: a page left open asks at 26 past (v1.7.0)
  const hour = Math.floor((useApp().now - 26 * 60_000) / 3600_000);
  useEffect(() => {
    let on = true;
    shared(`history/${journey}`, 600_000, () => getJson<HistoryDoc>(`history/${journey}.json`)).then(
      (d) => { if (on) { got.current = journey; setH(d); } },
      () => { if (on && got.current !== journey) setH(null); }, // a failed refresh keeps what is there
    );
    return () => { on = false; };
  }, [journey, hour]);
  return h;
}

// ---------- favourites ----------
export type Fav = { kind: 'route' | 'option'; id: string };

interface Ctx {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: T;
  n: (x: Named | undefined) => string;
  themePref: ThemePref;
  setThemePref: (p: ThemePref) => void;
  theme: 'light' | 'dark';
  /** v2.0.0: the look on screen, its own pieces, and the tab style chosen */
  look: LookId;
  pieces: Pieces;
  setLook: (id: LookId) => void;
  /** the look whose file is on its way, and the one that would not load */
  lookBusy: LookId | null;
  lookFailed: LookId | null;
  tabs: TabPref;
  setTabs: (p: TabPref) => void;
  direction: Direction;
  /** 'manual' (the default: a tap) holds that choice for 3 h against the automatic pick; 'auto' doesn't */
  setDirection: (d: Direction, how?: 'manual' | 'auto') => void;
  /** a direction was ever chosen or picked on this phone (else Home asks once) */
  dirKnown: boolean;
  /** Settings: pick the direction from the side of the border the phone is on */
  autoDir: boolean;
  setAutoDir: (on: boolean) => void;
  network: Network | null;
  routes: RoutesDoc | null;
  snapshot: Snapshot | null;
  stops: StopsDoc | null;
  cameras: CamerasDoc | null;
  advisories: AdvisoriesDoc | null;
  community: CommunityDoc | null;
  fx: FxDoc | null;
  /** when the snapshot is next polled (epoch ms), for the refresh countdown */
  nextPoll: number;
  mode: Mode;
  /** the crossing picked this visit (board tap, Plan or Trends): every screen shows it; null = Now's quickest. Not saved. */
  crossing: Crossing | null;
  pickCrossing: (c: Crossing) => void;
  setMode: (m: Mode) => void;
  zone: (id: string) => ZoneProps | undefined;
  favs: Fav[];
  toggleFav: (f: Fav) => void;
  isFav: (f: Fav) => boolean;
  now: number;
  dataDown: boolean;
  /** the lists of places, areas and options could not be loaded at the last try */
  netFailed: boolean;
}
const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => useContext(AppCtx)!;

/** `start`: the look this visit opens with; `loadLook`: fetches another one's file (given by main.tsx, so the looks can use this store) */
export function AppProvider({ start, loadLook, children }: { start: LookNow; loadLook: (id: LookId) => Promise<Pieces>; children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = lsGet<Lang | null>('bp.lang', null);
    if (saved) return saved;
    const nl = navigator.language.toLowerCase();
    return nl.startsWith('zh') ? 'zh' : nl.startsWith('ms') ? 'ms' : nl.startsWith('ta') ? 'ta' : 'en';
  });
  const [themePref, setThemePrefState] = useState<ThemePref>(readThemePref);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => resolveTheme(readThemePref()));
  const [shown, setShown] = useState<LookNow>(start);
  const [tabs, setTabsState] = useState<TabPref>(() => readTabs(rawGet('bp.tabs')));
  const [lookBusy, setLookBusy] = useState<LookId | null>(null);
  const [lookFailed, setLookFailed] = useState<LookId | null>(null);
  const [setLook] = useState(() => switcher<Pieces>(loadLook, {
    busy: (id) => { setLookBusy(id); if (id) setLookFailed(null); },
    apply: (look, pieces) => { rawSet('bp.look', look); setShown({ look, pieces }); },
    fail: setLookFailed,
  }));
  // before the browser paints: the new look's pieces never show in the old look's colours
  useLayoutEffect(() => applyFrame({ look: shown.look, theme, tabs }, document.documentElement, document.querySelector('meta[name=theme-color]')), [shown.look, theme, tabs]);
  const [direction, setDirState] = useState<Direction>(() => lsGet<Direction>('bp.dir', 'sg_to_jb'));
  const [dirKnown, setDirKnown] = useState(() => lsGet<Direction | null>('bp.dir', null) !== null);
  const [autoDir, setAutoDirState] = useState(() => lsGet('bp.autoDir', true));
  const [favs, setFavs] = useState<Fav[]>(() => lsGet<Fav[]>('bp.favs', []));
  const [mode, setModeState] = useState<Mode>(() => { const m = lsGet<Mode>('bp.mode', 'bus'); return ['bus', 'car', 'moto', 'walk'].includes(m) ? m : 'bus'; });
  const [crossing, pickCrossing] = useState<Crossing | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(i);
  }, []);

  // live theme: follows the OS while on "system"
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const update = () => setTheme(resolveTheme(themePref));
    update();
    mq?.addEventListener('change', update);
    return () => mq?.removeEventListener('change', update);
  }, [themePref]);

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang;
    document.documentElement.dataset.lang = lang;
  }, [lang]);

  // the four per-minute files arrive as one request (/data/live.json); a part the server could not read keeps its last copy
  const [live, snapFailed, snapAt] = usePolled<LiveDoc>('live.json', 60_000);
  const last = useRef<LiveDoc>({ snapshot: null, stops: null, cameras: null, advisories: null, community: null });
  if (live) for (const k of ['snapshot', 'stops', 'cameras', 'advisories', 'community'] as const) if (live[k]) (last.current as Record<string, unknown>)[k] = live[k];
  const { snapshot, stops, cameras, advisories } = last.current;
  const community = last.current.community ?? null;
  const net = snapshot?.net ?? undefined;
  const answeredAt = live && !snapFailed ? snapAt : 0;
  const [network, netFailed] = useList<Network>('network.json', net, answeredAt);
  const [routes] = useList<RoutesDoc>('routes.json', net, answeredAt);
  const [fx] = usePolled<FxDoc>('fx.json', 3600_000);
  // nothing to show: the core files failed and there's no saved copy
  const dataDown = (!network && netFailed) || (!snapshot && snapFailed);

  const zoneMap = useMemo(() => new Map(network?.zones.features.map((f) => [f.properties.id, withPlainName(f.properties)]) ?? []), [network]);
  const isFav = useCallback((f: Fav) => favs.some((x) => x.kind === f.kind && x.id === f.id), [favs]);

  const value: Ctx = {
    lang,
    setLang: (l) => {
      setLangState(l);
      lsSet('bp.lang', l);
    },
    t: DICTS[lang],
    n: (x) => (x ? (x as Partial<Record<Lang, string>>)[lang] || x.en : ''),
    themePref,
    setThemePref: (p) => {
      setThemePrefState(p);
      rawSet('bp.theme', p);
    },
    theme,
    look: shown.look,
    pieces: shown.pieces,
    setLook,
    lookBusy,
    lookFailed,
    tabs,
    setTabs: (p) => { setTabsState(p); rawSet('bp.tabs', p); },
    direction,
    setDirection: (d, how = 'manual') => {
      setDirState(d);
      setDirKnown(true);
      lsSet('bp.dir', d);
      if (how === 'manual') lsSet('bp.dirManualAt', Date.now());
    },
    dirKnown,
    autoDir,
    setAutoDir: (on) => { setAutoDirState(on); lsSet('bp.autoDir', on); },
    network,
    routes,
    snapshot,
    stops,
    cameras,
    advisories,
    community,
    fx,
    nextPoll: snapAt ? snapAt + 60_000 : 0,
    crossing,
    pickCrossing,
    mode,
    setMode: (m) => {
      setModeState(m);
      lsSet('bp.mode', m);
    },
    zone: (id) => zoneMap.get(id),
    favs,
    toggleFav: (f) => {
      const next = isFav(f) ? favs.filter((x) => !(x.kind === f.kind && x.id === f.id)) : [...favs, f];
      setFavs(next);
      lsSet('bp.favs', next);
    },
    isFav,
    now,
    dataDown,
    netFailed,
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

/** historical typical level for this weekday+hour (used for greyed-out Tier 2 stops) */
export function useTypical(): Record<string, number> {
  const [v, setV] = useState<Record<string, number>>({});
  useEffect(() => {
    shared('history/typical', 600_000, () => getJson<{ levels: Record<string, number> }>('history/typical.json')).then((j) => setV(j.levels ?? {}), () => {});
  }, []);
  return v;
}
