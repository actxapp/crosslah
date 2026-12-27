import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import maplibregl, { type GeoJSONSource, type Map as MLMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useApp, useTypical } from '../lib/store';
import { Level, Pills, Updated } from '../ui';
import { MAP_STYLE } from '../lib/mapstyle';
import type { Crossing } from '../lib/types';
import { getHere, onHere, ring } from '../lib/here';
import { CROSSING_WORDS } from '../lib/i18n-crossing';
import shapesDoc from '../data/route-shapes.json';

const SHAPES: Record<string, number[][]> = shapesDoc.shapes;
import { liveBusPoints } from './Advisories';
import { RouteList } from './Routes';

const STYLE_LIGHT = (import.meta.env.VITE_MAP_STYLE_LIGHT as string) || MAP_STYLE.light;
const STYLE_DARK = (import.meta.env.VITE_MAP_STYLE_DARK as string) || MAP_STYLE.dark;
const LEVEL_COLORS = { light: ['#8d99a8', '#1f8a5b', '#4d8326', '#b88400', '#b84a0a', '#a11717'], dark: ['#6b7787', '#3fc489', '#9bd25a', '#f2c94c', '#ff9a4a', '#ff6b6b'] };
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

export default function MapView() {
  const { network, routes, snapshot, stops, theme, direction, t, n, zone, lang } = useApp();
  const cw = CROSSING_WORDS[lang];
  const here = useSyncExternalStore(onHere, getHere); // this phone's own position, only while sharing is on
  const typical = useTypical();
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const [styleTick, setStyleTick] = useState(0);
  const [routeFilter, setRouteFilter] = useState('all');
  const [crossFilter, setCrossFilter] = useState<'all' | 'causeway' | 'second_link'>('all');
  const [pickOpen, setPickOpen] = useState(false);
  const inCross = (c: string) => crossFilter === 'all' || c === crossFilter;
  const [sel, setSel] = useState<string | null>(null);

  // map instance (created once)
  useEffect(() => {
    if (!el.current || map.current) return;
    const m = new maplibregl.Map({
      container: el.current,
      style: theme === 'dark' ? STYLE_DARK : STYLE_LIGHT,
      center: [103.7, 1.4],
      zoom: 10.3,
      // OSM (ODbL) and OpenMapTiles require visible attribution on the map; the style supplies the text. One control
      // only (added below, always open): the built-in one showed the same credits a second time.
      attributionControl: false,
      dragRotate: false,
      // one finger scrolls the page to the route list under the map; two move the map (v1.6.9)
      cooperativeGestures: true,
      locale: { 'CooperativeGesturesHandler.MobileHelpText': t.mapTouch, 'CooperativeGesturesHandler.WindowsHelpText': t.mapWheel('Ctrl'), 'CooperativeGesturesHandler.MacHelpText': t.mapWheel('⌘') },
    });
    m.addControl(new maplibregl.AttributionControl({ compact: false }), 'top-right'); // stays visible
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    // every time a style finishes loading (first load and after setStyle) re-add our sources + layers
    m.on('style.load', () => {
      const dark = themeRef.current === 'dark';
      m.addSource('routes', { type: 'geojson', data: EMPTY });
      m.addSource('places', { type: 'geojson', data: EMPTY });
      m.addSource('stops', { type: 'geojson', data: EMPTY });
      m.addSource('buses', { type: 'geojson', data: EMPTY });
      m.addSource('here', { type: 'geojson', data: EMPTY });
      // how sure the phone is of its position, under everything else
      m.addLayer({ id: 'here-acc', type: 'fill', source: 'here', paint: { 'fill-color': dark ? '#6aa8ff' : '#1f5fc4', 'fill-opacity': 0.16 } });
      m.addLayer({ id: 'routes', type: 'line', source: 'routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-opacity': 0.8 } });
      m.addLayer({ id: 'places-fill', type: 'fill', source: 'places', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['get', 'has'], 0.55, 0.15] } });
      m.addLayer({ id: 'places-line', type: 'line', source: 'places', paint: { 'line-color': ['get', 'color'], 'line-width': 1.2 } });
      m.addLayer({
        id: 'stops', type: 'circle', source: 'stops',
        filter: ['any', ['==', ['get', 'tier'], 1], ['>=', ['zoom'], 13]], // Tier 1 always; Tier 2 from zoom 13
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 4, 15, 9],
          'circle-color': ['get', 'color'],
          'circle-opacity': ['case', ['get', 'has'], 1, 0.45],
          'circle-stroke-width': 1.5,
          'circle-stroke-color': dark ? '#0f1722' : '#ffffff',
        },
      });
      m.addLayer({
        id: 'stop-labels', type: 'symbol', source: 'stops', minzoom: 12.5,
        layout: { 'text-field': ['get', 'label'], 'text-size': 11, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-optional': true },
        paint: { 'text-color': dark ? '#e6edf5' : '#13263d', 'text-halo-color': dark ? '#0f1722' : '#ffffff', 'text-halo-width': 1.2 },
      });
      // live LTA bus positions (160/170/170X/950): a dot per bus, coloured by how full it is, number from zoom 12
      m.addLayer({
        id: 'buses', type: 'circle', source: 'buses',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 3.5, 15, 7],
          'circle-color': ['match', ['get', 'load'], 'LSD', LEVEL_COLORS[dark ? 'dark' : 'light'][5], 'SDA', LEVEL_COLORS[dark ? 'dark' : 'light'][3], LEVEL_COLORS[dark ? 'dark' : 'light'][1]],
          'circle-stroke-width': 2,
          'circle-stroke-color': dark ? '#e6edf5' : '#13263d',
        },
      });
      m.addLayer({
        id: 'bus-labels', type: 'symbol', source: 'buses', minzoom: 12,
        layout: { 'text-field': ['get', 'svc'], 'text-size': 10, 'text-offset': [0, -1.1], 'text-anchor': 'bottom', 'text-optional': true },
        paint: { 'text-color': dark ? '#e6edf5' : '#13263d', 'text-halo-color': dark ? '#0f1722' : '#ffffff', 'text-halo-width': 1.2 },
      });
      setStyleTick((x) => x + 1);
    });
    for (const layer of ['stops', 'places-fill']) {
      m.on('click', layer, (e) => { const id = e.features?.[0]?.properties?.id; if (id) setSel(String(id)); });
      m.on('mouseenter', layer, () => (m.getCanvas().style.cursor = 'pointer'));
      m.on('mouseleave', layer, () => (m.getCanvas().style.cursor = ''));
    }
    map.current = m;
    return () => { m.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // theme change: swap style; camera (center/zoom) is kept by setStyle; layers come back on style.load
  const firstTheme = useRef(theme);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (firstTheme.current === theme) return;
    firstTheme.current = theme;
    m.setStyle(theme === 'dark' ? STYLE_DARK : STYLE_LIGHT);
  }, [theme]);

  const colors = LEVEL_COLORS[theme];
  const data = useMemo(() => {
    if (!network) return null;
    const places: GeoJSON.Feature[] = [];
    const stopPts: GeoJSON.Feature[] = [];
    for (const f of network.zones.features) {
      const p = f.properties;
      if (p.dir !== 'both' && p.dir !== direction) continue;
      if (p.kind === 'stop') {
        const s = stops?.stops[p.id];
        const lvl = s?.[1] ?? 0;
        stopPts.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lng, p.lat] }, properties: { id: p.id, tier: p.tier, has: !!lvl, color: colors[lvl], label: n(p.name) } });
      } else if (['ciq_departure', 'ciq_arrival', 'bridge'].includes(p.kind)) {
        const lvl = snapshot?.zones[p.id]?.[1] ?? 0;
        places.push({ type: 'Feature', geometry: f.geometry, properties: { id: p.id, has: !!lvl, color: colors[lvl] } });
      }
    }
    const lines: GeoJSON.Feature[] = [];
    for (const r of routes?.routes ?? []) {
      if (!inCross(r.crossing) || (routeFilter !== 'all' && r.id !== routeFilter)) continue;
      const pat = r.patterns.find((p) => p.dir === direction && p.variant === 'default');
      if (!pat) continue;
      // road-following line (OpenStreetMap / OSRM, tools/route-shapes.mjs); straight stop-to-stop line if missing
      const coords = (SHAPES[`${r.id}|${direction}`] as number[][] | undefined)
        ?? pat.calls.map((c) => zone(c.z)).filter(Boolean).map((z) => [z!.lng, z!.lat]);
      lines.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: { id: r.id, color: r.color } });
    }
    const shown = new Set(lines.map((l) => l.properties?.id));
    const buses = liveBusPoints(stops, direction).filter((f) => shown.has(f.properties?.svc));
    return { places, stopPts, lines, buses };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [network, routes, snapshot, stops, direction, routeFilter, crossFilter, colors, n, zone]);

  // a filter change frames what is left on the map
  useEffect(() => {
    const m = map.current;
    const pts = (data?.lines ?? []).flatMap((l) => (l.geometry as GeoJSON.LineString).coordinates);
    if (!m || !pts.length || (crossFilter === 'all' && routeFilter === 'all')) return;
    const b = new maplibregl.LngLatBounds(pts[0] as [number, number], pts[0] as [number, number]);
    for (const p of pts) b.extend(p as [number, number]);
    m.fitBounds(b, { padding: 40, maxZoom: 14, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 600 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crossFilter, routeFilter]);

  const visible = (routes?.routes ?? []).filter((r) => inCross(r.crossing) && r.patterns.some((p) => p.dir === direction));
  const groups: [string, typeof visible][] = [
    [`${t.crossBorder} · ${t.causeway}`, visible.filter((r) => r.kind === 'cross_border' && r.crossing === 'causeway')],
    [`${t.crossBorder} · ${t.second_link}`, visible.filter((r) => r.kind === 'cross_border' && r.crossing === 'second_link')],
    [t.connectors, visible.filter((r) => r.kind === 'connector')],
  ];

  useEffect(() => {
    const m = map.current;
    if (!m || !data || !m.getSource('stops')) return;
    (m.getSource('routes') as GeoJSONSource).setData({ type: 'FeatureCollection', features: data.lines });
    (m.getSource('places') as GeoJSONSource).setData({ type: 'FeatureCollection', features: data.places });
    (m.getSource('stops') as GeoJSONSource).setData({ type: 'FeatureCollection', features: data.stopPts });
    (m.getSource('buses') as GeoJSONSource).setData({ type: 'FeatureCollection', features: data.buses });
  }, [data, styleTick]);

  // you are here: a dot with an accuracy circle, drawn and moved on the phone. The map itself never moves by itself
  const pin = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    (m.getSource('here') as GeoJSONSource | undefined)?.setData(here ? { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring(here)] } } : EMPTY);
    if (!here) { pin.current?.remove(); pin.current = null; return; }
    if (!pin.current) {
      const dot = document.createElement('div');
      dot.className = 'here-dot';
      pin.current = new maplibregl.Marker({ element: dot }).setLngLat([here.lng, here.lat]).addTo(m);
    } else pin.current.setLngLat([here.lng, here.lat]);
    const el = pin.current.getElement();
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', cw.mapYou);
  }, [here, styleTick, cw]);
  const toMe = () => here && map.current?.easeTo({ center: [here.lng, here.lat], zoom: Math.max(map.current.getZoom(), 13), duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 600 });

  const z = sel ? zone(sel) : undefined;
  const s = sel ? stops?.stops[sel] : undefined;
  const zl = sel ? snapshot?.zones[sel] : undefined;
  const sheet = z ? (
        <section key={z.id} className="sheet" aria-live="polite">
          <button className="close" type="button" onClick={() => setSel(null)} aria-label="Close">×</button>
          <h2>{n(z.name)}</h2>
          {z.kind === 'stop' ? (
            <p>
              <Level level={s?.[1]} typical={typical[z.id]} />
              {s?.[0] != null ? ` · ${s[0]} ${t.waiting}` : ''}
              {s?.[2] != null ? ` · ${t.typicalWait} ${Math.round(s[2])} ${t.min}` : ''}
            </p>
          ) : (
            <p><Level level={zl?.[1]} typical={typical[z.id]} />{zl?.[2] != null ? ` · ~${Math.round(zl[2])} ${t.min}` : ''}</p>
          )}
          {z.lta ? <p className="muted small">LTA {z.lta}</p> : null}
        </section>
      ) : null;
  return (
    <div className="view map-view">
      <h1 className="sr-only">{t.map}</h1>
      <div className="map-bar">
        <div className="map-filters">
          <Pills<'all' | Crossing> label={t.mapCrossing} value={crossFilter} onChange={(x) => { setCrossFilter(x); setRouteFilter('all'); }}
            options={[{ v: 'all', label: t.mapAll }, { v: 'causeway', label: t.causeway }, { v: 'second_link', label: t.second_link }]} />
          <button type="button" className={`route-pick${routeFilter !== 'all' ? ' on' : ''}`} aria-expanded={pickOpen} aria-controls="route-panel" onClick={() => setPickOpen(!pickOpen)}>
            {routeFilter === 'all' ? t.mapAllRoutes : <><i className="route-dot" style={{ background: routes?.routes.find((r) => r.id === routeFilter)?.color }} aria-hidden="true" />{routeFilter}</>}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
        </div>
        {pickOpen ? (
          <div id="route-panel" className="route-panel" role="group" aria-label={t.routes}>
            <div className="chips"><button type="button" aria-pressed={routeFilter === 'all'} onClick={() => { setRouteFilter('all'); setPickOpen(false); }}>{t.mapAllRoutes}</button></div>
            {groups.filter(([, rs]) => rs.length).map(([label, rs]) => (
              <section key={label}>
                <h2 className="chip-label">{label} <span>{rs.length}</span></h2>
                <div className="chips route-chips">
                  {rs.map((r) => (
                    <button key={r.id} type="button" aria-pressed={routeFilter === r.id} aria-label={`${r.id}, ${r.operator}`} title={r.operator}
                      onClick={() => { setRouteFilter(r.id); setPickOpen(false); }}>
                      <i className="route-dot" style={{ background: r.color }} aria-hidden="true" />{r.id}
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : null}
        <Updated at={snapshot?.generated_at} />
      </div>
      <div className="map-wrap">
        <div ref={el} className="map" />
        {here ? (
          <button type="button" className="map-me" onClick={toMe} aria-label={cw.mapMe} title={cw.mapMe}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="2" className="dot" /><path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" /></svg>
          </button>
        ) : null}
        {sheet}
      </div>
      <div className="map-legend" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((l) => <span key={l}><i style={{ background: colors[l] }} />{t.level[l]}</span>)}
        <span><i style={{ background: colors[0], opacity: 0.5 }} />{t.noData}</span>
        <span><i className="bus-dot" style={{ background: colors[1] }} />{t.liveBus}</span>
        {here ? <span><i className="here-key" />{cw.mapYou}</span> : null}
      </div>
      <RouteList show={(r) => visible.includes(r) && (routeFilter === 'all' || r.id === routeFilter)} />
    </div>
  );
}
