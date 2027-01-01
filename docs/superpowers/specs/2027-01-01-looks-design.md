# Seven looks: a new face for crosslah!, chosen by each person (design)

Status: approved by the owner on 1 Jan 2027, with the font download and with counting looks as daily totals. Target release: v2.0.0, everything together.
Screens: https://claude.ai/artifact/N2f62UWEW5qghxC4oYoir4 (the `Try` board is a working phone with every setting)

## Why
The owner asked for a full new design that keeps all the information and features, saw six directions, and liked all six.

Decided by the owner on 1 Jan 2027:
- **Strait is what everyone sees first.**
- **Today's design stays as a choice called Classic,** for people who want to go back.
- **All looks are built and released at once.**
- Language and light or dark can be changed from the first page.
- The five tabs stay the same in every look; the tab style is a setting.
- All looks are chosen in Settings.

## What must stay true
- Every number, line, button and link in today's app is in every look.
- The times are as easy to read as today, or easier.
- Traffic colours are used only for traffic, and a word always stands beside the colour.
- The name, the five-arc dial in the wordmark, the slogan and the disclaimer stay as they are.

Not part of this release: new features, any change to how times are worked out, new share pictures, new map tiles, new use of location.

## Approaches
- **A. One app, seven looks (picked).** Pages, words and data are shared. A look changes colours, type and shapes, and swaps four pieces
  that make it special. A new feature then works in every look from the start.
- B. Seven separate designs. Freest, but every future change would be made and tested seven times.
- C. Colours and fonts only. Quickest, but Strait without its water and bridges, or Dial without its dial, is not what was approved.

**The cost to know about:** seven looks, light and dark, four languages and four tab styles make 224 combinations. Most are checked by machine, but each
future screen change still has to be looked at in seven looks. If a look is hardly used, it can be retired later.

## The looks
| Look | Idea | Font | Own tab style |
|---|---|---|---|
| **Strait** (first for everyone) | The water with two bridges; waits read like tides | Instrument Sans | Floating |
| Gantry | You are at the fork; two road signs over two lanes | Overpass | Bar |
| Answer | One plain sentence, coloured by the jam | Bricolage Grotesque | Words |
| Passport | The trip as a travel document; levels are stamps | Barlow, Zilla Slab | Bar |
| Shophouse | A wall of glazed tiles, one tile one answer | Baloo 2, Mukta | Bar |
| Dial | The logo's dial becomes the instrument you read | Hanken Grotesk | Round |
| Classic | Today's design | Archivo (as now) | Today's glass bar |

The wordmark keeps Plus Jakarta Sans everywhere. Chinese and Tamil use the phone's own font, as today.

### The four pieces that change shape
| Piece | Strait | Gantry | Answer | Passport | Shophouse | Dial |
|---|---|---|---|---|---|---|
| Top of Now: both crossings | water and bridges | two signs | sentence and bands | document page | tiles | dial |
| Plan: hour by hour | tide wave | bars | bars | bars | bars | clock face |
| Trends: week by hour | small waves | strips | word grid | strips | tiles | small clocks |
| Trip steps (Plan and After) | bands | list | list | itinerary | tiles | list |

Everything else on each page is the same content in the look's own colours, type and corners. Where the table says bars, strips or list, today's version is used.

### Only in one look (v2.0.1)
Both were in the approved drawings and were left out of v2.0.0. They show what the app already knows in one more place, and work out nothing new.

- **Shophouse, small tiles on Now.** "Go later?" (the quickest hour left today by either crossing, the same number as Plan's chart, or "Go now" when no hour is
  at least 5 minutes quicker than the time on the page; by bus only hours with a bus), rain, the next seven days at their busiest hour (the usual pattern of Trends), live buses on the bridge, and the other way.
  A tile never disappears for want of data: it says so. **Move my tiles** gives each tile two buttons, earlier and later, for a finger, a key or a screen
  reader alike. The order is kept on the phone (`bp.tiles`), the Privacy Notice says so, and a small tile left alone in a row takes the whole row.
- **Dial, the first Causeway camera.** A round picture with the last hour on a ring. The newest picture is a full ring; drag the knob, tap the ring or use the
  arrow keys to go back. It never jumps over the top from now to an hour ago. The older pictures are fetched on the first touch of the ring, not before.
  A tap on the picture opens the large view, as in every look.

### Small differences from the drawings
- Only Answer turns page headings into sentences. The others use today's headings, so the words stay the same in four languages.
- Newsreader, B612 Mono, Baloo Thambi 2 and Mukta Malar are left out. The phone's own serif, fixed-width and Tamil fonts take their place, to keep downloads small.

## What people see
1. **Header, every page, every look (Classic too):** wordmark, language button (globe and EN, BM, 中 or த), light or dark button (sun or moon), and a
   shorter direction button, "To JB" or "To SG". Screen readers still hear "Singapore → JB". It fits on one line at 360 px; below that the
   wordmark shrinks to its tile.
2. **Language button:** opens a small panel with the four languages, each in its own script. Picking one changes it at once and closes the panel.
3. **Light or dark button:** opens System, Light and Dark, and a link to "More looks and tab styles" in Settings.
4. **First visit:** the line that points at the direction button stays as it is, with its language choices, so a new visitor sees their own script at once.
5. **People who already use crosslah!** see one line under the header after the update: "crosslah! has a new look." with "Back to Classic", "All looks" and
   a close button. It goes when any of them is tapped, or after three visits. New visitors never see it.
6. **Settings, Appearance,** in this order:
   - Look: six pictures, three in a row, then Classic across the full width.
   - Light or dark: System, Light, Dark.
   - Language.
   - Bottom tabs: Same as the look, Bar, Floating, Words, Round.
7. **Changing a look** happens at once, on the same page and place. If its file is slow, the old look stays until the new one is ready. If it cannot load,
   one line says so and the old look stays.

The choices are kept on the phone, like language and theme today. The tab style is kept when the look changes.

## How it is built
- `<html>` carries `data-look`, `data-theme` and `data-tabs`. All three are set before the first paint, so there is no flash.
- `lib/looks.ts` is the one list of looks: id, page colours for first paint, own tab style, and how to load it. The build writes the first-paint part into
  `index.html`, so the two can't drift apart. `DEFAULT_LOOK` lives there.
- `looks/<id>.css` holds a look's variables and shapes, limited to `[data-look='<id>']`. `looks/<id>.tsx` holds its own versions of the four pieces (and, since v2.0.1, of the first camera). A piece
  a look does not have falls back to Classic's.
- The pieces take the same inputs as today's `Board`, `HourChart`, `HeatDays` and `Steps`. A look never works out a time by itself.
- `styles.css` has colours written directly in places. They become variables first, with Classic looking exactly as before.
- Strait and Classic are in the first download, so the fallback always works. The other five load when chosen. When one of those five was chosen earlier, the
  opening screen waits for its file, at most 2 seconds, then shows Classic for that visit. The choice is kept.
- `bp.look` and `bp.tabs` are saved only when a person chooses. An unknown value counts as no choice.
- **Going back for everyone** is one changed line (`DEFAULT_LOOK`) and a push. People who picked a look keep it.
- No database change.

### Size
| What | Now | Limit |
|---|---|---|
| First JavaScript file | 476 KB | 500 KB, as today |
| First style file | 100 KB | 140 KB |
| Each look loaded later, without fonts | none | 60 KB |

If Strait does not fit, the Cameras and route pages move out of the first file, as Plan and Map already did. Each visitor downloads only the fonts of their look.

### Fonts to download (needs the owner's yes)
Eight free packages from npm (`@fontsource/…`), all under the SIL Open Font License, about 6.4 MB unpacked on the build computer:
instrument-sans 6.0.1, overpass 6.0.2, bricolage-grotesque 6.0.3, barlow 6.0.2, zilla-slab 6.0.0, baloo-2 6.0.2, mukta 6.0.0, hanken-grotesk 6.0.2.
They are served from crosslah.app, never from Google. Their licences are added to the credits file.

## Access and motion
- Text contrast at least 4.5:1, large text and controls at least 3:1, in every look, light and dark. Traffic colours also pass today's colour-blind test.
- Everything that can be tapped is at least 44 px high. Nothing is smaller than in today's app.
- The panels close with Escape and a tap outside, and focus goes back to the button. Charts keep their text for screen readers.
- Movement plays once on opening and when something changes. Nothing moves all the time. "Reduce motion" turns it off.

## Privacy
- New on the phone: the look, the tab style, and whether the "new look" line was seen. The Privacy Notice's list of settings gains "look and tab style" in its languages.
- **Owner to decide: count which look is used?** My pick is yes. The look would join the daily totals that already count language and theme: no ID, totals
  only. It needs one line in the Worker, one word in the Privacy Notice and one row in the dashboard. Without it we can't tell which looks are worth keeping.

## Words
New words are needed in English, Malay, Chinese and Tamil: the look names, the tab styles, the "new look" line, the panel titles, and Answer's sentences.
A native speaker should check Malay, Chinese and Tamil before release. If nobody is available, the release can go out with them marked as unchecked in the follow-up list.

## How it is checked
1. **Classic has not changed.** Pictures of every page before and after, at 360, 390 and 768 px, light and dark. Only the header may differ.
2. **Nothing is missing.** For every page and every mode of travel, the numbers, buttons and links in each look are compared with Classic's.
3. **Nothing is cut off.** Every look, light and dark, in four languages and four tab styles, at 360, 390 and 768 px: no sideways scrolling, no clipped or
   overlapping text, no small buttons.
4. Contrast and colour-blind tests for every look.
5. Hard cases: no data, old data, one crossing closed, a 3-hour jam, a very long Tamil place name, large text on the phone, offline, a look's file failing.
6. All existing tests, then a code review, then the owner's yes before anything is pushed.

## Order of work (one release at the end)
1. The frame: list of looks, colours as variables, header buttons, tab styles, Settings. Classic unchanged.
2. Strait.
3. Gantry, Answer, Passport, Shophouse, Dial.
4. All checks, code review, release.

The code stays on this computer until the whole set is ready, because the app repo is public.

## Calls I made (say if you disagree)
- Existing users also move to Strait, with the one-line way back.
- Classic gets the two new header buttons and the short "To JB" too.
- The release is called v2.0.0.
- Look names are translated, not kept in English.
- Share pictures and map tiles look the same in every look.

## Left to the builder
Exact spacing, the drawing method for the water, dial and tiles, file splits inside `looks/`, test names, and small wording, as long as the rules above hold.
