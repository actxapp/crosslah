# crosslah redesign — A + B + D mix (16 Dec 2026)

Owner picked proposals A (Signal), B (Bridge line) and D (Planner) from the canvas
https://claude.ai/artifact/FATmGzWjkajP2YfBgFMJhU. Calls below marked *(builder)* are mine, open to correction.

## Why
Reviews of Checkpoint.sg / kosway.sg: people want one fast, believable answer, simple switches, readable in sun, no ads,
history to plan with, more than one camera. Current crosslah shows two dense cards per mode and six tabs.

## Shape
- **Shell:** brand + one direction pill ("Singapore → JB ⇄", one tap swaps) + settings. Bottom nav of 4: **Now · Plan ·
  Cameras · More** (More holds Routes, Map, Trends, How we estimate, Settings, legal). *(builder: Map/Routes/Trends move
  under More to cut switching.)*
- **Now (A):** one hero card for the quicker crossing in the chosen mode: big number (counts in), Smooth/Busy/Jammed chip
  (breathes while Busy/Jammed), range, "Eases after 10 pm to about 30 min", "Road 20 · Checkpoints & bridge 35", and the
  Car / Motorbike / Bus switch with a sliding marker. The other crossing is a one-line card; tapping it makes it the hero.
- **Where the time goes (B):** "Details" on the hero opens the stage line SG → bridge → JB (segments grow in, live buses
  glide on the bridge), then the existing live detail lines (LTA road time, slow roads, buses, taxis, TomTom, next bus).
- **Live view:** horizontal strip of the "check first" cameras with LIVE tags; "All cameras" opens the merged camera page.
- **Plan (D):** "Leave at 10 pm, about 30 min" + "25 min faster than now"; Today + next 3 days chips; hourly bars that rise,
  with a highlight sliding to the best hour; crossing chips. The bus area-to-area planner stays below it.
- **Cameras:** all six cameras, grouped by crossing, each saying which way it looks; your direction's first.

## Look *(builder)*
- One family: **Archivo** (self-hosted, OFL), replacing Barlow; big numerals 800 weight, tabular figures.
- Light: bg #F3F6F8, surface #FFFFFF, ink #0E1B2B, ink-2 #4A5A6B, line #DCE3E9, accent #1F5FBF.
  Status: smooth #1F8A5B on #E3F4EC, busy #C98A00 on #FFF4D6, jammed #C42B2B on #FDE7E5. Stage: road accent, bridge
  #3E9AA1, slow part #E07B39. Dark theme keeps the same roles on #0E1620.
- Rounded 24 px hero, 20 px secondary cards; large tap targets (≥ 44 px). High contrast for sunlight.
- Motion only answers a change or marks live state; all off under prefers-reduced-motion.

## Data rules (unchanged)
Official sources only; TomTom per visitor, never stored. Estimates stay labelled as estimates.

## Left to the builder
Exact spacing, copy in ms/zh/ta (machine-drafted), how "eases" is worded when nothing eases soon.
