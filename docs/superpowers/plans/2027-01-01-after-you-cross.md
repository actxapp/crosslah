# After you cross: implementation plan (v1.9.0)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. Steps use checkbox syntax.
> Owner's workflow overrides the skill's: work on `main` uncommitted, no commit per task, Opus review of the whole change, one squashed
> release commit, and the owner's yes before the push, the first timetable file and the switch.

**Goal:** show the next bus or train after the checkpoint, both ways, with timetables that refresh themselves and trouble shown on the way.

**Architecture:** A daily GitHub job turns four official files into one small `onward.json` on a GitHub release. The Worker copies it into the
private bucket every hour and, every two minutes, writes `onward-live.json` (bus positions, which routes were seen, measured rides, the owner's
notice). All planning is pure functions on the phone.

**Tech stack:** TypeScript, React 19, Vite, Cloudflare Worker, Node 22 (no new packages), vitest.

**Spec:** docs/superpowers/specs/2027-01-01-after-you-cross-design.md

## Global constraints
- The name is "crosslah!" in all text. Four languages (en, ms, zh, ta) for every word shown; station and stop names stay as published.
- Only official APIs. No secret printed, none in the repo. TomTom never used here.
- The chosen place and home station stay on the phone. Location use does not change.
- Every time shown says Live or Timetable. "Live" only when `live_ok` for that route; else Timetable.
- A bus or train is offered only if it leaves at least 2 minutes after you can be at the stop. Walk JB checkpoint to JB Sentral: 6 minutes.
- Old: past `until`, or unchecked for 3 days (`mrt`, `sgbus`: 45 days). Not seen: 3 or more due in the last hour and none seen.
- Live gate: at least 10 guesses, at least 8 of 10 within 3 minutes. Ride times: the middle of at least 8 measured rides.
- The card on Now goes after 90 minutes. A notice ends by itself, at most 24 hours ahead.
- With the switch off or no file: Plan, Now and the tab names are exactly as in v1.8.0.
- Worker: under 50 outside requests in any one run; no LTA calls added. Plan for drivers does not get longer.

## Review focus
1. Times past midnight (24:15, last trains at 00:30): at 12.05 am yesterday's 24:15 bus is the next one. (Task 4)
2. The live feed down or old: no route is called "not seen", nothing says Live. (Tasks 3, 5)
3. A public holiday or Sunday with the weekday's last MRT: the earlier of the two is never missed. (Task 4)
4. A phone holding yesterday's saved file, or an older file shape: no crash, old-timetable words. (Tasks 4, 5)
5. A place picked in one direction and the direction switched: the other direction keeps its own pick; an unknown saved place falls back. (Task 7)

## Files
| File | Job |
|---|---|
| `data/onward/places.json` | places, hubs, which routes serve them, where the stop is; used by tool, Worker and app |
| `tools/timetables-lib.mjs`, `.test.mjs` | unzip, read, build, check (pure) |
| `tools/timetables.mjs`, `.github/workflows/timetables.yml` | the daily job |
| `workers/edge/src/onward.ts`, `.test.ts` | live tracker, notice, hourly copy |
| `workers/edge/src/warnings.ts`, `.test.ts` | Johor weather warnings, MRT alerts for all lines |
| `apps/web/src/lib/onward.ts`, `.test.ts` | timetable times, planning, last train |
| `apps/web/src/lib/trouble.ts`, `.test.ts` | what trouble touches which way |
| `apps/web/src/lib/i18n-onward.ts` | words |
| `apps/web/src/views/Onward.tsx`, `useOnward.ts` | Trip, After, and the card on Now |
| crosslah-dash: `src/worker/notice.ts`, `src/web/noticebox.ts` + tests | notice box and timetable status |

---

### Task 1: places and the timetable file
**Produces** (`onward.json`, also typed in `apps/web/src/lib/onward.ts`):
```ts
type Run = { from: string; until: string; days: number /* bit 0 = Sunday */; skip?: string[]; add?: string[]; t: [number, number][] /* leave, arrive: minutes of the service day */ };
type Way = { id: string /* 'J30-kulai' */; feed: 'jb' | 'ktm'; svc: string /* J30, SS, ETS */; hub: 'jbs' | 'larkin'; place: string; out: Run[]; back: Run[] };
type Feed = { from: string; until: string; changed: string | null; checked: string; etag: string | null; problem?: string };
type Mrt = { stations: [code: string, name: string, line: string][]; from: Record<string /* NS7 */, ([min: number, lastWork: number, lastSat: number, lastSun: number, lines: string] | null)[]> };
type OnwardDoc = { v: 1; off?: true; built: string; feeds: Partial<Record<'jb' | 'ktm' | 'mrt' | 'sgbus', Feed>>; alerts_feed: boolean; ways: Way[]; mrt?: Mrt; sgbus?: Record<string /* 170X */, { to: string /* NS7 */; km: number }> };
```
`places.json`: `{ hubs: { jbs: { at }, larkin: { at } }, places: [{ id, name: {en,ms,zh,ta}, at: {svc: [lat,lng]}, area?: string, ktm?: stop_id }] }`.
Functions: `unzip(buf) → Map<string,string>`, `csv(text) → object[]`, `busWays(files, places) → Way[]`, `trainWays(files, places) → Way[]`,
`mrtTable(files) → Mrt`, `sgBuses(rows) → sgbus`, `feedDates(files) → {from, until}`, `checkWays(next, prev, today) → string | null`.

- [ ] Tests first, small hand-made files: a stored and a deflated zip entry; quoted CSV and a byte-order mark; a bus passing a place mid-route
      gives [leave hub, reach place]; nearest stop of that route within 400 m, else the way is missing and `checkWays` names it; trains with two
      calendars, an exception date, and 24:06 kept as 1446; the Pasir Gudang service never appears; `checkWays` fails on dates not covering
      today, on a place losing all its ways, on trips down by more than 40%; MRT: a change at Woodlands NS9/TE2 costs 4 minutes, the last train
      is the latest start that still arrives, `_NYE` services left out, Friday does not use `_PH`.
- [ ] Run `npx --no-install vitest run tools/timetables.test.mjs`: fails, no such module. Build. Passes.
- [ ] Run on the real files. Expect: Kulai trains 14:00 → 14:43; J30 every 15 min; file under 150 kB; Kranji to Ang Mo Kio about 30 min.

### Task 2: the daily job
`node tools/timetables.mjs --prev <file|url> --out <file>`; exit 2 when a check failed (file still written, last good part kept, `problem` set).
- [ ] `If-None-Match` per file; unchanged keeps the part and moves `checked`. LTA parts only with `LTA_DATAMALL_KEY`. Looks at
      `gtfs-realtime/service-alerts/ktmb/`: 200 sets `alerts_feed`.
- [ ] Workflow: `cron '45 20 * * *'` and `'45 4 * * *'` UTC and by hand, `permissions: contents: write`, `gh release upload timetables onward.json --clobber`.
- [ ] Test with a fake fetch: 304 path, changed path, failed check keeps the old part, 500 from one source leaves the others fresh.

### Task 3: the Worker
**Produces** `onward-live.json`: `{ at, jb: { at, up }, seen: {J30: epoch_s}, bus: [svc, lat, lng, epoch_s][], ride: {'J30-kulai': min}, live_ok: string[], notice: Notice | null, m }`
(`up`: since when the feed has answered without a gap over 10 minutes; `m`: the tracker's own notes).
`Notice = { id, text, url, kind: 'off' | 'slow', svc: string[] /* SS, ETS, J30 or * */, place: string | null, at, until }`.
`track(prev, vehicles, now) → live doc` (pure). `pullTimetables(env)` at minutes ending in 7: switch off or missing → `{"v":1,"off":true}`.
`advisories.json` gains `mrt: Record<line, text>` (all lines) and `weather.warn: {title_en, title_bm, from, until}[]` (Johor, on land, read every 10 minutes).
- [ ] Tests first: seen and `up`; feed down or positions over 10 min old leaves `up` empty; a bus leaving JB Sentral then reaching Kulai adds
      one ride; the median only from 8; guesses give `live_ok` at 10 with 8 near, not at 9; an ended notice is dropped; sea warnings and
      "No Advisory" left out; "Johor" in a list of states kept, Johor districts far from the way (Mersing only) left out.
- [ ] `/data/onward.json` (600 s) and `/data/onward-live.json` (60 s) served; `trip-notice.json` is not.
- [ ] Count outside requests of each minute locally: under 50.

### Task 4: times and planning on the phone
**Produces:** `nextRuns(way, dir, t, n) → {leave, arrive, day}[]` (epoch ms), `feedState(feed, now) → 'ok' | 'old'`, `lastMrt(doc, entry, station, now) → {min, last, gone, lines}`,
`planOut(input) → Plan[]`, `planHome(input) → Plan[]`, `boardRows(doc, live, hub, now)`, `dueLastHour(way, now)`.
`Plan = { id, steps: Step[], arrive: number, total: number, way?: Way, option?: JourneyOption, live: boolean, ticket: boolean, trouble?: Trouble }`.
- [ ] Tests first: the spec's example (12.10 at Kranji, 1.40 at JB Sentral, 2.00 train, Kulai 2.43, 153 min) adds up step by step; midnight
      (focus 1); holiday and Sunday last trains (focus 3); nothing left today gives tomorrow's first with its day; ETS has `ticket` and is
      never first; a measured ride replaces the file's; leaving in 2 hours stretches the crossing by the forecast; an old feed gives no exact times.

### Task 5: trouble
**Produces:** `troubleFor(ways, doc, live, advisories, now, ride) → Map<wayId, Trouble>`, `Trouble = { kind: 'off' | 'slow' | 'unseen' | 'old', text, url?, by: 'owner' | 'lta' | 'met' | 'bus' | 'file' }`, `boxFor(list) → { first, more } | null`.
- [ ] Tests first: each row of the spec's "starts / ends" table; feed down gives no `unseen` (focus 2); an off way drops below the others and the
      next becomes best; only trouble valid at the ride's time; unseen gets no box; an MRT line not on the way home is left out.

### Task 6: words
- [ ] `ONWARD_WORDS: Record<Lang, OnwardWords>` in four languages; the existing word test style (same keys, no em dashes, "crosslah!") passes.

### Task 7: screens
- [ ] Plan: tabs Trip, Trends, Before, After while the data is there; `#/plan/after`; mode switch on top; bus and walk get "Where are you going?",
      the steps and "Other ways"; driving unchanged. Now: the card after a shared Causeway crossing or "I'm through", 90 minutes.
- [ ] Tests first for the pure parts: which places, saved picks per direction (focus 5), when the card shows.
- [ ] Loads on demand; the first file stays within its budget. Checked at 320, 360, 390 and 1280 px, light and dark, four languages, 200% text.

### Task 8: dashboard (crosslah-dash)
- [ ] `POST /api/notice` and `/api/notice/remove` behind the session, same-origin and rate checks as the crossing log; writes `trip-notice.json`.
      Text 3 to 140 characters, https link to ktmb.com.my, causewaylink.com.my, lta.gov.sg, smrt.com.sg, sbstransit.com.sg or a gov.my / gov.sg site, or none; end 15 min to 24 h ahead.
- [ ] Timetable status: last checked, changed, ends; amber 3 days before the end, red when old or failed; a line when `alerts_feed` turns true.

### Task 9: release parts
- [ ] How page, Privacy Notice (place and home station stay on the phone), Credits (KTMB and BAS.MY timetables, LTA timetable, MET Malaysia), README, 1.9.0 everywhere.
- [ ] All tests, types, build; browser checks with TomTom, usage, feedback and database calls blocked; then the review.
- [ ] Ask the owner: push both repos, upload the first timetable file, turn the switch on.

## Not in the plan, on purpose
Onward from the Second Link, fares, the RTS Link, phone notifications, trips for another day.
