# Glass tab bar with a centre Now button: design (19 Dec 2026)

## Why
The owner wants the bottom tab bar to feel like a native iPhone app: see-through glass, with Now as the clear centre of the app. The highlight should move between tabs, not just appear.

## Approaches (the owner picked A from browser mockups)
- **A. Floating glass capsule with a raised round Now button (picked).**
- B. Full-width glass bar with Now as a filled capsule in line. It is calmer, but Now stands out less.
- C. Like A, but Now is a dark dial with a ring in the traffic colour. It is more novel, but it adds another colour meaning to learn.

## What it looks like
- **The bar:** a glass capsule floating about 12 px above the bottom edge and safe area, with 12 px margins on each side.
  - Light theme: about 55 % white.
  - Dark theme: about 55 % of the dark surface.
  - Both use a 18 px backdrop blur and saturation, a thin light border and a soft shadow.
  - Where `backdrop-filter` is not supported, the surface colour is used, almost solid.
- **The order:** Plan, Map, **Now**, Cameras, Settings. The routes behind the tabs are unchanged.
- **Now:** a round button, about 60 px across, raised about 24 px above the capsule.
  - It is the accent blue with a light ring around it, and a home icon with "Now" under it.
  - When another tab is open, it is a muted blue. When Now is open, it is full blue and slightly larger.
- **The other four tabs:** icon and label, as today.
  - The active tab gets the accent colour, with a soft accent-tinted capsule behind it.
  - That capsule **glides** from the previous tab to the new one, over about 0.45 s with the app's ease.
  - When Now is open, the capsule fades out, because Now's own state shows it.
- **Pages:** the bottom padding grows so the last content is never hidden behind the floating bar.

## Rules kept
- The "active" rules stay the same. For example, Settings stays active on its sub-pages, Map is active on `#/routes`, and Plan is active on `#/trends`.
- Each tab keeps `aria-current="page"`. Now gets the same label as today, and every tab keeps a visible keyboard focus ring.
- With reduced motion, the capsule moves without animating.
- Text stays in the existing four languages. No new text is needed.
- Nothing changes in data, privacy or routes.

## Left to the builder
- The exact sizes, the shades of the glass, and the icon stroke.
- How the capsule's position is measured: from the active tab's own position, re-measured when the window resizes.
