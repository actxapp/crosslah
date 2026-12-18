# Source weighting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the multiplying driving estimate with a trust-weighted blend per stage, fading by age, smoothed in the browser, with LTA camera counts as a new source.

**Architecture:** `drive.ts` keeps its pure `estimateDrive(inputs)`; `parts()` builds a prior per stage (today's no-live numbers) and a list of sources `{stage, x, w}`, and blends them. `smooth.ts` eases the shown numbers per trip in memory. The Worker adds per-direction counts to `cam_counts`, reads a 14-day usual by hour, and publishes `queues` (count ÷ usual per trip stage) in `cameras.json`.

**Tech Stack:** React + TypeScript (apps/web, vitest), Cloudflare Worker (workers/edge, vitest), Supabase Postgres.

**Spec:** docs/superpowers/specs/2026-12-18-source-weighting-design.md

## Global Constraints

- With no live inputs, `estimateDrive` returns today's numbers exactly (Plan tab and forecasts must not move).
- TomTom: per visitor, in memory, never stored or sent anywhere. Smoothing state is a module `Map`, never `localStorage`.
- Cameras publish counts only; no people, images or positions.
- Trust: LTA road 4, jam reported 4, jam likely 2, BAS.MY 2, bridge buses 2, crowd 3 × min(1, people ÷ 15), cameras 1 (0 until 7 days of counts for that hour and usual ≥ 3), TomTom 2. Prior weight W0 = 1.
- Fade: weight × 1 up to 10 min old, straight line to 0 at 20 min.
- Smoothing: gap halves every 2 min; every 1 min when rising and a trust-4 source (LTA road or a reported jam) is new since the last value; snap under 1 min; restart after 15 min.
- Range: `c = Σw ÷ (1 + Σw)`, `lo = total·(0.8 + 0.1c)`, `hi = total·(1.35 − 0.15c)`, `lo ≥ 3`, `hi ≥ lo + 2`.
- No new text on Now or Plan. Lower-case "crosslah". No commits until the owner approves; ship as one squashed commit.

## Review Focus

- A source with a missing or NaN age: treated as fresh (age 0), never NaN in the output. Test in Task 1.
- Header gauge and the visitor's own card smooth the same trip with and without TomTom: separate smoothing keys. Test in Task 2.
- Motorbike mode: jam minutes stay unscaled; every other source scaled like the prior. Test in Task 1.
- Camera at night (usual under 3 vehicles): no queue published. Test in Task 3.
- Old `cam_counts` rows with null `jb`/`sg`: ignored by `cam_usual()`. Checked in Task 3's SQL run.

---

### Task 1: The blend in `drive.ts`

**Files:**
- Modify: `apps/web/src/lib/drive.ts` (`DriveInputs`, `DriveEstimate`, `parts()`, `estimateDrive`, `crowdFactor`)
- Create: `apps/web/src/lib/drive.prior.json` (fixture, generated before the change)
- Test: `apps/web/src/lib/drive.test.ts`

**Interfaces:**
- Produces: `DriveInputs` gains `ages?: Partial<Record<'road' | 'jb' | 'bridge' | 'crowd' | 'cams', number>> | null` (minutes), `crowdN?: number | null` (people in the qualifying zones), `cams?: Partial<Record<keyof Stages, number>> | null` (count ÷ usual). `DriveEstimate` gains `conf: number` (0–1). Exports `fresh(age?: number | null): number`, `rangeOf(total: number, conf: number): [number, number]`, `levelOf(ratio: number): 1 | 2 | 3`, `crowdNow(zones, ciqTypical, dow, hr): { r: number; n: number } | null` (`crowdFactor` stays, = `crowdNow()?.r ?? null`).

- [ ] **Step 1: Generate the prior fixture from today's code.** A throwaway script imports today's `estimateDrive` and writes, for every crossing × direction × mode × F ∈ {1, 1.7, 3, 5} × holiday ∈ {1, 1.3} × rainMm ∈ {0, 3} (+ one JB→SG case with an incident "Accident on BKE"), the inputs with all live fields null and the outputs `{lo, hi, road, stages, level}` to `drive.prior.json`.
- [ ] **Step 2: Write the failing tests** in `drive.test.ts`:
  - `no live inputs give today's numbers` — every fixture case: `road`, `stages.*` `toBeCloseTo(…, 6)`, `lo`, `hi`, `level` equal.
  - `an LTA jam pulls the SG stage up but measured data can pull it back` — Causeway SG→JB, F where the prior SG stage is p: jams `{sg: 2, jb: 0}` alone gives `(p + 4·45)/5`; adding crowd r with crowdN 15 gives `(p + 4·45 + 3·p·r)/8` (p without holiday).
  - `a reading fades between 10 and 20 minutes old` — `fresh(5) = 1`, `fresh(15) = 0.5`, `fresh(25) = 0`, `fresh(undefined) = 1`, `fresh(NaN) = 1`.
  - `a 15-minute-old LTA road reading counts half` — road = `(prior + 2·live)/3`.
  - `rain and holiday do not stack on a live road reading` — with roadNow set, rainMm 5 and holiday 1.3 leave `road` unchanged vs none.
  - `motorbike: jam minutes unscaled, other sources scaled` — moto with jams reported: the SG stage = `(0.6·p + 4·45)/5`.
  - `camera ratio counts with trust 1` and `TomTom pulls the road toward its value with trust 2`.
  - `range narrows with more live weight` — `rangeOf(100, 0)` = `[80, 135]`, `rangeOf(100, 1)` = `[90, 120]`.
  - Update the older tests that pinned floors/multipliers (jam floor, crowd × whole checkpoint, TomTom floor) to the blend values; keep their intent (direction of the effect).
- [ ] **Step 3: Run** `npx vitest run apps/web/src/lib/drive.test.ts` — Expected: the new tests FAIL (missing exports / old values).
- [ ] **Step 4: Implement.** `parts()` computes the prior exactly as today's no-live path (road `A0·√F` + incidents, × rain, × √H; checkpoints `C0·F^1.3·H`, bridge, `sgShare` split; × moto), then sources per the spec table, each `x` scaled by moto (except jams), `w = trust · fresh(age)`, and blends each stage `(W0·prior + Σw·x)/(W0 + Σw)`. TomTom last: `x = min(roadBlend, A0·m) + ttDelay − over`, blended into road. Live readings use usual without holiday (`prior / H` for checkpoints). Incidents: inside the LTA road source as `max(0, inc − (roadLive − A0·√F))`; with no LTA road, on the prior and the BAS.MY road value. `live` gets a key when its w > 0. `conf = Σw/(1 + Σw)`.
- [ ] **Step 5: Run** `npx vitest run apps/web/src/lib` — Expected: all PASS (incl. `forecast`, `gauge` tests).

### Task 2: Inputs and smoothing in the app

**Files:**
- Create: `apps/web/src/lib/smooth.ts`, `apps/web/src/lib/smooth.test.ts`
- Modify: `apps/web/src/views/Home.tsx` (`useDriveEstimate`), `apps/web/src/lib/types.ts` (`CamerasDoc.queues`)

**Interfaces:**
- Consumes: Task 1 exports; Task 3's `CamerasDoc.queues?: Record<string, Partial<Record<'sg' | 'bridge' | 'jb', [number, string]>>>` keyed `<crossing>_<direction>`, value `[count ÷ usual, at ISO]`.
- Produces: `smoothEstimate(key: string, target: DriveEstimate, now: number): DriveEstimate`, `resetSmoothing(): void` (tests).

- [ ] **Step 1: Failing tests** in `smooth.test.ts`: first value shown as is; after 2 min the gap is half (`road` 10 → target 30 shows 20); after 15+ min shows the target; a gap under 1 min snaps; rising with `'road'` or `'jam'` newly in `live` halves per 1 min; two keys (`…|tt` and `…|lta`) do not affect each other; `ratio`/`level`/`lo`/`hi` follow the smoothed total (`ratio` = total ÷ (target total ÷ target ratio)).
- [ ] **Step 2: Run** `npx vitest run apps/web/src/lib/smooth.test.ts` — Expected: FAIL (no module).
- [ ] **Step 3: Implement** `smooth.ts` (module `Map<string, {at, road, sg, bridge, jb, live}>`; eases `road` and each stage; rebuilds `checkpoints`, `lo`/`hi` via `rangeOf`, `ratio`, `level` via `levelOf`; `slowest`, `reasons`, `live` from the target). In `useDriveEstimate` pass `ages` (road: from `snapshot.road[k][2]`; jb/bridge: their `road` entries' epoch; crowd: `snapshot.generated_at`; cams: queue `at`), `crowdN` from `crowdNow`, `cams` from `cameras.queues`, then `smoothEstimate(\`${c}|${direction}|${mode}|${ttDelay != null ? 'tt' : 'lta'}\`, est, now)`.
- [ ] **Step 4: Run** `npx vitest run apps/web` and `cd apps/web && npx tsc --noEmit -p .` — Expected: PASS, no type errors.

### Task 3: Camera queues from the Worker

**Files:**
- Create: `supabase/migrations/<prod version>_cam_dirs.sql`
- Modify: `workers/edge/src/lanes.ts` (`STAGES`, `stageQueues`), `workers/edge/src/index.ts` (`countFrame`, `countCams`, `writeCameras` carry-over), `workers/edge/src/vision.test.ts`

**Interfaces:**
- Produces: rows to `ingest_cam_counts` gain `jb`, `sg` (cars + lorries + buses in that direction; motorbikes left out, as their lanes are not the car queue). `cam_usual()` → rows `(cam text, dir text, hr int, med real, days int)`, 14 days, SGT hour, non-null only. `STAGES: Record<cam, Partial<Record<'jb' | 'sg', [trip: string, stage: 'sg' | 'bridge' | 'jb']>>>`: 2701 jb → `causeway_sg_to_jb` bridge, 2701 sg → `causeway_jb_to_sg` bridge, 2702 jb → `causeway_sg_to_jb` sg, 2704 jb → `causeway_sg_to_jb` sg, 4703 jb → `second_link_sg_to_jb` bridge, 4703 sg → `second_link_jb_to_sg` sg, 4712 jb → `second_link_sg_to_jb` sg, 4713 jb → `second_link_sg_to_jb` sg (4713's lorry/bus road included, owner 18 Dec). `stageQueues(counts: Record<cam, Partial<Record<'jb'|'sg', [number, string]>>>, usual: CamUsualRow[], now: number) → Record<trip, Partial<Record<stage, [number, string]>>>`: per trip stage, sum of counts ÷ sum of usual (for each frame's SGT hour) over cameras with a count under 20 min old, usual ≥ 3 and days ≥ 7; omitted otherwise; `at` = oldest used.
- [ ] **Step 1: Failing tests** in `vision.test.ts` (`stageQueues`): two cameras on one stage sum; usual 2 → omitted; days 6 → omitted; 25-minute-old count → omitted; ratio rounded to 2 decimals.
- [ ] **Step 2: Run** `cd workers/edge && npx vitest run src/vision.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `stageQueues` and `STAGES`; `countFrame` adds `jb`, `sg` from `dirCounts`; `countCams` (after the rpc) merges new counts into `prev.counts`, refreshes `usual` via rpc `cam_usual` when over 1 h old, and republishes `cameras.json` with `counts`, `usual`, `queues`; `writeCameras` carries `counts`, `usual`, `queues` forward.
- [ ] **Step 4: Migration** (apply to prod with apply_migration, rename the file to the prod version): `alter table cam_counts add column jb smallint, add column sg smallint`; `ingest_cam_counts` stores them when numbers (clamped 0–500), else null; `cam_usual()` security definer, execute for `service_role` only. Expected: `select * from cam_usual()` runs (empty is fine).
- [ ] **Step 5: Run** `cd workers/edge && npx vitest run` and `npx wrangler deploy --dry-run --outdir <scratchpad>/wb` — Expected: PASS, build OK.

### Task 4: Text and final checks

**Files:**
- Modify: `apps/web/src/lib/i18n.ts` and/or `apps/web/src/legal/*` (the "How we estimate" driving paragraph, 4 languages)

- [ ] **Step 1:** Replace the driving-factors explanation with: each part (road, each checkpoint, the bridge) is a weighted mix of the sources that see it, official LTA data counting most; older readings count less; the number settles over a few minutes instead of jumping. Same in ms, zh, ta.
- [ ] **Step 2: Run** root `npx vitest run` (expected: only the known `tools/tests/privacy.test.ts` fails), `cd apps/web && npx tsc --noEmit -p . && npm run build`, Worker dry run.
- [ ] **Step 3:** Browser check on port 8788 at 390×844: Now card number, header gauge, Plan tab unchanged; no console errors. Stop my server.
