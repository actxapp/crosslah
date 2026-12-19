# Glass tab bar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the bottom tab bar with a floating glass capsule in the order Plan, Map, Now, Cameras, Settings. Now is a raised round button, and an accent capsule glides between the other tabs.

**Architecture:**
- The tab order and the "which tab is lit" rule move into `lib/nav.ts` as tested pure functions.
- A new `TabBar` component renders the bar and measures the active tab, so the highlight can glide to it.
- `App.tsx` uses `TabBar`. Its page slide follows the new left-to-right order.

**Tech Stack:** React + TypeScript, CSS, vitest.

**Spec:** docs/superpowers/specs/2026-12-19-glass-tab-bar-design.md

## Global Constraints
- The routes are unchanged.
- Every tab keeps `aria-current="page"` and a visible focus ring.
- With reduced motion, the capsule moves without animating.
- There is no new text. The existing `tabNow`, `plan`, `map`, `cameras` and `settings` keys are used.
- Light and dark themes both work. Without `backdrop-filter`, the bar falls back to a near-solid surface.

## Review Focus
- The sub-pages under Settings (`#/privacy`, `#/feedback` and so on) must keep Settings lit. A test pins this.
- `#/routes/X` and `#/trends` must keep Map and Plan lit. A test pins this.
- The page slide direction must follow the new order. Plan to Now slides forward. A test pins the order.
- The last content on every page must stay above the floating bar, including the safe area. This needs a manual browser check.
- After a window resize or rotation, the highlight must re-measure. This needs a manual check.

---

### Task 1: Tab order and lit tab (`lib/nav.ts`)
**Interfaces:**
- Produces `TAB_ORDER = ['#/plan', '#/map', '#/', '#/cameras', '#/settings'] as const`.
- `tabIndex(h)`: the index in that order, or 5 for a page below a tab.
- `litTab(h): (typeof TAB_ORDER)[number] | null`.

- [ ] **Step 1:** Write the failing tests in `nav.test.ts`.
  - `tabIndex('#/plan') === 0`, `('#/routes') === 1`, `('#/') === 2`, `('#/settings') === 4`, `('#/privacy') === 5`.
  - `litTab('#/privacy') === '#/settings'`, `litTab('#/routes/170') === '#/map'`, `litTab('#/trends') === '#/plan'`, `litTab('') === '#/'`, `litTab('#/check') === null`.
- [ ] **Step 2:** Run `npx vitest run src/lib/nav.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement both in `nav.ts`. `litTab` keeps today's rule from `App.tsx`.
- [ ] **Step 4:** Run the tests. Expected: PASS.

### Task 2: `views/TabBar.tsx`, styles, and App wiring
- [ ] **Step 1:** Create `TabBar({ hash })`.
  - It is a `<nav className="tabs glass">`, with a `<span className="tab-pill">` and five links in `TAB_ORDER`. The `#/` link has the class `tab-now`.
  - A layout effect, run on `hash` and on resize, sets the pill's `--x` and `--w` from the lit link's offset. Opacity is 0 when the lit tab is Now or null.
  - The first measure is not animated, using a `ready` class added after the first frame.
- [ ] **Step 2:** In `styles.css`, replace the `.tabs` rules with:
  - the capsule (fixed; left/right 12 px; bottom `calc(12px + env(safe-area-inset-bottom))`; radius 32 px; glass background with `@supports` for blur, and a dark-theme tint);
  - `.tab-now`: a 60 px circle, raised with a negative margin, with the muted and active states;
  - `.tab-pill`: a 0.45 s transform and width transition, which is none under reduced motion;
  - `main`: bottom padding of about 112 px plus the safe area.
- [ ] **Step 3:** In `App.tsx`, use `<TabBar hash={hash} />`, and remove `TABS` and the inline active logic.
- [ ] **Step 4:** Run tsc, vitest and the build. Then check in the browser, light and dark, at 390 px and 1280 px wide: the highlight glides, Now is raised, the last content is visible, and keyboard focus shows.
