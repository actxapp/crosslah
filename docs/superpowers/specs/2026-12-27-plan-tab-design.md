# v1.7.0: the Plan tab (Trip and Trends) and the live pin

Approved by the owner on 27 Dec 2026, for car, motorbike, bus and walk.

## Why

People open Plan to decide when to go and which crossing to take. The old tab drew one chart per crossing and left the
comparing to the reader. Trends lumped every weekend and holiday together, although the evening a break ends looks nothing
like its first morning.

## Trip

- Order: way of travelling, days (today and the next 7), then one card with the answer, then the chart.
- **Today, "Go now or later?"**: one or two sentences, then a table: now, +1, +2 and +3 hours, both crossings side by side.
  A crossing is called quicker now from 5 minutes saved (as on Now), and in a later hour only when the two ranges do not
  overlap. No live reading: no "Now" row, and the card says the times are the usual pattern.
- **Another day**: its date, the slowest and quickest hour of each crossing, its kind of day, "not a forecast".
- **Hour by hour**: one crossing. Bars are earlier today, forecast (next 3 hours) or usual (striped), named under the bars.
  One sentence on the slowest part of the road at that hour, and a link to that kind of day in Trends.
- Bus: the bus routes show (first 3, "Show all"). Car and motorbike: they are folded. Walk: Causeway only, no bus routes.

## Trends

1. The time now against the usual for this kind of day and hour, in one line.
2. **The week ahead**: the next 7 dates by hour, tagged only when special (holiday eve, holiday, last day off).
3. **Where the queue usually stands**: for each kind of day, the road before the first checkpoint, on the bridge and before
   the second, 5 am to 11 pm. Never the booths. Bus: bridge only. Walk: not shown. Needs 3 days of that kind; until then it
   says how many there are and about when it will show.
4. Bus and walk: the checkpoint queues, and for the bus the door-to-door days, folded.
5. **The last 7 days**: what crosslah! showed each hour. Starts once 3 full days are kept.

## Kinds of day

Two questions: is the day off, and is the next day off? Off = Saturday, Sunday, or a public holiday in Singapore or Johor.

| today | tomorrow | kind |
|---|---|---|
| on | on | `work` Workday |
| on | off | `eve` Before days off |
| off | off | `off` Day off |
| off | on | `last` Last day off |

`apps/web/src/lib/daykind.ts` and the SQL function `day_kinds()` are the same rule. A day that was not normal for a reason of
its own is left out of every usual figure: `app_config.skip_days` (first entry 26 Dec 2026, the immigration system failure).

## Numbers

- **Hourly log** `forecast_hourly`, minute 31: for each trip and way of travelling, the time the app shows (with the queue from
  the maps), the usual, and the forecast for +1, +2 and +3 hours. No TomTom. `answer_hourly` stays as it is, on LTA data alone,
  for the dashboard's score.
- **Usual** = the usual week as before, blended with the log's own average for that kind of day and hour, weight n/(n+3),
  from 3 days on. The live time on Now does not change.
- **Forecast** = usual plus the gap between now and the usual now, fading. Car and motorbike fade over 6 hours for the first 3
  hours, then quickly (3 days of road readings: errors 15 to 20% smaller than with the old 2 hours). Bus and walk keep 2
  hours. It never leaves the span between the time now and the usual.
- **Range**: 17%, 21% and 26% either side at +1, +2 and +3 hours. A first setting.
- `forecast_scores(days)` gives the average error of the forecast, of "same as now" and of the usual, to correct these.

## Live pin on the Map

Asked for and decided by the owner on 27 Dec 2026.

- Shown only while location sharing is on and has a position, on that person's own phone. It goes when sharing stops.
- Nothing new is asked, sent or kept: the position is the one sharing already reads, held in memory.
- A dot, a soft circle for the accuracy, and a round button that moves the map there. The map never moves by itself: moving
  loads map pictures of that area from OpenFreeMap.
- A one-line notice in the app, as the Privacy Notice promises for a change to location sharing, and a line in the Notice.

## Found while building

- Reopening the app hours later kept the board near the old number for minutes, because the easing started from the copy saved
  on the last visit. The easing now starts only from data under 15 minutes old. This changes Now as well.
- The bus is rated on its whole trip, as on Now, though the chart shows checkpoint to checkpoint. Beside the live time, fewer
  minutes never get a worse colour than now, and more never a better one.
