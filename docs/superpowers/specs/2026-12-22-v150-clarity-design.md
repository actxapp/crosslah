# crosslah v1.5.0: one clear way to show each thing — design

Approved direction: 22 Dec 2026 (owner picked all four fix packages, one release, and the decisions below).

## Why

A design review of the live app (22 Dec, two independent reviewers, score 23/40) found that the
basics are strong but the same few ideas are drawn two to four different ways on different screens:
direction, traffic level, the "usual times by hour" chart, checkpoint names, times. A first-time
commuter during the school holidays has to work out that these are the same thing. The owner wants
the app easier to understand, consistent from screen to screen, and not crowded. No new visual
direction: everything reuses the existing look (Archivo, the colour tokens in `apps/web/src/styles.css`,
the dark board, the floating tab bar).

Success: a first-timer can open crosslah, read "jam or not" for their way and mode, and move to Plan,
Map or Cameras without meeting a second name, scale, chart or direction control for something they
have already seen.

## Goals

1. **One way per idea** — one direction control, one traffic scale, one usual-times chart, one picker
   style per kind of choice, one name per checkpoint, one clock format.
2. **Numbers that agree** — the same trip time is labelled the same way everywhere; parts add up; "Live"
   only when something is live.
3. **Calmer Now page** — Now is about "right now"; secondary cards move or fold.
4. **Readable for everyone** — contrast, text size and tap size pass; Malay and Tamil fit.

## Non-goals

- No new look, fonts, colours outside the existing tokens, or new features.
- No change to how estimates are calculated, except the level thresholds below.
- No change to how location is used. (Delaying the location popup only changes *when* it is asked.)
- Not consolidating every font size and corner radius in the stylesheet (34 sizes, 25 radii today):
  only the parts this release touches move onto the existing scale.
- RTS Link, TomTom use and the share card layout stay as they are (except level words and the dial).

## Anti-goals (would make this a failure even if it works)

- A level word that disagrees with the colour next to it.
- Two controls for the same choice that can show different values.
- Removing something a daily commuter relies on without a one-tap way back to it.
- Main JS chunk over its 500 kB budget (498.08 kB today).

## Constraints (standing project rules)

- Lower-case "crosslah"; wordmark "crosslah!"; the "o" is the gauge dial, always drawn.
- TomTom: never stored or shared; the logo gauge, Plan and share card stay LTA-only.
- Four languages (en, ms, zh, ta) for every new or changed string.
- Ratings/feedback rules and "no 'turn off' on promo cards" still apply.
- One squashed release commit `crosslah v1.5.0: …`, code review subagent before commit, ask before push.

## Approaches considered

- **A. Fix each finding where it is** (patch screens one by one). Fast, but leaves the duplicated
  components in place, so drift comes back.
- **B. Shared building blocks, then point every screen at them** (one level scale module, one chart
  component, one picker component, one name table). More work up front, and the fix stays fixed.
  **Chosen** (owner picked all four packages as one release; B is the only way the "one way per idea"
  goal holds).
- C. Redesign the information architecture (merge tabs). Out of scope: the owner asked for no new views.

## Decisions made by the owner (22 Dec)

1. **Direction**: the header pill is the only direction control. Remove the Now page's "Which way are
   you going?" card. First-time visitors get a one-time highlight on the pill ("Tap to change
   direction"), gone after the first tap or after it has been shown once. "Before you cross" drops its
   own "To JB / To Singapore" state and follows (and sets) the app direction. The board's "Switch" stays
   (it sets the same app direction).
2. **Usual-times chart lives in Plan only**. Now loses its chart (`BestTime compact`) and gets one
   line linking to Plan › Trip ("Usual times by hour →"). Plan › Trip and Trends draw the same chart
   component with a 12-hour clock and the same "now" marker.
3. **Five traffic levels everywhere**: Quiet · Normal · Busy · Jammed · Very jammed — board, selected
   card, Plan, Trends, Map legend and roads, story card, trip card, logo needle and the Now button ring.
4. **The logo dial gets 5 arcs everywhere**: header, app icon (`icon.svg`, `icon-180.png`,
   `icon-512.png`), splash, `og.png`, the wordmark "o", and the share/trip card logos.
   Colours: the existing level tokens `--l1`…`--l5` (green, light green, amber, orange, red).
5. **Level thresholds (car, motorbike, walk; ratio = time ÷ usual quiet time)**: Quiet < 1.3 ·
   Normal 1.3–1.6 · Busy 1.6–2.6 (unchanged) · Jammed 2.6–3.5 · Very jammed ≥ 3.5.
6. **Board row word names the mode**: "Bus · Busy" (it follows the selected mode, as today).
7. One release, v1.5.0.
8. **"Live" tag = live data only**: shown when anything measured right now feeds the time (LTA road
   speeds and slow-road signals, bridge and JB-side speeds, cameras, queue reports, live bus arrivals,
   incidents, and TomTom on the visitor's own Now board). Holiday or rain adjustments alone never make a
   time "Live": it shows "Usual for this hour" with the reason chip.
9. **Bus thresholds approved**: Quiet < 1.2 · Normal 1.2–1.4 · Busy 1.4–2.0 · Jammed 2.0–2.7 ·
   Very jammed ≥ 2.7.

## The design, by package

### 1. One way per idea

- **Direction**: as decision 1. `askWay` and `section.way-ask` go; `Cross.tsx` uses the app direction
  (its segmented control, if kept, writes `setDirection(…, 'manual')`).
- **Crossing carry-over** (*my call* on the rule): one app-wide crossing. A crossing the visitor picks
  (a board tap on Now, or the crossing control on Plan or Trends) sticks for this visit, until the app is
  closed or reloaded, and survives a direction change. With no pick this visit, every screen uses Now's
  quickest crossing for the current mode. Not saved between visits.
- **Level scale module**: one place that maps a ratio to level 1–5 and gives its word and colour token;
  `levelOf`, `overall`, the walk and bus level code, the map legend (`t.level`) and the board/story
  words (`t.traffic`) all use it. The two word lists merge into one 5-word list.
  - Bus keeps its own ratio basis (door to door vs quietest usual hour). Its thresholds today are
    1.4 / 2.0; new: Quiet < 1.2 · Normal 1.2–1.4 · Busy 1.4–2.0 (unchanged) · Jammed 2.0–2.7 ·
    Very jammed ≥ 2.7 (owner approved, decision 9).
  - Map zone/road levels already arrive as 1–5: they map straight onto the five words.
- **Colours**: each level always uses its token `--l1`…`--l5` (dark-theme variants already exist).
  Board cells, status chips, map legend, chart bars, story and trip cards all use them. The journey-part
  bars (road, checkpoint, bridge) stop using traffic colours: neutral fills, hatched = estimate.
- **One chart**: a single "usual times by hour" component (bars, 12-hour axis 6 am · 12 pm · 6 pm ·
  11 pm, past hours grey, "now" outlined in the accent colour, bars in level colours). Used by Plan ›
  Trip and by Trends' day view. Trends' heatmap stays, on the same 12-hour labels.
- **One picker style**: 2–4-way exclusive choices (crossing, mode, Plan sub-tabs, theme, language,
  alert filters) use the existing segmented control with the sliding marker (`mode-switch`/`pills`
  look, 44 px). Chips stay only for day pickers and map filters.
- **Names**: one table of display names per checkpoint, plain name first, acronym after:
  "Woodlands Checkpoint", "Tuas Checkpoint", "JB checkpoint (BSI)", "JB checkpoint (KSAB)".
  Plan route cards say which side ("SG checkpoint" / "JB checkpoint"), not "Checkpoint" twice.
- **Times**: 12-hour everywhere ("9:41 pm", no leading zero, as the trip card already does);
  Alerts' raw "(22/12)20:14" reformatted; dates "Tue 15 Dec".
- **Headings**: every tab has one visible page title in the same style (`h1.view-h`): Now's board
  heading stays screen-reader-only, Plan's duplicate h1 becomes h2, Map gets an h1.

### 2. Numbers that agree

- Every trip time carries one short tag in the same place: "checkpoint to checkpoint" or
  "door to door" (Now, Plan, Trends). Plan's bus option cards show the door-to-door total with the
  checkpoint part under it, so 68 and 150 are visibly the same trip.
- The stage strip and "More details" show the same checkpoint minutes; if a figure includes the queue
  to the gate, its label says so.
- "Live" tag as decision 8, from one shared rule used by Now, Plan and Trends. Plan bus cards with no
  live data show "Estimate", not "Live".
- Reason chips read as minutes: "Holiday traffic +4 min".
- Map routes: one note above the list ("? = route not yet checked") instead of a "?" on every row;
  route chips use outlined style so operator red/orange are not read as traffic.

### 3. Calmer Now page

Order on Now: updated line · trip strip / crossing card (when present) · board (+ other way) ·
selected card · "Usual times by hour →" link · cameras strip · one closed "Before you go" card
(petrol, exchange rate, official notices, ICA updates inside, each as today) · favourites (bus) ·
one share prompt · disclaimer.
- "Tell a friend" becomes one Share button (native share sheet, fallback copy link); the separate
  "Be one of the first…" appeal shows only when the main community card is not shown.
- The location popup no longer opens on first paint: it opens after the visitor has interacted once
  (taps a board number, switches tab or scrolls past the board), and still at most once a week.

### 4. Readable for everyone

- Contrast ≥ 4.5:1 (≥ 3:1 for ≥ 24 px or bold ≥ 18.66 px) for the measured failures: board
  checkpoint numbers, white minutes in Plan trip bars (move the numbers out of the bar or use dark
  text), map route chip text (pick text colour by background luminance), Alerts grey text, stale
  "updated" line, Trends "worse" text.
- No visible text under 12 px (the 7.5 px "min", 9.6 px bar numbers, 10.5–11 px tab and board labels
  go to ≥ 12 px).
- Every control ≥ 44 px tall or with a 44 px hit area: Plan sub-tabs, selects, Switch, day chips,
  Settings switches and fold headers, "Official page" links, map zoom, legal links. Trends hour bars:
  the whole plot picks the nearest hour.
- Malay and Tamil: board column headers and row names wrap instead of overlapping; tested at 360 and
  390 px in all four languages.
- Language: a compact language choice on the first-visit highlight (EN · BM · 中文 · தமிழ்), as well
  as in Settings.
- Dark mode: the board gets a 1 px `--line` border so it doesn't merge with the background.

## Words to add or change (owner to check the translations)

| en | ms | zh | ta |
|---|---|---|---|
| Quiet | Lengang | 畅通 | அமைதி |
| Normal | Biasa | 正常 | இயல்பு |
| Busy | Sibuk | 繁忙 | பரபரப்பு |
| Jammed | Sesak | 拥堵 | நெரிசல் |
| Very jammed | Sangat sesak | 严重拥堵 | கடும் நெரிசல் |
| Tap to change direction | Ketik untuk tukar arah | 点击更改方向 | திசையை மாற்ற தட்டவும் |
| Usual times by hour → | (existing heading) | (existing) | (existing) |
| Before you go | Sebelum anda pergi | 出发前 | புறப்படும் முன் |

## Left to the builder

- Exact dial geometry for 5 arcs (keep the overall shape, gaps and needle; regenerate icons with
  `tools/brand/logo.mjs`), and the needle stops for the new thresholds.
- Component names and file layout for the shared scale, chart, picker and names table.
- How the first-visit highlight looks, within the existing tokens (a small callout under the pill).
- Keeping the main chunk under 500 kB (removing the Now chart and way-ask helps; lazy-load if needed).

## Release

v1.5.0, version bumped in the usual 5 files, one squashed commit, fresh code-review subagent before
commit, owner approval before push. In-app: no location notice needed (location use unchanged).
