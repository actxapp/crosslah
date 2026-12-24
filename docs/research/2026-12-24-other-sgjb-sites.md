# Other SG–JB crossing sites: what they say they use, and ideas for crosslah!

Read on 24 Dec 2026 from each site's public pages (home, FAQ, about) only.
No private APIs were inspected, in line with crosslah!'s rule: official sources or written permission only, no scraping or hotlinking.

## checkpoint.sg

- **Data:**
  - Singapore cameras: LTA traffic images under the Singapore Open Data Licence.
  - Malaysian checkpoint cameras: credited to LLM Malaysia. Whether they have permission isn't stated.
  - Rain map: Meteorological Service Singapore.
  - Travel time: "Google Maps and our proprietary tracking technology".
- **Weekly charts:** each day's minutes are drawn against the same weekday last week, for 3 days back and 3 days ahead.
- No explanation of how the estimates are made.

## sgjbtraffic.com (MillionParcel)

- **Method (from their FAQ):** crossing time = road time (Google live traffic to the other side's checkpoint) + checkpoint queue.
- **Queue reports from travellers in the last hour:**
  - A single report only counts if it is "On site", "Timed" or confirmed with a thumbs-up.
  - On-site and timed reports count double.
  - For cars, a single report can make the time longer but never shorter.
  - Reports older than an hour ask the user to check the time. Editing the time by hand removes the "timed" mark.
- With no reports, the queue comes from traffic and time of day.
- Each card shows the time of the Google traffic reading it used.
- Tuas buses: Causeway Link timetable only, not live.
- Free-text reports, up to 80 characters.
- Languages: English, Chinese, Malay.

## kosway.sg

- **Estimate inputs:** live road traffic when available, LTA expressway times, traveller queue timers, and the usual pattern for that day and hour. Each estimate shows its sources.
- **Cameras:** LTA via data.gov.sg (SG side only). Full-screen view with zoom and the last hour's replay.
- Reports are "shown as submitted" and not checked.
- Languages: English, Chinese, Malay, Tamil.

## What crosslah! already does the same or better

- **Official data:** LTA, NEA and the data.gov.my myBAS Johor feed, plus TomTom per visitor. The Google Maps live times both checkpoint.sg and sgjbtraffic rely on are generally not allowed to be stored or reused off Google Maps.
- **Camera vehicle counting:** feeds the estimate, which no other site says it does.
- **Camera replay:** already have the last hour.
- **Source labels:** "Live" only when live, plus "Estimate" and the confidence line.
- **One-sided reports:** shared queue times need 5 people. TomTom never lowers a time, the same idea as sgjbtraffic's single-report rule.

## Ideas worth considering (owner to choose)

1. **"Same day last week" line on Trends.** Faint bars for last week's same weekday behind today's, like checkpoint.sg. Uses only our own LTA-derived history.
2. **Weighted queue reports instead of a flat 5-person minimum.** A tracked crossing (crosslah! times it on the phone) counts more. A lone report may only raise a time, never lower it. This would make shared queue times appear sooner on quiet days. Check against the "ratings totals only / feedback 2 months" rules before storing anything new.
3. **Show the reading time on each source.** For example "LTA 2 min ago", like sgjbtraffic's per-card Google time.
4. **JB-side cameras by permission.** checkpoint.sg shows LLM checkpoint images, which suggests LLM may allow it. Ask LLM and MBJB in writing; a draft email was offered on 23 Dec.

Not to copy: Google Maps travel times (terms), free-text reports (moderation load, privacy), and unpermitted Malaysian camera images.

## How the numbers are built (24 Dec 2026, from the data each site's own page loads)

The owner approved a small, one-off study of kosway.sg and sgjbtraffic.com, whose terms don't forbid it: two page loads each, nothing stored, nothing reused in crosslah!.
checkpoint.sg was left out because its terms forbid scraping and reverse engineering ("copy, modify, scrape, reverse-engineer, or republish").

### kosway.sg

- **A range, not one number.** Car to JB via Woodlands showed 33–52 min: road 17 min (15–19), plus a checkpoint "hall" queue of 18–33 min.
- **Queue with no reports.** The queue comes from the "typical" pattern, with its own confidence (0.44), the number of reports (0) and reasons ("school-holiday", "holiday-eve").
  - The overall confidence was 0.9 because the road part was live.
  - A "usual" range (42–57) sits next to it.
- **Sources:** TomTom and LTA road times, plus an "approach-speed" floor. The road time can't drop below what the slow approach implies, the same idea as our camera queue floor.
  - Their TomTom data is fetched on their server and shared across visitors. crosslah! must not do that (TomTom clause 11.4).
- **Road split into segments,** each with a level and length: approach 6.5 km, bridge 2.2 km, exit 2 km.
- **Bus state judged from LTA bus arrivals** at one stop near the checkpoint.
- **A "recommend" field,** for example "Woodlands saves 9 min".
- **Holiday notices in 4 languages,** for example "the evening before is usually the busiest".

### sgjbtraffic.com

- **Road time from a routing service.** It gives both current minutes and normal minutes (30 vs 16). The site's map is Google Maps, so this is probably Google.
- **Route split into about 100 small pieces,** each marked Normal, Slow or Jam. From these it works out:
  - jam km within a window before the checkpoint (for example 0.4 km);
  - jam km on the bridge;
  - jam km at the exit;
  - where the checkpoint sits on the route.
  - That is a queue length in km.
- **Its own history:** a point every 15–30 min (minutes, normal minutes, jam km and others) for today and the same weekday in each of the last 3 weeks. This drives a "same day in past weeks" chart.
- **A short forecast field,** "peak2h".
- **AI on LTA camera images:** one classifier marks a camera as jam or not. Another uses a small Gemini model to check for rain (about 24 calls a day).
- **Traveller reports:** wait minutes, "timed", "on site" and where (bus stop, Malaysian side), auto-translated, kept 2 hours on the page and 14 days in total.

## What this adds to the ideas list

5. **Show a range when unsure.** For example "33–52 min" when the queue part is only the usual pattern, and one number when it is live.
6. **Queue length in km from LTA speed bands** before each checkpoint and on the bridge. First check how much drive.ts already does.
7. **Our own weekday history.** Same weekday over the last 3 weeks for Trends (idea 1), from our own stored LTA-based times. No outside data.
8. **"Saves N min" on the quickest crossing,** and an "evening before a holiday" notice.

Still not to copy: Google routing times (terms), server-side shared TomTom results (our licence forbids it), and AI vision on every frame (cost; our NEA rain gauges already measure rain).
