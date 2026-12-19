# Story Card Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Share as image" button on the Now screen that makes a 1080 × 1920 story image of the whole board (LTA data only) and opens the phone's share sheet with it, or saves it where images cannot be shared.

**Architecture:** A pure model (`lib/storycard.ts`: numbers, words, file name) feeds a canvas painter in the same file; a small view (`views/StoryShare.tsx`) gathers the LTA-only answers for both directions with hooks, keeps a ready-made PNG, and shares or saves it on tap. The Community "Tell a friend" row hosts the button.

**Tech Stack:** React + TypeScript (Vite), Canvas 2D, Web Share API Level 2, Vitest (node environment, no DOM).

**Spec:** docs/superpowers/specs/2026-12-20-story-card-design.md (approved 20 Dec 2026). Visual reference: canvas artifact https://claude.ai/artifact/4ZmHqPwEHKXQG2gYbGX5Mb (Main = dark busy, Light = light busy, Quiet = dark quiet), drawn at 540 × 960; the real image is 2×.

## Global Constraints

- No TomTom data on the card: every number comes from `useAnswer(c, mode, null, false, dir)` (shared `|lta` keys) and the logo gauge's four LTA car estimates.
- Modes on the card: car, motorbike, bus only. No walk.
- Wordmark is always "cr" + gauge dial + "sslah", lower case; the dial needle points where the logo gauge points.
- Nothing personal on the card; nothing uploaded. The image is made on the phone.
- No new dependencies. Fonts: Archivo 400/500/600/800 and Plus Jakarta Sans 800 (already bundled in main.tsx).
- No new buttons on the board itself; the only entry point is the "Tell a friend" row on the Now screen.
- Share link: `https://crosslah.app/?s=story`; saved file name `crosslah-YYYY-MM-DD-HHMM.png` in Singapore time.
- All new words in en, ms, zh, ta (`Dict = typeof en` makes a missing key a type error).

## Review Focus

1. Tapping before the board has loaded: the button is disabled, never a card full of "–".
2. iPhone Safari loses the tap's "user activation" if share waits on a slow draw: the PNG is made ahead (on mount and when the minute or data changes) so the tap shares at once.
3. A cancelled share (AbortError) does nothing; any other failure saves the image instead.
4. Fonts not yet loaded draw in a system font: wait for `document.fonts.load` of the five faces before painting.
5. Long Malay/Tamil words in the headline and slowest line overflow 1080 px: the painter shrinks or wraps text to the width.

---

### Task 1: Fix the How page's outdated TomTom sentence

**Files:**
- Modify: `apps/web/src/lib/i18n.ts` (the How-page TomTom paragraph in en ~line 186, and the same paragraph in ms, zh, ta)
- Test: `apps/web/src/lib/i18n.test.ts`

Since v1.1.4 TomTom's delay is placed on the road, a checkpoint or the bridge. Replace "TomTom sees the roads, not the counter queues, so its delay can only lengthen the road part, never a checkpoint queue already counted." with: "TomTom shows where it is slow (the road, either checkpoint or the bridge), and that part of the time is raised towards it; it never lowers a time, as it sees few phones inside the checkpoint buildings." Same meaning in ms, zh, ta.

- [ ] **Step 1: Failing test** `it('How page no longer says TomTom only lengthens the road (v1.1.4)')`: for every `DICTS` language, the joined How text does not contain `never a checkpoint queue` (en) / the equivalent old phrase in ms, zh, ta (copy each old phrase into the test).
- [ ] **Step 2:** `cd apps/web && npx vitest run src/lib/i18n.test.ts` → FAIL.
- [ ] **Step 3:** Rewrite the sentence in all four languages.
- [ ] **Step 4:** Same command → PASS.

### Task 2: `story` share channel

**Files:**
- Modify: `apps/web/src/lib/hello.ts:4` (`SHARE` map)
- Test: `apps/web/src/lib/hello.test.ts`

- [ ] **Step 1: Failing test:** `expect(refOf('?s=story', '')).toBe('story')`.
- [ ] **Step 2:** `npx vitest run src/lib/hello.test.ts` → FAIL (`direct`).
- [ ] **Step 3:** Add `story: 'story'` to `SHARE`. Check the Worker accepts the new ref value: `grep -n "ref" workers/edge/src/usage.ts`; if it validates against a list, add `story` there with its own test in `workers/edge/src/usage.test.ts`.
- [ ] **Step 4:** Both suites → PASS.

### Task 3: `useAnswer` for either direction

**Files:**
- Modify: `apps/web/src/views/Home.tsx` (`useAnswer`, ~line 267)

**Interfaces:**
- Produces: `useAnswer(c: Crossing, mode: Mode, tt: TomTom | null = null, mine = false, dir?: Direction): Answer` — with `dir` set, every direction-dependent read inside (`useHistory`, `useDriveEstimate`, the network headline, bus) uses `dir` instead of the app's direction. Existing callers unchanged.

- [ ] **Step 1:** Add the parameter and use `const direction = dir ?? app.direction` throughout the hook.
- [ ] **Step 2:** `npx tsc --noEmit -p . && npx vitest run` → all pass (no behaviour change for existing callers).

### Task 4: Story model

**Files:**
- Create: `apps/web/src/lib/storycard.ts`
- Test: `apps/web/src/lib/storycard.test.ts`

**Interfaces:**
- Produces:
  - `type StoryMode = 'car' | 'moto' | 'bus'`
  - `type StoryCell = { m: number; lo: number | null; hi: number | null; level: 0 | 1 | 2 | 3 } | null`
  - `type StoryInput = { now: number; lang: Lang; gauge: { ratio: number; level: 1 | 2 | 3 } | null; cells: Record<Direction, Record<Crossing, Record<StoryMode, StoryCell>>> }`
  - `type StoryModel = { level: 1 | 2 | 3; deg: number; day: string; clock: string; head: string; line: string; dirs: { name: string; rows: { name: string; level: 0 | 1 | 2 | 3; word: string; cells: StoryCell[] }[] }[]; file: string }`
  - `storyModel(i: StoryInput, t: Dict): StoryModel | null` — null when `gauge` is null or no cell has a number.
  - `storyFileName(now: number): string`

Rules (from the spec): `level`/`deg` from the gauge (`gaugeAngle(ratio)`, lib/gauge.ts). `head = t.storyNow[level]`. Row level = highest level of its three cells; `word = t.traffic[level]`. Slowest = the cell with the most minutes (ties: car, then moto, then bus; SG→JB before JB→SG; Causeway before Second Link); when `level === 3` and that cell has `hi`, `line = t.storyWorst(trip, m, hi)`, else `t.storySlowest(trip, m)`, where `trip = t.storyTrip(crossingName, dir, mode)`. Day and clock in Singapore time with `Intl.DateTimeFormat` (`en-SG`, `ms-MY`, `zh-SG`, `ta-SG`): day = weekday + day + short month, clock = hour:minute with am/pm per locale. Ranges: car and moto only; bus cells get `lo`/`hi` null.

- [ ] **Step 1: Failing tests** (fixture: busy evening from the design: Fri 19 Dec 2026 18:40 SGT, SG→JB Causeway car 95 (85–120, level 3), moto 70 (62–90, 3), bus 80 (2); Second Link car 45 (40–56, 2), moto 35 (31–44, 2), bus 60 (2); JB→SG Causeway car 30 (2), moto 22 (1), bus 35 (2); Second Link car 20, moto 16, bus 30 (all 1); gauge ratio 2.9 level 3):
  - `it('heads with the gauge level and names the slowest trip with its worst case')`: `head === 'Jammed right now'`, `line === 'Causeway into JB by car: about 95 min, could be up to 120 if it gets worse'`, `day === 'Friday, 19 Dec'` (or the en-SG form `Intl` gives; assert it contains `19 Dec` and `Fri`), `clock` contains `6:40`.
  - `it('rows take their busiest cell, and bus has no range')`: SG→JB Causeway row `word === 'Jammed'`; bus cell `lo === null && hi === null`.
  - `it('quiet board says the slowest, with no worst case')`: all level 1, gauge level 1 → `line` starts with `Slowest:`.
  - `it('no gauge or no numbers: no card')`: `storyModel({...i, gauge: null}, en)` → null; all cells null → null.
  - `it('missing cells stay empty, not zero')`: a null cell stays null in `rows[].cells`.
  - `it('file name is Singapore date and time')`: `storyFileName(Date.parse('2026-12-19T10:40:00Z')) === 'crosslah-2026-12-19-1840.png'`.
- [ ] **Step 2:** `npx vitest run src/lib/storycard.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Add to `en` in i18n.ts (and ms, zh, ta): `shareImage: 'Share as image'`, `storyTip: 'In Instagram, add a link sticker to crosslah.app'`, `storyNow: ['', 'Smooth right now', 'Busy right now', 'Jammed right now']`, `storyAsk: 'Jam or not? Check first lah.'`, `storyTrip: (crossing: string, dir: Direction, mode: StoryMode) => string` (en: `${crossing} into ${dir === 'sg_to_jb' ? 'JB' : 'Singapore'} by ${mode === 'car' ? 'car' : mode === 'moto' ? 'motorbike' : 'bus'}`), `storySlowest: (trip: string, m: number) => \`Slowest: ${trip}, about ${m} min\``, `storyWorst: (trip: string, m: number, hi: number) => \`${trip}: about ${m} min, could be up to ${hi} if it gets worse\``. Then implement `storyModel` and `storyFileName`.
- [ ] **Step 4:** Same command → PASS; `npx tsc --noEmit -p .` clean.

### Task 5: Painter

**Files:**
- Modify: `apps/web/src/lib/storycard.ts`
- Test: `apps/web/src/lib/storycard.test.ts`

**Interfaces:**
- Consumes: `StoryModel` (Task 4).
- Produces:
  - `type StoryTheme = 'dark' | 'light'`
  - `drawStory(ctx: CanvasRenderingContext2D, s: StoryModel, theme: StoryTheme, t: Dict): void` — paints 1080 × 1920.
  - `storyPng(s: StoryModel, theme: StoryTheme, t: Dict): Promise<Blob>` — waits for the five font faces (`document.fonts.load`), draws on an `OffscreenCanvas` when available else a `<canvas>`, returns a PNG blob.

Layout, colours and type exactly as the artifact's `gen2.py` output at 2× (palettes `T.dark` / `T.light`, level colours, logo tile `#1f5fbf`, gauge arcs `#3fc489` `#f2c94c` `#ff6b6b`, needle path `M19.78 35.55L32.82 37.74L31.18 42.26Z` rotated about (32, 40), mode icons as `Path2D` from the same SVG paths, pill `#1f5fbf` with white "crosslah.app"; bottom padding 252 px so the pill clears Instagram's bar). Text wider than its box: shrink the font down to 70%, then cut with "…".

- [ ] **Step 1: Failing test** with a recording fake context (a `Proxy` whose methods push `[name, args]`, `measureText` returning `{ width: text.length * size * 0.5 }` from the current `font`): `it('paints the time, the headline and every minute value')` — `fillText` was called with `s.clock`, `s.head`, `'95'`, `'85–120'`, `'cr'`, `'sslah'`; `it('fits a long line to the width')` — with a 300-character `line`, every `fillText` x + measured width ≤ 1080 − 64.
- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** Implement `drawStory` and `storyPng`.
- [ ] **Step 4:** → PASS.

### Task 6: Share button

**Files:**
- Create: `apps/web/src/views/StoryShare.tsx`
- Modify: `apps/web/src/views/Community.tsx` (inside `.comm-links`, before the "More…" button; the tip line under the row on phones only)
- Modify: `apps/web/src/styles.css` (button matches `.comm-links` items; tip uses `.muted.small`)
- Test: `apps/web/src/lib/storycard.test.ts`

**Interfaces:**
- Consumes: `useAnswer(c, mode, null, false, dir)` (Task 3), `storyModel` (Task 4), `storyPng` (Task 5), `overall` + `useDriveEstimate` as in Brand.tsx for the gauge.
- Produces:
  - `shareOrSave(file: File, data: { text: string; url: string }, env: { nav: Pick<Navigator, 'share' | 'canShare'> | null; save: (f: File) => void }): Promise<'shared' | 'saved' | 'cancelled'>` in `lib/storycard.ts`.
  - `export default function StoryShare(): JSX.Element` — the button.

Behaviour: the component calls the 12 `useAnswer` hooks unconditionally plus the four gauge estimates, builds the model, and re-makes the PNG in an effect when the model's minute, theme or language changes (kept in a ref). Disabled while the model is null or the first PNG is not ready. Tap: `shareOrSave(new File([png], s.file, { type: 'image/png' }), { text: t.shareText, url: 'https://crosslah.app/?s=story' }, { nav: navigator, save })` where `save` clicks a temporary `<a download>` with an object URL (revoked after). Theme from `document.documentElement` the same way the app picks it.

- [ ] **Step 1: Failing tests** for `shareOrSave`: shares when `canShare({files})` is true (`'shared'`, `share` called once with `files`); saves when `canShare` is missing or false (`'saved'`); a share rejected with `DOMException('', 'AbortError')` → `'cancelled'` and `save` not called; any other rejection → `'saved'`.
- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** Implement `shareOrSave`, `StoryShare.tsx`, the Community change and styles.
- [ ] **Step 4:** `npx tsc --noEmit -p . && npx vitest run && npm run build` → all pass, chunk budget holds.
- [ ] **Step 5: In the browser** (wrangler dev on port 8788, Playwright with `bp.askedAt`/`bp.install` set): Now screen shows "Share as image"; on a desktop viewport the tap saves a PNG; screenshot the PNG in dark and light and compare with the artifact's Main/Light artboards; repeat in Malay to see long words fit.

### Task 7: Release

- [ ] Fresh code review subagent (opus) on the whole change; fix findings with tests first.
- [ ] Bump version to 1.2.0 (package.json ×3, package-lock.json lines 3, 9, 26, 5148, README.md line 115).
- [ ] One squashed commit `crosslah v1.2.0: share the board as a story image` ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; ask the owner before pushing.
