# Driving times, route lines, live cameras — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Realistic road + checkpoint driving estimates with an admin TomTom check, road-following route lines, and a live-feeling camera view.

**Architecture:** The driving model becomes a pure function (`apps/web/src/lib/drive.ts`) fed by data the app already polls plus two new LTA-derived road routes (Causeway bus bridge minutes) stored through `ingest_road`. Route lines are generated once by a Node tool into a JSON file the map lazy-loads. Cameras get a `LiveFrame` component (cross-fade + live tag) reused by the grid, the drive card and the viewer.

**Tech Stack:** React 19 + Vite, MapLibre, Cloudflare Worker (TypeScript), Supabase Postgres, vitest (root), Node 24 tools.

**Spec:** `docs/superpowers/specs/2026-12-16-driving-routes-cameras-design.md`

## Global Constraints
- TomTom: never stored, never fetched server-side, never shown to users; key only in the owner's localStorage (`bp.tomtom`), attribution "© TomTom".
- Driving constants (verbatim): road slow penalty 8 min/km (non-expressway only); C0 Causeway SG→JB 10, JB→SG 12, Second Link 8 / 10; checkpoint term C0 × F^1.3 × L; L = (live/usual bus-bridge min)^0.6 clamped 0.7–2.5; JB→SG road A0 Causeway 10, Second Link 12; JB-side factor clamp 0.8–4; motorbike road × 0.8, checkpoints × 0.6; range total × [0.8, 1.35] rounded to 5 min.
- Official-sources rule: LTA DataMall, data.gov.my, OpenStreetMap/OSRM (ODbL, credited) only.
- No commits: the owner commits and pushes themselves (overrides the skill's commit steps).
- Free Worker plan: ≤ 50 subrequests per cron run, small CPU.
- New copy in en/ms/zh/ta; ms/zh/ta machine-drafted.

## Review Focus
- Missing inputs (no history yet, no road reading, stale advisories) → estimate still renders from the typical week, labelled "typical", never NaN or 0.
- Loop service 950 on the bridge listed in both directions → counted once, in the direction of its soonest stop (test in Task 1).
- Second Link has no bus or JB-side data → estimate uses F only and says "fewer live signals".
- Camera with no new frame for > 10 min → tag turns grey "last frame N min ago", no "LIVE".
- OSRM unreachable or route with < 2 waypoints → tool keeps the previous line / straight fallback, never writes an empty file.

---

### Task 1: Causeway bus-bridge minutes (Worker + DB)

**Files:** Modify `workers/edge/src/index.ts` (pollBusLoad); Create migration `supabase/migrations/<ts>_bridge_bus.sql`.

**Interfaces:** Produces road routes `cw_bus_sg_jb`, `cw_bus_jb_sg` in `snapshot.road` as `[minutes now, usual|null, epoch]`.

- [ ] Migration: `ingest_road` accepts keys `bke_woodlands`, `aye_tuas`, `cw_bus_sg_jb`, `cw_bus_jb_sg` (1–300); only rewrites `road_incidents` when `p ? 'incidents'`.
- [ ] Worker: `bridgeMinutes(rows): { sg_jb?: number; jb_sg?: number }` — buses inside the bridge box (lat 1.4485–1.463, lng 103.76–103.775), each assigned to the code it reaches soonest; sg_jb uses ETA to 46211, jb_sg ETA to 46109; value = median ETA minutes (≥ 1 bus). Call `ingest_road` with `{ routes }` only.
- [ ] Verify: force publish, then `select route, minutes from road_samples where route like 'cw_bus%' order by at desc limit 4` returns rows; anon function list unchanged.

### Task 2: Pure driving model + tests

**Files:** Create `apps/web/src/lib/drive.ts`, `apps/web/src/lib/drive.test.ts`; Modify `apps/web/src/views/Home.tsx` (useDriveEstimate, DriveCard).

**Interfaces:** `estimateDrive(i: DriveInputs): DriveEstimate` where
`DriveInputs = { crossing: Crossing; direction: Direction; mode: 'car'|'moto'; F: number|null; roadNow: number|null; slowKmLocal: number|null; jbKmh: [number, number|null]|null; bridge: [number, number|null]|null }`,
`DriveEstimate = { lo: number; hi: number; road: number; checkpoints: number; level: 1|2|3; live: string[] }`.

- [ ] Tests (`npx vitest run apps/web/src/lib/drive.test.ts`): quiet hour (F=1, Causeway SG→JB, road 10, no queue) → lo 15, hi 25; Friday peak (F=4, road 25, slowKmLocal 2) → hi ≥ 120; moto < car for same inputs; all-null inputs → finite numbers, live = []; Second Link JB→SG uses √F for road.
- [ ] Implement per Global Constraints; F from `ciq_typical` (departure + arrival CIQ zones of the crossing/direction, now ÷ weekly min); slowKmLocal from advisories queue excluding expressway roads; level from total ÷ quiet-hour total (<1.6 smooth, <2.6 busy, else jammed).
- [ ] DriveCard shows range + "Road ~X · Checkpoints & bridge ~Y" and which live signals were used.
- [ ] How page section rewritten in en/ms/zh/ta.

### Task 3: Admin TomTom check page

**Files:** Create `apps/web/src/views/Check.tsx`; Modify `apps/web/src/App.tsx` (route `#/check`, not in nav).

- [ ] Key input saved to localStorage `bp.tomtom`; four trips (points in the component) fetched from `https://api.tomtom.com/routing/1/calculateRoute/{a}:{b}/json?traffic=true` in the browser; table: TomTom time, delay, our road, our checkpoints, our range. "© TomTom" shown.
- [ ] Verify in browser with the key from `.dev.vars` typed in (not committed).

### Task 4: Road-following route lines

**Files:** Create `tools/route-shapes.mjs`, `apps/web/src/data/route-shapes.json`; Modify `apps/web/src/views/MapView.tsx`, `apps/web/src/legal/credits.ts`.

**Interfaces:** JSON `{ generated_at, source, shapes: { "<route>|<dir>": [[lng, lat], ...] } }` (5 decimals, ~10 m simplification).

- [ ] Tool: LTA routes use BusRoutes + BusStops coordinates as waypoints; others use pattern call zones from `routes.json` + `network.json`; OSRM `route/v1/driving` (≤ 1 req/s, ≤ 25 waypoints per request, stitched); keeps the old shape on failure.
- [ ] Map uses the shape when present, else the straight line. Credits: "Route lines derived from OpenStreetMap data (ODbL), routed with OSRM."
- [ ] Verify: screenshot shows 170 along Bukit Timah Rd / Woodlands Rd, CW1 along the BKE.

### Task 5: Live camera view

**Files:** Create `apps/web/src/views/LiveFrame.tsx`; Modify `apps/web/src/views/Cameras.tsx`, `apps/web/src/views/Home.tsx` (DriveCard thumbnail), `apps/web/src/styles.css`, i18n.

**Interfaces:** `<LiveFrame src: string|null; at: string|null; label?: string />` — keeps the previous image under the new one and fades in on load; tag "LIVE · {s}s ago" (pulsing) or grey "last frame {m} min ago" when > 10 min.

- [ ] Grid of all cameras for the direction, LiveFrame tiles; viewer: swipe/arrow keys between cameras, live by default, "Last hour" timelapse slider (auto-plays once). Respect `prefers-reduced-motion` (no pulse, no fade).
- [ ] Verify: frames swap without flashing when cameras.json updates; keyboard ←/→ works; no console errors.
