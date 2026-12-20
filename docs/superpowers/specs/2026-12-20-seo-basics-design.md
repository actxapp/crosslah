# Search basics (v1.2.2) — short design

Approved by the owner 20 Dec 2026 ("pls proceed for 1,3,4,5").

**Why:** competitors (sgjbtraffic.com, kosway.sg, checkpoint.sg) are easier to find. crosslah.app is one page drawn
by JavaScript, with no robots.txt or sitemap, so search engines and AI assistants see very little of it.

**Goals**
1. `robots.txt`, `sitemap.xml`, and a WebApplication description (JSON-LD) on the home page.
2. A plain HTML page, `/how-crosslah-estimates/`, with the How tab's text (sources, method, limits), readable without
   JavaScript.
3. `llms.txt`: a short plain summary for AI assistants.
4. One small link on the How tab to that page.

**Non-goals (owner's call):** no "best time to cross" page (could mislead), no holiday pages, no "I just crossed"
report, no new languages for now. Search Console and Bing registration are done by the owner.

**Anti-goals:** nothing that clutters the app; no claims the How tab doesn't already make; no TomTom figures anywhere;
no text shown only to search engines.

**Approaches considered:** (A) a Worker that builds pages from live data on each visit — not needed now that no page
carries live numbers; (B) **files written at build time from the app's own text (chosen)** — no network at build, the
page can never drift from the How tab; (C) text only inside the app — weakest, search engines may not run the script.

**Decided**
- A Vite build step writes the files into `dist/` from `DICTS.en` (i18n.ts) and the logo helpers in
  `tools/brand/logo.mjs`; pure functions in `apps/web/build/seo.ts`, tested.
- The page uses the brand wordmark (the "o" is the gauge dial), light and dark colours, and links back to the app.
  The text is escaped.
- `robots.txt` allows everything except the Worker's data paths (`/data/`, `/traffic/`), and points to the sitemap.
- The sitemap lists `/` and the How page, with the build date as `lastmod`.

**Left to the builder:** the layout of the page, and the wording of the link label in the four app languages.
