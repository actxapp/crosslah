# Direction from your side, and "Your crossing" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The direction pill follows the side of the border the phone is on, and people who share their location see, share and count their own crossings.

**Architecture:** Three pure modules hold the logic and are tested: `lib/side.ts` (side of the border), `lib/autodir.ts` (when to switch) and `tracker/trip.ts` (zone events → trip). `Sharing` feeds fixes and zone events into them; the App shell and the Home and Now views show the results. Everything new loads on demand, because the main chunk has about 1 kB left.

**Tech Stack:** React + TS (Vite), Vitest, canvas (story card), localStorage.

**Spec:** docs/superpowers/specs/2026-12-20-direction-and-my-crossing-design.md

## Global Constraints

- No position leaves the phone; nothing new is sent to the server; no new location prompt.
- The trip card uses only the person's own trip: no TomTom data, no board numbers.
- Never claim a visit helped unless `counted` is true.
- All new copy goes in en, ms, zh and ta (`Dict = typeof en`; the other languages spread en). Privacy text changes in en and ms. Lower-case "crosslah".
- Main chunk budget 500 kB (now 498.89 kB): `side.ts`, `trip.ts`, `tripcard.ts` and the crossing views are dynamic imports.
- Workflow: work on main uncommitted, one squashed v1.3.0 commit after a fresh opus code review, then ask the owner before pushing.
- Checks, run in parallel from apps/web: `npx tsc --noEmit -p .`, `npx vitest run`, `npm run build`.

## Review Focus

1. The pill is swapped by hand, then the app reopens within 3 h in the other country: the manual choice must stay.
2. GPS loss in the CIQ hall (visit dropped by `tick`/`resume`) mid-trip: the trip must still finish, from the last seen time, not vanish or double.
3. The direction changes during a trip while sharing: the open trip must not be cut into a fake crossing, and auto-switch must not fire while `tripOpen`.
4. Corrupt or old `bp.trips.v1` JSON, or trips older than 48 h: ignored or dropped, no crash.
5. The permissions API is missing (older iOS) or throws: no auto-switch, no prompt, no error.

---

### Task 1: Side of the border (`lib/side.ts`)

**Files:** Create `apps/web/src/lib/side.ts` and `apps/web/src/lib/side.test.ts`.

**Interfaces:**
- Produces: `export type Side = 'sg' | 'my'`, `export function sideOf(lat: number, lng: number, accuracyM: number): Side | null`, and `export const BORDER: [number, number][]` ([lng, lat], west to east).

- [ ] **Step 1: Write the tests.**
  - `sg` for each of: Woodlands Int (1.43664, 103.7858), Kranji MRT (1.42517, 103.76197), Tuas Link MRT (1.34088, 103.63712), Changi Airport (1.355802, 103.988541), Pulau Ubin (1.4044, 103.9625), Pulau Tekong (1.4050, 104.0530), Marina Square (1.2913, 103.8576).
  - `my` for each of: JB Sentral (1.46296, 103.76428), Larkin (1.49571, 103.74262), KSAB (1.37677, 103.59834), Forest City (1.3425, 103.5925), Pasir Gudang (1.4700, 103.9000), Pengerang (1.3650, 104.1100), Pontian (1.486833, 103.388695).
  - `null` when:
    - on the Causeway midpoint (1.4535, 103.7685);
    - accuracy is 1500;
    - the point is in Batam (1.13, 104.05);
    - the point is in KL (3.14, 101.69);
    - accuracy is 800 at a point 500 m from the line (any of the above points whose distance is between 300 m and 800 m, worked out from the line).
- [ ] **Step 2: Run** `npx vitest run src/lib/side.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement.**
  - BORDER is a hand-drawn line of about 30 points along the Johor Strait boundary, from west of Tuas through the Second Link, Kranji, the Causeway, Sembawang, north of Ubin and Tekong, then east and south between Tekong and Pengerang.
  - The SG polygon is BORDER closed through (104.30, 1.20) and (103.40, 1.20).
  - The test is ray casting.
  - Distance to the line is equirectangular metres, with segments projected.
  - The area box is lat 1.20–2.60, lng 102.40–104.50.
  - Return null if accuracy > 1000 or the distance < max(300, accuracy).
- [ ] **Step 4: Run the test.** Expected: PASS.

### Task 2: When to switch (`lib/autodir.ts`)

**Files:** Create `apps/web/src/lib/autodir.ts` and `apps/web/src/lib/autodir.test.ts`.

**Interfaces:**
- Consumes: `Side` (Task 1), `Direction` from `lib/types`.
- Produces:
  - `export const MANUAL_HOLD_MS = 3 * 3600_000`;
  - `export function autoDirection(i: { side: Side | null; current: Direction; manualAt: number; now: number; tripOpen: boolean; inZone: boolean; enabled: boolean }): Direction | null` (returns the new direction, or null for no change);
  - `export async function sideFromPermission(): Promise<Side | null>` (the permissions query, one `getCurrentPosition` with `{ maximumAge: 600_000, timeout: 10_000, enableHighAccuracy: false }`, then `sideOf`; every failure → null; it never prompts).

- [ ] **Step 1: Write the tests.**
  - side `my` with current `sg_to_jb` → `jb_to_sg`.
  - side `sg` with current `sg_to_jb` → null (no change).
  - manualAt = now − 1 h → null; manualAt = now − 3 h − 1 ms → switch.
  - tripOpen → null; inZone → null; enabled false → null; side null → null.
  - `sideFromPermission`:
    - with `navigator.permissions` undefined → null and `getCurrentPosition` never called;
    - with state `prompt` → null and never called;
    - with `granted` and a JB fix → `'my'`;
    - with `query` throwing → null.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** in `lib/autodir.ts`. `sideFromPermission` dynamic-imports `./side`.
- [ ] **Step 4: Run.** Expected: PASS.

### Task 3: Trip from zone events (`tracker/trip.ts`)

**Files:** Create `apps/web/src/tracker/trip.ts` and `apps/web/src/tracker/trip.test.ts`.

**Interfaces:**
- Consumes: `ZoneEvent`, `Direction` (geofence.ts), `ZoneProps` (lib/types: `kind`, `crossing`, `dir`, `place?`, `role?`).
- Produces:

```ts
export type StageKind = 'dep' | 'between' | 'bridge' | 'arr';
export interface Stage { kind: StageKind; zone: string | null; min: number }
export interface Trip { id: string; dir: Direction; crossing: 'causeway' | 'second_link'; start: number; end: number; total: number; stages: Stage[]; counted: boolean }
export class TripTracker {
  constructor(zones: Map<string, ZoneProps>, dir: Direction);
  setDirection(d: Direction): void;     // drops an open trip
  onEvents(evs: ZoneEvent[], now: number, published: (zone: string) => boolean): Trip | null; // a finished trip, once
  tick(now: number): Trip | null;        // ends a trip 30 min after arrival was last seen
  get open(): boolean;                   // a departure-side area has been entered and the trip isn't finished
}
export const TRIPS_KEY = 'bp.trips.v1', COUNT_KEY = 'bp.shareCount';
export function loadTrips(store: KV, now: number): Trip[];   // drops >48 h and bad JSON
export function saveTrip(store: KV, t: Trip, now: number): number; // appends, prunes, adds 1 to the count, returns the new count
export function clearTrips(store: KV): void;                  // keeps the count
export function milestone(count: number): 1 | 5 | 10 | 25 | null;
```

- Departure side: `kind === 'ciq_departure'`, or `role === 'ciq_bay'` whose `place` is a `ciq_departure` zone.
- Bridge: `kind === 'bridge'`. Arrival: `kind === 'ciq_arrival'`.
- Minutes are rounded to whole numbers. `between = max(0, total − dep − bridge − arr)`; it is left out when 0.
- `seen` events extend a zone's last time.

- [ ] **Step 1: Write the tests.**
  - The 20 Dec sequence, times in UTC:
    - `st_bsi_bay_jb` enter 06:41:02;
    - `my_bsi_dep` enter 06:41:23, exit 06:48, enter 06:50, exit 06:58, enter 07:00, exit 07:05:03;
    - `causeway_jb_sg` enter 07:17:24, exit 07:24:20;
    - `sg_woodlands_arr` enter 07:24:41, exit 07:38:11.
  - Use test zones with `st_bsi_bay_sg` as the bay (role ciq_bay, place my_bsi_dep), dir jb_to_sg.
  - Expected result: one trip, total 57, stages dep 24 / between 12 / bridge 7 / arr 14, crossing causeway.
  - Only bridge and arrival seen (no departure) → no trip.
  - Departure only, then nothing for 7 h → no trip, `open` false.
  - Arrival entered, no exit, then `tick(now + 31 min)` → the trip ends at the arrival's last seen time.
  - `setDirection` mid-trip → nothing finishes and `open` is false.
  - `published` returning true for `my_bsi_dep` → `counted` true; always false → `counted` false.
  - `loadTrips`:
    - drops a trip older than 48 h;
    - `'{bad'` gives `[]`;
    - `saveTrip` returns 1, then 2;
    - `clearTrips` keeps the count.
  - `milestone`: 1→1, 2→null, 5→5, 10→10, 25→25, 26→null.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** in `tracker/trip.ts`, with ids from `crypto.randomUUID()`.
- [ ] **Step 4: Run.** Expected: PASS.

### Task 4: Wire it into Sharing, the store and the App shell

**Files:**
- Modify: `tracker/sharing.ts`, `tracker/sharing.test.ts`.
- Modify: `lib/store.tsx` (setDirection gains a manual flag).
- Modify: `App.tsx`, `styles.css`, `lib/i18n.ts`.

**Interfaces:**
- `Sharing`:
  - `loadGeo` also imports `./trip` and `../lib/side`;
  - new callbacks `onTrip: (t: Trip, count: number) => void` and `onSide: (s: Side | null, inZone: boolean, tripOpen: boolean) => void`;
  - new `published: (zone: string) => boolean`, set by App from the snapshot;
  - `renewId` also calls `clearTrips`.
- Store:
  - `setDirection(d: Direction, how?: 'manual' | 'auto')`;
  - manual (the default) writes `bp.dirManualAt = Date.now()`;
  - `autoDir` setting `bp.autoDir` (default true) with `setAutoDir`.
- i18n:
  - `autoDirNote: (d: string, place: string) => string`, "Showing JB → SG because you're in Johor";
  - `inJohor` / `inSingapore`;
  - `whichWay`, `autoDirSetting`.

- [ ] **Step 1: Write the tests** in sharing.test.ts.
  - A fix at JB Sentral while sharing calls `onSide('my', false, false)`.
  - The 20 Dec events fed through a stubbed geofence call `onTrip` once with count 1.
  - `renewId` empties `bp.trips.v1` and keeps `bp.shareCount`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - App runs `sideFromPermission()` on mount, and on `visibilitychange` back to visible after 30 min or more hidden.
  - It feeds that and `onSide` through `autoDirection` (manualAt from `bp.dirManualAt`, `enabled` from `bp.autoDir`), then `setDirection(d, 'auto')`.
  - The pill uses `setDirection(other)`, which is manual.
  - On a switch, the `role="status"` line `.dir-note` sits under the header and clears after 4 s. It works like `install-note`, and reduced motion is respected.
- [ ] **Step 4: Run** all three checks. Expected: tsc clean, vitest all pass, build OK and the main chunk under budget.

### Task 5: Home card, the Now list, first-visit question and the Settings switch

**Files:**
- Create: `views/MyCrossing.tsx` (lazy; exports `CrossingCard` and `CrossingList`).
- Modify: `views/Home.tsx`, `views/Community.tsx`, `views/Settings.tsx`, `App.tsx`, `styles.css`, `lib/i18n.ts`.

**Interfaces:**
- Consumes: `Trip`, `loadTrips`, `milestone` (Task 3); `onTrip` (Task 4).
- `CrossingCard({ trip, count, onClose })`.
- `CrossingList({ trips, count })`.
- The Home card shows when the latest trip ended less than 6 h ago and `bp.tripSeen` isn't its id; Close sets it.
- i18n:
  - `yourCrossing`, `stageDep(place)`, `stageBetween` ("Bus, car and walking in between"), `stageBridge(name)`, `stageArr(place)`;
  - `countedYes` ("Your times were part of the live board."), `countedNo` ("Live times show once 5 people share at a checkpoint. Invite a friend to share.");
  - `ms1` ("Your first shared crossing. Thank you!"), `msN(n)` ("n crossings shared.");
  - `sharedCount(n)` ("You've shared n crossings"), `yourCrossings`.
- Short checkpoint names: JB checkpoint (BSI), Woodlands Checkpoint, JB checkpoint (KSAB), Tuas Checkpoint, Causeway, Second Link.

- [ ] **Step 1: Write the test** `MyCrossing.test.ts` for the pure helper `crossingRows(trip, t)`: the 20 Dec trip gives 4 rows with the labels and minutes above, and the "between" row is left out when 0.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The first-visit "Which way are you going?" sits inline at the top of Home. It shows only when `bp.dir` was never stored and no auto result arrived. It has two buttons, each calling `setDirection(d)`.
  - The Settings row "Pick my direction from where I am" uses the existing `Switch`.
- [ ] **Step 4: Run the checks, then preview** with wrangler on port 8788 and Playwright, at 375 px, light and dark: the card, the list, the first-visit question and the note. Seed `bp.trips.v1` in localStorage for the preview. Expected: no overflow and no console errors.

### Task 6: Trip story card (`lib/tripcard.ts`)

**Files:** Create `lib/tripcard.ts` and `lib/tripcard.test.ts`; modify `views/MyCrossing.tsx`.

**Interfaces:**
- Consumes the storycard exports: `STORY_FONTS`, `shareOrSave`, `storyFileName`, and the wordmark drawing.
- Produces:
  - `export function tripModel(trip: Trip, lang: Lang, t: Dict): { title: string; when: string; rows: { label: string; min: number }[]; file: string }`;
  - `export function drawTrip(ctx, m, theme, t): void`;
  - `export async function tripPng(m, theme, t): Promise<Blob>`.
- i18n: `tripTitle(dir: string, min: number)` ("I crossed JB → SG in 57 min"), plus a share button label reused from `shareImage`.

- [ ] **Step 1: Write the tests.**
  - `tripModel(20 Dec trip, 'en')` has title "I crossed JB → SG in 57 min", `when` "Sun 20 Dec, 2:41 pm" (Asia/Singapore time), and 4 rows.
  - The file name starts with "crosslah-".
  - `drawTrip` with a mock ctx fills the text 'sslah!' (as the storycard test does).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - 1080×1920, same look as the story card, footer "Jam or not? Check first lah!" and crosslah.app.
  - The PNG is made ahead of the tap (Safari needs it, as StoryShare does).
- [ ] **Step 4: Run the checks and preview** the PNG in light and dark. Expected: pass, and nothing clipped.

### Task 7: Privacy text, version and release

**Files:**
- Modify: `legal/privacy.ts` (en and ms, two lines from the spec, plus the date).
- Version bump to 1.3.0: package.json, apps/web/package.json, workers/edge/package.json line 4, package-lock.json lines 3, 9, 26 and 5148 only, README.md line 115.

- [ ] **Step 1:** Add the privacy lines and bump the version. Run the three checks. Expected: all pass.
- [ ] **Step 2:** A fresh opus reviewer reviews the whole uncommitted diff against the spec and this plan's Review Focus. Apply Critical and Important fixes, each with a test that fails first.
- [ ] **Step 3:** One squashed commit, "crosslah v1.3.0: crosslah follows your side of the border; see and share your own crossing", ending with the Co-Authored-By line. Ask the owner before pushing.
