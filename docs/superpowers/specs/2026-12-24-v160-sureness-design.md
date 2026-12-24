# crosslah! v1.6.0: clearer, surer times

Approved by the owner on 24 Dec 2026, from the ideas in [docs/research/2026-12-24-other-sgjb-sites.md](../../research/2026-12-24-other-sgjb-sites.md).
Design board: https://claude.ai/artifact/VYpcqqYKuDjTuigFGPttPZ (Now card, the three sureness states, the hour chart with past weeks).

## Why

People want to know how far to trust a number before they set off.
Other SG–JB sites show ranges, queue length and "saves N min". crosslah! has the data for all of it, mostly already stored, but shows little of it.
v1.6.0 makes each time say how sure it is and why, without adding cards. The owner's standing rule: "dun make it over-flooded on the webapp".

## Goals

1. **Range when unsure** (ideas 2 and 5).
   - The selected card leads with "33–52 min" when the checkpoint part is only the usual pattern, or a clustered crowd.
   - It leads with one number ("41 min") when the queue is live and spread out. The range then sits in the line under it.
   - **All four modes follow the same rule** (the owner asked on 24 Dec). Today only car and motorbike have a range; bus and walk return none.
     - Car and motorbike: the drive model's range, with the checkpoint part taken from the crowd spread when 5+ people shared.
     - Bus: the wait for the bus (from 0 to the gap between buses: live next-bus arrivals when present, else the timetable's gap), plus the checkpoint queues' spread, plus the ride.
     - Walk (Causeway only): both checkpoint queues' spread, plus the fixed walk.
     - The board cells keep one number each, so the board stays readable. Only the selected card leads with the range.
2. **Crowd spread** (idea 2, as the owner described it).
   - The 5-person minimum stays (k-anonymity in `k_for`, app_config `k_anonymity`).
   - Above it, the checkpoint range is the spread of those people's times: the fastest fifth to the slowest fifth, p20–p80.
   - Exits are grouped into separate few-minute windows. People who all left within the same few minutes (one bus) count as one reading.
   - Three or more separate windows give the normal range and confidence.
   - Fewer windows give a wider range (p10–p90) and "medium" confidence, worded "6 people, mostly leaving together".
3. **Queue length** (idea 6).
   - "Queue about 0.8 km on the bridge" or "… on the road to the checkpoint", in the existing slowest-part line.
   - It comes from LTA speed bands: the km moving under 20 km/h (bands 1–2) on the measured links before each checkpoint and on the SG half of each bridge.
   - It shows only when there are at least 0.3 km. The same km also feed the existing bridge-crawl jam check, so the estimate and the line agree.
4. **Freshness** (idea 3). One quiet line under the confidence line, for example "LTA 2 min ago · cameras 1 min ago", from the published docs' timestamps.
   - It shows only sources that are part of this card's answer.
   - Anything older than 15 min reads in the stale ink, which already exists.
5. **Saves N min** (idea 8).
   - "Saves 9 min" under the quicker crossing's name on the board, for the selected mode and direction.
   - It shows only when the gap is 5 min or more and both crossings have data.
   - It is LTA-based, like `useQuickest`. TomTom stays per-visitor and never decides it.
6. **Evening-before-a-holiday notice** (idea 8).
   - One line above the board, "The evening before a holiday is usually the busiest".
   - Going to JB: from 4 pm SGT the day before a holiday break.
   - Coming back: "The last afternoon of a holiday is usually the busiest coming back", from 2 pm on the break's last day.
   - These are exactly the hours the estimate already raises for holidays (holidays.ts).
   - holidays.json has dates only, so no holiday is named.
7. **Past weeks on the hour chart** (ideas 1 and 7).
   - Faint marks behind each hour bar: the same weekday in each of the last 3 weeks, on Plan and Trends (the shared HourChart).
   - The readout adds "Last 3 Thursdays: 35–42 min" for the picked hour.
   - From crosslah!'s own stored hourly times, on the same basis as the bars. Hours with no history draw no mark.
   - Those times are not stored today (the car time is worked out on each phone). From release, the Worker logs the LTA-only time per trip, mode and hour into a new answer_hourly table, using the app's own pure functions. The marks fill in over the 3 weeks after release.

## Non-goals

- **Idea 4 (JB cameras from LLM/MBJB).** The owner will decide how to approach LLM first.
- No new cards, tabs or settings. No new data sources. No TomTom in anything stored, shared or published.
- No change to the 5-person minimum, the Privacy Notice or how location is used, so no in-app location notice is needed.

## Anti-goals

- **A busier page.** Every new line hides when it has nothing to say. Nothing new shows on first paint while there's no data.
- **A range that looks precise but isn't.** The range must come from real spread (confidence or crowd), not decoration.
- **A number that could reveal one person's crossing.** Every crowd figure is still published only with 5 or more people. p20 adds no more exposure than the p80 we already publish.

## Constraints

- **Official sources only;** LTA speed bands are already used. Main chunk under 500 kB.
- **Text and controls:** 12 px text floor (the Tamil/Malay 0.68rem exceptions stay), 44 px controls.
- **Contrast:** 4.5:1 in both themes, with the --lN-ink tokens for level-coloured text.
- **Languages:** all new copy in en, ms, zh and ta. The name is written "crosslah!".
- **Data storage:** Supabase migrations for any new columns (zone_live/hourly_rollups gain p20, p10/p90 and an exit-window count). Past weeks are published in an existing JSON doc or one new small one, built by the publish job. No per-person data.
- **Process:** TDD for every pure function. Code review before the commit, one squashed release commit, and ask before push.

## Approaches considered

- **A: everything in one release, on the existing pipeline (chosen).** SQL rollups gain the new numbers, the publish job adds them to the docs the app already reads, and pure functions in apps/web/src/lib turn them into the lines. One release, as the owner asked.
- **B: client-only.** Compute ranges and history from what the app already downloads. Rejected: the app has no exit spread and no past weeks, so B can't do ideas 2 or 7.
- **C: two releases** (display ideas first, data ideas later). Rejected: the owner asked for all in the next release.

## Decided by the owner

- Keep the 5-person minimum. The range comes from how the crowd moved, its spread and its timing.
- Idea 4 is not in this release.
- Show it on a design board before building (done).

## Left to the builder (my calls; the owner can overrule)

- **Exact thresholds:**
  - exit window 3 min;
  - "spread out" = 3+ windows;
  - queue km ≥ 0.3;
  - "saves" ≥ 5 min;
  - notice from 4 pm going to JB and 2 pm coming back, as in holidays.ts;
  - freshness stale at 15 min.
- **Where p20/p10/p90 live:** the zone_live row and the published `zones` array (append to the end of each array, so older app versions still read theirs).
- **Leading with the range vs the number:** a pure function of confidence, and of the crowd windows when a shared queue is in use.
- **Past-weeks data:** mode and direction keyed like Plan/Trends' existing bars. Up to 3 values per hour; marks only, no line.
