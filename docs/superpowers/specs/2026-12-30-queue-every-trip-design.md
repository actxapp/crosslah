# The queue on every trip, and its length for visitors (v1.8.0): short design

Approved by the owner on 30 Dec 2026, from the before-and-after page. Still to be asked: the live database, the push, and
each switch.

## Why
- Causeway SG → JB uses no map queue: v1.6.14 left it to LTA's BKE time. Over 25–30 Dec that time rose by only 2–3 minutes
  while more than 1 km before Woodlands was red. AYE hardly moves for the Second Link either.
- The first stretch before Woodlands was full in 30% of 1,300 readings, so the queue went on past the end of what we read.
- "Both crossings now" compares level words, not length: on 29 Dec 18:30 it called the Second Link clearer with 3.6 km of
  queue against 2.3 km.

## A. The estimate: recorded first, not shown
- `road_queue(p_all)`: with "all", also Causeway SG → JB (every stretch) and the road to Tuas, and the road further back
  (`admin_road_far`) for a reading whose first stretch is at least 95% red or dark red. A gap means the queue has ended.
  Without "all" it gives exactly what it gave before. "all" comes from the call, else `app_config.road_queue.all`, else no.
- The app: LTA's road time and the maps see the same queue before the first checkpoint, so what LTA's time already runs over
  the quiet road is taken off the queue's minutes there. The longer of the two counts, not the sum.
- `answer_trial.with_all`: logged every hour beside `without` and `with_queue`.
- Turn on after about a week and some logged crossings, by setting `"all": true`; off the same way, no release.
- 12 minutes per km stays. LTA's times cannot correct it, only real crossings can.

## B. What visitors see: "Queue to JB now"
- New exception to "minutes and words only" (owner, 30 Dec): the queue in km, crosslah!'s own sum. Still no map, no picture,
  no colour split, no source name.
- Replaces "Both crossings now" in the trip details for car and motorbike. Bus (added by the owner, 30 Dec): "Queue on the
  bridge now", the bridge alone, because buses usually have their own lanes near the checkpoints. Walking has none.
- Per crossing: "about 2.3 km", a bar drawn to one scale for both crossings and filled from the checkpoint end (dark red
  jammed, orange slow), and each stretch in words. The total is the sum of the rounded stretches, so it adds up.
- "Growing" or "Shrinking" against half an hour before, only from 0.3 km of change (smaller ones are often noise).
- The sentence names the shorter queue from 0.3 km of difference; else "about the same"; under 0.15 km on both, "no queue".
- The trip card's own line ("Queue about … km", from LTA until now) uses the same total, so the card never shows two lengths.
- The road before the first checkpoint full to the end of the maps: "at least 1.5 km", and that crossing is never called the
  shorter one. Full while the road further back was not read: no length, the old block shows.
- Km = red and dark red in full. (The estimate counts red as a third: slow traffic moves.)
- Server: `queue_km()`, added to each trip in `road_parts()` only while `app_config.queue_km` is `"on"`. It starts off. A
  stretch not read, or the switch off: the old block is back.

## C. Trends: the usual length by hour (added by the owner, 30 Dec)
- In "Where the queue usually stands", for the kind of day picked: a chart by hour from 5 am and the longest hour in words.
  Bus: on the bridge. One plain colour: the height says how long, the strips above say how slow. It waits until every hour
  from 5 am has its 3 days.
- `road_kind_usuals()` adds the usual km of the three stretches to each cell, by B's rules and with the same 3 days per hour
  as the levels, while `queue_km` is on. A stretch with too few days leaves the hour open, never shorter.
- The road before the first checkpoint counts only from 30 Dec 2026, when the road further back was first read (to Tuas nothing
  is, so earlier days count): older days would make the usual too short. So the Second Link to JB and the bus can show from 31
  Dec, the other trips once 3 days of a kind have passed since 30 Dec (workdays: from 6 Jan).

## Not in this release
The usual length before the first checkpoint from more than 60 days back (the road further back is not kept longer).
