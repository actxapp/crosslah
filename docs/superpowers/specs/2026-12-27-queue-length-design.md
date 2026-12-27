# Queue length in the car and motorbike time (v1.6.14): short design

## Why
Causeway JB → Singapore showed 26–35 min while the bridge was full, and 57 min while it was empty (dashboard, "Hours
worth a look", 26–27 Dec 2026). Two causes:
- the usual for each hour comes from **bus passenger** taps, and buses do not queue like cars (link with the car queue over
  181 hours: about none);
- cameras and maps were only read **against their usual**, and this queue is there nearly every day from 9:00 to 19:00, so
  "as usual" added nothing. The Second Link has the same fault (72–83 min on Christmas night with clear maps).

## Owner's decisions (27 Dec 2026)
- Put the camera and the traffic maps into the calculation, Causeway and Second Link, in v1.6.14.
- Its own off switch, off at first, old and new times logged side by side. Live database and push only after asking.
- Decisions of 25 Dec stand: visitors see minutes only; no map picture kept; TomTom never stored or used for tuning, except the newest close-up reading (below).

## The Second Link close-ups
The owner decided on 27 Dec 2026 to use them, knowing that they look like TomTom's map (the page names no provider) and that
TomTom's terms (clause 11.4) do not allow keeping results or sharing them between users. So:
- the dashboard reads three close-ups into **km of queue** and keeps **only the newest reading** (`admin_road_close`, one row
  per trip and place, replaced every 5 minutes): no picture, no colours, no history, and never used to set the numbers
  below. The hourly log asks `road_queue(false)`, without them, so on the Second Link it can differ from the app;
- the published file does carry minutes made from them to every visitor. TomTom's terms do not allow that if the maps are
  theirs; saying so on the page does not change it. The owner accepted this;
- the How page and the credits say that these maps may show TomTom traffic data;
- `"close": false` in `app_config.road_queue` leaves them out without a release.

Each close-up is read for what it shows largest: 02 the road to the JB checkpoint (JB → SG), 04 the Johor half of the road
between the checkpoints, 03 the Tuas half. On two sets of pictures (27 Dec, 13:09 and 13:36) they gave 0.32 and 0.33 km before
the JB checkpoint against the main map's 0.50 and 0.47, and at 13:36 a 0.30 km queue into JB that the main map's line misses.
Since v1.6.15 (the owner's decision, 27 Dec 2026) **the main maps decide**, as on the Causeway (beside camera 2701). A
close-up is only for really short queues: where the main map shows less, it raises the queue to what it shows, 0.5 km at
most (6 minutes at 12 min/km), fading from 10 minutes old to nothing at 20. It never shortens the main map's queue, and
says nothing where the main map was not read. (v1.6.14 averaged them.)
Most small moves of a close-up read as "not read", but not all: check the lines if the maps ever change.

## How
1. **Queue in km** (`road_queue()`): dark red share + 0.35 × red share of a stretch, × its length, averaged over the newest
   reading and those up to 15 minutes before it. Lengths come from the lines the dashboard traces, scaled by the checkpoints' coordinates.
   | Trip | before the 1st checkpoint | on the bridge, before the 2nd |
   |---|---|---|
   | Causeway JB → SG | 1.44 km | 1.13 + 0.53 km |
   | Second Link JB → SG | 1.58 km | 3.72 + 0.71 km |
   | Second Link SG → JB | not used (LTA's AYE time covers it) | 1.47 + 3.20 km |
   Causeway SG → JB is unchanged: LTA's BKE time and cameras already follow its queue.
2. **Camera 2701**, Causeway JB → SG only: 4 vehicles or fewer = no queue, 26 or more = the full 1.66 km. It never says
   anything about the Johor side: the bridge can be empty while the queue stands before the JB checkpoint.
3. **Minutes**: km × 12 (walking pace, 5 km/h), at most 30 per stretch, on top of the quiet time; the checkpoint after the
   queue gets a fifth more. The published file holds these minutes, not the km (owner's rule: minutes only). Camera and maps each weigh 3, the usual 1.
4. **Buses** count a quarter as much on a trip where the queue itself is measured. If `road_flow` is on too, a part with a
   measured map queue leaves its factor out, also when judging an LTA report: the same maps count once.
5. An LTA "reported" jam counts as "likely" where the longest measured queue is up to a minute, and grows back to
   "reported" at 3 minutes. This also holds for a jam read from LTA's bridge speeds.
6. A reading counts less from 10 minutes old and not at all from 20. The buses' weight and LTA's report come back at the
   same pace, so the time does not jump. Then the old calculation is back. One exception: when only one
   place of a trip stops being read (its last reading 15 to 20 minutes old), that place becomes unknown at once.
7. **Switch**: `app_config.road_queue` = `{"on": true, "min_per_km": 12}`. No row = off. `min_per_km` can be corrected from
   logged crossings without an app release.
8. `answer_hourly` stays free of the maps. With the switch on it does use the camera, which is LTA's.
9. `answer_trial.with_queue` logs the time with the queue (and without `road_flow`) every hour, switch or not.

## Known limit
- Where bus passengers make the usual very high (a total over about 70 to 95 min, or lower when the road before the
  checkpoint is measured clear), a measured queue can give a shorter time than no reading at all. That usual is the part
  known to be wrong, so the measured queue wins.

## Not in this release
- The usual per hour (Plan) is still built from bus taps. It needs more than three days of car readings to correct.
- 12 min per km is an estimate, not a measurement: the crossing log is empty. It shows clear against jammed correctly; the
  exact minutes need logged trips.
