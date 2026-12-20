# Direction from your side, and "Your crossing" (v1.3.0)

Approved in chat, 20 Dec 2026. Covers ideas 1–4 from the brainstorm.

## Why

- On 20 Dec the owner tested crosslah on a JB → SG bus trip over the Causeway and could not tell which way the app was set.
  The first recorded area was "BSI bay (to JB city)", an SG → JB area: the pill said SG → JB until it was swapped by hand.
- The pill starts at SG → JB and never guesses. Checkpoint areas count only for one direction, so a wrong pill while
  sharing silently drops the visit.
- People who share their location get nothing back. Showing them their own crossing is the honest reward, and a
  shareable card of it spreads crosslah.

## Goals

1. Pick the direction from the side of the border the phone is on, by itself, with a short line saying why.
2. After a shared crossing, show the person their own trip: each stage and the total.
3. Let them share that trip as a story card.
4. Count their shared crossings on the phone, with quiet milestones.

## Non-goals and anti-goals

- No accounts, points, vouchers, prizes or leaderboards (they need an ID that follows a person, and invite GPS faking).
- No manual "I just crossed" report (owner: nobody reports by hand).
- No new location prompt. Location is used only if the phone already allows it for crosslah.
- No position leaves the phone for any of this. Nothing new is sent to the server.
- Never say "you helped" when the visit did not reach the board (fewer than 5 people sharing in that area).
- Don't flood the app: one line for the switch, one card after a crossing, one line for the count.
- The trip card uses only the person's own trip: no TomTom data, no board numbers (TomTom clause 11.4).

## Facts the design rests on

- In the published network, arrival and departure halls at BSI, KSAB, Woodlands and Tuas share one outline, and so
  does each bridge pair. Being inside a checkpoint does not reveal the direction; the country you are in does.
- `snapshot.zones[id]` holds an area only when at least 5 people share there, so it tells whether a visit counted.
- Main chunk is at 498.89 of 500 kB. Everything new loads on demand.

## Approaches considered

- **Direction:** (a) switch by itself with a short notice — **picked by the owner**, because a wrong pill is easy to
  miss; (b) ask first ("You're in Johor. Switch?") — one more tap, still easy to ignore.
- **Side detection:** (a) a hand-drawn border line along the Johor Strait and a point-in-polygon check on the phone —
  **picked**; (b) a reverse-geocoding service — sends the position away; (c) time of day — a guess.
- **Trip:** (a) built on the phone from the zone events the geofence already makes — **picked**; (b) read back from
  the server — needs an ID lookup and sends more.

## Design

### 1. Direction from your side

- `lib/side.ts` (loaded on demand, no turf): a hand-drawn line of about 30 points along the Johor Strait, Tuas to
  Changi, drawn by us, not copied from a map service. The Singapore side is the polygon made by that line closed
  through the sea to the south.
  - `sideOf(lat, lng, accuracyM)` → `'sg' | 'my' | null`.
  - `null` when outside the area box (lat 1.20–2.60, lng 102.40–104.50; Batam and beyond are out), when closer to
    the line than `max(300 m, accuracy)`, or when accuracy is worse than 1 km.
  - Tested with known points from the network: Woodlands Int, Kranji, Tuas Link, Changi, Pulau Ubin, Tekong (SG);
    JB Sentral, Larkin, KSAB, Forest City, Pasir Gudang, Pengerang (MY).
- `autoDirection({ side, current, manualAt, now, tripOpen })` → the new direction or `null`.
  - `sg` → `sg_to_jb`, `my` → `jb_to_sg`.
  - No change if the pill was swapped by hand in the last 3 hours (`bp.dirManualAt`), if a crossing is in progress, if
    the phone is inside any checkpoint or bridge area, or if the setting is off.
- When it runs:
  - On open, and when the page comes back after 30 minutes or more hidden: only if
    `navigator.permissions.query({ name: 'geolocation' })` says `granted`. Then one `getCurrentPosition` with
    `maximumAge` 10 minutes, low accuracy, 10 s timeout. If anything fails, nothing happens.
  - While sharing: on each fix the geofence already gets.
- When it switches: a `role="status"` line under the header for 4 s, "Showing JB → SG because you're in Johor" /
  "Showing SG → JB because you're in Singapore". It works like the install note.
- First-time visitors with no stored direction and no location: a small inline "Which way are you going?" with two
  buttons at the top of Home, shown until they answer or use the pill. It is inline, not a popup, so it doesn't break
  the one-popup-per-visit rule.
- Settings: "Pick my direction from where I am", on by default.

### 2. Your crossing

- `tracker/trip.ts` (DOM-free, tested) turns zone events and zone properties into a trip.
  - A trip starts at the first departure-side area (the bus bay or the departure checkpoint, `kind` `ciq_departure`
    or a `ciq_bay` stop whose place is one).
  - It ends when the arrival checkpoint is left. If the arrival checkpoint was reached but never left, it ends 30
    minutes after the last time the phone was seen there.
  - A trip needs both sides; anything else is dropped. Longest trip: 6 hours. RTS is left out for now.
  - Stages:
    - departure checkpoint: first enter to last exit, bus bay included;
    - bridge;
    - arrival checkpoint;
    - "Bus, car and walking in between": the total minus the stages.
  - Today's trip would read: JB checkpoint (BSI) 24 min, in between 12 min, Causeway 7 min, Woodlands Checkpoint
    14 min, total 57 min, 2:41–3:38 pm.
  - `counted` is true if any of its areas was in `snapshot.zones` while the phone was there.
- Kept in `bp.trips.v1` for 48 hours, the same as the server. "Get a new anonymous ID" deletes them.
- Home: a card at the top once the trip ends.
  - It shows "Your crossing · JB → SG · Causeway", the total, the stage rows and the time range.
  - It has Share as image and Close; it goes away once closed or after 6 hours.
  - Counted: "Your times were part of the live board." Not counted: "Live times show once 5 people share at a
    checkpoint. Invite a friend to share."
- The Now tab: "Your crossings" lists the last 48 hours, under the sharing status.

### 3. Share it as a story

- `lib/tripcard.ts`, loaded on demand, reuses the story card's canvas, fonts, wordmark, `shareOrSave` and file naming.
  - It shows "I crossed JB → SG in 57 min", the stage bars, the crossing name, and the day and time ("Sun 20 Dec,
    2:41 pm").
  - The footer reads "Jam or not? Check first lah! crosslah.app". Light and dark versions.
- It uses only that trip's own numbers.

### 4. Count

- `bp.shareCount`, a number only, goes up by one for each finished trip. It is kept when the ID is renewed, because
  it holds no place or time.
- The trip card adds one line at the 1st, 5th, 10th and 25th: "Your first shared crossing. Thank you!" or "5 crossings
  shared."
- The Now tab: "You've shared 3 crossings" when the count is above 0.

### Copy and languages

- All new text goes in en, ms, zh and ta, like the rest of `i18n.ts`.
- Privacy Notice (en and ms):
  - What we collect: "If you've already allowed location, crosslah checks once when it opens which side of the border
    you're on, on your phone, to pick your direction. The position is not sent or kept."
  - "While you share, your phone also keeps your own crossings (areas, times and stage lengths) for 48 hours to show
    you, and a count of how many you've shared. They stay on your phone; 'Get a new anonymous ID' deletes the
    crossings."
  - Update the date at the top.

## Left to the builder

- The exact border points. They must pass the known-point tests and stay at least 300 m from every checkpoint and
  bridge area's centre on the right side.
- Visual details of the Home card and the trip story card, following the existing board and story card.

## Release

- v1.3.0: version bump in the usual places.
- Code review by a fresh opus reviewer before commit, one squashed commit, and the owner approves the push.
