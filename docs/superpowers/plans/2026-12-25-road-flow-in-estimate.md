# Road readings in the car time (v1.6.6) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The dashboard's 5-minute road readings become a "slower or quicker than usual" factor inside the app's car and motorbike time, tested side by side first and turned on by a server switch.

**Architecture:** A SQL function `road_flow()` turns `admin_road_reads` into factors per trip and part. `build_snapshot` adds them to `snapshot.json` as `flow` only when `app_config.road_flow` is `"on"`. `drive.ts` blends them like any other live source. The Worker's hourly job saves the answer with and without the factors in `answer_trial`, whatever the switch says. `answer_hourly` never sees them.

**Tech Stack:** Supabase Postgres (SQL functions, migrations), TypeScript (React app lib, Cloudflare Worker), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-25-road-flow-in-estimate-design.md` (background: `crosslah-dash/docs/requests/2026-12-25-road-condition-in-the-estimate.md`).

## Global Constraints

- Factor = `(1 + s_now) / (1 + s_usual)`, clamped to 0.6–2.5, rounded to 0.1. `s` is `admin_road_reads.parts[i]` (0–3).
- Usual: same effective weekday (`effective_dow`, a holiday reads Sunday) and SG hour with ≥ 3 distinct SG days of reads; else same SG hour on all days with ≥ 3 days; else no factor.
- Reading → part (`parts` is 1-based in SQL; index 1 before the first checkpoint, 2 at it, 3 bridge, 4 before the second, 5 at it): 1 → first checkpoint (`sg` for `*_sg_to_jb`, `jb` for `*_jb_to_sg`); 3 → `bridge`; 4 → second checkpoint (`jb` for SG → JB, `sg` for JB → SG). 2 and 5 unused.
- A reading older than 20 minutes gives no factor.
- Phones get only `flow: { at, trips: { <trip>: { sg?, bridge?, jb? } } }`: no scores, colours or history.
- `TRUST.flow = 2`; weight `TRUST.flow * fresh(age.flow)`; one agreement vote, the average of its parts.
- `answer_hourly` is never built with factors. TomTom is never part of any of this (clause 11.4).
- Visitors see minutes only: no new words, colours or pictures. The only new text is the sources line, verbatim: "crosslah! also reads public traffic maps every 5 minutes to judge how slow each road is." (four languages where the text is translated).
- New SQL objects: RLS on, `revoke all … from public, anon, authenticated`, execute only for `service_role`. The migration is applied to prod only after the owner approves the push.
- Version 1.6.6 in the three package.json files, package-lock.json (lines 3, 9, 26, 5148) and README.md:115.

## Review Focus

1. Switch off, or no `flow` in the snapshot: every estimate must equal today's to the minute. Task 2 pins this.
2. Stale or missing readings (dashboard reader stopped, a trip with no row, a null or NaN part): no factor for that part, no crash. Tasks 1 and 2 pin this.
3. Motorbikes: the factor scales `usual[p]` and then the moto multiplier applies, as for cameras. The jam downgrade must respect `bikesJammed` the same way. Task 2 pins this.
4. `answer_hourly` stays factor-free even with the switch on. `answer_trial.with_flow` uses factors even with the switch off. Task 3 pins both.
5. Holiday hours with no Sunday reads yet fall back to the all-days hour, not to nothing and not to the holiday's real weekday. Task 1 pins this.

---

### Task 1: `road_flow()`, the switch, and `answer_trial` (SQL)

**Files:**
- Create: `supabase/migrations/20261226090000_road_flow.sql`

**Interfaces:**
- Produces: `road_flow() returns jsonb`, the shape `{ "at": <newest read used, ISO>, "trips": { "<trip>": { "sg"?: n, "bridge"?: n, "jb"?: n } } }` with trips without any factor left out; `null` when no trip has one. `build_snapshot()` gains the key `flow` (value `road_flow()` when `app_config` `road_flow` = `'"on"'::jsonb`, else JSON null). Table `answer_trial (trip, mode, hour, without real, with_flow real, primary key (trip, mode, hour))`, the same checks as `answer_hourly` with mode in `('car','moto')`, kept 60 days. `log_answer_trial(p jsonb) returns void`, same shape and error handling as `log_answers`.

- [ ] **Step 1: Write the factor query as a plain SELECT and run it read-only on prod.** Use `execute_sql`, reading `admin_road_reads` and creating nothing. Expected: one row per trip with a newest read under 20 min old. Every factor is null today (only 1 day of reads), and `usual_days` per hour is reported, so the 3-day rule is visible.
- [ ] **Step 2: Check the math with literal values in the same read-only way.** Replace the reads CTE with `values (...)` rows. Expected results:
  - s_now 0.11 against usual 0.11 → 1.0
  - s_now 3 against usual 0.5 → 2.5 (4 ÷ 1.5 = 2.67, clamped)
  - s_now 0 against usual 2 → 0.6 (0.33, clamped)
  - a 25-minute-old read → no factor
  - a holiday at 10:00 with 3 Sunday days at 10:00 → uses the Sunday rows
  - a holiday with 2 Sunday days and 3 all-days days → uses the all-days rows
  - a part with a null score → that key left out
- [ ] **Step 3: Write the migration.**
  - `road_flow()`: `language sql stable security definer set search_path = public`, built from the Step 1 query.
  - `build_snapshot()`: exactly the 20261225090000 body, plus `'flow', case when (select value from app_config where key = 'road_flow') = '"on"'::jsonb then road_flow() end`. Diff the two bodies so this is the only change.
  - `answer_trial` and `log_answer_trial`.
  - No `app_config` row is inserted: the switch is off until the owner sets it.
  - Grants as in Global Constraints.
- [ ] **Step 4: Confirm the file only adds.** `grep -c "drop \|delete from answer_hourly\|truncate" supabase/migrations/20261226090000_road_flow.sql`. Expected: 0 matches outside `log_answer_trial`'s 60-day delete on `answer_trial`.

### Task 2: the factor in the estimate

**Files:**
- Modify: `apps/web/src/lib/types.ts` (`Snapshot`), `apps/web/src/lib/drive.ts` (`DriveInputs`, `TRUST`, `parts()`), `apps/web/src/lib/ltaanswer.ts` (`driveInputs`)
- Test: `apps/web/src/lib/drive.test.ts`, `apps/web/src/lib/ltaanswer.test.ts`

**Interfaces:**
- Consumes: the `flow` shape from Task 1.
- Produces:
  - `Snapshot.flow?: { at: string; trips: Partial<Record<string, Partial<Record<'sg' | 'bridge' | 'jb', number>>>> } | null`.
  - `DriveInputs.flow?: Partial<Record<keyof Stages, number>> | null`.
  - `DriveInputs.ages.flow`: minutes since `flow.at`.
  - `TRUST.flow = 2`.
  - `driveInputs(d, c, direction, mode, now)` fills `flow` and `ages.flow` from `d.snapshot?.flow?.trips[\`${c}_${direction}\`]`.
  - `export const withoutFlow = (s: Snapshot | null) => s && { ...s, flow: null }`, in `ltaanswer.ts`.

- [ ] **Step 1: Write the failing tests in `drive.test.ts`:**
  - `no flow gives exactly today's estimate`: for 4 representative inputs, `estimateDrive({...i, flow: null})` deep-equals `estimateDrive(i)` with no `flow` key.
  - `a flow factor over 1 raises its part and adds "flow" to live`: `flow: { jb: 2 }` on Second Link SG → JB gives `stages.jb` greater than without it, and `live` contains `'flow'`.
  - `a factor under 1 lowers its part`: `flow: { bridge: 0.6 }` gives a lower bridge.
  - `a 20-minute-old reading counts for nothing`: `ages: { flow: 20 }` gives the same estimate as no flow.
  - `flow is one vote however many parts`: `flow: { sg: 2, bridge: 2, jb: 2 }` alone does not reach the two-reading agreement (w0 stays 1). With `crowd: 2` added, it does.
  - `a clear approach downgrades an LTA reported jam to likely`: `jams: { sg: 0, jb: 2 }` with `flow: { jb: 0.8 }` gives the same `stages.jb` as `jams: { sg: 0, jb: 1 }` with the same flow. With `flow: { jb: 1.2 }` it does not.
  - `motorbikes: the factor part is scaled like cameras`: moto with `flow: { jb: 2 }` gives a lower `stages.jb` than car with the same flow.
- [ ] **Step 2: Run them and watch them fail.** `cd apps/web && npx vitest run src/lib/drive.test.ts`. Expected: the new tests FAIL ('flow' not in live, equal stages).
- [ ] **Step 3: Implement in `drive.ts`.**
  - After the camera block: for each `p` of `sg`, `bridge`, `jb` with `ok(i.flow?.[p])`, call `add(p, usual[p] * clamp(f, 0.6, 2.5), TRUST.flow * fresh(age.flow))`, then `seen('flow')` and collect the factor.
  - Then one `vote(average, 1)`.
  - In the jam loop: when `lvl === 2 && ok(i.flow?.[p]) && i.flow[p] <= 1`, use level 1, i.e. `JAM_FLOOR[c][1]` with `TRUST.jamLikely`.
  - Add `flow` to the `ages` type.
- [ ] **Step 4: Write the failing tests in `ltaanswer.test.ts`:**
  - `driveInputs reads this trip's flow and its age`: snapshot `flow: { at: now − 5 min, trips: { causeway_jb_to_sg: { sg: 1.5 } } }` gives `flow` `{ sg: 1.5 }` and `ages.flow` 5 for Causeway JB → SG, and `flow` null for Causeway SG → JB.
  - `withoutFlow drops it`: `ltaMinutes` on `{ ...docs, snapshot: withoutFlow(s) }` equals `ltaMinutes` on the same snapshot built with no `flow` key.
- [ ] **Step 5: Implement in `ltaanswer.ts` and `types.ts`.** Run `npx vitest run && npx tsc --noEmit -p .` in `apps/web`. Expected: all pass. The count is 491 plus the new tests.

### Task 3: the hourly test answers (Worker)

**Files:**
- Modify: `workers/edge/src/answers.ts`, `workers/edge/src/index.ts` (`logAnswers`)
- Test: `workers/edge/src/answers.test.ts`

**Interfaces:**
- Consumes: `withoutFlow`, `ltaMinutes` (Task 2), `road_flow()` and `log_answer_trial` (Task 1).
- Produces:
  - `answerRows(docs, history, now)`: unchanged signature, now always built on `withoutFlow(docs.snapshot)`.
  - `trialRows(docs, history, flow, now): TrialRow[]`, where `TrialRow = { trip; mode: 'car' | 'moto'; hour; without: number; with_flow: number }`. One row per trip × car/moto where both minutes exist and `flow?.trips[trip]` has at least one part.

- [ ] **Step 1: Write the failing tests:**
  - `answer_hourly never carries the factors`: `answerRows` on a snapshot with `flow` equals `answerRows` on the same snapshot without it.
  - `trial rows put both answers side by side`: with `flow: { at: now, trips: { second_link_sg_to_jb: { jb: 2 } } }`, the result is exactly two rows (car and moto) for `second_link_sg_to_jb`, each with `with_flow > without`.
  - `no factors, no trial rows`: `flow` null gives `[]`.
- [ ] **Step 2: Run them and watch them fail.** `cd workers/edge && npx vitest run src/answers.test.ts`. Expected: FAIL (`trialRows` not exported; answerRows differ).
- [ ] **Step 3: Implement.**
  - In `logAnswers`, after `log_answers`, fetch `flow` with `rpc(env, 'road_flow', {})`. On failure, use null and log only the error name.
  - Call `log_answer_trial` with `trialRows(...)` when there are any.
  - The trial uses the RPC's factors, not `snapshot.flow`, so it runs with the switch off.
- [ ] **Step 4: Run all checks.** `npx vitest run` in workers/edge, then the dry run `npx wrangler deploy --dry-run --env production --outdir <scratchpad>/dry`. Expected: all pass (142 plus the new tests), and the dry run builds.

### Task 4: the sources line, version, docs

**Files:**
- Modify: `apps/web/src/lib/i18n.ts` (each language's `how` → "Driving times" section: a new last paragraph), `apps/web/src/legal/terms.ts` (the driving-times paragraph in all four languages: one more sentence), `apps/web/src/legal/credits.ts` (English only, as the file says), the version files listed in Global Constraints, `README.md` (one line under the `AdminTraffic` paragraph on `flow` and the `road_flow` switch).
- Test: `apps/web/src/lib/i18n.test.ts`

- [ ] **Step 1: Write the failing test.** `the sources line is in every language's How text and the English Terms and credits`: for each dict, the "Driving times" paragraphs contain the line (English verbatim; the other three: a non-empty extra paragraph compared with today's count). `terms('en')` and `credits()` contain the English line.
- [ ] **Step 2: Run it and watch it fail.** Then add the texts:
  - English verbatim.
  - Malay: "crosslah! juga membaca peta trafik awam setiap 5 minit untuk menilai sejauh mana perlahannya setiap jalan."
  - Chinese: "crosslah! 也会每 5 分钟读取公开的交通地图，判断每条路有多慢。"
  - Tamil: "ஒவ்வொரு சாலையும் எவ்வளவு மெதுவாக உள்ளது என்பதை அறிய crosslah! ஒவ்வொரு 5 நிமிடமும் பொது போக்குவரத்து வரைபடங்களையும் படிக்கிறது."
- [ ] **Step 3: Bump the version to 1.6.6 and run every check.**
  - In apps/web: `npx tsc --noEmit -p .`, `npx vitest run`, `npm run build`.
  - In workers/edge: `npx vitest run`.
  - Expected: all pass. The build writes `dist/how-crosslah-estimates/index.html` containing the line.

### Task 5: review and release

- [ ] **Step 1: Run a fresh code review subagent (opus) on the whole diff.** Give it the spec, this plan's Review Focus, and the rules above. Fix every Critical and Important finding with a test that fails first.
- [ ] **Step 2: Make one squashed commit, "crosslah v1.6.6: …"**, ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Include the spec and this plan. Then ask the owner before pushing.
- [ ] **Step 3: After the owner approves, push and apply the migration to prod.**
  - Verify: `select road_flow()` runs, `build_snapshot()->'flow'` is null (switch off), and `answer_trial` is empty until the next :37.
- [ ] **Step 4: From about 28 Dec, report to the owner per trip and hour.** Show `without` against `with_flow`, the map level, and any logged crossings. The owner then sets `app_config.road_flow` to `"on"`.
