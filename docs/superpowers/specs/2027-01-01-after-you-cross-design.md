# After you cross: the next bus or train (design)

Status: approved by the owner on 1 Jan 2027, with the notice box, and with the JB side and the Singapore side in one release (v1.9.0).
Screens: https://claude.ai/artifact/FXRVqDsDBBfrbr9512thUx

## Why
People do not stop at the checkpoint. They go on to KSL, Tebrau, Austin, Skudai, Kempas or Kulai, or home from Woodlands.
Today every trip in Plan ends at the JB checkpoint, JB Sentral or Larkin. People ask at two moments: at home ("how do I get
all the way there?") and just after immigration ("what now?").

The owner added on 1 Jan: timetables must not go out of date quietly, and news or transport problems on the way should show.

## Approaches
- A. One trip that follows you: most useful, most work.
- B. A departure board: quick to read, but you must know your bus.
- C. More places in today's planner: least work, nothing for "what now?".
- Picked by the owner: all three together. A is the way in, C's cards are "Other ways", B is the full list behind it.

## What people see
1. **Plan, Trip** (Bus and Walk; Car and Motorbike stay as they are): "Where are you going?" first, then the whole trip step
   by step, then "Other ways". "Go now or later?" moves below them. The From list stays.
2. **Plan, After** (new; "Before you cross" becomes "Before"): everything leaving JB Sentral or Larkin, soonest first.
3. **Now**, "You're through. Next to …": shows when a shared crossing ends, or when the person taps "I'm through". It goes away
   after 90 minutes or when closed. Location use does not change. The chosen place stays on the phone.
4. Every time says **Live** or **Timetable**. A bus too soon to reach on foot is never offered.

## Places and what serves them (official files, read 1 Jan 2027)
| Place | From JB Sentral | Timetable says |
|---|---|---|
| KSL City | J100 | every 15 min, 7 am to 11 pm, 10 min ride |
| Tebrau (Toppen, IKEA) | J10 | every 30 min, 25 min |
| Austin side (Setia Indah) | J11 | every 30 min, about 48 min; **not seen live in two checks** |
| Skudai | J30, J31, J32 | every 15 to 20 min, 22 to 30 min; J32 not seen live in two checks |
| Mid Valley Southkey | J15 | every 20 min, 16 to 20 min |
| Sutera Mall | J34 | every 20 min, 22 min |
| Larkin | J13 | every 20 min, 36 min |
| Kempas | Shuttle Selatan, ETS | 8 shuttles a day, 17 min; ETS 10 min |
| Kulai | Shuttle Selatan, ETS, J30 | 43 min; ETS 23 min with a ticket; J30 69 min to the terminal |

The bus file puts 87% of stops exactly one minute apart, so its ride times are rough and ignore traffic. We measure real ride times from
the live buses and use those once a route has enough of them; until then the app says "about".

## Keeping timetables up to date
- A GitHub job (no secret needed for the Malaysian files) runs every day at about 4.45 am and 12.45 pm Singapore time (data.gov.my suggests a daily refresh at 4 am). It asks
  "has the file changed?", which costs nothing when it has not (tested: 304, 0 bytes).
- When it has changed: download, check, make one small file (only our places and stations) and put it on the repo's GitHub release
  "timetables". The Worker fetches that file every hour and serves it like the other data. No app release needed, no service key outside
  Cloudflare. The full bus file is 43 MB unpacked, too heavy for the Worker.
- LTA's MRT timetable and bus routes need the LTA key. With `LTA_DATAMALL_KEY` set as a GitHub secret the job refreshes them too; without
  it, the copy built at release stays (LTA's file runs to 31 Dec 2027) and counts as old after 45 days without a check.
- **Checks before a new file goes live:** it covers today; every place above still has a service; trips per route have not
  dropped by more than 40%. If a check fails, the last good file stays and the dashboard says why.
- **Every timetable carries its end date.** KTM's file of 30 Dec ends on **5 Jan 2027**; the bus file ends on 1 Apr 2027. Past the end date,
  or when the job has not succeeded for 3 days, the app stops showing exact times and says "may be out of date, check with KTMB".
- **The official file can be wrong too:** it still lists the Kempas to Pasir Gudang shuttle that KTMB stopped on 1 Jan 2027. A small
  list of corrections in the repo wins over the file.
- The dashboard shows, per timetable: last checked, last changed, end date, and a warning 3 days before the end.

## News and problems on the way
| Source | What we get | Use |
|---|---|---|
| LTA train alerts, incidents, flood alerts | official, already in the app | widen from the checkpoint lines to the lines on the way home |
| MetMalaysia warnings (data.gov.my) | official, tested, up to date | land warnings that name Johor; sea warnings left out |
| Our own bus watch | live bus positions | a route that should have had at least 3 buses and none was seen for an hour: "No J11 seen for an hour" and never the best way |
| A notice by the owner (new, on the dashboard) | text, the route or place, an end time, a link to the official page | KTM and JB news, because neither has an official feed |

### When it starts and when it ends
| Trouble | Starts | Ends |
|---|---|---|
| MRT, road, flood | LTA lists it; read every 2 minutes | LTA takes it off |
| Johor weather | a land warning naming Johor is valid now; read every 10 minutes | its own end time, or it is withdrawn |
| JB bus not seen | in the last hour the timetable had at least 3 of them on the road and the live feed showed none | the first one seen again |
| KTM and other JB news | the owner presses "Show it" on the dashboard | the end time the owner set, or "Remove" |
| Old timetable | past its end date, or no successful check for 3 days | a good new file |

- **The live bus feed is down** (no answer, no buses at all, or positions over 10 minutes old): no bus is called "not seen". The app shows
  timetable times and says live buses are not available.
- A notice needs an end time, at most 24 hours ahead; it can be extended. So an old one cannot stay up by mistake.
- The app reads new data every minute while open, so trouble shows within about 5 minutes. It sends no phone notifications.

### How it shows
- **Not running** (the train is stopped, the bus is not seen, or the owner picks "Not running"): that bus or train drops below the others, loses its
  minutes, and the next best one becomes "Best way now".
- **Slower** (rain, delays, or the owner picks "Slower"): one line under the choices. The order stays.
- **The yellow box** at the top of Now and Plan, Trip is only for trouble on the way to the place picked. One box: the worst first, then "and 1 more".
  A bus not seen gets no yellow box, only its own line, because it is our own guess.
- **No place picked, or not on the way:** only its row in Plan, After, and the existing "Before you go" on Now for the checkpoints.
- **A trip for later:** only trouble still valid at that time counts.
- A "Check with KTMB" link always sits under the train, because we may not know about a problem yet.

Left out, with the reason:
- KTM and JB bus alerts from data.gov.my: not there yet (404; their page planned them for 2026). The daily job also looks for them and the
  dashboard says when they start.
- Malaysia's flood feed on data.gov.my: its newest Johor reading is from February 2024.
- Guessing train trouble from live trains: at 1.08 pm on 1 Jan three trains were due between JB and Kluang and none showed.
- Copying news sites, KTMB's site or Facebook: no permission. We link to the official page.

## Live bus times
JB Sentral is where the buses start, and the feed gives positions only. So "Live" is our own sum: a bus of that route is at, or coming in to,
JB Sentral. First we record the guess against what the bus then did, for a few days. A route shows "Live" only when at least 8 of 10
guesses were within 3 minutes; the others show the timetable. The Worker passes on since when a bus stands there, never its position; the phone
does the sums, and only for a departure within 30 minutes (a bus parked for the night says nothing about the morning).

## Going home in Singapore (LTA files read 1 Jan 2027)
- Pick any MRT or LRT station as home; it stays on the phone. Ride times and the last train come from LTA's timetable, changes included.
- From the bay after Woodlands immigration LTA lists four buses: 160, 170 and 170X to Kranji MRT, 950 to Woodlands. Their live times and how full
  they are is already read by the app. LTA's file marks 1 Jan 2027 (a Friday) as a holiday in a way that would repeat on every Friday,
  so the day type comes from our own holiday list: workday, Saturday, or Sunday and holidays.
- MRT times are "about", with the last train. After the last train the app says so and never plans a ride.

## More situations
- **Leaving later:** now, or in 1, 2 or 3 hours. The crossing part follows the same forecast as "Go now or later?".
- **After midnight:** the files write 12.15 am as 24:15 of the day before; both days are looked at.
- **Nothing left today:** the first one tomorrow, with the day named, never an empty list.
- **A place served by a cross-border bus** (Larkin, Bukit Indah, Gelang Patah, Iskandar Puteri, Forest City): today's routes stay, as cards.
- **Walking across:** the same, starting at the checkpoint.
- **The Second Link:** after crossing there the card does not show; no onward data.
- **No data or switched off:** today's planner and three sub-tabs, as now.

## One release, v1.9.0
Timetable times from the first day; Live switches on by itself, route by route, once measured. The whole of it starts behind an off switch
(`app_config` key `onward`, read every 10 minutes; missing means off). No other database change: the live file and the owner's notice are
files in the private bucket. Code review, then the owner's yes for the push, the first timetable file and the switch.

## Not included
Onward trips from the Second Link, Causeway Link and Transtar live times (no open data found), booking tickets, fares, driving onward, and
the RTS Link until it opens (the place list leaves room for it).

## Decided while building
- **Now card and the question only by bus or on foot.** Someone who drives needs no bus, so sees neither.
- **The question has two buttons,** "I'm in JB" and "I'm in Singapore": the app's direction flips by itself once the phone is across.
- **From nobody picked** is Woodlands / Kranji (from JB: JB city) once the feature is on, because those trips pass the places served.
- **After shows the yellow box for anything at that hub,** not only its row: otherwise a notice's text and link would show nowhere there.
- **Nothing more today:** when the next one leaves on the next day's timetable (a night lasts until 4 am) and 3 hours or more after you are there, the app says "Nothing more goes there today".
- **Leaving later** offers only what also runs now, up to 3 hours ahead. Each bus of a trip must still run, by its first and last bus, when you get on it after the wait (at the very first stop: when you get there), with the checkpoints as slow as expected by then. Before the first buses of the day it says the times for later are not known yet.
- **No bus from Woodlands at night:** the usual wait counts only between LTA's first and last bus at that stop, per kind of day.
- **Singapore's part too old** (45 days without a check): the app plans no train home and says the timetable is too old; the live buses at the stop stay.
- **MRT:** 3 minutes from the bus stop to the platform, no train before 5.30 am, and on a Singapore public holiday the earlier of the two last trains.
- **Weather** counts for the parts of Johor on the way (Johor Bahru, Kulai, Kluang), from the district names in the warning.
- **Requests:** the Worker may make 50 in one run. To make room, free taxis come from data.gov.sg in one request, the switch is read in minutes
  1, 11, 21, 29, 39 and 51, the warnings in 9, 19, 29, 39, 47 and 59, and minute 49 leaves out one batch of road speeds.
- **The notice on the dashboard:** a clock time within 24 hours, "1 hour more", "Change" and "Remove". Its text shows as written in all four
  languages. It reaches the app within about 4 minutes.
- **Corrections to the official file:** the list exists (`drop` in `data/onward/places.json`) and is empty, as the Pasir Gudang shuttle is not one of our places.

## It would be a failure if
it sends someone to a bus or train that does not run, shows a timetable time as live, or makes the Plan page longer for drivers.

## Builder's calls
Names and limits above (90 minutes, 3 days, 40%, 8 of 10), file format, and where the small file is stored. Wording in all four languages
follows the app. Credits page: data.gov.my (CC BY 4.0), MetMalaysia, LTA.
