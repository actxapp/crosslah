# Capacity: what a traffic spike costs (17 Dec 2026)

Estimates for planning, from the code and measured file sizes. Check the real numbers in the Cloudflare and Supabase
dashboards after launch.

## Where each visitor's traffic goes

| What | Served by | Counts against | Per visitor |
|---|---|---|---|
| App (HTML, JS, CSS, fonts, icons) | Cloudflare static assets | nothing: free and unlimited | ~150 KB gzipped first visit (+~300 KB for the map), then the phone's cache |
| Live data (`/data/live.json`: snapshot, stops, cameras, advisories) | Worker, from the edge cache | **Workers requests (free: 100,000 a day)** | 1 request a minute while the page is visible, ~8 KB gzipped |
| Other data (network, routes, history, fx) | Worker, from the edge cache | Workers requests | ~5 requests per visit |
| Camera pictures | data.gov.sg directly | not us | |
| Location sharing (people who opt in) | Supabase RPC directly | Supabase API (no hard request limit) | at most 1 call every 25 s while near a checkpoint |
| Estimates, notices, weather, bus positions | Worker cron, once a minute | 1,440 Workers requests a day, fixed | none: the same with 10 or 10,000 visitors |

Accuracy does not depend on how many visitors read the data. It depends on the 1-minute server jobs and on people sharing
their location, and neither is throttled by the steps below.

## How many visitors the free plans carry

A typical visit (open the app, look for about 3 minutes) is about **8 Worker requests** (it was ~17 before the four live
files were bundled into one).

- Cloudflare Workers Free: 100,000 requests a day, minus 1,440 for the cron → about **12,000 visits a day**.
- Supabase reads only happen when Cloudflare's edge cache expires: about once a minute per file per Cloudflare data
  centre (Singapore and Kuala Lumpur, mostly), however many visitors there are. Worst case ~2–5 GB a month of Supabase
  egress (Free plan quota: 5 GB), less with compression. Watch it in Supabase → Usage.
- TomTom: capped at 600 calls a day whatever the traffic. After that the TomTom line is hidden for the day. Calls need a
  10-minute pass that the Worker only gives after the Turnstile bot check, and are limited per pass and per IP, so
  scripts cannot use up the allowance by faking browser headers.

## When it is busier than that

- **Over 100,000 Worker requests in a day** (a viral share, a long weekend): `/data/*` answers with Cloudflare error 1027
  until 08:00 SGT (midnight UTC). The app still opens, shows the last data saved on the phone and marks it as old.
  Fix: **Workers Paid, US$5 a month**: 10 million requests a month included (~1.2 million visits), then US$0.30 per
  extra million. Switch before launch if you expect press or a big group share.
- **Supabase egress near 5 GB a month**: move the published files from Supabase Storage to Cloudflare R2 (free egress,
  10 million reads a month free). The Worker change is small; it needs an R2 bucket created on your account.
- **Many people sharing at once** (thousands): each sends at most 1 call every 25 s; Supabase Free (Nano) handles a few
  hundred at a time comfortably. Watch CPU in Supabase → Reports; the Small compute add-on is the next step.

## Already in place

- Polling stops while the page is hidden and resumes when it is shown.
- Every `/data/*` file is edge-cached (live data 60 s, the bundle 30 s, history 10 min, network/routes 1 h).
- The app keeps the last copy of each file on the phone, so a failed request never blanks the screen.
- The Worker must be on the custom domain (crosslah.app): the edge cache does not work on `*.workers.dev`.
- Each history file is fetched once per page and shared by every card (before this, each card asked for it again).
