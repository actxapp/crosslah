# Long queues told honestly (v2.2.0) Implementation Plan

> Built inline on main, uncommitted, test first; one release commit after a code review and the owner's OK.

**Goal:** times for very long queues that are neither capped nor too low, a range that shows how sure we are, recorded first.
**Architecture:** `road_queue_long()` in Postgres gives minutes per place, the rate and `open`; `lib/behind.ts` reads LTA's speed bands behind
the maps; `estimateDrive` has one new branch behind `queue.long`; the looks show `+` through two helpers.
**Spec:** docs/superpowers/specs/2027-01-02-long-queues-design.md

## Global constraints
- Switch off: every number, range and word exactly as in v2.1.0. TomTom is never stored or used to tune.
- At most 50 requests in one Worker run; no new page of speed bands beyond 4 in a run. 360 px, light and dark, seven looks, en/ms/zh/ta.

## Review focus
- A reading missing or stale in the middle of a queue: never "ended", never a shorter time.
- LTA renumbers its links: falls back to "or more".
- Motorbikes, and the saved copy of an earlier visit; a phone with the old app and new data.
- The time crossing 99 to 100+ with a plus sign in the smallest cells.
- The switch turned on and off within a minute: the number eases, the range does not jump past it.

## Tasks
1. `lib/behind.ts`: `BACK` (link, km), `backString(links)`, `behindMaps(adv, c, now): { jam, slow, end } | null`. Worker: `queueChunk` keeps them, page 35 added.
2. Migration `20270108090000_long_queues.sql`: `road_queue_long()`, `road_queue()` passes on with `"long"`, `answer_trial` columns, `log_answer_trial`.
3. `drive.ts`: `queue.long/open`, no cap, the usual at half, jam never under the line, open only raises, `apart`, `rangeOf(total, conf, apart)`; `sure.ts`, `smooth.ts`.
4. `ltaanswer.ts` `driveInputs` and `driveNow`; `answers.ts` `trialRows` with the long version; `logTrial`.
5. Words and helpers (`timeText`, `spanText`), all looks, board, card, share pictures, `savesMin`.
6. How-it-works text, version 2.2.0, pictures in all looks, full checks, review.
7. Dashboard (its own repo): versions, `tooLow`, official waits, checks without trips, settings copy.
