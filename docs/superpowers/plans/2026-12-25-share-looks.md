# Share looks (v1.6.8) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two share buttons, a share sheet with seven looks plus calendar festive looks, a "My crossing" picture while a crossing is timed, and the bridge road level on the bus card.

**Architecture:** The painters move out of `lib/storycard.ts` into `lib/story/` (shared helpers, one draw function per look, the live-trip picture), still loaded on demand. `lib/festive.ts` reads a small bundled `data/festivals.json`. `views/ShareSheet.tsx` is one lazy dialog owned by Home; the share block, the trip strip and the crossing cards only open it.

**Tech Stack:** React 18 + TypeScript, Vite, Canvas 2D, vitest.

**Spec:** docs/superpowers/specs/2026-12-25-share-looks-design.md

## Global Constraints

- Pictures 1080 × 1920 PNG, made on the phone before the tap (Safari opens the share sheet only straight from a tap).
- Safe area: nothing between y 0–269 or 1536–1920 except background and decoration; smallest text 36 px.
- LTA-based numbers only (the same `useAnswer(..., null, false, d)` calls StoryShare makes today); never TomTom.
- Every word on a picture comes from `STORY_WORDS` / `CROSSING_WORDS` / `DICTS`, four languages (en, ms, zh, ta).
- "crosslah!" lower case in all text; Archivo (and the bundled "Plus Jakarta Sans" wordmark face) only.
- No flag, crest, emblem, official stamp or sign; Passport says "Stamped by crosslah!, not an official record".
- Touch targets ≥ 44 px; chosen look marked with a check and `aria-pressed`; the sheet is a dialog (focus in, Escape closes, focus returns).
- No new server request, table, cron or migration.

## Review Focus

1. A look picked while its PNG is still being made: Share must stay disabled ("Making…") and never share the previous look's picture.
2. Language or light/dark switched while the sheet is open: the preview and the PNG must follow (no stale `cardFits`).
3. The live crossing ends while the sheet is in "My crossing": the sheet must fall back to the finished-crossing picture, not crash on a null `live`.
4. A saved look from an older version (`bp.shareLook` = "sticker") or a festive look saved after its window: fall back to the default.
5. Long Malay / Tamil words on every look: text cut with "…" inside the safe area, never off the card.

Each has a test in its owning task (Tasks 2, 3, 5).

---

### Task 1: Festivals by the calendar

**Files:**
- Create: `apps/web/src/data/festivals.json`, `apps/web/src/lib/festive.ts`
- Test: `apps/web/src/lib/festive.test.ts`

**Interfaces:**
- Produces: `type FestId = 'cny' | 'raya' | 'deepavali' | 'christmas' | 'newyear' | 'sg_national' | 'merdeka'`; `festiveFor(now: number): FestId | null`; `FEST_WINDOWS: Record<FestId, [before: number, after: number]>`.

festivals.json: `{ "_about": ..., "list": [{ "id", "date" }] }` with christmas 2026-12-25, newyear 2027-01-01, cny 2027-02-06, raya 2027-03-10 (Puasa), raya 2027-05-17 (Haji, window 3/1 via `"short": true`), sg_national 2027-08-09, merdeka 2027-08-31, deepavali 2027-10-28, christmas 2027-12-25, newyear 2028-01-01. Windows: cny 7/3, raya 7/3 (Haji 3/1), deepavali 3/1, christmas 3/1, newyear 1/0, sg_national 3/1, merdeka 3/1. Singapore days; overlap → nearer main date wins.

- [ ] Step 1: tests: `festiveFor` at 2026-12-21 23:59 SGT → null; 2026-12-22 00:00 → 'christmas'; 2026-12-26 23:59 → 'christmas'; 2026-12-27 → null; 2026-12-31 → 'newyear'; 2027-01-02 → null; 2027-01-30 → 'cny'; 2027-02-09 → 'cny'; 2027-02-10 → null; 2027-05-13 → null, 2027-05-14 → 'raya'; 2027-08-06 → 'sg_national'; 2027-08-28 → 'merdeka'; 2028-03-01 → null (list end); every list date is in `sg_ph` or `my_ph` of holidays.json except newyear 2028.
- [ ] Step 2: run `npx vitest run src/lib/festive.test.ts` → FAIL (module missing).
- [ ] Step 3: implement.
- [ ] Step 4: run → PASS.

### Task 2: Look list and the default look

**Files:**
- Create: `apps/web/src/lib/story/looks.ts`
- Test: `apps/web/src/lib/story/looks.test.ts`

**Interfaces:**
- Consumes: `FestId` (Task 1).
- Produces: `type LookId = 'classic' | 'night' | 'strait' | 'big' | 'flap' | 'kopi' | 'stamp' | 'festive'`; `LOOKS: LookId[]` (the seven, in that order); `lookList(fest: FestId | null): LookId[]` (festive first when fest); `defaultLook(fest: FestId | null, saved: unknown, theme: 'light' | 'dark'): LookId`; `LOOK_KEY = 'bp.shareLook'`.

- [ ] Step 1: tests: `lookList(null)` = the seven; `lookList('cny')[0]` = 'festive' and length 8; `defaultLook('cny', 'kopi', 'light')` = 'festive'; `defaultLook(null, 'kopi', 'light')` = 'kopi'; `defaultLook(null, 'sticker', 'dark')` = 'night'; `defaultLook(null, 'festive', 'light')` = 'classic' (festive saved after its window); `defaultLook(null, null, 'light')` = 'classic'.
- [ ] Step 2: run → FAIL. Step 3: implement. Step 4: run → PASS.

### Task 3: The painters

**Files:**
- Create: `apps/web/src/lib/story/paint.ts` (constants `SAFE_TOP = 269`, `SAFE_BOTTOM = 1536`, `MIN_PX = 36`, `fit`, `wrap`, `font`, `shape`, `inBox`, `wordmark(ctx, x, y, px, ink, deg)` (cr + dial o + sslah!), `pill(ctx, x, y, label, bg, ink)`, palettes), `apps/web/src/lib/story/looks-draw.ts` (`drawLook`), `apps/web/src/lib/story/festive-draw.ts` (the festive layout and its seven colourings and top-band decorations)
- Modify: `apps/web/src/lib/storycard.ts` (model grows; painting moves out; `storyPng(model, look, t, fest)`), `apps/web/src/lib/tripcard.ts` (brand and address inside the safe area, text ≥ 36 px)
- Test: `apps/web/src/lib/storycard.test.ts`, `apps/web/src/lib/story/looks-draw.test.ts`, `apps/web/src/lib/tripcard.test.ts`

**Interfaces:**
- Consumes: `LookId` (Task 2), `FestId` (Task 1).
- Produces: `StoryModel` gains `fast: Record<Direction, { crossing: string; m: number; level: Level; word: string } | null>` (quickest car trip each way), `ranges: Record<'moto' | 'bus', [number, number] | null>` (lowest–highest minutes over the four trips), `cars: { crossing: Crossing; dir: Direction; name: string; m: number | null; level: Level; word: string }[]` (four, causeway first), `words` (the look words for its language, below). `drawLook(ctx, s: StoryModel, look: LookId, t: Dict, fest: FestId | null): void`; `storyPng(s, look, t, fest): Promise<Blob>`; `paintThumb(canvas: HTMLCanvasElement, s, look, t, fest): void` (draws scaled to the canvas size). `drawBrand` / `drawAddress` are removed; tripcard uses `wordmark` and `pill`.

Look words in `STORY_WORDS[lang]` (all four languages): `modeCar`, `modeMoto` (short, ≤ 6 chars en), `modeBus`, `tag` ("Jam or not? Check first lah!" = today's storyAsk), `tagShort` ("Check first lah!"), `flapHead` ("Crossing now"), `fastJb` ("Fastest by car into JB now"), `fastSg` ("Fastest by car into Singapore"), `rangesLine(moto, bus)` ("Motorbike 33–40 min, bus 51–69 min"), `intoJb`, `intoSg`, `jbShore` ("Johor Bahru"), `sgShore` ("Singapore"), `stampHead` ("Crossing record"), `stampNote` ("Stamped by crosslah!, not an official record"), `greet: Record<FestId, string>` (Christmas "Merry Christmas!", newyear "Happy New Year!", cny "Happy Chinese New Year!", raya "Selamat Hari Raya!", deepavali "Happy Deepavali!", sg_national "Happy National Day, Singapore!", merdeka "Selamat Hari Merdeka!").

Each look follows the board's Card frame at 4× (board px × 4 = picture px), inside the safe area, with the board's colours (level inks per look: 6 entries, levels 0–5; board 2/3/4 map to levels 1–2 / 3 / 4–5). Night gets `shadowBlur` glow on car numbers. Departures draws one tile per character of the clock and of each car number. Kopi busy tags are amber `#f2c94c` with ink `#2b1d00`.

- [ ] Step 1: tests (recording canvas as in storycard.test.ts, moved to `lib/story/fake-ctx.ts`): for each look in `LOOKS` and `festive` with each `FestId`: every `fillText` lies between x 64 and 1016 and between y `SAFE_TOP + 36` and `SAFE_BOTTOM` (baseline), every font ≥ 36 px, and the painted text includes `s.clock`, 'crosslah.app' and every car minute (`cars[].m`); with ms and ta models whose words are 10× long, the same bounds hold. Model tests: `fast.sg_to_jb` on the busy fixture = Second Link 45; `ranges.moto` = [16, 70]; `ranges.bus` = [30, 80]; `cars` order. Passport paints `stampNote`. Festive paints `greet[fest]`. tripcard: same bounds and font floor for `drawTrip`.
- [ ] Step 2: run `npx vitest run src/lib/story src/lib/storycard.test.ts src/lib/tripcard.test.ts` → FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: run → PASS.

### Task 4: The "My crossing" live picture

**Files:**
- Create: `apps/web/src/lib/story/live.ts`
- Modify: `apps/web/src/lib/i18n-crossing.ts` (words)
- Test: `apps/web/src/lib/story/live.test.ts`

**Interfaces:**
- Consumes: `LiveTrip` (tracker/trip.ts), `liveLine` (lib/crossing.ts), paint helpers (Task 3).
- Produces: `aheadMin(kind: LiveTrip['kind'], parts: { bridge: number; second: number } | null): number | null` (dep → bridge + second, bridge → second, arr → null; rounded; null without parts); `liveModel(live: LiveTrip, t: Dict, lang: Lang, now: number, ahead: number | null): LiveModel`; `drawLive(ctx, m: LiveModel, theme: StoryTheme): void`; `livePng(m, theme): Promise<Blob>`.

Words (CROSSING_WORDS, four languages): `liveTitle` ("My crossing, live"), `liveTrip(crossing, dir)` ("Causeway into JB"), `liveSoFar(n)` ("25 min so far"), `liveDone(time)` ("cleared at 1:12 pm"), `liveSeen(time)` ("seen at 1:31 pm"), `liveAhead(n)` ("About 20 min more, by crosslah!'s estimate"), `liveFoot` ("Timed on my phone with crosslah! Live times for everyone at crosslah.app").

- [ ] Step 1: tests: `aheadMin('dep', {bridge: 6.4, second: 14})` = 20; `aheadMin('bridge', …)` = 14; `aheadMin('arr', …)` = null; `aheadMin('dep', null)` = null; `liveModel` for a Causeway jb_to_sg trip seen on the bridge: stops [dep done, bridge here, arr next], title and trip words; no ahead line when ahead is null; opened on the bridge (`from: 'bridge'`) marks the first stop not seen; `drawLive` keeps text in the safe area at ≥ 36 px in en and ta.
- [ ] Step 2: run → FAIL. Step 3: implement. Step 4: run → PASS.

### Task 5: Share sheet, share block, openers

**Files:**
- Create: `apps/web/src/views/ShareSheet.tsx`, `apps/web/src/views/useStoryInput.ts` (the twelve `useAnswer` calls and the gauge, moved out of StoryShare)
- Modify: `apps/web/src/views/Community.tsx`, `apps/web/src/views/Home.tsx` (owns `share` state, renders the lazy sheet, passes `onSharePic`), `apps/web/src/views/TripStrip.tsx` (a "Share" text button), `apps/web/src/views/MyCrossing.tsx` (CrossingCard button opens the sheet; each crossing in the Now list gets a Share button inside its details — my call, it answers "how do I share it after crossing" for the 48 hours a crossing is kept), `apps/web/src/lib/i18n.ts`, `apps/web/src/styles.css`
- Delete: `apps/web/src/views/StoryShare.tsx`, `apps/web/src/views/TripShare.tsx`
- Test: `apps/web/src/views/sheet.test.ts` (pure helpers exported from ShareSheet: `sheetModes`, `madeFor`)

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces: `type SharePick = { mode: 'times' | 'trip'; trip?: Trip }`; Home passes `onSharePic(p: SharePick)` down. `sheetModes(live: LiveTrip | null, last: Trip | null, now: number, picked?: Trip): ('times' | 'trip')[]` ('trip' when live, picked, or last ended < 6 h ago); `madeFor(made: { key: string } | null, key: string): boolean` (a PNG is shared only when its key = look + lang + theme + model key).

UI words (DICTS, four languages): `sendLink` ("Send link"), `sharePicture` ("Share picture"), `sheetTitle` ("Share a picture"), `sheetTimes` ("Today's times"), `sheetTrip` ("My crossing"), `lookLabel` ("Look"), `lookNames: Record<LookId | 'light' | 'dark', string>` (Classic, Night board, Strait map, Big number, Departures, Kopi board, Passport, Festive, Light, Dark), `lookShort` (chip names: Classic, Night, Strait, Big, Board, Kopi, Stamps, Festive, Light, Dark), `making` ("Making…"), `saveToPhone` ("Save to phone"), `tripNotice` ("The picture shows where crosslah! last saw you and when. Nothing leaves your phone unless you share it."), `shareShortBtn` reuse `shareShort` for the strip.

Sheet behaviour (spec §2): bottom sheet, `role="dialog" aria-modal`, Close button, Escape closes, focus to the title on open and back to the opener on close; switch only when `sheetModes` has two; preview `<img>` of the made PNG at `min(45vh, …)` 9:16; chips in a 4-column grid, each a `<button aria-pressed>` with a 54 × 96 thumbnail canvas (`paintThumb`), short name and a check when chosen; Share primary (disabled with "Making…" until `madeFor`); "Save to phone" text button; Instagram tip on phones; `tripNotice` above Share in trip mode. Picking a look saves `bp.shareLook` (times mode only). Trip mode: live → `livePng`; else the trip (picked or last) → `tripPng`; Light/Dark chips, default from the app theme. Share block: two equal outlined buttons, "Send link" (today's `more`) and "Share picture" (a 26 × 46 thumbnail canvas of the default look, then the words) opening the sheet in times mode.

- [ ] Step 1: tests: `sheetModes(null, null, now)` = ['times']; with live = ['times', 'trip']; last ended 5 h ago = both; 7 h ago = ['times']; picked trip 30 h ago = both; `madeFor({key:'a'}, 'b')` false, same key true, null false.
- [ ] Step 2: run → FAIL. Step 3: implement (components, i18n, CSS). Step 4: run → PASS; `npx tsc --noEmit -p .` clean.
- [ ] Step 5: browser check at 390 and 360 px, light and dark, `/traffic/tomtom` blocked: share block, sheet in both modes (live faked through the tracker's stored state or a dev hook), all looks, a festive day (clock faked), Escape and focus return. Screenshots in `.superpowers/`.

### Task 6: Bus card bridge level

**Files:**
- Modify: `apps/web/src/views/RoadParts.tsx`, `apps/web/src/views/Home.tsx` (StageLine, board, BusDetails), `apps/web/src/lib/roads.ts`, `apps/web/src/lib/i18n.ts`
- Test: `apps/web/src/lib/roads.test.ts`, `apps/web/src/lib/i18n.test.ts`

**Interfaces:**
- Produces: `roadPartsFor(mode: Mode): readonly RoadPart[]` (car/moto [1, 3, 4]; bus [3]; walk []); `worstRoad(read, parts = ROAD_PARTS)`, `roadChange(r, parts = ROAD_PARTS)`, `clearer(a, b, parts = ROAD_PARTS)` take the parts; `busPlanCell(cell: RoadCell | null): { level: RoadLevel } | null` (level 0 when the cell's worst is 0; the cell's level when its worst part is 3; else null — the bridge's own level is not in the cell).

Words: `boardBridgeClear` ("Bridge: clear"), `bothBridgeH` ("Both bridges now"), `bothBridgeClearer(c)` ("The ${c} bridge is clearer right now"), `bothBridgeSame` ("Both bridges look about the same right now"), `planBridge(h, day, lvl)` ("Bridge at ${h} on ${day}s: usually ${lvl}").

Behaviour: `useRoadNow` allows bus; StageLine for bus draws the road line and word on the bridge piece only (no booth halves or words, nothing on to/first/second); RoadChangeLine for bus only when the change is on part 3; board line for bus from `worstRoad(read, [3])`; BusDetails gets `<BothCrossings />` which, for bus, draws only the bridge piece and compares bridges; PlanRoadLine for bus uses `busPlanCell`.

- [ ] Step 1: tests: `roadPartsFor('bus')` = [3]; `worstRoad([0, 3, 3, 1, 3, 3], [3])` = { part: 3, level: 1 }; `roadChange` with part 1 changed and part 3 steady, parts [3] → null; `clearer` with parts [3] compares bridges only; `busPlanCell([1, 8, 2, 5, 4, 3, 3])` = null; `busPlanCell([1, 8, 2, 5, 3, 3, 3])` = { level: 2 }; `busPlanCell([1, 8, 0, 5, null, 3, 3])` = { level: 0 }; i18n: every language has the five words, non-empty, the board words ≤ 28 chars.
- [ ] Step 2: run → FAIL. Step 3: implement. Step 4: run → PASS.

### Task 7: Privacy Notice, version, README

**Files:**
- Modify: `apps/web/src/legal/privacy.ts` (en and ms sentence), `apps/web/src/legal/operator.ts` (a `privacyUpdated` date used by privacy only; terms keep `updated`), `apps/web/package.json`, `package.json`, `workers/edge/package.json`, `package-lock.json` (1.6.8), `README.md` (one paragraph on share looks, version line)
- Test: `apps/web/src/lib/i18n.test.ts` (privacy en and ms mention a crossing still under way and that the picture is made on the phone)

- [ ] Step 1: test → FAIL. Step 2: implement. Step 3: full checks: `npx tsc --noEmit -p .`, `npx vitest run` (all), `npm run build` (first-screen chunk not larger than today's 499.71 kB by more than 3 kB; painters in their own chunk), worker `npx vitest run`.
