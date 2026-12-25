# Road levels in the stage bar (v1.6.7) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Visitors see the dashboard's five-part road levels inside the trip card's stage bar, on the Home board, inside details (both crossings) and on Plan, behind a server switch, with no new request or table.

**Architecture:** SQL adds `roads` (the last 30 min of levels per trip) to `snapshot.json` and `roads` (firm usual cells per weekday and hour) to each trip's `history/<trip>.json`, both only while `app_config.road_parts` is `"on"`. Pure functions in `apps/web/src/lib/roads.ts` turn those into words; small components in `apps/web/src/views/RoadParts.tsx` and edits to `StageLine`, `Board`, `DriveDetails` and `BestTime` show them. The Worker is unchanged.

**Tech Stack:** Supabase Postgres (SQL functions, one migration), React + TypeScript, Vitest, Playwright for the screen check.

**Spec:** `docs/superpowers/specs/2026-12-25-road-strip-design.md`

## Global Constraints

- Levels: score < 0.4 → 0 Clear, < 1.2 → 1 Slowing, < 2.1 → 2 Slow, else 3 Jammed; null or NaN → null. Parts 1..5 in driving order (1 before the first checkpoint, 2 at it, 3 bridge, 4 before the second, 5 at it).
- Snapshot: `roads: { trips: { <trip>: { at: ISO, r: [[ageMin, l1..l5], ...] } } } | null`, reads from the last 30 min newest first, a trip left out when its newest read is over 20 min old.
- History: `roads: [dow, hour, level, days, slowest, booth1, booth2][]`, 15 weeks, SG dates before today, `dow` = `effective_dow` 0–6 or 7 for all days, only `days >= 3`, `slowest` 1|3|4 (dashboard rule) or null when level 0.
- Switch: `app_config` key `road_parts` = `'"on"'::jsonb`; the migration inserts no row. Separate from `road_flow`.
- Phone side: fresh = trip `at` ≤ 20 min before now (and not more than 1 min in the future). Car and motorbike only. No fresh reading → every screen identical to today.
- Colours: Clear `color-mix(in srgb, var(--l1) 40%, var(--surface))`, Slowing `--l3`, Slow `--l4`, Jammed `--l5`; booths `repeating-linear-gradient(45deg, var(--l0) 0 2px, transparent 2px 4px)`; not read `--l0` at 30%. Tokens only.
- Budget: no new phone request, Worker subrequest, cron job or table. Per-minute SQL reads only the last 30 minutes. Baseline (25 Dec): `build_snapshot` ~120 ms, `build_history` ~160 ms per trip; snapshot 18.3 kB, history 10.2 kB.
- New SQL functions: `security definer set search_path = public`, `revoke all … from public, anon, authenticated`, execute for `service_role`. Applied to prod only after the owner approves the push.
- All new text in en, ms, zh, ta; "crosslah!" lower-case. Credits stays English-only (as today).
- Version 1.6.7: the three package.json files, package-lock.json (lines 3, 9, 26, 5148), README.md:119.

## Review Focus

1. A phone holding an old snapshot (offline, tab asleep) must not show readings over 20 min old: Task 2 `freshTrip` test with `at` 21 min ago → null.
2. Stage segments dropped (`p.to < 1`) or a part not read (null) must not shift the road line onto the wrong piece: Task 4 maps by segment key, never by index; Task 2 tests a null part.
3. The hero is `aria-live`: no new text may change every minute. The stage words change only when a level changes; the change line's minutes are `ageMin` values relative to the trip's newest read, so they change only when a new read arrives (every 5 min). Task 2's `roadChange` test pins `ago` to `ageMin`; Task 6 Step 2 watches the hero text across two minutes with the same snapshot (expected: unchanged).
4. Holiday today: booth usual uses `effectiveDow(now)` (a holiday reads Sunday; covered by the existing holidays tests) with the all-days fallback (Task 2 `usualCell` test); Plan passes `BestTime`'s existing `dow`, already `effectiveDow(now + offset days)`.
5. Switch on but the dashboard stopped reading (no reads for 30 min): snapshot `roads` null, history `roads` still present → only the Plan line shows. Task 1 Step 2 case and Task 2 test.

---

### Task 1: SQL: `road_parts()`, `road_parts_usual()`, snapshot and history keys

**Files:**
- Create: `supabase/migrations/20261227090000_road_parts.sql`

**Interfaces:**
- Produces: `road_parts() returns jsonb` (snapshot shape above, or null); `road_parts_usual(p_trip text) returns jsonb` (history `roads` array, `[]` when none); `build_snapshot()` gains `'roads', case when (select value from app_config where key = 'road_parts') = '"on"'::jsonb then road_parts() end`; `build_history(p_journey)` gains, in its `else` branch only, `'roads', case when <same switch> and p_journey in ('causeway_sg_to_jb','causeway_jb_to_sg','second_link_sg_to_jb','second_link_jb_to_sg') then road_parts_usual(p_journey) end`.

- [ ] **Step 1: Check the live bodies.** `select md5(pg_get_functiondef('build_snapshot'::regproc)), md5(pg_get_functiondef('build_history'::regproc))` on prod. Expected: `6e29b0c10ce836f9a68f5f415122e4ea` and `94b96b02cec01cf2149f5c1d0c1c9fe1`. If either differs, stop and re-read the live body before copying it.
- [ ] **Step 2: Prove the queries read-only on prod** (`execute_sql`, plain SELECTs, no DDL), first against `admin_road_reads`, then with a `values (...)` CTE in its place. Expected:
  - Live: one entry per trip with a read in the last 20 min; `r` newest first, `ageMin` 0, 5, 10…; ~600 bytes.
  - Literal: scores 0.39 / 0.4 / 1.19 / 1.2 / 2.09 / 2.1 / 3 → 0 / 1 / 1 / 2 / 2 / 3 / 3; NaN and null → null; a trip whose newest read is 21 min old → left out; no trip left → `null`.
  - Usual (literal): 3 Fridays at 18:00 with part-4 avg 2.5 → cell `[5, 18, 3, 3, 4, …]`; 2 Fridays → no Friday cell but an all-days `[7, 18, …]` cell when 3+ dates exist; today's rows → not counted; a holiday date → counted under dow 0; level 0 cell → `slowest` null.
- [ ] **Step 3: Write the migration** from the Step 2 queries plus the two bodies from Step 1 with only the keys above added. `road_parts()` reads only `at > now() - interval '30 minutes' and at <= now()`. `road_parts_usual` reads `where trip = p_trip and at > now() - interval '15 weeks'` (uses the `(trip, at)` key). Grants as in Global Constraints. No `app_config` row.
- [ ] **Step 4: Diff the bodies.** Write each new `build_*` body and the live one (Step 1) to scratch files and `diff` them. Expected: only the `'roads', …` lines differ.
- [ ] **Step 5: Do not apply.** The migration waits for push approval (Task 7).

### Task 2: Pure road logic (`lib/roads.ts`) and types

**Files:**
- Create: `apps/web/src/lib/roads.ts`, `apps/web/src/lib/roads.test.ts`
- Modify: `apps/web/src/lib/types.ts` (`Snapshot`, `HistoryDoc`), `apps/web/src/lib/fresh.ts` (`FreshKey` gains `'maps'`)

**Interfaces:**
- Produces (types.ts): `type RoadLevel = 0 | 1 | 2 | 3`; `type RoadRead = [number, RoadLevel | null, RoadLevel | null, RoadLevel | null, RoadLevel | null, RoadLevel | null]`; `Snapshot.roads?: { trips: Partial<Record<string, { at: string; r: RoadRead[] }>> } | null`; `type RoadCell = [number, number, RoadLevel, number, 1 | 3 | 4 | null, RoadLevel | null, RoadLevel | null]`; `HistoryDoc.roads?: RoadCell[] | null`.
- Produces (roads.ts):
  - `freshTrip(s: Snapshot | null | undefined, c: Crossing, d: Direction, now: number): { at: number; r: RoadRead[] } | null`
  - `usualCell(cells: RoadCell[] | null | undefined, dow: number, hour: number, allDays: boolean): RoadCell | null` (exact dow first; then `dow 7` only when `allDays`)
  - `boothNote(now: RoadLevel | null, usual: RoadLevel | null): 'busier' | 'quieter' | null`
  - `worstRoad(read: RoadRead): { part: 1 | 3 | 4; level: RoadLevel } | 'clear' | null` (null when parts 1, 3, 4 all null; ties → later part)
  - `roadChange(r: RoadRead[]): { part: 1 | 3 | 4; from: RoadLevel; to: RoadLevel; ago: number } | null`
  - `clearer(a: RoadRead, b: RoadRead): 'a' | 'b' | 'same' | null` (sum of parts 1, 3, 4; null when either has a null road part)
  - `planCell(cells: RoadCell[] | null | undefined, dow: number, hour: number | null): RoadCell | null` (hour null → highest level among that dow's cells with hour 5–23, ties earliest; no all-days fallback)
  - `checkpoints(c: Crossing, d: Direction): ['wdl' | 'tuas' | 'bsi' | 'ksab', 'wdl' | 'tuas' | 'bsi' | 'ksab']` (first, second in driving order)

- [ ] **Step 1: Write the failing tests** in `roads.test.ts`, one `it` each:
  - `freshTrip`: `at` 19 min ago → the trip; 21 min ago → null; 2 min in the future → null; `roads` null or trip missing → null.
  - `usualCell`: exact dow wins; only `[7, h, …]` present → returned when `allDays`, null when not.
  - `boothNote(3, 3)` → null; `(2, 3)` → `'quieter'`; `(3, 2)` → `'busier'`; `(3, null)` → null; `(null, 3)` → null.
  - `worstRoad([0, 1, 3, 2, 0, 3])` → `{ part: 3, level: 2 }`; `[0, 0, 3, 0, 0, 3]` → `'clear'`; `[0, null, 3, null, null, 3]` → null; tie `[0, 2, 3, 2, 2, 3]` → part 4.
  - `roadChange` (ages newest first): bridge `[2, 2, 1, 1]` at ages `[0, 5, 10, 15]` → `{ part: 3, from: 1, to: 2, ago: 5 }`; a one-read blip `[3, 1, 1]` → null; no change → null; two changes → the bigger jump; equal jumps → the more recent; booth parts changing alone → null.
  - `clearer`: Causeway sum 6 vs Second Link 1 → `'b'`; equal → `'same'`; a null road part → null.
  - `planCell`: picked hour with a cell → it; picked hour without a cell → null; hour null → highest level in 5–23, ties earliest; a level-3 cell at 03:00 ignored.
  - `checkpoints('causeway','sg_to_jb')` → `['wdl','bsi']`; `('second_link','jb_to_sg')` → `['ksab','tuas']`.
- [ ] **Step 2: Run** `cd apps/web && npx vitest run src/lib/roads.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the types and functions. `roadChange`: for each of parts 1, 3, 4, take the run of reads from the newest that share the newest level; it counts only when the run has ≥ 2 reads and a read after the run (older) has a different level; `ago` = the `ageMin` of the oldest read in the run; jump = |to − from|.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `npx tsc --noEmit -p .` Expected: no errors.

### Task 3: Text in four languages, How and Credits

**Files:**
- Modify: `apps/web/src/lib/i18n.ts` (en, ms, zh, ta dicts), `apps/web/src/legal/credits.ts:46`, `apps/web/src/lib/i18n.test.ts`

**Interfaces:**
- Produces (every dict; en copy given, others translated in the same style):
  - `ckShort: { wdl: 'Woodlands', tuas: 'Tuas', bsi: 'BSI', ksab: 'KSAB' }` (zh `兀兰`, `大士`, `BSI`, `KSAB`; ta `உட்லண்ட்ஸ்`, `துவாஸ்`, `BSI`, `KSAB`)
  - `roadLvl: ['Clear', 'Slowing', 'Slow', 'Jammed']`, `roadLvlIn: ['clear', 'slowing', 'slow', 'jammed']` (in a sentence)
  - `boothsLvl: (w: string) => \`Booths ${w}\``, `busierUsual: 'Busier than usual'`, `quieterUsual: 'Quieter than usual'`, `roadIn: (w: string) => \`Road in: ${w}\``
  - `roadToSubj: (n: string) => \`the road to ${n}\``, `bridgeSubj: 'the bridge'`, `roadToWhere: (n: string) => \`on the road to ${n}\``, `bridgeWhere: 'on the bridge'`
  - `worseH: 'Getting worse:'`, `easingH: 'Easing:'`, `changeBody: (part: string, from: string, to: string, n: number) => \`${part} went from ${from} to ${to} ${n} min ago\``
  - `boardRoad: (lvl: string, where: string) => \`Road: ${lvl} ${where}\``, `boardRoadClear: 'Road: clear all the way'`
  - `bothH: 'Both crossings now'`, `bothClearer: (c: string) => \`${c}'s road is clearer right now\``, `bothSame: 'Both roads look about the same right now'`
  - `planRoad: (h: string, day: string, lvl: string, where: string) => \`Road at ${h} on ${day}s: usually ${lvl}, slowest ${where}\``, `planRoadClear: (h: string, day: string) => \`Road at ${h} on ${day}s: usually clear all the way\`` (other languages compose their own sentence from the weekday name)
  - `srcMaps: 'Road maps'`
- How (i18n.ts:196 and its ms/zh/ta lines 398, 600, 808): en becomes exactly "crosslah! also reads public traffic maps every 5 minutes to judge how slow each road is, and shows the road part by part in the trip card."
- Credits (credits.ts:46) becomes exactly: "crosslah! also reads public traffic maps every 5 minutes to judge how slow each road is. The maps themselves are never shown: the app shows crosslah!'s own word for each part of a trip (clear, slowing, slow or jammed), and the driving times use how much slower or quicker than usual each part is."

- [ ] **Step 1: Write the failing tests** in `i18n.test.ts`: for every language, `roadLvl` and `roadLvlIn` have 4 non-empty entries; `boothsLvl`, `busierUsual`, `quieterUsual`, `roadIn('x')`, `srcMaps` are at most 18 characters for `'Jammed'`-length words in ms and ta (spec's 18-character cap, count with `[...s].length`); en `boardRoad('slow', 'on the bridge')` = `'Road: slow on the bridge'`; en How paragraph equals the exact sentence above; Credits paragraph equals the exact sentence above; no string contains `Crosslah`.
- [ ] **Step 2: Run** `cd apps/web && npx vitest run src/lib/i18n.test.ts`. Expected: FAIL.
- [ ] **Step 3: Add the strings** to all four dicts and change How and Credits. Read the Terms driving paragraphs (`apps/web/src/legal/terms.ts:29` en, `:83` ms): if either says the maps or their readings are not shown, align it with the Credits sentence; otherwise leave Terms unchanged.
- [ ] **Step 4: Run** the same command and `npx tsc --noEmit -p .`. Expected: PASS, no errors.

### Task 4: The stage bar merge (trip card)

**Files:**
- Create: `apps/web/src/views/RoadParts.tsx`
- Modify: `apps/web/src/views/Home.tsx` (`StageLine` ~404–447, `useAnswer` srcs ~284, `FreshLine` ~643), `apps/web/src/styles.css` (after the v1.0.8 stage block ~934)

**Interfaces:**
- Consumes: Task 2 functions and types; Task 3 strings.
- Produces: `useRoadNow(c: Crossing): { at: number; read: RoadRead; booth: ['busier' | 'quieter' | null, 'busier' | 'quieter' | null]; change: ReturnType<typeof roadChange> } | null` in `RoadParts.tsx` (reads `useApp()` snapshot, direction, now, mode; `useHistory(`${c}_${direction}`)`; null unless mode is car or moto and `freshTrip` is non-null; booth usual = `usualCell(h.roads, effectiveDow(now), sgHour, true)`, booth1 vs part 2, booth2 vs part 5). Also `partSubject(t, c, d, part: 1 | 3 | 4): string` and `partWhere(t, c, d, part: 1 | 3 | 4): string` built from `checkpoints` + `ckShort` + Task 3 strings.

- [ ] **Step 1: `StageLine`.** When `useRoadNow(a.c)` is non-null: add `has-road` to `.stage-bar`; set on each segment, by its key, `data-road` (`to` → part 1, `first` → part 2, `bridge` → part 3, `second` → parts 4 and 5) as CSS classes `rl-0..3` / `rl-n` (not read) / `rl-booth` on `::before`, and for `second` a split class so `::before` is part 4 (left half) and `::after` part 5 (right half, booth); add `road` to `.stage-nums` (1 px `--line` rules); add a `<dd className="lvl">` per number: `to`, `bridge` → `t.roadLvl[l]` in `--lN-ink`; `first` → `t.boothsLvl(t.roadLvlIn[l])` in `--ink-2` plus the booth note on its own line; `second` → `t.roadIn(t.roadLvl[l4])` plus the booth word and note. A null level → no `lvl` line for that part. After `.slowest`, the change line: `<p className="road-change">` with `worseH`/`easingH` and `changeBody(partSubject(…), roadLvlIn[from], roadLvlIn[to], ago)`. Leave the bar's `aria-label` as today; the `lvl` text is in the `dl`, so screen readers read each part once.
- [ ] **Step 2: CSS** per the spec's Look (4 px line at `top: calc(100% + 3px)`, `.stage-bar.has-road { margin-bottom: 7px }`, transitions, fade-in, `.stage-nums.road div { border-top: 1px solid var(--line) }`, `.lvl` 0.75rem / 700 / line-height 1.3, `:lang(ta) .lvl` 1.45). Check the reduced-motion block (~608) covers the pseudo-elements (they belong to `.seg`).
- [ ] **Step 3: Freshness.** `FreshKey` `'maps'` (Task 2); in `useAnswer` for car and moto, add `{ k: 'maps', at }` to `srcs` when `freshTrip` is non-null; `FreshLine` names it `t.srcMaps`.
- [ ] **Step 4: Run** `cd apps/web && npx tsc --noEmit -p . && npx vitest run`. Expected: no errors; all tests pass (505 + Task 2/3 tests).

### Task 5: Board line, both crossings, Plan line

**Files:**
- Modify: `apps/web/src/views/RoadParts.tsx`, `apps/web/src/views/Home.tsx` (`Board` ~561, `DriveDetails` ~498), `apps/web/src/views/Plan.tsx` (`BestTime` ~127), `apps/web/src/styles.css`

**Interfaces:**
- Consumes: Task 2 and Task 4 (`partWhere`, `useRoadNow` patterns), Task 3 strings.
- Produces: `BoardRoad({ c }: { c: Crossing })`, `BothCrossings()`, `PlanRoadLine({ c, dow, hour }: { c: Crossing; dow: number; hour: number | null })` in `RoadParts.tsx`.

- [ ] **Step 1: `BoardRoad`** inside `board-name` after the status span, only when `sel.m` is car or moto: `worstRoad` of the fresh newest read → `t.boardRoad(t.roadLvlIn[level], partWhere(…))` or `t.boardRoadClear`; null → nothing. Small muted line, no colour but the level ink on the level word.
- [ ] **Step 2: `BothCrossings`** at the top of `DriveDetails` (car and moto): `t.bothH`, two rows (crossing name + a 4 px five-piece line, equal widths, same classes as Task 4, `role="img"` with an aria-label listing each part and its word), then `clearer` → `t.bothClearer(t[c])` / `t.bothSame`; shown only when both trips are fresh.
- [ ] **Step 3: `PlanRoadLine`** in `BestTime` for car and moto: add `const [picked, setPicked] = useState<number | null>(null)` reset when `c`, `mode` or `offset` changes; pass `onPick={setPicked}` to `HourChart`; hour = `picked ?? (offset === 0 ? hour : null)`; cell = `planCell(h?.roads, dow, thatHour)`; text = `t.planRoad(hourLabel(cell[1], lang), weekday name of dow, t.roadLvlIn[cell[2]], partWhere(…, cell[4]))` or `t.planRoadClear(…)` when level 0; no cell → nothing. Place it after the chart, before `.peak-line`.
- [ ] **Step 4: Run** `cd apps/web && npx tsc --noEmit -p . && npx vitest run`. Expected: no errors, all pass.

### Task 6: Screen check and release prep

**Files:**
- Modify: `package.json`, `apps/web/package.json`, `workers/edge/package.json` (1.6.7), `package-lock.json` (lines 3, 9, 26, 5148), `README.md:119` (+ one line on `road_parts` under the `road_flow` paragraph)

- [ ] **Step 1: Build.** `cd apps/web && npm run build`. Expected: success; note the index size (was ~489.44 kB).
- [ ] **Step 2: Browser check** (Playwright, file access only under the repo; block `**/traffic/tomtom**`; port 8788 on 127.0.0.1) with a snapshot and history served with `roads` injected by route interception (fixtures built from Task 2 test data): at 360 and 390 px, light and dark, en and ta: the road line sits under its own piece; the JB halves; booth words grey; notes; change line; board line; Details block; Plan line after tapping an hour. Then with `roads` absent: screenshots identical to today's layout (no road line, journey rules back). Expected: no console errors; no overlap; card growth ≈ +23 px on a normal reading.
- [ ] **Step 3: Full checks.** Web: `npx tsc --noEmit -p . && npx vitest run && npm run build`. Worker: `cd workers/edge && npx vitest run && npx wrangler deploy --dry-run --env production --outdir <scratchpad>/dry`. Expected: all pass (Worker 145).

### Task 7: Review, commit, push, apply (owner's workflow)

- [ ] **Step 1:** Fresh opus code reviewer subagent on the whole diff with the spec, this plan and the Review Focus; fix Critical/Important with a failing test first; list deferred minors.
- [ ] **Step 2:** One squashed commit "crosslah v1.6.7: …" ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. **Ask the owner before pushing.**
- [ ] **Step 3:** After approval: push; apply the migration to prod; check `road_parts()` and `road_parts_usual('causeway_sg_to_jb')` run, `build_snapshot()->'roads'` and the history `roads` are null with the switch unset, grants are service_role only; `explain (analyze)` times against the baseline (targets: snapshot +≤ 5 ms, history +≤ 50 ms per trip at full data); poll `https://crosslah.app/version.json` for `1.6.7`. The switch stays off until the owner says.
