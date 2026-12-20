# Estimated crossings and the "timing your crossing" strip — design

Date: 20 Dec 2026 · Status: draft for owner approval · Follows v1.3.0 (direction-and-my-crossing)

## Why
On 20 Dec the owner crossed JB → SG with the phone locked part of the way. A web app gets no location while the
screen is locked, so the arrival hall is often missed, and v1.3.0 then drops the crossing: no card, nothing to share.
People do open the phone on and off in the queue. Those check-ins are enough to estimate the crossing. The owner's
words: "its all about the estimation also, not to say being so accurate".

## Goals
- Recording starts by itself (sharing on + entering the departure checkpoint) and the user can see it is running.
- Gaps between check-ins are filled in (interpolated), never shown as holes.
- A crossing whose arrival hall was missed still gives a card and a shareable image, clearly marked "about".

## Non-goals / anti-goals
- No keep-screen-on / wake lock (owner: "no need to be screen always on").
- No background location, no native app, no new data sent, no server look-up of the user's own visits.
- No pretend precision: estimated numbers always say "about", and a guess we cannot back up gives no card.
- Not over-flooding the board: one slim strip, only while a crossing is open.

## Approaches considered
1. **Interpolate from the phone's own check-ins (chosen).** Uses only fixes the phone already takes while open.
   Honest, no new data, works offline.
2. Keep the screen on while crossing: closes the gap but costs battery; owner declined.
3. Fill the missing part with typical times from the board/community: depends on data that is often missing
   (5-sharer rule) and mixes others' times into "your" crossing.

## Design
**Strip (Home, top, while a crossing is open):** "● Timing your crossing · last seen Causeway 3:17 pm · 36 min so
far" and a quiet hint "Open crosslah now and then — no need to keep it on." Updates on each fix; disappears when the
crossing ends or is dropped. Text only, no new permission, 4 languages.

**Interpolation:** stage times come from first/last sighting in each area (as today). A gap between two sightings in
different areas is split at its midpoint between them instead of all going to "in between".

**Missed arrival → estimated trip:** the departure checkpoint (and maybe the bridge) was seen, then the phone is
next found on the far side outside every area.
- L = last sighting at the departure checkpoint or bridge; F = first far-side fix after L.
- Only good fixes count (accuracy ≤ 75 m, not one the geofence is still confirming), and a fix within 1 km of the
  arrival checkpoint never counts as F: that is its approach road or the hall itself (review, 20 Dec).
- A fix away from the checkpoint more than 20 min after L ends the trip as *estimated*. With no new fix (the timer,
  or back on screen before the first fix), the guess waits until an hour after L: the next fix may show the hall.
- Estimated end = midpoint of L and F, at least 2 min after L; the arrival stage shows as "about N min".
- If F − L is over 60 min (phone next opened at home, say) or under 2 min (a GPS jump), no card.
- Trip gets `estimated: true`; card total reads "about 55 min"; share image says "about" and "estimated" on the
  arrival row. Still counts toward the "crossings shared" number.

**Location use:** unchanged (same foreground fixes, kept on the phone). No Privacy Notice change or in-app notice
needed; checked against the location-change rule.

## Left to the builder
Exact strip styling (existing board tokens), wording in ms/zh/ta, where `estimated` sits in stored trips (old trips
without it read as exact), and tests for: midpoint split, estimated end, the 60 min cut-off, the just-off-the-bridge
case (far side within 20 min must not end the trip), and the strip appearing/disappearing.
