# Long queues told honestly (v2.2.0): short design

The owner approved steps 1 to 4 on 2 Jan 2027. Still to be asked: the live database, the push, and the switch. The new version
is recorded beside the one visitors get until the owner turns it on.

## Why
Replaying the recorded hours of 27 Dec to 2 Jan (the replay gives back what was recorded, median difference under 1 minute):
- A stretch counted for at most 30 minutes, so 3 km and 10 km of queue gave the same time.
- The full queue on every trip (`with_all`) follows the cameras better on Causeway SG → JB (rank link 0.57 against 0.37), but
  it lowered the worst hours of 31 Dec. So the limit goes first.
- 12 minutes per km is right for an ordinary queue: when a queue was gone T minutes later, its last car waited at most T, and no
  trip breaks 12 more than now and then. It is too low when the whole way is full. ICA's own notices pair a wait with the
  place the queue ends: **Woodlands, tail at BKE Exit 10A, "two hours or longer"** (30 Oct, 23 Nov, 19 Dec 2026), past it three
  hours (21 Jun 2025); **Tuas, tail on the Second Link bridge, three hours or longer** (4 and 11 Dec 2026), on the AYE worse. Exit
  10A is 1.8 km back: exactly where the maps end. The app gave 45 to 94 minutes for that.
- LTA's speeds on the bridges do not match the maps (only 35% slow when the map is over 90% red), so they cannot set the
  minutes per km there. On the BKE and the AYE behind the maps, LTA's speeds are the only reading there is.

## Approach
Considered: a fixed higher rate (makes ordinary queues too long), ICA's notices read by the app (they are posts only, never read
automatically), and this one: the rate rises as the way fills, and the road behind the maps comes from LTA.

1. **No ceiling.** The 30-minute limit goes (a 240-minute guard stays). Where the road before the first checkpoint is full to the end of
   the maps, the queue is *open*: the time is "or more". Towards JB, LTA's speed bands on the BKE (6.0 km) and AYE (4.1 km)
   behind the maps add what they see: under 10 km/h as jammed, 10 to 19 as slow; a gap over 0.3 km ends the queue. Only when
   LTA sees both the queue and its end is it no longer open. An open queue only ever raises a part, never lowers it.
2. **Every trip counts the whole queue**, as `with_all` did. A jam LTA reports never pulls a part under the queue measured there. The
   usual for the hour counts half where the queue itself is measured.
3. **Minutes per km**: 12 up to half the way full, rising to 25 when all of it is. `app_config.road_queue`: `min_per_km`,
   `full_min_per_km`, and `by_trip` for one trip (`{"causeway_sg_to_jb": [12, 25]}`), so a correction needs no release.
   With the way full to Exit 10A this gives 113 to 135 minutes; the Second Link full onto the AYE 181 to 189.
4. **The range shows how far the sources are apart.** Each part keeps how far its sources lie below and above the mix; half of that is
   added on each side of a narrower base range. With no live reading it is as wide as today. From a width of 60% of the
   time the card leads with the range.

One switch for all four: `road_queue."long": true`. Off, every number is exactly as before. Old copies of the app read the same
fields and keep their own limit.

## What visitors see (only with the switch on)
- "114+ min" on boards and buttons, "98–132+", and in words: "114 min or more". Under the chosen time: "The queue goes on past the road
  we can see, so it may take longer." Same on the share pictures. Four languages, all seven looks.
- "Saves 9 min" is not said for a crossing whose own time is open.
- Plan, Trends, the guide pages: unchanged.

## Recorded
`answer_trial` gets `with_long`, `long_lo`, `long_hi`, `long_open` every hour, whatever the switch says.

## Not in this release
The usual from our own queue records (late January, when ordinary days are in). One question after a crossing (an idea only).

Sources: [AsiaOne 30 Oct](https://www.asiaone.com/singapore/woodlands-checkpoint-very-heavy-traffic-30-october),
[AsiaOne 23 Nov](https://www.asiaone.com/singapore/woodlands-checkpoint-very-heavy-traffic-23-november),
[Yahoo 19 Dec](https://sg.news.yahoo.com/expect-2-hour-wait-longer-004000322.html),
[AsiaOne 21 Jun 2025](https://www.asiaone.com/singapore/3-hour-wait-or-longer-motorists-should-expect-delays-woodlands-checkpoint-says-ica),
[AsiaOne 11 Dec](https://www.asiaone.com/singapore/tuas-checkpoint-very-heavy-departure-traffic-11-december),
[AsiaOne 4 Dec](https://www.asiaone.com/singapore/tuas-checkpoint-very-heavy-departure-traffic-aye-tailback),
[BKE exits](https://en.wikipedia.org/wiki/Bukit_Timah_Expressway).
