# Story card: share the board as an image

Date: 20 December 2026. Status: for approval.

## Intent

People who use crosslah should be able to post what the crossings look like right now to an Instagram story (and any
other app on their phone), the way music apps share a "now playing" card. Friends see the live times and the
crosslah.app address, so the post spreads crosslah without anyone writing a word. It builds on the existing
"Tell a friend" row on the Now screen.

## Goals

- One tap from the Now screen gives a 1080 × 1920 image of the whole board, ready for a story.
- On phones, the phone's own share sheet opens with the image, so Instagram (Story), WhatsApp, Telegram and the rest
  are all there. Where a browser cannot share images (most desktops), the same tap saves the image instead.
- The image is clearly dated: day, date and time are the biggest thing after the headline.

## Non-goals

- No link previews (Open Graph images) for WhatsApp or Facebook: that needs server-side rendering (approach B).
- No Instagram-specific integration (approach C).
- No walking: the card shows car, motorbike and bus only (owner's decision, 20 Dec).

## Anti-goals

- TomTom data on the card. TomTom terms forbid sharing its results; the card uses LTA-based numbers only, like the
  logo gauge.
- Anything personal on the card or leaving the phone: no location, no name, nothing uploaded. The image is made on the
  phone and handed to the share sheet.
- A busier board. "dun make it over-flooded": no new buttons on the board itself.

## Approaches

- **A. Draw on the phone, share through the share sheet (picked).** The app draws the card on a canvas from the numbers
  it already has, then calls the Web Share API with the PNG file; "Save image" where file sharing is not supported.
  Free, nothing stored, works for every app on the phone.
- B. Render on our Worker. Would also give link previews, but drawing an image needs far more than the free plan's
  10 ms of CPU per request, so it needs Workers Paid. Not picked.
- C. Instagram's "Share to Stories" deep link. Needs a registered Facebook app, made for native apps, unreliable from a
  web page, and Instagram-only. Not picked.

## What the card shows

The design is on the canvas artifact (artboards Main, Light, Quiet; https://claude.ai/artifact/4ZmHqPwEHKXQG2gYbGX5Mb),
drawn at 540 × 960 there and at 1080 × 1920 (2×) for real.

From top to bottom:

1. The logo and the wordmark, whose "o" is the gauge dial (always: "cr" + dial + "sslah"). Its needle points where the
   logo gauge points now.
2. Day and date ("Friday, 19 Dec") and the time, large ("6:40 pm"), with the gauge beside them.
3. The headline in the level's colour ("Jammed right now" / "Busy right now" / "Smooth right now"), from the same LTA
   level as the logo gauge. Under it, one line on the slowest trip: "Causeway into JB by car: about 95 min, could be up
   to 120 if it gets worse"; when nothing is busy, "Slowest: …, about N min".
4. A table per direction (Singapore → JB, then JB → Singapore): a row per crossing (Causeway, Second Link) with its
   level word, and a column per mode (car, motorbike, bus) with the minutes in the level colour. Car and motorbike also
   show the range under the minutes. Column heads are the mode icons with their names; the unit label is just "min".
5. "Jam or not? Check first lah." and a crosslah.app pill, kept clear of Instagram's bottom bar.

It follows the app's theme (dark or light) and language (English, Malay, Chinese, Tamil). Numbers are the ones the
board would show for each crossing, direction and mode on LTA data alone (the shared `|lta` estimates), worked out at
the moment of the tap.

## Where it lives

In the "Tell a friend" row on the Now screen, a "Share as image" button next to the existing links. On a phone it opens
the share sheet with the image, the share text, and the link `https://crosslah.app/?s=story`; elsewhere it saves
`crosslah-<date>-<time>.png`. One short muted line under the row tells phone users they can add Instagram's link
sticker to crosslah.app. `story` joins the share channels counted in lib/hello.ts.

The button is disabled until the board's data has loaded; if drawing or sharing fails, it falls back to saving the
image, and a cancelled share does nothing.

## Constraints

- Web Share API Level 2 (`navigator.canShare({ files })`) decides share vs save.
- Fonts: wait for Archivo and Plus Jakarta Sans to load before drawing, so the canvas does not fall back to a system
  font.
- The share must start from the tap (browsers require a user gesture), so drawing has to be quick.
- No new dependencies.

## Left to the builder

How the drawing code is split (a pure layout/text part that can be unit-tested, and the canvas calls), the icon paths
(the same SVG paths as the design, as Path2D), exact spacing at 2×, and the wording of the Malay, Chinese and Tamil
strings.
