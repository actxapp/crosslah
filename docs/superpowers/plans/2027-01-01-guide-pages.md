# Guide Pages (v2.1.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (the owner's standing choice: one session, on `main`, nothing committed until the release). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Seven pages that answer "how long to cross" questions with crosslah!'s own hourly figures, readable by search engines and AI assistants, and new words on the front page.

**Architecture:** One pure module, `apps/web/src/guides/`, turns (page, language, figures or null) into a full HTML page. The Worker calls it for the guide addresses and reads the figures from `guides.json`, which one SQL function makes and the cron copies once an hour. The front page, 404 page, site map, llms.txt and fonts are plain files written by the build.

**Tech Stack:** TypeScript, Vite 8, Cloudflare Worker with static assets, Supabase Postgres, vitest. No new package.

**Spec:** [docs/superpowers/specs/2027-01-01-guide-pages-design.md](../specs/2027-01-01-guide-pages-design.md)

**Drawings:** the artifact named in the spec. Driving and motorbike are the source of truth for layout, colours and the words in four languages.

## Global Constraints

- "Figures come only from crosslah!'s own hourly record (`answer_hourly`)." Nothing under `guides/` may import TomTom code or `road_queue` figures.
- "Every time is called an estimate." "crosslah!" in all text. The not-official line (`notAffiliated`) is on every page.
- "No script of ours on a guide page."
- Limits: 60 minutes, 50 by motorbike. Same: less than 5 minutes apart. Quick: within 1.4 times the quickest. Fewest days per hour: 2. Oldest latest estimate: 3 hours.
- Text contrast at least 4.5:1, bars and controls 3:1, tap targets 44 px, no sideways scrolling at 320 px.
- Languages on at release: `['en']`. An unchecked language is `noindex` and is named nowhere.
- The front page's first JavaScript file does not grow by more than 1 KB. Guide words are never in the app's own files.
- No commit before the code review. The database function on the live database and the push each need the owner's own yes.

## Review Focus

1. **No figures file, a broken one, or one with a missing road or way** (first hour after release, a failed job): the page is sent with code 200, without those figures, and no "null", "NaN" or empty chart. (Tasks 3, 5)
2. **The hourly job has stopped:** a latest estimate over 3 hours old is not shown as now; the usual hours stay. (Task 3)
3. **Few days of a kind** (only one holiday counted, or none): no bar for that hour; with no bars at all the chart gives way to one line. (Tasks 1, 3)
4. **All hours slow, or none slow, or the quickest run crosses midnight:** the sentence is still true. (Task 1)
5. **An old copy of the app, or an open tab, asks for a file of the previous release after wrong addresses start to answer 404:** the app reloads itself as today. (Task 6)

## File Structure

| File | Holds |
|---|---|
| `apps/web/src/guides/figures.ts` | the shape of `guides.json`, reading it safely, and the rules that turn hours into facts |
| `apps/web/src/guides/words.ts` | every word of the guide pages in four languages |
| `apps/web/src/guides/pages.ts` | the seven pages, their addresses, `GUIDE_LANGS`, links between them. No words, so the app may import it |
| `apps/web/src/guides/page.ts` | draws one page: head, styles, road picture, charts, rules, questions |
| `supabase/migrations/20270107090000_guides.sql` | `build_guides()` |
| `workers/edge/src/guides.ts` | answers a guide address |
| `apps/web/build/front.ts` | the front page's text and the 404 page |

Changed: `workers/edge/{wrangler.jsonc,src/index.ts,src/usage.ts}`, `apps/web/{index.html,vite.config.ts,build/seo.ts}`, `apps/web/src/{views/Home.tsx,lib/hello.ts,lib/i18n.ts}`, `README.md`, versions.

---

### Task 1: Figures and the facts in them

**Files:** Create `guides/figures.ts`, `guides/figures.test.ts`

**Interfaces — Produces:**
```ts
export type Trip = 'causeway_sg_to_jb' | 'causeway_jb_to_sg' | 'second_link_sg_to_jb' | 'second_link_jb_to_sg';
export type Way = 'car' | 'moto' | 'bus' | 'walk';
export type Hours = (number | null)[];                                  // 24, Singapore time
export type Guides = {
  at: number;                                                           // epoch seconds when the latest estimate was made (its hour + 41 min)
  from: string; to: string; days: { work: number; off: number };        // first and last day counted
  now: Partial<Record<Trip, Partial<Record<Way, number>>>>;
  usual: Partial<Record<Trip, Partial<Record<Way, { work: Hours; off: Hours }>>>>;
};
export function readGuides(raw: unknown): Guides | null;                // null for anything that is not this shape; odd numbers become null
export const limitOf = (w: Way): number => (w === 'moto' ? 50 : 60);
export type Run = { from: number; to: number };                         // to = the hour it ends, 0-23; a whole day is {0, 0}
export type Facts = { slow: Run[]; around: number | null; peak: number; peakMin: number; namePeak: boolean; quick: Run; quickMin: number; quickMax: number };
export function factsOf(h: Hours, limit: number): Facts | null;         // null with fewer than 12 known hours
export function compare(second: number, causeway: number): { quicker: 'causeway' | 'second_link' | null; by: number };
```

- [ ] **Write the tests.** With the hours of the approved drawings:
```ts
const WORK_JB = [25,21,23,25,23,23,23,30,48,74,86,79,65,37,35,43,44,64,69,92,87,78,82,55];
const OFF_JB  = [24,22,24,25,23,24,24,51,66,85,67,67,58,52,56,41,34,27,28,33,39,35,35,33];
const WORK_SG = [33,26,25,27,40,74,120,98,78,52,53,52,60,51,52,47,61,54,49,49,43,30,31,32];
const MOTO_OFF_JB = [18,16,17,18,17,17,17,42,43,56,44,44,39,34,37,28,24,19,20,24,30,24,24,23];
expect(factsOf(WORK_JB, 60)).toMatchObject({ slow: [{ from: 9, to: 13 }, { from: 17, to: 23 }], namePeak: false, quick: { from: 0, to: 7 }, quickMin: 21, quickMax: 25, peakMin: 92 });
expect(factsOf(OFF_JB, 60)).toMatchObject({ slow: [{ from: 8, to: 12 }], peak: 9, namePeak: true });
expect(factsOf(WORK_SG, 60)).toMatchObject({ slow: [{ from: 5, to: 9 }], peak: 6, namePeak: true, quick: { from: 21, to: 4 } }); // 12 pm and 4 pm stand alone: dropped
expect(factsOf(MOTO_OFF_JB, 50)).toMatchObject({ slow: [], around: 9 });
```
  Also: all 24 hours at 70 → `slow: [{ from: 0, to: 0 }]`; all at 20 → `slow: []`, `around` = the peak hour; slow 22, 23, 0, 1 → one run `{ from: 22, to: 2 }`; three long runs → the two longest in clock order; 11 known hours → `null`; a `null` inside a run ends it. `compare(38, 39)` → `{ quicker: null, by: 1 }`; `compare(82, 69)` → `{ quicker: 'causeway', by: 13 }`; 5 apart is not the same.
  `readGuides`: `null`, `'x'`, `{}` and a 23-hour list → `null`; minutes of 0, -3, 601 or `'40'` → that value missing, the rest kept.
- [ ] Run `cd apps/web && npx --no-install vitest run src/guides`. Expected: FAIL, module not found. Implement. Expected: PASS.

### Task 2: The pages and their words

**Files:** Create `guides/pages.ts`, `guides/words.ts`, `guides/words.test.ts`

**Interfaces — Produces:**
```ts
// pages.ts
export const GUIDES = ['causeway', 'second-link', 'drive', 'motorbike', 'walk', 'bus', 'best-time'] as const;
export type GuideId = (typeof GUIDES)[number];
export const GUIDE_LANGS: Lang[] = ['en'];                              // switched on, each after a good reader has checked it
export const guidePath = (id: GuideId, lang: Lang): string;             // '/drive/', '/zh/drive/'
export function guideAt(pathname: string): { id: GuideId; lang: Lang } | null;  // '/en/drive/' and '/drive' → null
// words.ts
export type GuideWords = { title; desc; h1; intro?; qs: { q: string; a: string }[] /* per page */ };
export const WORDS: Record<Lang, { common: Common; pages: Record<GuideId, GuideWords> }>;
export function slowLine(f: Facts, lang: Lang): string;                 // "Slowest 9 am to 1 pm and 5 to 11 pm."
export function quickLine(f: Facts, lang: Lang): string;                // "Quickest before 7 am."
export function roadsLine(now: Guides['now'], way: Way, lang: Lang): string | null;
export function leadLine(f: Facts, way: Way, lang: Lang): string;       // minutes to the nearest 5
```
Hours are written by `hourLabel` from `lib/i18n.ts`; 12 and 0 read as the words for noon and midnight when a run ends there. In English a run inside one half of the day names it once ("5 to 11 pm").

- [ ] **Write the tests.** The English lines of the drawings, word for word:
```ts
expect(slowLine(factsOf(WORK_JB, 60)!, 'en')).toBe('Slowest 9 am to 1 pm and 5 to 11 pm.');
expect(slowLine(factsOf(OFF_JB, 60)!, 'en')).toBe('Slowest 8 am to noon, with the peak at 9 am.');
expect(slowLine(factsOf(MOTO_OFF_JB, 50)!, 'en')).toBe('Slowest around 9 am.');
expect(quickLine(factsOf(WORK_SG, 60)!, 'en')).toBe('Quickest from 9 pm to 4 am.');
expect(leadLine(factsOf(WORK_JB, 60)!, 'car', 'en')).toBe('Over the Causeway, usually about 20 to 25 minutes before 7 am, and about 90 minutes at the busiest hour. On working days the slow hours to JB are 9 am to 1 pm and 5 to 11 pm.');
```
  The same four chart lines in ms, zh and ta against the drawings' words. Every page in every language has a title of at most 60 letters before " | crosslah!" (English titles exactly as in the spec's table), a description of 70 to 160 (zh and ta: at most 100), at least 3 questions, and no two pages in a language share a title, description or heading. No text contains "Crosslah" with a capital or "crosslah" without "!", except in addresses. Motorbike, bus and walking pages each have a question whose answer says the time is not measured.
- [ ] Run, see it fail, write the words, run again. Expected: PASS. Words for drive and motorbike come from the drawings; the other five follow the spec's "What the five pages not drawn say" and reuse the app's `walkHow`, `walkNote`, `walkCautionH`, `walkCaution` and `walkTips`.

### Task 3: Drawing a page

**Files:** Create `guides/page.ts`, `guides/page.test.ts`

**Interfaces — Consumes:** Tasks 1 and 2, `CROSS` and `srcUrl` (`lib/cross.ts`), `wordmark` (`tools/brand/logo.mjs`), `schoolOnly` (`lib/daykind.ts`).
**Produces:** `export function guidePage(o: { id: GuideId; lang: Lang; guides: Guides | null; now: number; site: string }): string`

- [ ] **Write the tests,** each for all 28 pages unless it names one:
  - starts with `<!doctype html>`, one `<h1>`, `lang` set, canonical to its own address, no `<script`, no `style` url outside the site, every link to another site is https, `notAffiliated` present.
  - with sample figures: the minutes of the road picture, 24 rows in the hour table, a `<text>` or cell for every known hour, "Estimated" beside the latest time.
  - `guides: null`, `usual: {}`, one road missing, one way missing: no "null", "undefined", "NaN"; no `<svg` chart without bars; the live button is there.
  - "Woodlands or Tuas?": each pair is the usual minutes of both roads at the Causeway's busiest hour of that chart; with the drawing's car hours the first pair is 7 pm, 92 minutes. A pair with one side missing is left out.
  - `now` three hours and one minute after the estimate: no road picture minutes, charts stay. At two hours 59 minutes: shown.
  - `days.off: 0`: the weekend chart gives way to one line, the working-day chart stays.
  - language: with `GUIDE_LANGS = ['en']` an English page has no language row and no `hreflang`; `/zh/drive/` has `noindex`. With all four on, each page names all four and itself.
  - a `<` or `"` in any word comes out escaped.
- [ ] Run, see it fail, build it from the drawings, run again. Expected: PASS. Day and night colours from `looks/strait.css`; fonts from `/fonts/` (Task 6). Each page is at most 60 KB before compression.
- [ ] Write the 28 pages with sample figures to `.superpowers/guides/` and look at them at 320, 390, 768 and 1280 px, light and dark. Expected: nothing cut off or scrolling sideways, and the two drawn pages match the drawings.

### Task 4: The hourly figures

**Files:** Create the migration, `supabase/migrations/20270107090000_guides.sql`; modify `workers/edge/src/index.ts`, `workers/edge/src/answers.ts`; test `workers/edge/src/guides.test.ts`

**Interfaces — Produces:** `build_guides() returns jsonb` in the shape of `Guides`; `guides.json` in the private bucket; `GUIDES_AT = 43` beside `LOG_AT`.

- [ ] Write the function: `language sql stable security definer set search_path = public, pg_temp`; last 42 days up to yesterday for `usual`, days through `day_kinds`, `skip` left out, kinds 0 and 1 → `work`, 2 and 3 → `off`; `percentile_cont(0.5)` per trip, mode, kind and Singapore hour, `null` with fewer than 2 days; `now` from the latest hour kept and `at` that hour plus 41 minutes, when the cron works it out (`LOG_AT.answers`); mode `bus_door` left out. `revoke all … from public, anon, authenticated; grant execute … to service_role`.
- [ ] Run the function's query on the live database as a read only. Expected: 14 pairs of road and way, 24 hours each, under 200 ms. Work out two of its numbers again with a separate plain query. Expected: the same.
- [ ] Test: at minute 43 the cron calls `build_guides` once and saves `guides.json`; at minute 42 it does not; an error is logged and the other jobs finish. Asking for `/data/guides.json` answers 404. Run, see it fail, implement with `copy(env, 'build_guides', 'guides.json', 600)`, run again.

### Task 5: The Worker answers the guide addresses

**Files:** Create `workers/edge/src/guides.ts`; modify `index.ts`, `wrangler.jsonc`; test `workers/edge/src/guides.test.ts`

**Interfaces — Produces:** `export async function serveGuide(req: Request, env: Env, ctx: ExecutionContext): Promise<Response | null>` (null: not a guide address)

- [ ] **Write the tests:**
  - GET and HEAD `/drive/` → 200, `text/html; charset=utf-8`, `cache-control: public, max-age=600`. POST → 404.
  - the headers are on every guide answer, set by the Worker itself, since Cloudflare does not add `_headers` to what a Worker makes: `X-Content-Type-Options`, `Referrer-Policy` as in `build/headers.ts`, and a policy of its own: `default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; script-src https://static.cloudflareinsights.com; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.
  - figures answer 404, 500, never come back within 3 seconds, or are not JSON → 200 without figures. Two requests within 10 minutes read the file once.
  - a search engine's or AI assistant's user agent gets the same page as a phone.
  - `/ms/nothing/` and `/en/drive/` go to the page files.
- [ ] Run, see it fail, implement, run again. In `wrangler.jsonc` add the seven addresses and `/ms/*`, `/zh/*`, `/ta/*` to `run_worker_first`, and set `not_found_handling` to `404-page`.
- [ ] Time 200 pages drawn in a row in Node. Expected: under 3 ms each after the first ten.

### Task 6: The plain files

**Files:** Create `apps/web/build/front.ts`, `apps/web/build/front.test.ts`; modify `index.html`, `vite.config.ts`, `build/seo.ts`, `build/seo.test.ts`

**Interfaces — Produces:** `frontText(): string` (goes in at a `<!--front-->` mark inside `#root`, under the opening picture), `notFoundPage(site: string): string` (`dist/404.html`, `noindex`).

- [ ] **Write the tests:** the built `index.html` has the new title and description from the spec, the old `og:title`, one `<h1>`, seven guide links, and no minutes; `sitemapXml` lists 9 addresses with `GUIDE_LANGS = ['en']` and none under `/zh/`; `llmsTxt` names the seven pages; the build stops with an error when the `<!--front-->` mark is gone.
- [ ] Run, see it fail, implement. The build copies `instrument-sans-latin-{400,600,700}-normal.woff2` and `plus-jakarta-sans-latin-800-normal.woff2` to `dist/fonts/` with their names in the year-long cache rule of `public/_headers`. A `<noscript>` style hides the opening picture so the text shows.
- [ ] Open the built app at 390 px on a slowed connection. Expected: the opening picture covers the text from the first frame, then the app; no flash of text, same first paint as v2.0.1 within 50 ms.
- [ ] With a page of the previous build open, ask for one of its files that no longer exists. Expected: the app reloads itself once, as today.

### Task 7: The Guides line, and how visits arrive

**Files:** Modify `views/Home.tsx`, `lib/i18n.ts`, `lib/hello.ts`, `workers/edge/src/usage.ts` and their tests; create `/Users/yingkit/Documents/repo/crosslah-dash/docs/requests/2027-01-02-visit-sources.md`

- [ ] **Write the tests:** `refOf('?s=guide', '')` → `'guide'`; `refOf('', 'https://chatgpt.com/')`, `refOf('?utm_source=chatgpt.com', '')`, `perplexity.ai`, `copilot.microsoft.com`, `gemini.google.com`, `claude.ai` → `'ai'`; `https://www.google.com/` stays `'search'`; `https://notclaude.ai.example.com/` → `'direct'`. The Worker keeps `ai` and `guide` and still turns an unknown value into `other`. The Now tab has seven guide links; in Malay with only English on, they open the English pages and the line ends with "(English)".
- [ ] Run, see it fail, implement, run again. Write the dashboard request (two labels: "AI assistant", "Guide page"). Do not change the dashboard's code.
- [ ] Pictures of the end of the Now tab in all seven looks, light and dark, at 360 px. Expected: readable, nothing under the tab bar.

### Task 8: The whole thing, then the release

- [ ] All tests in `apps/web`, `workers/edge` and the two files in `tools/`; types; build. Expected: all pass, first JavaScript file within 1 KB of v2.0.1.
- [ ] Run the Worker on port 8788 with the built files and ask for all 28 pages, `/`, `/how-crosslah-estimates/`, `/nothing`, `/drive`. Expected: 200 and the headers of Task 5; `/nothing` 404; `/drive` sent on to `/drive/`. The live figures file does not exist yet, so this also proves the page without figures.
- [ ] Check contrast and sideways scrolling on all 28 pages, and read each English page once from top to bottom against its own charts.
- [ ] Version 2.1.0 (three `package.json`, `package-lock.json`, README). Code review by a fresh reviewer with the Review Focus list. Fix, check the fixes again.
- [ ] Show the owner pictures of all seven pages. Ask for the two approvals: the database function on the live database, then commit and push.
- [ ] After the push: the 28 pages and the front page on the live site; after the next minute 43, the figures. Then the owner can submit the site map in Google and Bing.
