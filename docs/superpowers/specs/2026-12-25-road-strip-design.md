# Road levels in the stage bar: the road part by part on the app (v1.6.7)

Approved direction: 25 Dec 2026, by the owner, from the design board "crosslah! road sections board":
the road levels merged into the existing stage bar ("Merged bar, after the design review", design A), all four
ideas, booths read "both" (map word in grey, the usual-hour note in colour).

## Why

The admin dashboard reads the public traffic maps every 5 minutes and scores each trip in five parts, in the order
it is driven: before the first checkpoint, at it, the bridge, before the second checkpoint, at it. The owner wants
visitors to see the same thing: where on the trip the road is slow, for both crossings and both directions, booths
included. Since v1.6.6 the readings can already change the car time (behind `road_flow`); this release shows them.

## Goals

1. **Road levels merged into the stage bar (design A)** in the trip card (Home, the selected crossing), car and
   motorbike only. Today's stage bar (`StageLine`) stays exactly as it is (its colours, its slate "slowest" piece,
   its `grow` animation, its "Slowest part now: …" line, which stays the card's only "slowest"). Added: a 4 px road
   line under each bar piece, and one level word under each number. No separate strip, no second "slowest" line.
2. *(Gone since v1.6.17, 27 Dec 2026: no booth line, word or usual-hour note anywhere; the checkpoints keep their
   minutes. The first checkpoint has no line or word at all; the road into the second one has its line across the whole
   piece, not half. The booth lines and the two halves further down describe v1.6.7 to v1.6.16.)* **Booths read both:** the map word in grey ("Booths jammed"), and only when it differs from the usual for this
   hour, "Busier than usual" or "Quieter than usual" in colour. Booth pieces of the road line are a neutral grey
   stripe, never a level colour.
3. **Idea 1, the board:** under each crossing's name on the Home board, one short road line, e.g. "Road: jammed on
   the bridge" or "Road: clear all the way". Car and motorbike only.
4. **Idea 2, what changed:** one line after "Slowest part now: …" when a road part changed level in the last 30 minutes, e.g.
   "Getting worse: the bridge went from slow to jammed 10 min ago". Nothing shown when nothing changed.
5. **Idea 3, both crossings:** inside the trip card's "Show details": two thin road lines (five parts at first, three since v1.6.16) (the same
   pieces as the road line, equal widths, no words (column names and level words since v1.6.17), with an aria-label sentence), one per crossing, same direction,
   and one sentence saying which road is clearer.
6. **Idea 4, where it usually jams:** in Plan's usual-day chart (car and motorbike), one line for the picked hour:
   "Road at 6 pm on Fridays: usually jammed, slowest on the road to BSI". Hidden until there are 3+ days of
   readings for that weekday and hour, so it fills in by itself from about mid-January.

## Non-goals and anti-goals

- No new traffic source, no TomTom in any of this, no change to the car time (that stays `road_flow`'s job).
- Not on the bus or walk cards (bus lanes and the walk differ from the car road), not on Trends (the bus page).
- **Anti-goal: crowding.** Each idea is one line or one small block. The trip card grows about 23 px on a normal
  reading (about 80 px at most, with two-line booth notes and "what changed"); it must not push the car time out of
  view; "what changed" and the board line show only when there is something real.
- **Anti-goal: over budget.** Everything stays on the free tiers (below). No new phone request, no new Worker
  subrequest, no new cron job, no new table.
- **Anti-goal: map colours.** Colours are crosslah!'s own level colours; every coloured piece also has its word, so
  the card reads without colour (green and orange are nearly the same brightness for colour-blind readers).

## Budget (owner's condition: "pls ensure everything not over budget")

Measured on prod 25 Dec: database 27 MB of 500 MB; `build_snapshot()` ~120 ms a minute; `build_history` ~160 ms an
hour per trip; snapshot.json 18.3 kB; a trip history file 10.2 kB; `admin_road_reads` 108 rows (4 trips every 5 min,
kept 105 days by the dashboard: ~121k rows, roughly 30 MB at most, already budgeted by the dashboard).

| Cost | Added |
|---|---|
| Map / provider calls | none: the dashboard's existing reads are reused |
| Phone requests | none: the data rides in snapshot.json (already every minute) and history/<trip>.json (already hourly, loaded by Home and Plan) |
| Worker subrequests, cron jobs | none: the same two copies as today |
| Database rows | none |
| Database time | per minute: an index range read of the last 30 minutes (≤ 24 rows), target ≤ 5 ms; hourly: one index scan per trip over 15 weeks, target ≤ 50 ms per trip at full data |
| Bytes | snapshot +~0.6 kB; each history file +~3–4 kB |

Rule for the builder: the per-minute part must not scan past readings. All "usual" figures are computed hourly in
`build_history` and the phone compares. After the migration, run `explain (analyze)` on both functions on prod and
report the times next to the baseline above.

## Approaches considered

1. **(Chosen)** Levels in the per-minute snapshot, usual figures in the hourly history file. No new request or file.
2. A separate road file written every 5 minutes after each reading: tidier caching, but a new file, a new fetch and
   one more thing to go stale. Rejected as not worth it.
3. Phones asking for road data when the card opens: extra requests per visitor. Rejected (budget).

Usual figures in the snapshot were also rejected: they would scan weeks of readings every minute.

## Switch

`app_config` key `road_parts`, value `"on"` (jsonb string). Anything else or no row: the snapshot has no `roads`
key, history files have no `roads` key, and the app shows nothing new. The migration adds no row; the owner turns it
on. It is separate from `road_flow`.

## Data

Levels everywhere use the dashboard's cuts on the 0–3 part score: < 0.4 Clear (0), < 1.2 Slowing (1), < 2.1 Slow
(2), else Jammed (3). A null or NaN score is "not read" (null). Parts are 1-based in SQL (1..5), driving order.

### snapshot.json `roads` (new function `road_parts()`, called from `build_snapshot()` only when the switch is on)

```
roads: { trips: { "<trip>": { at: "<ISO UTC of the trip's newest read>", r: [[ageMin, l1, l2, l3, l4, l5], ...] } } } | null
```

- `<trip>`: `causeway_sg_to_jb`, `causeway_jb_to_sg`, `second_link_sg_to_jb`, `second_link_jb_to_sg`.
- `r`: the trip's reads from the last 30 minutes (`at > now() - 30 min and at <= now()`), newest first; `ageMin` is
  whole minutes before the trip's newest read (0 for the newest).
- A trip is left out when its newest read is older than 20 minutes. `roads` is null when no trip is left.
- `build_snapshot()` body otherwise identical to the live one (check its md5 before replacing, as in v1.6.6).
- `road_parts()`: SQL, stable, security definer, `search_path = public`; execute for service_role only.

### history/<trip>.json `roads` (in `build_history(p_journey)` for the four trip journeys, only when the switch is on)

```
roads: [dow, hour, level, days, slowest, booth1, booth2][]
```

- From `admin_road_reads` for that trip, the last 15 weeks, Singapore dates before today (today is left out, so a
  jam today does not become its own usual). Each Singapore date and hour is averaged first, so every day weighs the
  same.
- `dow`: `effective_dow(date)` (Postgres dow, 0 = Sunday; a holiday reads Sunday, as the rest of crosslah!), or `7`
  for "all days" at that hour.
- `level`: the level of the average of `greatest(part1, part3, part4)` (the slowest road part, as the dashboard).
- `days`: how many dates went in. Only cells with `days >= 3` are written.
- `slowest`: 1, 3 or 4 by the dashboard's rule (part 4 if its average is >= parts 1 and 3, else part 3 if >= part 1,
  else part 1); null when `level` is 0.
- `booth1`, `booth2`: the levels of the averages of parts 2 and 5, or null.

## App behaviour

Shared, in a new `apps/web/src/lib/roads.ts` (pure, tested):
- `partNames(crossing, direction)`: short names in driving order. Causeway SG→JB: To Woodlands, At Woodlands, Bridge,
  To BSI, At BSI. Second Link SG→JB: To Tuas, At Tuas, Bridge, To KSAB, At KSAB. JB→SG is the reverse order of
  checkpoints (To BSI, At BSI, Bridge, To Woodlands, At Woodlands).
- A trip's reading is fresh when its `at` is at most 20 minutes before the phone's now; otherwise everything for that
  trip is hidden (a phone can hold an old snapshot).
- **Booth note:** usual booth level = the history cell for today's effective dow and the current Singapore hour if
  present, else the `dow 7` cell for that hour, else none. Now above usual: "busier than usual"; below: "quieter than
  usual"; same or no usual: no note.
- **Worst road part** (used by the board line only, not in the trip card): the slowest road part (1, 3, 4) of the
  newest read, ties to the later part in driving order; all road parts clear: "clear all the way"; booths are not
  counted (always red).
- **What changed (road parts 1, 3, 4 only):** a part has changed when its two newest reads agree on a level and an
  earlier read in the 30-minute window had a different level. Minutes ago = the age of the oldest read in the
  unbroken run at the new level. Show one line only: the biggest jump, ties to the most recent. Worse: "Getting
  worse: <part> went from <old> to <new> <n> min ago"; better: "Easing: …". A one-read blip shows nothing.
- **Board line:** worst road part of each crossing for the current direction, "Road: <level> <where>" / "Road: clear
  all the way"; only when the selected mode is car or motorbike and that trip is fresh.
- **Both crossings (details):** two thin road lines (see Look; equal-width pieces, one per road part 1, 3, 4: no booths since v1.6.16; column names above and the level word under each since v1.6.17, `role="img"` with an
  aria-label sentence) and one
  sentence: compare the sum of road-part levels (1, 3, 4) of each crossing's newest read; lower is clearer: "<Crossing>'s
  road is clearer right now"; equal: "Both roads look about the same right now". Only when both trips are fresh.
- **Plan line:** in `BestTime` for car and motorbike, wire `HourChart`'s `onPick`. The hour = the picked hour; else
  today's current hour; else (another day, nothing picked) the hour with the highest `level` among that weekday's road cells (the
  cells are already firm: 3+ days), between 05:00 and 23:00 like the chart, ties to the earliest. Look up the cell for
  that day's effective dow and hour (no all-days fallback here: the line is about that weekday). "Road at <hour> on
  <weekday>s: usually <level>, slowest <where>" / "…: usually clear all the way". No firm cell: no line.

Colours (my call): Clear = `--l1`, Slowing = `--l3`, Slow = `--l4`, Jammed = `--l5`, light and dark. "Jammed" also
appears as the board's mode level (level 4 of 5); road words always appear with "Road" or a part name next to them,
so they read as the road, not the trip.

### Look: design A, "thin line inside the bar" (from the design review, owner's pick)

Measured against today's code: at 360 px the stage block is 292 px wide inside the hero. Today's bar: 14 px, pieces
in `--stage-road` / `--stage-bridge` / `--stage-span`, the slowest in `--stage-slow` (slate, "never a traffic
colour"), equal-width number columns (`stage-nums`) with a 3 px journey-colour rule over each number.

- **Bar:** unchanged.
- **Road line:** 4 px tall, 3 px under the bar, drawn by each `.seg`'s own `::before` / `::after`
  (`position: absolute; top: calc(100% + 3px); left: 0; right: 0; height: 4px; border-radius: 2px`), so it is always
  exactly its piece's width, grows with it, and the existing reduced-motion rule covers it. `.stage-bar.has-road`
  gets `margin-bottom: 7px`. A level change: `transition: background-color var(--t-state)`. First appearance after
  the bar is drawn: fade in only.
- **Colours:** Clear `color-mix(in srgb, var(--l1) 40%, var(--surface))` (faint, so only trouble stands out),
  Slowing `--l3`, Slow `--l4`, Jammed `--l5`. Booth pieces: `repeating-linear-gradient(45deg, var(--l0) 0 2px,
  transparent 2px 4px)`, never a level colour. A part not read: solid `--l0` at 30%. Tokens only (light and dark).
- **Mapping:** Road piece ↔ part 1; first checkpoint ↔ part 2 (booths); Bridge ↔ part 3; second checkpoint ↔ part 4
  (left half) and part 5 (right half) as two fixed halves with a 2 px gap (crosslah! has one minutes figure for it,
  so the split claims no minutes). When the Road piece is not drawn (`p.to < 1`), part 1 is not shown either. Onward
  has no map part (it is 0 for car and motorbike anyway). Bus and walk cards: none of this.
- **Number rules:** while a fresh reading exists, the 3 px journey-colour rules over the numbers become 1 px `--line`,
  so under the bar colour only ever means road level.
- **Words:** one extra `<dd class="lvl">` under each number, 0.75rem, weight 700, colour `--lN-ink`, line-height 1.3
  (1.45 for `:lang(ta)`), at most two lines; keep ms/ta strings to about 18 characters.
  - Road, Bridge: the level word ("Slowing").
  - First checkpoint: "Booths jammed" (the booth's map word) in `--ink-2`, weight 600; then, only when it differs from
    the usual, "Busier than usual" (`--l4-ink`) or "Quieter than usual" (`--l1-ink`).
  - Second checkpoint: "Road in: <Level>" with the word in its level ink; then the booth word in `--ink-2` and the
    booth note as above.
- **What changed:** a line after "Slowest part now: …", 0.85rem; "Getting worse:" in `--l4-ink`, "Easing:" in
  `--l1-ink`.
- **Source:** no new line. `FreshLine` gains a `maps` item ("Road maps <n> min ago"), with its existing stale style.
- **Screen readers:** the road line is drawn only (pseudo-elements). The bar's aria-label stays minutes-only, as
  today. The number list reads each part once: "Bridge, 9, Slow", "JB checkpoint, 23, Road in: Clear, booths
  jammed". The hero is `aria-live="polite"`: the words must not change text unless a level really changes (no
  per-minute "n min ago" inside the words).
- **No fresh reading, stale over 20 min, or switch off:** no road line, no `has-road`, no `lvl` lines, journey rules
  back, no `maps` item: identical to today.
- **Height:** about +23 px on a normal reading (7 px line + one 16 px word line); about +80 px at most.

## Text

All new strings in en, ms, zh and ta, in the style of the existing ones (sentence case, "crosslah!" lower-case).
Checkpoint short names: Woodlands, Tuas, BSI, KSAB (zh may use 兀兰 / 大士 as the app already does if it does;
otherwise keep the Latin names). The How page's driving sources paragraph gains "and shows the road part by part in
the trip card" in all four languages. Credits (`apps/web/src/legal/credits.ts`, "Road condition") currently says
"The maps are not shown in the app: only how much slower or quicker than usual each part of a trip is goes into the
driving times." That stops being true: rewrite it to say the app shows crosslah!'s own level word for each part of a
trip, worked out from the maps, and never the maps themselves; same for any other language Credits has. Terms: check
the driving paragraph says nothing that contradicts this. The owner asked for the readings to be shown to visitors
(25 Dec: "to show case how jam is that on the app ... for each of the section") and accepted the map-permission risk
for the dashboard's processed readings; only crosslah!'s own words and colours are shown, never map tiles or colours.

## Left to the builder

CSS details within the look above; component boundaries; exact ms/zh/ta wording; test layout.

## Release

v1.6.7, the owner's usual workflow: build on main uncommitted, code review subagent, fixes, one squashed commit,
ask before push, the migration applied to prod only after push approval, then the prod timing check above. The switch
stays off until the owner says.
