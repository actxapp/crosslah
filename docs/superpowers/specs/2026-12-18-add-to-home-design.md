# Add to home screen — design (18 Dec 2026)

## Why
crosslah is a web app that can be installed. Installed, it opens from an icon, full screen, like a native app.
Today nothing tells visitors this. The owner wants first-time visitors invited to add it, once, without nagging.

## Goals
- Invite each device once, after its first visit has shown the crossing times.
- One tap to install where the browser allows it. Clear, short steps where it does not.
- If the visitor closes or refuses, never ask again. Show a short note that Settings can add it any time.
- Settings always offers "Add to home screen" until the app is installed.

## Non-goals and anti-goals
- No repeat invites. No banner that keeps coming back. Nothing that clutters the page ("dun make it over-flooded").
- No app-store apps, no push notifications.
- Nothing new sent to the server. The daily anonymous count already records whether a visit came from the installed app.

## Approaches (owner picked A)
- **A. A small popup from the bottom (picked).** It is a clear one-time question, and closing it is a clear "no" that leads to the Settings note.
- B. A card in the home page, like the share card. It is calmer, but easy to scroll past, so there is no clear "no".
- C. A thin bar at the top. It is cramped for the iPhone steps and pushes the times down.

## Behaviour
**When to show it**
- On the first visit, a moment after the crossing times have loaded, on the home page.
- One popup per visit (owner's choice, 18 Dec). If the location-sharing popup shows during a visit, the invite waits for a later visit.
- Never when the app is already installed (standalone display mode, or iOS `navigator.standalone`).

**What it shows** depends on the device:

| Device | What the popup shows |
|---|---|
| Android or desktop Chrome, Edge, Samsung Internet (`beforeinstallprompt` fired) | An **Add** button that opens the browser's own install box. |
| iPhone or iPad: Safari, or Chrome/Edge on iOS | Two steps: tap Share (shown with the share icon), then "Add to Home Screen". Plus a **Got it** button. |
| In-app browsers that are detectable (Facebook, Instagram, Line, Telegram and similar) | "Open crosslah in Safari/Chrome to add it", plus a **Copy link** button. |
| Android with no install event (Firefox, or Chrome before it is ready) | "Open the browser menu (⋮), then Install / Add to home screen". |
| Mac Safari | "File → Add to Dock". |

- Desktop Firefox and other browsers that cannot install never get the popup. In Settings they read "This browser can't add apps; try Chrome, Edge or Safari."

**Answers**
- Added (install accepted, or the `appinstalled` event fires): done, never shown again.
- Closed, "Not now", Esc, or the install box dismissed: never shown again. For about 5 seconds a small note shows "You can add crosslah any time in Settings". Tapping it opens Settings.
- "Got it" on the iPhone steps counts as answered. No note, because they are about to do it.

**Settings**
- A new first row in Help: "Add to home screen". It opens the same popup for this device.
- No note after it is closed from Settings.
- The row is hidden when the app is installed.

**Storage:** one flag on the device only, `bp.install` = `"asked"`. It is never sent anywhere.

## Constraints
- The brand is always lower-case "crosslah".
- Text in all four languages: en, ms, zh, ta.
- Use the app's existing look: colours, radius, and the motion it already has.
- Respect reduced motion.
- The popup is an accessible dialog: focus moves into it, Esc closes it, and focus returns afterwards.
- Never over another open popup, such as the camera viewer.

## Left to the builder
- The exact delay, and the in-app browser user-agent list.
- The icons in the steps, and the exact styling within the existing design.
