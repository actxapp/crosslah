# Road readings inside crosslah!'s car time (v1.6.6): short design

The full plan is the owner's request, `crosslah-dash/docs/requests/2026-12-25-road-condition-in-the-estimate.md`
(sections 1–5). This note records the owner's decisions of 25 Dec 2026 and where this build differs from that plan.

## Intent
More accurate car and motorbike minutes. The dashboard's 5-minute road readings (`admin_road_reads.parts`, a 0–3 score
per stretch) feed the calculation as a "slower or quicker than usual" factor. They help most where the app is blind: the
Johor side of the Second Link, and LTA jam reports that never clear (288 of 288 checks at Second Link JB, 24–25 Dec).

## Owner's decisions (25 Dec 2026)
- **Use the readings in the public estimate.** The owner has weighed the permission risk the plan's section 6 names
  (the maps come from Jalanow, whose colours may be Google's) and accepts it. No permission emails for now.
- **Visitors see minutes only (option A).** No map colours, scores, level words or pictures on screen. The levels the app
  already shows (Clear … Jammed on the dial) just get more accurate.
- **No gate on 20 logged crossings.** Test first instead: both answers, with and without the readings, side by side, and
  the owner decides when visitors get the new one.

## Constraints (unchanged rules)
- The sources text stays true. The Terms and "How crosslah! estimates" page get one line, in all four languages:
  "crosslah! also reads public traffic maps every 5 minutes to judge how slow each road is." Never worded as if the
  readings were only our own data.
- Phones only get factors and the time of the reading: no scores, colours or history.
- TomTom stays out of all of this (clause 11.4). The logo gauge, Plan, share card, "saves N min" and past weeks stay as
  they are today with respect to TomTom (never TomTom). The owner agreed on 25 Dec that the factor reaches every place
  that shows the live car time (board, logo gauge, Plan's now, share card), so they agree with each other; only
  `answer_hourly` ("past weeks") never has it. The source list on screen never names the readings (minutes only).
- `answer_hourly` stays without the factors, so the dashboard's "crosslah! vs maps" score is not inflated.
- An off switch with no app release.

## How (as the plan, with these differences)
1. **Factor** (plan section 2), per trip and part: `(1 + s_now) / (1 + s_usual)`, kept within 0.6–2.5 and rounded to 0.1.
   "Usual" is the same weekday and hour from the readings themselves, with at least 3 days; otherwise the same hour on
   all days with at least 3 days; otherwise no factor. Public holidays use the Sunday row (same rule as `effective_dow`).
   Stretch → part mapping as the plan's table; the stretches inside the checkpoints are not used.
   - *Difference:* a SQL function `road_flow()` in this repo's migrations, read by `build_snapshot`, rather than an
     `admin_road_now()` in the dashboard repo called by the Worker. The app owns what it publishes, and the snapshot is
     already rebuilt every minute, so no new file and no new call.
   - `build_snapshot` adds `flow: { at, trips: { <trip>: { sg?, bridge?, jb? } } }` only when the switch
     `app_config.road_flow` is `'on'`. A reading older than 20 minutes is left out.
2. **In `drive.ts`** (plan section 3): `TRUST.flow = 2`; `add(p, usual[p] * factor, TRUST.flow * fresh(age))` with full
   weight to 10 minutes and none at 20; one vote in the agreement check. When the reading shows a checkpoint's approach
   clear (factor ≤ 1), an LTA "reported" jam there counts at `jamLikely` (2) instead of 4.
3. **The test** (instead of plan section 4's 20-crossing gate): the Worker's hourly answer job also works out the answer
   with the factors and saves it next to the current one in `answer_trial (trip, mode, hour, without, with_flow)`,
   whether the switch is on or off. Factors exist from about 28 Dec (3 days of readings); after a few days I show the
   owner both columns per trip and hour, next to the map levels and any logged crossings. The owner then sets the switch.
4. Section 5 (tuning the usual times and weights from 3 weeks of the dashboard's weekly views) is later work, not this build.

## Left to the builder
Exact SQL for the usual grid (from `admin_road_reads`, 15 weeks kept); the snapshot field's shape in `ltaanswer.ts`;
tests; the four translations of the sources line; the version bump to 1.6.6.
