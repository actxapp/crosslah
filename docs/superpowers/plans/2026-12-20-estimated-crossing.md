# Estimated crossings + live strip Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A crossing seen only in check-ins still becomes a card (estimated where needed), and a slim strip shows the crossing being timed.

**Architecture:** All logic stays in `tracker/trip.ts` (pure, tested). `Sharing` passes the tracker's live state out through `ShareStatus`; Home renders a small strip from it. Card/list/share image read a new optional `estimated` flag.

**Tech Stack:** React + TS, Vitest, canvas story card.

**Spec:** docs/superpowers/specs/2026-12-20-estimated-crossing-design.md

## Global Constraints
- No new data sent, no wake lock, no background location; location use unchanged (no new notice).
- Estimated numbers always say "about"; F − L > 60 min → no card; a far-side fix within 20 min (MISSED_MS) of the last checkpoint/bridge sighting never ends the trip.
- Main chunk stays under 500 kB; strip words go in the main dictionary (4 languages), card words in `i18n-crossing.ts`.
- Old stored trips (no `estimated`) read as exact. Release v1.3.1, one squashed commit, review before, ask before push.

## Review Focus
- Continuous tracking (fixes outside areas between sightings) must give the same stages as v1.3.0 (20 Dec 24/12/7/14).
- A new departure sighting after a far-side fix (bounce back) must clear the far-side mark.
- Pause / direction change / renew ID while a far-side mark is set: no estimated card appears.
- Strip disappears when the trip finishes, is dropped, or sharing pauses.
- Estimated arrival of 0 min (F ≈ L) must not show "about 0 min" nonsense: end = F when F − L < 2 min.

---

### Task 1: Tracker — blind-gap midpoint, estimated finish, live state

**Files:** Modify `apps/web/src/tracker/trip.ts`; Test `apps/web/src/tracker/trip.test.ts`

**Interfaces — Produces:**
- `Trip.estimated?: boolean`; `Stage.est?: boolean` (only on the estimated arrival stage).
- `export interface LiveTrip { dir: Direction; crossing: TripCrossing; start: number; kind: 'dep'|'bridge'|'arr'; zone: string; at: number }`
- `TripTracker.live: LiveTrip | null` (last area seen and when).
- `onSide(side, now)` now records outside fixes (`lastOut = now`) whenever a trip is open, before the side check.

**Rules:**
- Blind gap: when the bridge (or arrival) is first seen, the gap since the previous area's `last` is *blind* if no outside fix fell inside it (`!(lastOut > prev.last)`). Blind gaps are split at their midpoint between the two areas; non-blind gaps stay "in between".
- Far side, no arrival: first far-side fix after L sets `far = now` (a new dep/bridge sighting clears it). Once `now − L > MISSED_MS` (in `onSide` or `tick`), finish estimated: drop if `far − L > 60 min`; else `end = far − L < 2 min ? far : (L + far) / 2`; arrival stage `{kind:'arr', zone:null, min, est:true}` covering L→end (after any blind split on earlier stages); `estimated: true`.

- [ ] Tests (write first, watch fail): `20 Dec with fixes outside between sightings keeps 24/12/7/14`; `blind dep→bridge gap splits at midpoint`; `missed arrival gives estimated trip ending midway (L 15:24, F 15:47 → end 15:35:30)`; `far fix within 20 min does not end it, later arrival still counts exact`; `far − L over 60 min gives no trip`; `F − L under 2 min ends at F`; `dep sighting after far fix clears it`; `tick finishes estimated after 20 min`; `live reports last area and time, null after finish`; `loadTrips keeps estimated flag, old trips stay exact`.
- [ ] Implement; `npx vitest run src/tracker` green.

### Task 2: Sharing carries live state

**Files:** Modify `apps/web/src/tracker/sharing.ts`, `sharing.test.ts`
- `ShareStatus.trip: LiveTrip | null` (default null), set in `emit` from `this.trips?.live ?? null`; `pause()` / `renewId()` emit null.
- [ ] Test: `status.trip shows the crossing under way, null after pause`. Green.

### Task 3: Strip, card, list, share image

**Files:** Create `apps/web/src/views/TripStrip.tsx`; modify `App.tsx`, `views/Home.tsx`, `views/MyCrossing.tsx`, `lib/crossing.ts`, `lib/tripcard.ts`, `lib/i18n.ts`, `lib/i18n-crossing.ts`, `styles.css`; tests `lib/crossing.test.ts` (or existing), `lib/tripcard.test.ts`.
- Main dict: `tripLive` "Timing your crossing", `tripLiveSeen(place, time, min)` "Last seen at {place}, {time} · {min} min so far", `tripLiveHint` "Open crosslah now and then. No need to keep it on."; place from `placeJbCiq`/KSAB/`placeWdl`/`placeTuas` or `t[crossing]` for bridge.
- Strip re-renders each 30 s; `role="status"`; pulsing dot respects reduced motion.
- Crossing words: `about(n)` "about {n}", `tripTitleAbout(d, m)` "I crossed {d} in about {m} min", `estNote(place)` "{place} part estimated: your phone was locked there."
- `CrossingRow.est?: boolean`; card/list/image show "about N min" for estimated totals and the est row.
- [ ] Tests: `crossingRows marks est row`; `tripModel uses about title for estimated trip`. Green.
- [ ] Full checks: tsc, vitest, build (main < 500 kB); browser preview 375 px light/dark of strip, estimated card, image.

### Task 4: Release
- Version 1.3.1 in the standard places; opus code review; fixes; ask owner before squash commit + push.
