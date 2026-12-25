# crosslah! v1.6.8: share buttons, share sheet with picture looks, festive pictures, "My crossing", bus road parts

Approved board: https://claude.ai/artifact/KxA3aX8uhKLg8QcPsyzGbZ (frames 1 to 4). Owner's choices on 25 Dec 2026.

## Why

- The "Tell a friend who crosses" block on Now looks broken: a lone third-width "Share", then a full-width "Share as image" with a chart icon. "Share" does not say it sends a link.
- Sharing the picture should be more fun, so more people post it: a few looks to pick from, and festive looks around the holidays when people cross most and share most.
- People already time their crossing with crosslah! (the "Timing your crossing" strip). They want to share how it's going while they are still on the way.
- The bus card has no road levels, while car and motorbike do since v1.6.7. Buses use the same bridge and approach roads.

## Goals

1. Share block layout B: "Send link" and "Share picture" side by side; the picture button shows a tiny live copy of the picture.
2. A share sheet: big preview, a row of looks, Share, "Save to phone", the Instagram tip. A "Today's times | My crossing" switch while a crossing is being timed or for 6 hours after one ended.
3. Seven looks people can pick: Classic (light), Night board (dark), Strait map, Big number, Departures, Kopi board, Passport.
4. Festive looks that switch on by themselves near a holiday and are off on normal days: Chinese New Year, Hari Raya (Puasa and Haji), Deepavali, Christmas, New Year, Singapore National Day, Hari Merdeka.
5. "My crossing" picture while a crossing is being timed (Light and Dark). After arrival, today's "your crossing" picture (lib/tripcard.ts) is used.
6. Bus card shows the road level of the part buses share with cars: the bridge.

## Non-goals

- A square 1:1 picture for WhatsApp (offered, not chosen; later).
- Sticker and Receipt looks (dropped by the owner); Expressway (dropped: too close to official road signs).
- Changing the "Booths jammed" word on the car card (owner: keep it always).
- Any new server work: no new table, cron job, Worker subrequest or phone request. No migration.

## Anti-goals (a failure even if it works)

- Anything that reads as an official document, sign, flag or emblem (ICA stamps, LTA signs, national flags or crests, a real food-court brand).
- TomTom numbers in a picture (terms clause 11.4). Pictures use the same LTA-based numbers as today's story card and logo gauge.
- A colour without its word. Text too small to read in a story.
- A heavier first screen: the painters stay in the on-demand chunk.
- A cluttered Now screen ("dun make it over-flooded").

## Constraints

- Budget: free tiers only; nothing new on the server. The festival dates ship in the app bundle.
- Pictures stay 1080 × 1920 PNG, made on the phone, never uploaded. They are made before the tap, because Safari only opens the share sheet straight from a tap.
- Instagram safe zones: nothing that matters in the top 14 % (269 px) or the bottom 20 % (384 px) of the picture.
- Smallest text 36 px on the 1080 picture (9 px on the board's quarter size).
- Four languages: every word on a picture comes from the dictionaries; no hard-coded English.
- Brand: lower-case "crosslah!" in all text; Archivo only (no new font download).
- Location: any change to location use needs a one-line in-app notice; the Privacy Notice already covers sharing a crossing as an image and gains half a sentence (below).
- Accessibility: 44 px touch targets; 4.5:1 text contrast (3:1 for 24 px+); the chosen look is marked by a check as well as colour; the sheet is a proper dialog (focus moves in, Escape and Close leave, focus returns).

## Approaches considered

Share block: Today; A two equal buttons; B two buttons with the picture shown on the picture button; C a preview card (+120 px on Now); an older "one button, then choose" was dropped (hides the picture behind an extra tap). **Owner picked B.**
Looks: ten drawn, reviewed, then cut and changed. **Owner picked** the seven above; brought Passport back (restyled); Festive by the calendar.
Release: one release, v1.6.8 (owner).

## What gets built

### 1. Share block (views/Community.tsx)

- Two equal buttons in one row (grid of 2), outlined secondary style (Now already has the blue "Help" button above):
  - "Send link" with a link icon: today's behaviour (phone share sheet with the link, or copy with "Link copied").
  - "Share picture": a 26 × 46 px thumbnail of the picture as its icon, then the words. The thumbnail is an `<img>` of the PNG already made for the current look (an object URL), with a grey placeholder until it is ready. Tapping opens the share sheet.
- The Instagram tip stays under the row on phones.
- My crossings (views/MyCrossing.tsx, CrossingCard) keeps its one button; it now opens the same sheet in "My crossing" mode.
- The "Timing your crossing" strip (views/TripStrip.tsx) gains a small "Share" text button that opens the sheet in "My crossing" mode.

### 2. Share sheet (new views/ShareSheet.tsx)

- A bottom sheet dialog, max height 92 % of the screen. The preview is sized to fit (about 45 % of the screen height, 9:16) so Share stays on screen on a 667 px phone.
- Top: "Share a picture" and Close.
- Switch "Today's times | My crossing", only while a crossing is being timed (LiveTrip) or within 6 hours after one ended. Opening from the trip strip or the crossing card starts on "My crossing".
- Under the preview: "Look: <name>", then the look chips in a grid of four columns (two rows with a festive look; seven looks also fit two rows), no scrolling, each chip at least 44 px tall and about 75 px wide on a 360 px phone (my call: eight chips cannot be 44 px wide in one row). Each chip has a small picture (drawn by the same painter at a small size), a short name, and a check mark on the chosen one (`aria-pressed`).
  - Today's times: [Festive, when in a window] Classic, Night, Strait, Big, Board, Kopi, Stamps.
  - My crossing: Light, Dark.
- Default look: the festive look while a festival window is on; otherwise the last look this phone used (localStorage `bp.shareLook`); otherwise Classic in light mode and Night in dark mode.
- Share (primary): the phone's share sheet with the PNG; while the PNG for a just-picked look is being made, the button shows "Making…" and is disabled.
- "Save to phone" (quiet text button): saves the PNG.
- In "My crossing" mode, one line above Share: "The picture shows where crosslah! last saw you and when. Nothing leaves your phone unless you share it."

### 3. The looks (lib/storycard.ts, split into small painter files under lib/story/ if it grows past ~500 lines)

Common to all: the same model as today (four trips × car, motorbike, bus; the overall word; the slowest trip line; day and time; a look may leave parts out, such as the ranges), every level as word and colour, content between the safe-zone lines, the address crosslah.app on every picture.

| Look | Essence |
|---|---|
| Classic | The board's Classic, light: the four trips with car minutes and level words, the dial "o" wordmark and the address pill at the bottom inside the safe area. No lo–hi ranges and no mode icons (they would need text under 36 px). |
| Night board | Navy board, glowing numbers (`shadowBlur`), yellow address. |
| Strait map | Two vertical lines over the water (Second Link west, Causeway east) between "Johor Bahru" and "Singapore" shores; one white badge per trip direction with the car minutes and word; one line under it with the motorbike and bus ranges. |
| Big number | The fastest way into JB by car, huge; the fastest into Singapore, big; the other three trips in small rows with a level square. |
| Departures | Split-flap tiles for the clock and the car minutes (as many tiles as digits), status words in level colours. |
| Kopi board | Green-and-white floor tiles in the top band, a red-framed drinks board, price-tag numbers (busy = amber tag with dark text), a kopi cup by the address. |
| Passport | Pale passport-page pattern; four rounded stamps (one per trip) inked in the level colour; "Stamped by crosslah!, not an official record"; no crest, emblem or flag. |

Light and dark are picked by the person (Classic or Night), no longer from the phone's setting.

The shared helpers (`drawBrand`, `drawAddress`) move into the safe area (my call). Today's finished-crossing picture (lib/tripcard.ts) uses them too, so it moves with them, and its small text is raised to 36 px; the safe-zone test covers it as well.

### 4. Festive (new lib/festive.ts + data/festivals.json)

- `festivals.json`: `[{ "id": "cny" | "raya" | "deepavali" | "christmas" | "newyear" | "sg_national" | "merdeka", "date": "YYYY-MM-DD" }]` for 2026-12 to 2027-12, cross-checked against `holidays.json` (sg_ph, my_ph) and the official 2027 lists.
- Windows (days before, days after the main date):
  - Chinese New Year (first day) 7 / 3; Hari Raya Puasa 7 / 3; Hari Raya Haji 3 / 1 (uses the Hari Raya look); Deepavali 3 / 1; Christmas 3 / 1; New Year 1 / 0 (31 Dec and 1 Jan); Singapore National Day (9 Aug) 3 / 1; Hari Merdeka (31 Aug) 3 / 1.
  - 2027 examples: CNY 30 Jan to 9 Feb; Puasa 3 to 13 Mar; Haji 14 to 18 May; National Day 6 to 10 Aug; Merdeka 28 Aug to 1 Sep; Deepavali 25 to 29 Oct; Christmas 22 to 26 Dec; New Year 31 Dec to 1 Jan.
  - If two windows overlap, the festival with the nearer main date wins. Days are Singapore days.
- `festiveFor(now): { id, look } | null`, used by the sheet (and nothing else).
- One festive layout with seven colourings and top-band decorations: lanterns (CNY), ketupat weave (Hari Raya), lamps and dot pattern (Deepavali), garland (Christmas), fireworks (New Year, gold), fireworks in red and white (National Day), fireworks with red-white stripes in navy and yellow (Merdeka). A greeting line in the app's language.
- Off outside the windows; never forced: people can still pick another look.
- When the list runs out (after Dec 2027) no festive look shows until it is extended (a follow-up note joins the holiday-list follow-up already in memory).

### 5. "My crossing" picture (new lib/tripLiveCard.ts, same painter helpers)

- Shown while a crossing is being timed. Content: "My crossing, live", the trip ("Causeway into JB"), minutes so far, a three-stop line (first checkpoint: cleared at …; the bridge or wherever it was last seen: seen at …; the far checkpoint: "About N min more, by crosslah!'s estimate" when an estimate exists), "Timed on my phone with crosslah! Live times for everyone at crosslah.app", the address.
- N = the minutes of the parts still ahead, from the estimate for the app's current mode (car, motorbike or bus) for that crossing and direction (my call: the live trip does not record a mode, and the tracker counts bus bays, so the bus estimate is used when the app is on Bus). Left out when the app is on Walk or there is no estimate.
- Stop names: the same names the trip strip uses (`liveLine`).
- After arrival the switch's "My crossing" shows today's finished-crossing picture (lib/tripcard.ts) for 6 hours, in Light or Dark.

### 6. Bus card road parts (views/RoadParts.tsx, views/Home.tsx, views/Plan.tsx)

- `useRoadNow`, BoardRoad, BothCrossings, the change line and PlanRoadLine include bus (walk stays out).
- Owner, 25 Dec: buses share the road in the middle and usually have their own lane near the checkpoints, and that varies by crossing (sometimes a lane of the other direction is used too). So the bus card shows only the bridge (part 3), with its road line and word. Parts 1 and 4 (the roads near the checkpoints) and the booth halves and words are not shown for bus.
- The board road line, BothCrossings, the change line and the Plan line, for bus, use the bridge level only (they name "the bridge", never a checkpoint road).
- Car and motorbike cards are unchanged.

### 7. Words (four languages)

New keys, all four languages, with length caps tested: sendLink, sharePicture, sheetTitle ("Share a picture"), sheetTimes ("Today's times"), sheetTrip ("My crossing"), lookLabel ("Look"), look names (Classic, Night board, Strait map, Big number, Departures, Kopi board, Passport, Light, Dark, Festive), making ("Making…"), saveToPhone, tripNotice, festive greetings (seven), picture words (minutes so far, cleared at, seen at, about N min more, not an official record, fastest by car into JB/Singapore, timed on my phone), a bus bridge line if the existing words do not fit. Tamil and Malay festive greetings flagged for the native check.

### 8. Privacy Notice and the location notice (legal/privacy.ts)

Nothing new is collected or sent; the picture is made on the phone from what the trip strip already shows. The one-line notice in the sheet, shown before anything can be shared, is the in-app notice (my call: no extra line in Settings or by the Help button, to keep Now uncluttered).


The sentence "Sharing a crossing as an image is your choice, through your phone's share sheet." becomes "Sharing a crossing as an image, including one still under way (where crosslah! last saw you and when), is your choice, through your phone's share sheet; the picture is made on your phone." Same change in every language version of the notice, and the "last updated" date moves to the release date. Terms unchanged.

## Testing

- Unit: `festiveFor` (each window edge, overlap rule, outside windows, list end); default look order; look list with and without a festival; the departures tiles for 1-, 2- and 3-digit minutes; "My crossing" remaining minutes (none without an estimate); bus road gating (bus gets the bridge only: no parts 1, 2, 4, 5 and no booth words; walk none).
- Painter: a recording canvas checks for each look that every `fillText` sits between the safe-zone lines and no font is under 36 px; one PNG per look in the four languages at least once in a browser check.
- i18n: all new keys present, non-empty, no "Crosslah", length caps.
- Browser at 390 and 360 px, light and dark: the share block, the sheet in both modes, all looks, a festive day (clock faked), bus card with roads; TomTom blocked.

## Left to the builder

File split inside lib/story/; exact chip sizes; thumbnail drawing size; the decoration drawings; the order of painter helpers; test file names.

## Release

v1.6.8, one squashed commit after a fresh code review; ask the owner before pushing. No migration.
