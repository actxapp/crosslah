# Driving times, road-following routes, live cameras — design (16 Dec 2026)

Short design for three review items. Approved in conversation; item 4 (UI/UX revamp) is separate and comes as 3–4
proposals for the owner to choose from.

## Intent
Users judge crossing apps on accuracy (Checkpoint.sg reviews: "said 60–95 min, bridge was jammed"). crosslah's driving
time sits at 15–20 min because it has no checkpoint part at all; competitors show 30–150 min split into road and
counters. Map routes are straight stop-to-stop lines. Cameras feel like a photo viewer, not a live view.

## Goals
1. Driving estimate = **road to checkpoint + checkpoints & bridge**, shown as a range with its parts, built only from data
   we may use for everyone: LTA travel times, LTA speed bands into each checkpoint, LTA bus positions on the Causeway,
   BAS.MY bus speeds near JB CIQ, the LTA-calibrated typical week (`ciq_typical`).
2. A private admin check page that calls TomTom live from the owner's browser and shows it next to our numbers.
3. Every route line on the map follows the roads.
4. Cameras read as a live view: frames swap in place, a live tag with age, swipe through cameras, last hour as a timelapse.

## Non-goals / anti-goals
- No TomTom data stored, cached server-side or shown to users (TomTom T&C 11.4: no storing; no caching to serve many users).
- No claim of measuring counter queues: nobody can; it stays labelled as an estimate.
- No video: LTA publishes stills every 1–5 min.

## Approaches considered (item 2)
- A. Official data only. B. TomTom road time for everyone (carma.sg-style). C. Google Maps.
- Owner picked A + B; B as planned breaks TomTom's terms, so the owner chose **A for everyone + TomTom as an admin-only live
  check** (key typed once into the owner's own browser, kept in localStorage, never in the repo or bundle).

## Driving model (client, `useDriveEstimate`)
- F = counter factor now = `ciq_typical`(now) / weekly minimum for the crossing's departure + arrival CIQ zones
  (LTA-calibrated typical week, 1 at the quietest hour, ~3–4 at the worst).
- Road (SG → JB) = LTA expressway time (BKE / AYE) + 8 min per km of slow (< 20 km/h) non-expressway road into the SG
  checkpoint (speed bands; expressway slow-down is already inside LTA's expressway time).
- Road (JB → SG) = A0 (Causeway 10, Second Link 12) × JB-side factor: Causeway = usual / live BAS.MY speed near JB CIQ
  (clamped 0.8–4); Second Link = √F (no live data there, labelled).
- Checkpoints & bridge = C0 × F^1.3 × L. C0: Causeway SG→JB 10, JB→SG 12; Second Link 8 / 10.
  L (Causeway only) = (live / usual minutes for buses on the bridge)^0.6, clamped 0.7–2.5; buses on the bridge come from
  LTA bus positions, attributed to the direction of the stop they reach soonest. Stored as road routes
  `cw_bus_sg_jb` / `cw_bus_jb_sg` so the existing hourly baseline gives "usual".
- Motorbike: road × 0.8, checkpoints × 0.6. Range = total × [0.8, 1.35], rounded to 5 min.
- Constants (C0, exponents, 8 min/km) are calibration guesses, to be tuned with the admin TomTom check and rider reports.
  The How page explains the parts in all four languages.

## Admin check (`#/check`, unlinked)
- Four trips (Causeway / Second Link × both directions) from where our road part starts to just past the far CIQ.
- Shows TomTom travel time and delay (live, attributed "© TomTom"), our road part, our checkpoints part and our total.
- Nothing is stored or sent anywhere but TomTom.

## Route lines
- One-off tool `tools/route-shapes.mjs` writes `apps/web/src/data/route-shapes.json`.
- LTA routes (160, 170, 170X, 950): waypoints = LTA BusRoutes stop sequence (BusStops coordinates), so the line follows
  the real route. Other routes: waypoints = our pattern calls. OSRM public router (OpenStreetMap data, ODbL) snaps them
  to roads, ≤ 1 request/s; OSM bus route relations are used where mapped. Lines simplified (~10 m), lazy-loaded with the map.
- Credits: route lines derived from OpenStreetMap (ODbL), routed with OSRM.

## Live cameras
- Tiles: new frame fades over the old one; pulsing "LIVE · 40s ago" tag (grey and "last frame x min ago" when stale);
  no capture-like buttons.
- Viewer: swipe/arrow between the cameras for the chosen crossing and direction; live mode follows new frames;
  "Last hour" switches to a timelapse slider that auto-plays once, then scrubs.

## Left to the builder
- Exact TomTom route points, OSRM request batching, animation timings, copy in ms/zh/ta (machine-drafted, flagged).
