# Camera queue reach Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The furthest camera showing a queue sets an "at least" time for its part of the trip.

**Architecture:**
- The Worker's `stageQueues` adds `floorMin` to each trip part when one of that part's cameras counts at least 1.8× its usual.
- The app's `estimateDrive` raises each part to at least its floor. The floor fades with age.

**Tech Stack:** TypeScript, vitest (workers/edge and apps/web).

**Spec:** docs/superpowers/specs/2026-12-19-camera-queue-reach-design.md

## Global Constraints
- `REACH_KM`: 2702 0.1, 2704 1.8, 2701 0.3, 4713 0.1, 4712 1.0, 4703 0.3.
- The queued threshold is 1.8×. The crawl speed is 4 km/h.
- The existing gate stays: under 20 min old, a usual of at least 3, and at least 7 days of counts.
- A floor never lowers a number.
- An old `cameras.json` without `floorMin` still works.
- The "How we estimate" page gets one sentence in en, ms, zh and ta.

## Review Focus
- A camera below its usual, or under the 1.8× threshold, gives no floor. A test pins this.
- With two queued cameras, the larger distance wins (2704 over 2702). A test pins this.
- A stale floor (20 min or older) adds nothing. A test pins this.
- Motorbikes get the floor scaled by their multiplier for that part (0.6 at a checkpoint). A test pins this.
- When `cams` has a ratio but no floor, the result is the same as today. The existing tests cover this.

---

### Task 1: Worker (`workers/edge/src/lanes.ts`, `vision.test.ts`)
- **Produces:** `stageQueues(...)` returns `Record<trip, Partial<Record<Stage, [number, string] | [number, string, number]>>>`. The third value is `floorMin`, rounded to whole minutes, and it is present only when some camera is queued. Also exports `REACH_KM`, `QUEUED = 1.8` and `CRAWL_KMH = 4`.
- [ ] **Tests:**
  - 2702 at 12 against a usual of 6, plus 2704 at 30 against 15, gives `[2, at, 27]`.
  - 2702 alone at 12 against 6 gives `[2, at, 2]`. (0.1 km ÷ 4 km/h × 60 = 1.5, which rounds to 2.)
  - 2704 at 1.7× gives no third value.
  - 4712 at 2× gives `[2, at, 15]`.
- [ ] Run `cd workers/edge && npx vitest run src/vision.test.ts`. Expected: FAIL. Then implement, and run again. Expected: PASS.

### Task 2: App (`apps/web/src/lib/drive.ts`, `types.ts`, `views/Home.tsx`, `i18n.ts`)
- **Consumes:** the `CamerasDoc.queues` values `[ratio, at, floorMin?]`.
- **Produces:** `DriveInputs.camFloors?: Partial<Record<'sg' | 'bridge' | 'jb', number>> | null`. `WITHOUT.cams` also clears `camFloors`.
- [ ] **Tests** in `drive.test.ts`:
  - `camFloors: { sg: 27 }`, with a fresh `ages.cams`, gives `stages.sg ≥ 27`, and `live` includes `cams`.
  - The same floor with `ages.cams: 25` gives the same result as with no floor.
  - Motorbike: `stages.sg ≥ 27 × 0.6`.
  - A floor below the current value leaves the estimate unchanged.
- [ ] Implement:
  - in `parts()`, after the blend: `out[p] = max(out[p], floor × m[p] × fresh(age.cams))`;
  - `seen('cams')` when it raises a value;
  - `Home.tsx` passes `camFloors` from `q`;
  - the `types.ts` tuple;
  - the "How we estimate" sentence in four languages.
- [ ] Run apps/web tsc, vitest and the build. Expected: all pass.
