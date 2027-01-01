# Guide pages: crosslah! for people who search (design)

Status: the page design was approved by the owner on 1 Jan 2027. The owner approved this note and its plan the same day. Release: v2.1.0.
Drawings: https://claude.ai/artifact/Atuz4RELDwrDybBqT3wDH8 (driving and motorbike pages in full, the other boards for titles, search results and the Now tab)

## Why
People type "causeway jam now" or "how long to walk to JB" into Google, or ask an AI assistant. crosslah! answers these questions, but it is one page drawn by
JavaScript, and its title has none of those words. A search engine sees one page about everything; most AI assistants see one sentence.

**Goal:** a person who searches one of these questions finds a crosslah! page that answers it straight away, with real minutes, and can open the app in one tap.

**How we will know:** more visits marked `search`, `ai` and `guide` in the daily totals, and the seven pages listed in Google Search Console.

**Not part of this release:** posts, adverts, listings on other sites, new estimates, new use of location, collecting anything new about visitors.

**It would be a failure if:** pages are made in bulk with the same words and a place name swapped; a page shows an old time as if it were now; a sentence says
"slow at 7 pm" when the bars beside it say otherwise; or the app itself opens slower.

## What must stay true
- Figures come only from crosslah!'s own hourly record (`answer_hourly`). It holds no TomTom figures and nothing read from another site's maps.
- Every time is called an estimate. Motorbike, bus and walking times say how they are worked out.
- "crosslah!" in all text. The line that says it is not linked to ICA, LTA, JPJ and others is on every page.
- No script of ours on a guide page. It works with JavaScript off and on a slow phone.

## Approaches
- **A. Plain files made at each release.** Simplest. But the minutes would be as old as the last release, sometimes weeks.
- **B. Our Worker draws the page when it is asked for (picked).** The words ship with the release and the figures come from one small file that is renewed every
  hour. If the file is missing or old, the same page is sent without those figures.
- C. The hourly job draws all 28 pages and stores them. Same result for the reader, more work each hour, and a wording fix waits for the next hour.

**The front page stays a plain file.** It gets new words (below) but no minutes, so nothing in this work can slow or break the app's own front door. The drawing
showed a table of minutes there; the same table is on the Causeway and Second Link pages instead.

## The seven pages
| Address | Title (then " \| crosslah!") | Opens with |
|---|---|---|
| `/causeway/` | Woodlands Checkpoint jam now: Causeway times both ways | the road picture, then car, motorbike, bus and walking, both ways |
| `/second-link/` | Tuas Second Link now: crossing times both ways | the road picture, then car, motorbike and bus, both ways |
| `/drive/` | Driving to JB: how long at Woodlands and Tuas | four car times |
| `/motorbike/` | Motorbike to JB: how long at Woodlands and Tuas | four motorbike times |
| `/bus/` | Bus to JB: queue and crossing time at both checkpoints | four bus times |
| `/walk/` | Walking to JB: how long it takes over the Causeway | two walking times |
| `/best-time/` | Best time to go to JB: every hour, weekday and weekend | the quickest and slowest hours by car, in words |

The Causeway title differs from the drawing ("Causeway jam now: …"), because the front page now starts with those words and two pages of one site should not
compete for the same search.

Each page exists in English (`/drive/`), Malay (`/ms/drive/`), Chinese (`/zh/drive/`) and Tamil (`/ta/drive/`).

### Order on the page, top to bottom (phone first)
1. Wordmark, and the languages that are ready.
2. The question as the heading.
3. The road picture: Second Link on the left, Causeway on the right, minutes on each, "To JB" on white and "To Singapore" on dark.
4. One sentence that compares the two roads, and when the figures were estimated.
5. Two sentences that answer the question in general: the quick hours, and the slow hours.
6. "See live times" and "Free, no sign-up".
7. The hours charts: to JB and to Singapore, working days beside weekends and holidays, with a dashed line at the limit. A table of every hour opens below.
8. "Woodlands or Tuas?": four pairs, at the busiest hour of each chart, each with a line like "Tuas 25 min quicker".
9. What to bring and know, with official links.
10. Three or four questions and answers, then "See live times" again.
11. Links to the other guides, "How we estimate", and the line about not being official.

Pages for one road leave out 8 and chart that road. The walking page has one road, so it also leaves out 8. `/best-time/` leaves out 3 and 4, charts both roads by
car, and links to the other ways to cross.

### What the five pages not drawn say
They use the same template. Their own parts:
- **Causeway:** what the Causeway is in one sentence (about 1 km, Woodlands Checkpoint to the JB checkpoint), the table of all ways to cross, and "Can I walk?" (yes, only here).
- **Second Link:** Tuas Checkpoint to the Sultan Abu Bakar Complex in Johor, no walking, when it is quicker than the Causeway, and that getting to it takes longer from the east, which our time does not count.
- **Bus:** the time is from checkpoint to checkpoint, with the queue and the ride; waiting for the first bus is not counted. You take your things and get off at both checkpoints.
- **Walking:** the app's own words on the route, the same bus-hall queues, and the full safety box about fast traffic near the JB checkpoint.
- **Best time:** the quick and slow hours in four sentences (to JB and back, working days and days off), and how Fridays and the last day of a holiday differ, with a link to Plan.

The "before you go" rules are the app's own list (`lib/cross.ts`), so a rule is corrected in one place. Drive and motorbike pages show "Everyone" and the vehicle
rules, with the way back to Singapore folded below. Bus and walking pages show "Everyone". The other three link to the list in the app.

## Figures
One new database function makes one small file each hour: the latest estimate for each road, direction and way to cross, and the usual minutes for each hour of
the day over the last six weeks (the middle value), for working days and for days off. Days marked as unusual are left out, as in Plan. Nothing new is collected.

- **Working days** are kinds 0 and 1 of the app's own day rule; **weekends and holidays** are kinds 2 and 3.
- An hour with fewer than 2 days of that kind has no bar and is not used in a sentence.
- The latest estimate is left out when it is more than 3 hours old. Parts 3 and 4 then show "Open the app for the time right now".
- The note under the charts says how many days of each kind were counted and the first and last date. When all of them fall in a school holiday it adds
  "a school holiday period; ordinary weeks can differ".

### How figures become sentences
Written once, tested, the same in every language, so a sentence can never disagree with its bars.
- **Slow hour:** at or above the limit: 60 minutes, or 50 by motorbike.
- **Slow hours in words:** hours in a row are joined, also past midnight. Single hours are dropped when there is a longer run. At most two runs are named, in
  clock order: the one with the slowest hour of the day, and the longest other. One run of three hours or more also names its peak: "Slowest 8 am to noon, with the peak at 9 am."
  No run, or the slowest hour stands alone: "Slowest around 9 am." Every known hour slow: "Slow all day".
- **Quick hours:** the longest run of hours that are within 1.4 times the quickest, in the lowest quarter between the quickest and the slowest, and under the limit, so no
  hour is ever both quick and slow. The run named has an hour within 3 minutes of the quickest one. A run from midnight reads "before 7 am". A run of more than 16 hours is not named.
- **An even day:** less than 10 minutes between the quickest and the slowest hour reads "About the same at any hour".
- **The first sentence says the hours before the minutes:** "Over the Causeway before 7 am, it usually takes about 20 to 25 minutes". The drawing had them the other way round, and "about 40 minutes before 8 am"
  could be read as 7:20.
- **Two roads:** less than 5 minutes apart is "about the same"; otherwise the quicker one and by how much.
- **Rounding:** usual minutes in sentences are to the nearest 5 ("about 20 to 25 minutes"); charts, tables and the latest estimate show whole minutes.

These rules were run on the hours in the approved drawings: 6 of the 8 chart lines come out with the same hours. Two differ because the drawing's line was
written by hand (motorbike, JB to Woodlands on working days: 6 to 9 am, not 5 to 9 am; motorbike weekends to JB: "and after 5 pm" is not said).

## Look
Strait, as drawn: Instrument Sans from our own site, `#0b3540` and `#5c9ba9` bars, no traffic colours. At night it follows the phone with Strait's dark
colours. Chinese and Tamil use the phone's own font; Tamil has smaller headings and more line height. Guide pages do not follow the look chosen in the app.
Text contrast at least 4.5:1, bars and controls 3:1, tap targets 44 px, no sideways scrolling at 320 px.

## Languages
English is switched on first. Each other language is switched on after a person who reads it well has checked it, by adding it to one list.
Until then its pages can be opened by their address, for checking, but search engines are told not to list them, and no button, link or site map mentions them.

## The front page
- Title: "Causeway jam now: Singapore–JB crossing times | crosslah!". Description: "How long to cross at Woodlands and Tuas right now, both ways, by car,
  motorbike, bus or on foot. Checkpoint cameras and the best hour to go. Free."
- The preview card on WhatsApp and Telegram keeps "Jam or not? Check first lah!".
- Under the opening picture there is real text: a heading, what crosslah! does, and links to the seven guides. The app replaces it when it starts. With
  JavaScript off, a person reads it instead of one line.

## Around it
- **Now tab, last line:** "Guides: Causeway, Second Link, Driving, Motorbike, Walking, Bus, Best time to cross", in all seven looks. In a language that is not
  switched on yet, the links open the English page and the line says "(English)".
- **Site map and llms.txt** list the pages that are switched on.
- **A wrong address** now gets a short "This page does not exist" page with links, and the right code (404). Today every wrong address opens the app and looks like a real
  page to a search engine.
- **A main file that did not come:** right after a release, a part of Cloudflare can still answer "not there" for the app's script or style sheet, and the phone would keep that answer. The front page asks once more for each and opens again.
- **Counting:** two new values for how a visit arrived, in the same daily totals: `ai` (ChatGPT, Perplexity, Copilot, Gemini, Claude) and `guide` (tapped through from a
  guide page). The Privacy Notice already says we count how a visit arrived. The dashboard needs two labels; a request goes to its own repo.

## Left to the builder
Exact spacing within the drawings, how the pages are tested, file names, and the wording of the three or four questions on the five pages not drawn, in the style
of the drawn ones. The owner sees pictures of all seven pages before the release.

## Needs the owner's yes, later
The database function on the live database, and the push of v2.1.0.
