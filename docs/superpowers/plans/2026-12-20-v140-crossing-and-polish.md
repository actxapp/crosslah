# v1.4.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bridge-start crossings, odd-movement rules, an inline undoable direction note, and a phone design pass.

**Architecture:** Tracker rules stay in `tracker/trip.ts` (pure, tested); `Sharing` tells it where a fix is relative to
the checkpoints. The note moves from a floating bubble to an in-flow component under the header. Design fixes are CSS
plus small markup changes, verified in the browser at 375 px.

**Tech Stack:** React + TS, Vitest, CSS, Playwright for visual checks.

**Spec:** docs/superpowers/specs/2026-12-20-v140-crossing-and-polish-design.md

## Global Constraints
- No new data sent, no new permission; location use unchanged (no notice).
- A bridge-start card never shows a JB checkpoint time; arrival-alone is not a crossing.
- Turned back: no bridge, good near-side fix > 2 km from the departure checkpoint, nothing at the checkpoint for 20 min.
- Note: inline under the header, ~6 s, Undo = manual choice (3 h hold), role="status", reduced motion respected.
- Main chunk < 500 kB; 4 languages; refinement not redesign; v1.4.0; review before commit; ask before push.

## Review Focus
- Bridge-start then the departure checkpoint seen (GPS jump back): must not create a second trip or negative stages.
- Turned back while the phone sits near BSI (within 2 km, e.g. JB Sentral): must not drop a trip still queueing.
- Undo after the line closed / Undo twice: no flip-flop; auto must not switch straight back.
- Old stored trips (no `from`) still render as from the checkpoint.
- Note on a page change mid-animation: no stuck half-open line.

---

### Task 1: Tracker rules
**Files:** `apps/web/src/tracker/trip.ts`, `trip.test.ts`
**Produces:** `Trip.from?: 'bridge'`; `LiveTrip.from?: 'bridge'`; `onSide(side, now, at?: { nearArr?: boolean; farFromDep?: boolean })` (replaces the boolean third param).
- Tests (fail first): `bridge first: a crossing from the bridge, no departure row`; `bridge-start + estimated arrival`;
  `departure seen after a bridge start is ignored (no second trip)`; `turned back: near side, far from the checkpoint,
  20 min → dropped`; `near side close to the checkpoint keeps the trip`; `the other crossing's bridge is ignored`;
  `a bounce into the checkpoint after the bridge does not overlap stages`; `loadTrips keeps from; old trips have none`.
- Rules as in the spec; on a bridge start, L for the estimate = last bridge sighting; the dep stage clamps to bridge.first.

### Task 2: Sharing feeds the new facts
**Files:** `tracker/sharing.ts`, `sharing.test.ts`
- `farFromDep`: not within 2000 m of any `ciq_departure` point this way (props lat/lng). Pass `{ nearArr, farFromDep }`.
- Test: `turned back from BSI to Larkin: the strip goes, no card` (end-to-end with fixes).

### Task 3: Crossing words, card, list, image, strip for bridge starts
**Files:** `lib/crossing.ts`, `lib/tripcard.ts`, `lib/i18n-crossing.ts`, `lib/i18n.ts`, `views/MyCrossing.tsx`, `views/TripStrip.tsx` (+ tests)
- Words: `fromBridge(name)` "From the {name}", `tripTitleBridge(name, m)` "I crossed the {name} in {m} min", `tripTitleBridgeAbout`; strip `notSeen` "not seen".
- Tests: `tripModel bridge-start title`; `crossingRows has no departure row`; `liveLine for a bridge start`.

### Task 4: Direction note (option A)
**Files:** create `views/DirNote.tsx`; modify `App.tsx`, `lib/i18n.ts`, `styles.css`
- `DirNote({ note, onUndo, onDone })`; App keeps `{ text, prev }` on an auto switch; Undo → `setDirection(prev, 'manual')`.
- Words: `autoSwitched(d, where)` "Switched to {d} · you're in {where}", `undo` "Undo".
- Browser check at 375 px light/dark: no overlap, slides, Undo works and holds.

### Task 5: Design pass
- Fix: board grid at 375 px, Plan segment overflow, duplicate map credits, Now button ring.
- Run impeccable audit + critique + animate on all pages and popups; fix refinement-level findings; list the rest.
- Screens at 375 px light/dark before/after.

### Task 6: Release
- tsc, vitest, build in parallel; v1.4.0 in the standard places; opus review; fixes; ask before squash commit + push.
