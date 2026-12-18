# Source weighting for the driving estimate — design

Date: 18 Dec 2026 · Status: draft for approval · Replaces the "stacking" part of `apps/web/src/lib/drive.ts`

## Why

The driving estimate (road + SG checkpoint + bridge + JB checkpoint) combines many signals, and visitors see it
jump and sometimes run high. The owner wants it to be **more accurate, more stable and more believable**, with the
**official data (LTA) counting most**. Three causes in today's `parts()`:

1. **Stacking.** Signals multiply: usual queue × holiday × crowd × bridge factor, and rain × holiday on the road. A few
   mild signals together over-estimate, and holiday/rain are counted again on top of live readings that already show
   their effect.
2. **Step jumps.** LTA jam reports set hard floors (Causeway 25 / 45 min), so the number leaps when a notice appears or
   expires.
3. **No trust or freshness.** Every signal counts fully or not at all. When one drops out for a refresh the number
   jumps, and back again a minute later.

## Goals

- Each stage's minutes are a **trust-weighted blend** of the sources that see that stage, anchored on "usual for this
  hour". Official LTA readings get the highest weight.
- A source's weight **fades with age** instead of switching off, so a missed refresh barely moves the number.
- Jams **pull the number up strongly** but are no longer hard floors.
- The shown number is **smoothed** over time, so it moves in steps of a few minutes, not jumps.
- The **camera counts** (stored since v1.0.11) become a source, starting with no weight until they have a baseline.
- All weights and fade times sit in **one table**, so later re-tuning (below) changes numbers, not code.

## Non-goals (now)

- Re-tuning from measured crossings. Planned next, once there is data: (1) shared-location totals already kept
  anonymously in `hourly_rollups` (no IDs, 2 years); (2) a few weeks of crossings the owner and friends log by hand
  (a hidden page; its privacy is checked before it is built).
- A filter model (Kalman-style). A possible later upgrade once (1) and (2) give real error figures.
- New data sources, new visible text on Now/Plan (the owner wants the page kept light), any change to the bus or MRT
  estimates.

## Anti-goals (would be a failure even if it works)

- Storing, caching or sharing TomTom results anywhere (TomTom terms 11.4). TomTom stays per visitor, in memory.
- Plan-tab forecasts changing: with no live data the new model must give **exactly today's numbers**.
- A slower reaction to a real jam: a fresh LTA jam report must show within about 3 minutes.

## Approaches considered

- **A. Trust-weighted blend + freshness fade + smoothing (chosen by the owner).** Fixes all three causes; weights are
  plain numbers that the later measured data can re-tune.
- B. Keep today's formula, add caps and smoothing. Smallest change, but stacking stays, so over-estimates stay.
- C. Kalman-style filter per stage. Principled, but needs measured error figures to tune; revisit after option 2.

## The design

### 1. The blend (per stage)

Stages stay as today: `road`, `sg`, `bridge`, `jb` (minutes). For each stage:

```
stage = (W0 · prior + Σ wᵢ · xᵢ) / (W0 + Σ wᵢ)
```

- `prior` = today's no-live value for that stage (usual queue for this hour from `F`, split by `sgShare`, times the
  holiday factor; road `A0·√F`, times rain when no live road reading). `W0 = 1`.
- `xᵢ` = what source i says that stage takes **in minutes** (each source gives a full estimate of the stage, not a
  multiplier).
- `wᵢ = trust · fresh(age)`. `fresh` is 1 up to the source's "fresh for" age, falls in a straight line to 0 at its
  "gone by" age, and is 0 after that (or when the source has no reading).

Holiday and rain change only the prior. A live reading already includes their effect, so they are not applied on top
of it. This removes the double counting.

### 2. Sources, starting weights and freshness (my call; one exported table `SOURCES` in `drive.ts`)

| Source | Stage(s) it estimates | What it says (minutes) | Trust | Fresh for / gone by |
|---|---|---|---|---|
| LTA expressway time + speed-band queue (SG→JB) | road | today's live road formula, plus incident minutes **not already shown** in LTA's time: `max(0, incident − (roadLive − roadUsual))` | 4 | 10 / 20 min |
| BAS.MY bus speed near JB CIQ (Causeway JB→SG) | road, jb | today's `road` and `jbQueue` split | 2 | 10 / 20 min |
| LTA jam reported (incident) | sg or jb | 45 Causeway / 30 Second Link | 4 | while listed |
| LTA jam likely (notice < 4 h, or bridge crawl 30–60%) | sg or jb | 25 / 15 | 2 | notice: 4 h; crawl: 10 / 20 min |
| Bus minutes on the Causeway (LTA bus positions) | bridge, far checkpoint | today's `L` factor applied to the prior of each | 2 | 10 / 20 min |
| People sharing location (zone now, ≥ 5 people) | sg, jb | usual × measured ÷ usual ratio (clamped 0.6–2.5) | 3 × min(1, people ÷ 15) | snapshot age: 10 / 20 min |
| LTA camera counts (see §4) | the stage each camera direction shows | usual × count ÷ usual count this hour (clamped 0.6–3) | 0 until 7 days of counts, then 1 | 10 / 20 min |
| TomTom (visitor's own card only) | road | today's TomTom floor value as an estimate | 2 | as fetched (in memory) |

LTA incidents on the approach roads are not a source of their own (two road sources would halve them). They are
added inside the LTA road source as above; when there is no live LTA road reading (JB→SG), the same incident minutes
are added to the prior and to the BAS.MY road value.

Motorbike multipliers (0.8 road and bridge, 0.6 checkpoints) apply to every source's value and the prior, as today.
Jam minutes stay unscaled for motorbikes, as today.

Example: Causeway SG→JB, usual SG stage 6 min, LTA reports a jam (45, trust 4), crowd says 12 (trust 3):
`(1·6 + 4·45 + 3·12) / 8 = 27.8` min — a strong pull up from 6, but measured data can still pull it down.

### 3. Smoothing (in the browser, in memory only)

- Kept per trip key `crossing|direction|mode` in a module-level `Map` (never `localStorage`), so no TomTom-derived
  value is stored.
- Each time the estimate recomputes: `shown = prev + (target − prev) · (1 − 0.5^(Δt / 2 min))`, i.e. the gap halves
  every 2 minutes. If there is no previous value, or the previous one is over 15 minutes old, show the target.
  A gap under 1 minute snaps.
- When a trust-4 source (LTA road, LTA jam reported) is new since the last refresh and the target is higher, the gap
  halves every **1 minute** instead, so a fresh jam report is 90% shown within about 3½ minutes (anti-goal above).
- Smoothing applies to `road` and the three stages, and so to the total, `ratio`, `level` and the header gauge.
  `reasons` (what each condition adds) come from the unsmoothed target; they may differ from the shown total by a
  minute or two while it settles, which is acceptable.
- Plan-tab forecasts (`forecast.ts`) and the `#/check` admin page are **not** smoothed.

### 4. Camera counts as a source

- **Database:** add `jb smallint, sg smallint, lent smallint` to `cam_counts`, filled at ingest from `dirCounts`
  (rows from before the change keep nulls and are ignored). An rpc `cam_usual()` returns, per camera, direction and
  SGT hour of day, the median count over the last 14 days and the number of days with data.
- **Worker:** add `counts` (latest per camera and direction, with its time) and `usual` (from `cam_usual()`, refreshed
  hourly) to `cameras.json`. No people, images or positions are added; only counts.
- **App:** each camera direction maps to the stage it shows (Woodlands 2701/2702/2704 and Tuas 4703/4712/4713 toward
  JB → `sg` stage of SG→JB; the Causeway bridge view toward SG → `bridge` of JB→SG). The exact map lives next to
  `LANES` in `workers/edge/src/lanes.ts` (by camera and direction) and is checked against saved frames. On 4713 the
  far-right lorry/bus road counts toward JB (owner, 18 Dec). Several cameras for one stage: one source with the sum of
  counts ÷ sum of usuals.
- Trust is 0 until a camera direction has 7 days of counts for that hour, then 1. Night counts of 0–2 vehicles:
  usual below 3 → the camera gives no reading for that hour (a ratio of tiny numbers is noise).

### 5. Range and level

- `lo`/`hi` narrow a little as live trust grows: with `c = Σwᵢ / (W0 + Σwᵢ)`, `lo = total·(0.8 + 0.1c)`,
  `hi = total·(1.35 − 0.15c)` (today: 0.8 and 1.35). The same minimums as today (`lo ≥ 3`, `hi ≥ lo + 2`).
- `ratio`, `level` and `slowest` are computed as today, from the smoothed stages.

### 6. Text

- The "How we estimate" page (4 languages): replace the list of factors with a short paragraph saying each part is
  a weighted mix of the sources that see it, official LTA data counting most, readings fading as they age, and the
  number settling over a few minutes. No new text on Now or Plan.

## Constraints

- `estimateDrive(inputs)` stays pure, with the same inputs plus `ages` (minutes since each reading) and
  `cams`. Smoothing is a separate step in `useDriveEstimate`.
- With every live input missing, `estimateDrive` returns today's numbers exactly (pinned by a test over every
  crossing, direction, mode and hour), so the Plan tab and forecasts do not move.
- TomTom: per visitor, in memory, never stored, never sent to the Worker (unchanged).
- Cameras: counts only; nothing that could identify a person or a vehicle.
- Lower-case "crosslah"; no "turn off" lines; ship as one squashed commit after the owner's approval.

## Later: re-tuning (not built now)

The stored history already lets the weights be checked later: `road_samples` (LTA road times), `cam_counts`, zone
data and `hourly_rollups` (measured checkpoint times, anonymous). Incidents, notices and rain are not stored over
time; when re-tuning starts, decide then whether a small public-data input log is worth adding (no TomTom, no
personal data).

## Left to the builder

- Exact names of helper functions and how the source list is built in `parts()`.
- How the camera-stage map is written in `lanes.ts`, as long as it is by camera and direction and covered by a test.
- The SQL of `cam_usual()` (median over 14 days by SGT hour, with days counted).
