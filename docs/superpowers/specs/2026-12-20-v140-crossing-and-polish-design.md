# v1.4.0 — crossings that start on the bridge, odd movement, the direction note, and a design pass

Date: 20 Dec 2026 · Status: draft for owner approval · Follows v1.3.1 (estimated crossings + live strip)

## Why
The owner tests crosslah by crossing themselves. After v1.3.1 they asked for four things in one release:
1. A crossing should be caught even when crosslah is first opened on the Causeway / Second Link.
2. Think about "deviation of the user movements" so odd movement doesn't make odd trips.
3. The auto-direction note ("Showing JB → Singapore because you're in Johor") floats over the board on a phone.
4. Improve the interactions, UI/UX, design and animations wherever they need it.
The app must stay calm and uncluttered ("dun make it over-flooded").

## Goals / non-goals / anti-goals
- Goals: more crossings end in a card; no phantom "Timing your crossing" strip; the direction change is explained
  without covering anything and can be undone; the phone layout reads cleanly at 375 px, light and dark.
- Non-goals: background location, new data sent, new permissions, a redesign of the look (refinement only).
- Anti-goals: guessing parts we never saw (a bridge-start card does not invent a JB checkpoint time); new
  banners or cards that crowd the board.

## 1. Crossings that start on the bridge
- Today a trip opens only on entering the departure checkpoint (or its bus bay). Now it may also open on entering the
  **bridge** zone for the current direction, when no trip is open.
- Such a trip has no departure stage: `Trip.from: 'bridge'` (absent = from the checkpoint, as today). Start = first
  bridge sighting. Stages: bridge, arrival (exact or estimated, the v1.3.1 rules apply with L = last bridge sighting).
- Card, list and share image say where it started: subtitle "From the Causeway" (or Second Link); title
  "I crossed the Causeway in N min" (or "about N"). No JB checkpoint row, no made-up time.
- The live strip shows the three stops with the first one marked "not seen".
- An arrival hall alone (opened only in Woodlands) is still not a crossing.

## 2. Odd movement
- **Turned back:** a trip with no bridge seen, a good fix on the *near* side, outside every area and more than 2 km
  from the departure checkpoint, and nothing new at the checkpoint for 20 min → dropped (no card, strip goes).
- **Other crossing:** once a trip has a crossing, bridge/arrival zones of the other crossing are ignored for it.
- **Bounce after the bridge:** a departure sighting after the bridge was first seen does not stretch the departure
  stage past the bridge (clamped), so stages never overlap.
- **Jumps across the water:** already handled (v1.3.1: under 2 min, good fixes only, 1 km around the arrival hall).
- All of the above use the same foreground fixes; location use is unchanged (no notice needed).

## 3. The direction note — option A (owner's pick)
- Replaces the floating bubble. An inline line in the page flow, directly under the header and above "Updated":
  "↻ Switched to JB → Singapore · you're in Johor" with an **Undo** button on the right.
- It slides open (height + fade, ~220 ms), stays ~6 s (paused while focused/hovered), then slides closed. Reduced
  motion: no slide, just appears/disappears.
- **Undo** sets the previous direction as a manual choice (so auto holds off for 3 h, as today) and closes the line.
- Still announced to screen readers (`role="status"`); Undo is a real button, 44 px target.
- Only on the pages that show the header; never covers content; 4 languages.

## 4. Design pass (refinement, Operate mode)
Seen on the live app at 375 px; fix these, then run an audit + critique + animation review (impeccable) across
Now, Plan, Map, Cameras, Settings and the popups, and fix what it finds that fits "refinement, not redesign":
- **Board cramped:** numbers and "min" nearly touch; column headings don't sit over their numbers; "Second Link"
  wraps. Tighten the grid so each column is centred under its heading, numbers keep a gap, names stay one line.
- **Plan:** the "Before you cross" segment is cut off at the right edge; must fit or scroll cleanly.
- **Map:** the map credits show twice (top and bottom); keep one.
- **Now button:** the reddish ring around the blue button clashes; match the brand.
- **Animations:** one consistent easing/duration set for popups, page changes, chips and the new strip/note;
  everything respects reduced motion.
The list the review produces is reported to the owner with the release.

## Approaches considered
- Direction note: A inline line (chosen: never covers, room for Undo), B toast above the tab bar (still covers),
  C pill glow only (easy to miss).
- Bridge start: open a partial trip (chosen) vs. back-fill the JB part from typical times (rejected: invents data).

## Left to the builder
Exact wording in ms/zh/ta, exact distances if testing shows a better value (2 km turned-back radius), CSS details,
which review findings are worth fixing now vs. listing. Tests for every tracker rule above; browser check at 375 px
in light and dark; main chunk stays under 500 kB. Version 1.4.0; code review before commit; ask before push.
