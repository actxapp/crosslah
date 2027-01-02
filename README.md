# crosslah

Live, crowd-sourced bus queue times for the Johor–Singapore Causeway and Second Link. People who opt in share
only "entered/left zone X at time T" from their phone. Supabase aggregates these reports in SQL, and Cloudflare serves the results as static JSON.

Stack: Vite + React PWA on Workers Static Assets · one Cloudflare Worker (Turnstile sessions, one cron, edge-cached
`/data/*` reads) · Supabase Postgres (RLS, pg_cron, one public RPC) + a private Supabase Storage bucket for the published JSON (served to browsers only through the Worker's `/data/*`).
No R2, KV, D1, Durable Objects or Realtime. Both free tiers only.

```mermaid
flowchart LR
  subgraph Phone["PWA (browser)"]
    GPS["watchPosition<br/>(foreground, opt-in)"] --> GF["turf.js geofence<br/>on device"]
    GF --> Q["visit queue<br/>(offline-safe)"]
  end
  Q -- "ingest_visits(token, batch)<br/>zone ids + times only" --> RPC
  Phone -- "POST /session (Turnstile)" --> W
  subgraph CF["Cloudflare (free)"]
    W["Worker<br/>/session · 1 cron/min · /data/* edge cache"]
    SA["Static assets (PWA)"]
  end
  subgraph SB["Supabase (free)"]
    RPC["ingest_visits<br/>SECURITY DEFINER"] --> V[("visits · 48h")]
    CRON["pg_cron: zones 1′, stops 3′,<br/>rollups 1h, baselines 1d, purge 15′"] --> V
    CRON --> L[("zone/stop/journey live,<br/>hourly rollups 2y")]
    ST[("Storage bucket 'data'<br/>public JSON")]
  end
  W -- "create_session (service key)" --> SB
  W -- "build_* JSON" --> L
  W -- "upload snapshot/stops/cameras/history" --> ST
  W -- "every 5 min" --> LTA["LTA traffic images"]
  Phone -- "GET /data/* every 60 s while visible" --> W
  W -- "cache miss (≤ 1 per file per TTL per colo)" --> ST
  Phone --> SA
```

## Run locally against the online Supabase (no Docker)

Local dev uses the online Supabase project by default: `SUPABASE_URL` in `workers/edge/wrangler.jsonc`
and `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in `apps/web/.env.local` point at it.

```bash
# once: put the online service_role key (Supabase dashboard → Project Settings → API keys) in
#       workers/edge/.dev.vars as SUPABASE_SERVICE_ROLE_KEY=...   (gitignored; never commit it)
npm -w apps/web run build && npm run dev:edge    # Worker on :8787
npm run dev:cron                                 # publishes fresh JSON to the online bucket every minute
npm run dev:web                                  # http://localhost:5173
```

Everything local now writes to real data: don't run the simulator against it, and skip `dev:cron`
once the deployed Worker's own cron is running.

## Run locally with Docker (optional, needed for `npm run test:privacy`)

Prereqs: Node 22+, Docker. Point the two URLs above back at `http://127.0.0.1:54321` and use the local keys.

```bash
npm install
npm run db:start                 # supabase start (Postgres + PostgREST + pg_cron + Storage)
npm run db:reset                 # migrations + supabase/seed.sql
cp workers/edge/.dev.vars.example workers/edge/.dev.vars          # paste SERVICE_ROLE_KEY from `npx supabase status`
cp apps/web/.env.example apps/web/.env.local                      # paste ANON_KEY
npm -w apps/web run build        # the Worker serves apps/web/dist as static assets
npm run dev:edge                 # wrangler dev on :8787 (Turnstile test keys)
npm run dev:cron                 # fires the Worker cron every minute locally (wrangler dev does not)
npm run sim:history              # 14 days of hourly history + baselines
npm run sim -- --warm 90 --live 60          # travellers through the real client code and RPC (keep live ≤ 120 s)
curl localhost:8787/__publish                # dev only: publish all JSON now (wrangler dev doesn't fire crons; or GET /__scheduled)
npm run dev:web                  # http://localhost:5173 (proxies /session and /data to :8787)
npm run test:privacy             # the privacy tests
```

Simulator options: `--incident bsi|woodlands|tuas|ksab` (slows that checkpoint), `--rate 2` (more demand),
`--sessions direct` (skip the Worker; create sessions with the service key). Peaks, weekends and public holidays
come from `tools/simulator/src/demand.ts` and `data/network/holidays.json`.

Network data: edit `data/network/*.csv|json`, then run `npm run network:build` (regenerates `supabase/seed.sql`, including
route patterns, time-rule variants and journey options) and `npm run db:reset`.

These lists (places, stops, routes, options, cameras, and the `rts` and `k_anonymity` settings) are cached at the edge and on
phones. Any edit in the database gives them a new version (triggers in `20261229090000_list_versions.sql`); the Worker
publishes them again within a minute and open pages fetch them. A migration that changes `build_network` or `build_routes`
themselves must also set a new version: `update stops set id = id;`.

## Deploy

1. Supabase: create 2 free projects (staging, production). Enable pg_cron (Database → Extensions). The migrations create the Storage bucket `data` and make it private (v1.6.2); only the service key reads it.
2. Cloudflare: create a Turnstile widget. Put the Worker on a custom domain (a free Cloudflare zone): the Cache API that keeps
   `/data/*` reads off Supabase does not work on `*.workers.dev`. Without it, every poll is Supabase egress.
3. Connect this repo in Cloudflare (Workers & Pages → Create → Import a repository), Worker name `crosslah`:
   - Root directory: `/` · Build command: `npm -w apps/web run build` ·
     Deploy command: `npx wrangler deploy --config workers/edge/wrangler.jsonc --env production` · Production branch: `main`
   - Build variables (public values, built into the page): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`,
     `VITE_DATA_BASE` (`/data`), `VITE_TURNSTILE_SITE_KEY`, optional `VITE_SITE_URL` (`https://crosslah.app`)
4. Worker secrets (Worker → Settings → Variables and Secrets, type Secret, or `wrangler secret put … --env production`):
   `SUPABASE_SERVICE_ROLE_KEY` · `TURNSTILE_SECRET` · `LTA_DATAMALL_KEY` (optional) · `DATA_GOV_SG_KEY` (optional, higher
   data.gov.sg rate limit; keys expire, data.gov.sg emails reminders; if it lapses the Worker falls back to keyless calls)
   · `TOM_TOM_KEY` (optional, live route time; capped at 600 calls a day; each visitor first passes the invisible
   Turnstile check and gets a 10-minute pass signed with `TURNSTILE_SECRET`, so the real Turnstile keys must be set).
   Database migrations are not run by the deploy: apply new ones with `supabase db push` (or the Supabase dashboard)
   before merging code that needs them. `.github/workflows/deploy.yml` is a manual-only fallback that deploys from GitHub.
   The monthly LTA bus-volume import (`.github/workflows/bus-volume.yml`) runs on GitHub and needs the GitHub secrets
   `LTA_DATAMALL_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
5. Seed once per project: `psql "$DB_URL" -f supabase/seed.sql`.

The service-role key exists only as a Worker secret. The browser holds the anon key, which can only call `ingest_visits` and `retire_anon_id`.

The Worker also exports a private `AdminTraffic` entrypoint (since v1.6.5) for the admin dashboard, reached only through a service binding (no public route). `compare()` returns crosslah's car time for the four headline trips next to one live TomTom call each. Those calls count against the same daily cap as the app (`TOMTOM_DAILY_CAP`, 600), and the result is never stored or cached.

Since v1.6.6 the car and motorbike time can also use the admin dashboard's 5-minute road readings (`admin_road_reads`) as a "slower or quicker than usual" factor per part (`road_flow()`). `build_snapshot` adds it as `flow` only while `app_config` key `road_flow` is `"on"`. The switch starts off, and turning it on or off needs no release. Every hour the Worker saves the time with and without the factors in `answer_trial`, whatever the switch says. `answer_hourly` ("past weeks") never uses them.

Since v1.6.7 the app can also show those readings part by part: the road level under each piece of the trip card's stage bar, one road line per crossing on the board, both crossings in the card's details, and "usually …" on Plan. `build_snapshot` adds the last 30 minutes of levels as `roads` (`road_parts()`) and each trip's history file adds usual levels per weekday and hour as `roads` (`road_parts_usual()`), only while `app_config` key `road_parts` is `"on"`. It is separate from `road_flow`, starts off, and adds no request or table.

Since v1.6.8 "Share picture" opens a share sheet with a preview and a choice of looks: Classic, Night board, Strait map, Big number, Departures, Kopi board and Passport, plus a Festive look in the days around Chinese New Year, Hari Raya, Deepavali, Christmas, New Year and both national days (`apps/web/src/data/festivals.json`, to be extended each year). The sheet switches between today's times and your own crossing (one still under way, or a finished one from the last 48 hours), and the bus card shows the road on the bridge only. Pictures are made on the phone from LTA-only numbers (`apps/web/src/lib/story/`, loaded on demand); nothing new is collected or sent.

Since v1.6.9 the app is easier to read and use, with no new data collected: Trends covers car, motorbike and walk (checkpoint to checkpoint) as well as bus; Other way follows the chosen mode; Plan shows shorter bus cards; "Before you go" shows a sign when LTA or PUB posted a notice in the last 3 hours; one finger scrolls past the map and two fingers move it; Back returns to where you were on a page (`apps/web/src/lib/scrollkeep.ts`). The five level colours are checked for colour-blind sight by `apps/web/src/lib/levelcolors.test.ts`.

Since v1.6.10 a camera picture is fetched only when its card is about one card from the screen (`apps/web/src/lib/near.ts`), and a card scrolled away is not refreshed until it comes back. Every `<img>` gives its width and height (checked by `near.test.ts`), and Now and Cameras keep room for their cards while the data loads. The browser's own `loading="lazy"` is not used: Chrome starts it 1,250px to 2,500px early, which on a phone is every picture there is.

Since v1.6.11 feedback and the location sharing switch show the result at once and do the sending in the background (`apps/web/src/lib/outbox.ts`, `sharechoice.ts`). If it fails, the form comes back as it was, or the switch goes back to off, with a line saying why; the choice kept on the phone goes back too. The app does not reload itself for an update while feedback is unsent. "Get a new anonymous ID" still waits for the server, because it says that data was deleted.

Since v1.6.12 "at least 5 people" is kept everywhere (`supabase/migrations/20261230090000_people_minimum.sql`): the live figures, the hourly totals, the usual times and the bus departures count different people, not visits, and an hour with fewer than 5 is not kept at all. A sharing session sends one anonymous ID only, so the app gets a new session when its ID changes (every 24 hours). `tools/tests/people-minimum.sql` checks each of these and is part of `npm run test:privacy`.

Since v1.6.13 every page and static file is sent with safety headers (`apps/web/build/headers.ts`, written into `dist/_headers` by the build): the browser runs only the app's own scripts and Turnstile, connects only to Supabase and the map tiles, and no other site can show the app in a frame. Since v1.6.15 Cloudflare Web Analytics may run too. **Adding an outside script, frame or fetch means adding its address there**, or the browser blocks it. The Worker accepts a Turnstile check only if it was made on this site and for the same use (`workers/edge/src/turnstile.ts`). New database functions start private (`supabase/migrations/20261231090000_functions_private.sql`): one that the public key may call needs its own `grant execute ... to anon`, and one that the Worker calls needs `grant execute ... to service_role`.

Since v1.6.14 the car and motorbike time can use the **length of the car queue** on three trips: the Causeway into Singapore and the Second Link both ways. `road_queue()` turns the dashboard's road readings into minutes of standing cars (km × `min_per_km`), and LTA's bridge camera (2701) gives a second length on the Causeway. (v1.6.14 and v1.6.15 also used three Second Link close-up maps; v1.6.16 removed them, below.) These queue minutes go on top of the quiet time, because against its own usual a queue that is there every day adds nothing. `build_snapshot` adds it as `queue` only while `app_config` key `road_queue` is `{"on": true, "min_per_km": 12}`; no row means off, and neither the switch nor the rate needs a release. `answer_trial.with_queue` logs the time with the queue (without `road_flow`) every hour beside the old one, whatever the switches say. With the switch on, `answer_hourly` uses the camera but never the maps. Design and limits: `docs/superpowers/specs/2026-12-27-queue-length-design.md`; database test: `tools/tests/road-queue.sql`.

Since v1.6.15 **Cloudflare Web Analytics** counts visits and page speed: Cloudflare adds its script to each page (Cloudflare dashboard > Web Analytics), `apps/web/build/headers.ts` allows it, and the Privacy Notice describes it. It sets no cookies. To stop it, disable it there and take out the header address, what the Privacy Notice says about visit counts (English and Malay) and the tests for both.

Since v1.6.16 the queue length comes from the main traffic maps only (and camera 2701 on the Causeway): the Second Link close-up maps are gone, with their table. On a new database, apply the two repos' migrations in one list, by the date in the file name: the app's `20270101090000_road_queue.sql` still needs the dashboard's `20261227060000_admin_road_close.sql`, and the dashboard's `20270103100000_drop_road_close.sql` comes after the app's `20270103090000_queue_main_maps_only.sql`. “Both crossings now” in the trip card shows the road only (before the first checkpoint, bridge, before the second), without the booths, which the maps show red nearly all the time; the trip card's own bar kept them until v1.6.17. The two hourly logs run in minutes 41 (`answer_hourly`) and 49 (`answer_trial`), because beside the other jobs of minute 37 the run was sometimes cut off before it had saved them (`LOG_AT` in `workers/edge/src/answers.ts`).

Since v1.6.17 “Both crossings now” names each column of bars (before the first checkpoint, bridge, before the second) and writes the level under each bar. A bus, which has the bridge only, gets no column names. Up to 380 px wide the crossing's name stands above its bars, so the words stay whole in all four languages. The trip card's own bar has lost its booth marks too (the striped lines, “Booths jammed” and “Busier than usual”): the road, the bridge and the road into the second checkpoint keep their line and word, and both checkpoints keep their minutes.

Since v1.7.0 the Plan tab answers first, for car, motorbike, bus and walk (`docs/superpowers/specs/2026-12-27-plan-tab-design.md`). **Trip** has one table for both crossings (now and the next 3 hours, each with a range), a sentence that never claims more than the ranges allow, and one chart: earlier today, forecast, usual. **Trends** has the week ahead, where the queue usually stands (before the first checkpoint, bridge, before the second) and the last 7 days. Usual figures are kept per kind of day: Workday, Before days off, Day off, Last day off (`apps/web/src/lib/daykind.ts` and the SQL function `day_kinds()` are the same rule; a kind shows after 3 such days). `app_config` key `skip_days` leaves out days that were not normal, first 26 Dec 2026. The Worker keeps what the app showed and what it forecast in `forecast_hourly` (minute 31, `LOG_AT` in `workers/edge/src/answers.ts`), so `select * from forecast_scores(14)` can check the forecast later; TomTom is never in it. Migration `20270104090000_plan_tab.sql` goes in before the Worker is deployed. While location sharing is on, the Map shows a pin at the person's own position and a button that centres it: held in memory on that phone (`apps/web/src/lib/here.ts`), never stored or sent. Reopening the app after a while no longer keeps the time near the one from the last visit (`easable` in `apps/web/src/lib/smooth.ts`).

Since v1.7.1 what people share is weighed before it counts, because anyone who passes the bot check can send made-up visits (`20270105090000_shared_data_safety.sql`):

- **Time has to pass.** A visit only counts when its "entered" arrived within 5 minutes of happening, so nobody can send an hour's wait at once. Nor does it count when the same person was at both crossings within 15 minutes or in two places at the same time, or past 60 visits kept. Those visits are marked `visits.rushed`, counted nowhere, and deleted after 48 h like the rest. A phone with no signal when it enters is left out too, its short waits as well as its long ones.
- **Limits.** Each shared wait is held within `plausible_wait()`: a third of the typical wait for that hour (a minute at a bus stop) up to three times it (or 45 minutes more). The upper limit is wider while LTA's road times show a jam out of Singapore, and always a little wider towards Singapore, where we have no official road time; a very long jam that way (over about an hour outside the busy hours) is still shown shorter than people report. The limits never use shared data.
- **Few people, small effect.** In the bus and walk times 5 people move a checkpoint, a stop's wait or a busy stop a third of the way, 15 all the way, as the car time already did. "The usual" for a checkpoint hour needs three different weeks, and a trip's own hourly history (`journey_samples`) has none of the live shared waits in it, only that usual.
- **Switch and clean-up** (Supabase SQL editor, owner only). Hide shared times. Live ones go within a few minutes, the shared usual in the hourly history files within about an hour, and past hourly people counts stay: `insert into app_config values ('crowd', '"off"') on conflict (key) do update set value = excluded.value;` and back on: `delete from app_config where key = 'crowd';`. Hours that pass while it is off are not kept. Throw away a bad stretch for good, with the times the app showed in those hours: `select discard_shared('2027-01-05 08:00+08', '2027-01-05 11:00+08');`
- **The Worker.** `/session` answers only our own pages, 10 a minute per IP; `/hello` 10 a minute; an IPv6 address counts by its network. Script tools are refused by name on every route that counts or stores; `/data` also refuses a "new Chrome" that does not behave like one.
- **What stays possible.** A determined person can copy the published numbers. With 5 or more solved bot checks someone can still shift a time a little, down as well as up, within those limits, or make up a "last bus left".

Since v1.8.0 the app can say how long the queue is, in km. `queue_km()` adds up the slow and jammed road on the three stretches of each trip (before the first checkpoint, the bridge, before the second), and the road further back when the first stretch is full. While `app_config` key `queue_km` is `"on"`, the trip details show "Queue to JB now" for both crossings (a bus: the bridge alone), and Trends the usual length by hour. It starts off, and turning it on or off needs no release. `road_queue(true)` uses the same readings for the car and motorbike time on every trip, Causeway to JB included; the Worker logs that time each hour as `answer_trial.with_all`, and visitors get it only once `road_queue` in `app_config` has `"all": true`. The dashboard's migration `20270103120000_admin_road_timeline.sql` must be applied first. Design: `docs/superpowers/specs/2026-12-30-queue-every-trip-design.md`.

Since v2.2.0 a long queue can be counted in full (`docs/superpowers/specs/2027-01-02-long-queues-design.md`). `road_queue_long()` gives the queue of every trip with no 30-minute limit. One km takes `min_per_km` (12) until half the way is full and rises to `full_min_per_km` (25) when all of it is. When the road before the first checkpoint is full to the end of what is read, LTA's speed bands further back on the BKE and the AYE add what they see (`apps/web/src/lib/behind.ts`), and while the end of the queue is not seen the time is "114+", in words "114 min or more". The range follows how far the sources are apart.

- **Recorded every hour, whatever the switch says:** `answer_trial.with_long`, `long_lo`, `long_hi` and `long_open`.
- **Switch.** It starts off, and then every number is as in v2.1.0. On: `update app_config set value = value || '{"long": true}' where key = 'road_queue';` and off: `update app_config set value = value - 'long' where key = 'road_queue';`. It goes before `"all"`.
- **Rates without a release:** `full_min_per_km`, and for one trip `"by_trip": {"causeway_sg_to_jb": [12, 25]}` in the same setting.

Since v1.9.0 the app goes on after the checkpoint ("After you cross"): the next bus or train from JB Sentral to the place you pick, and the next bus and MRT home from Woodlands, in Plan (**Trip** door to door, **After** as a board) and on Now for people who travel by bus or on foot. Design: `docs/superpowers/specs/2027-01-01-after-you-cross-design.md`.

- **Switch.** It starts off. On: `insert into app_config values ('onward', '"on"') on conflict (key) do update set value = excluded.value;` and off: `delete from app_config where key = 'onward';`. The Worker looks about every 10 minutes. Off, the app is as it was in v1.8.0.
- **Timetables.** `.github/workflows/timetables.yml` runs twice a day: `tools/timetables.mjs` reads the official files (BAS.MY Johor Bahru and KTMB from data.gov.my, no key; the MRT timetable and the buses at Woodlands from LTA, once a week, only with the GitHub secret `LTA_DATAMALL_KEY`) and puts one small `onward.json` on the GitHub release `timetables`. The Worker copies it into the private bucket every hour, so a new timetable needs no release of the app. Only this public data goes through GitHub.
- **When a file looks wrong** (a route loses over 40% of its trips, a place its last one, or the dates do not cover today), the last good one stays, the job fails so that GitHub sends its owner an email, and the dashboard shows the reason. After looking at it, take it anyway: Actions > timetables > Run workflow > `accept`, for example `jb`.
- **Old timetables.** Past its end date, or not checked for 3 days (LTA: 45), a timetable shows no times. GitHub stops scheduled jobs in a public repo after 60 days without a commit and sends an email first: press "Enable workflow" there. The dashboard shows "Not checked".
- **Places** are in `data/onward/places.json`: a new one needs its stop (`at`, per BAS.MY route) or its KTM station number, and names in four languages. `drop` in that file (route names or way ids) leaves out a trip the official file still lists but nobody runs.
- **Live** is our own sum. The feed gives positions only, so every 2 minutes the Worker notes which routes were seen, since when a bus stands at JB Sentral or Larkin, when it left and how long the ride took (`onward-live.json`; visitors get no positions). A route says Live once at least 8 of its last 10 or more departures left within 3 minutes of the time it guessed, and a measured ride time is used from the 8th ride.
- **Trouble on the way** (`apps/web/src/lib/trouble.ts`): LTA's train alerts for every line, MET Malaysia's land warnings for Johor, a JB route not seen for an hour while 3 were due, an old timetable, and the owner's notice, written on the admin dashboard as `trip-notice.json` with an end time at most 24 hours ahead.
- **Requests.** The Worker may make 50 outside requests in one run. Taxis now come from data.gov.sg in one request (DataMall needed 8 or more pages) and the hourly trial's minute leaves out one batch of road speeds, so every minute of the hour stays under 50, which `workers/edge/src/requests.test.ts` checks.

## Looks

Since v2.0.0 the app has seven looks (Settings > Appearance): Strait, which everyone sees first, Gantry, Answer, Passport, Shophouse, Dial, and Classic, the
design up to v1.9 (`docs/superpowers/specs/2027-01-01-looks-design.md`). Every look shows the same pages, words and numbers.

- **What a look is.** Variables and shapes in `apps/web/src/looks/<name>.css`, on top of `base.css` (what the six new ones share), and up to five pieces
  in `<name>.tsx`: the top of the Now page, the bars of a day, the cells of a week, the steps of a crossing and the first camera. A missing piece is Classic's. Names and defaults are in
  `apps/web/src/lib/looks.ts`.
- **Loading.** Strait and Classic come with the app; the others, with their fonts, when chosen. If a file fails on a change, the old look stays and one
  line says so. If it has not come 2 seconds into opening, Classic is shown for that visit and the choice is kept.
- **Tab style** (bar, floating, words, round) is a choice of its own in `tabs.css`; "Same as the look" follows the look.
- **Only in one look** (v2.0.1). Shophouse has small tiles on Now: Go later?, rain, the week ahead at its busiest hour, live buses and the other way. "Move my tiles" puts
  them in the person's own order, kept on the phone (`bp.tiles`). They repeat what Plan, Trends and the Map say (`lib/tiles.ts`) and never work out a time of their own.
  Dial draws the first Causeway camera round, with the last hour's pictures on a ring to turn back.
- **A new screen or button** has to be looked at in all seven, light and dark. `npx vitest run src/looks` checks each look's contrast and that the five traffic colours can be told apart with colour blindness.
- **Counting.** The once-a-day visitor count says which look is on (`set_look`), as daily totals only.
- **Fonts** come from `@fontsource` packages and are served from our own site.

## Guide pages

Since v2.1.0 seven pages answer what people ask a search engine or an AI assistant: `/causeway/`, `/second-link/`, `/drive/`, `/motorbike/`, `/walk/`, `/bus/` and
`/best-time/` (`docs/superpowers/specs/2027-01-01-guide-pages-design.md`). They are not part of the app: plain HTML with no script of ours.

- **Who draws them.** The Worker, when they are asked for (`workers/edge/src/guides.ts` calls `apps/web/src/guides/page.ts`). `build_guides()` makes the latest estimate and the usual
  minutes for every hour from `answer_hourly`; the cron saves it as `guides.json` at minute 43. No file, a broken one, or one that takes over 3 seconds: the page comes without figures.
  The latest estimate is left out when it is over 3 hours old.
- **Words** are in `guides/words.ts`. Sentences with hours and minutes are made from the figures (`guides/say.ts`), so they cannot disagree with the bars.
- **Switching on a language.** English is on. Malay, Chinese and Tamil open at `/ms/…`, `/zh/…` and `/ta/…` for checking, and search engines are told not to list them. After a person
  who reads the language well has checked its seven pages, add it to `GUIDE_LANGS` in `guides/pages.ts`.
- **A new page** needs its name in `GUIDES` and its address, with and without the last slash, in `run_worker_first` of `wrangler.jsonc` (a test checks this).
- **The front page** has real text under the opening picture (`build/front.ts`), for search engines and people without JavaScript. A wrong address gets `404.html`, with code 404.
- **Counting.** A tap from a guide page into the app counts as `guide`, a visit from an AI assistant as `ai`, in the same daily totals as before.

## Brand assets

The logo (a traffic gauge on the causeway) is defined once in `tools/brand/logo.mjs`. After changing it:

1. `node tools/brand/logo.mjs` rewrites `apps/web/public/icon.svg`, the splash logo in `apps/web/index.html` and the
   logo in `tools/brand/og.html`.
2. Serve the repo root (`python3 -m http.server`) and screenshot, at 1× and exactly these sizes:
   `tools/brand/icon-180.html` (180×180) → `icon-180.png`, `tools/brand/icon-512.html` (512×512) → `icon-512.png`,
   `tools/brand/og.html` (1200×630) → `og.png`, all in `apps/web/public/`.

## Versions and updates

- The version is in `apps/web/package.json` (now **2.2.0**). Each build adds the short git commit, e.g. `1.0.6+f5bdcb7`,
  shown at the bottom of the gear menu and in Settings, and published at `/version.json`.
- To release: raise the version in `apps/web/package.json` (and the root and `workers/edge` package.json, to keep them
  in step), merge to `main`; the deploy does the rest.
- Every open copy of the app checks `/version.json` on open, when it comes back to the screen and every 5 minutes.
  A different build means it clears its offline copy and reloads onto the new one (forced). If the edge still serves
  the old page right after a deploy, it waits 2 minutes before trying again instead of reloading in a loop.
- `apps/web/public/_headers` keeps the page, `version.json` and `sw.js` uncached and the hashed build files cached for a year.

## Free-tier budget

**Fixed load (doesn't depend on users).** The Worker cron runs 1,440 times/day. It reads the JSON from Postgres (≈ 16 KB snapshot/min + stops,
history, cameras) and uploads it to Storage. On edge-cache misses, Supabase Storage serves each file at most once per TTL per Cloudflare data centre
(snapshot/stops 60 s, cameras 60 s, history 10 min, network/routes 1 h).

| Supabase egress (worst case, uncompressed) | per month |
|---|---|
| Cron RPC reads (snapshot 16 KB × 1,440/day + rest) | ≈ 0.75 GB |
| Storage reads on cache misses, per data centre serving users | ≈ 1.2 GB |
| **Total with 2 data centres (e.g. SIN + KUL)** | **≈ 3.2 GB of 5 GB** |

**Per user**, assuming 20 min with the page visible per day: snapshot + stops every 60 s, cameras every 120 s, network/routes/history once,
≈ 53 Worker requests. 30% opt in to sharing; a sharer makes ≈ 40 `ingest_visits` calls and ≈ 10 visits/day.

| Limit (free) | 100 users/day | 500 users/day | 2,000 users/day |
|---|---|---|---|
| Workers requests 100k/day (cron + `/session` + `/data/*`; static assets are free) | 6.8k (7%) | 28k (28%) | **108k (108%) ✗** |
| Worker CPU 10 ms/invocation | copy/proxy only, ≈ 1–3 ms | same | same |
| Supabase egress 5 GB/month | ≈ 3.2 GB (64%) | ≈ 3.2 GB | ≈ 3.2 GB |
| Supabase DB 500 MB (visits 48h + rollups 2y) | ≈ 70 MB at 2 y | ≈ 75 MB | ≈ 90 MB |
| Supabase Storage 1 GB | < 1 MB | < 1 MB | < 1 MB |
| Supabase API requests (unlimited) | 1.2k/day | 6k/day | 24k/day |
| Workers AI 10k Neurons/day | not used (Phase 2) | | |

**Runs out first: Workers requests**, at ≈ 1,850 daily users of 20 visible minutes each, because every `/data/*` poll is a Worker
invocation. This is the cost of not using R2 (whose public bucket would serve these reads without the Worker). Ways to stretch it:
poll more slowly, or fall back to reading the Storage public URL directly (cached egress, 5 GB). Supabase egress is a fixed cost, but
each extra Cloudflare data centre serving users (for example JHB) adds ≈ 1.2 GB/month. The minute cron keeps the project active, so the
7-day pause doesn't trigger.

## Privacy

- On the device: GPS fixes are matched to zones with turf.js and then discarded. Fixes worse than 75 m are dropped, and exits use hysteresis.
  Nothing is sent outside a zone. The anonymous ID is random and rotates every 24 h. Sharing runs only while the page is visible, and only after opt-in (EN/BM/中文, PDPA SG + MY, driver note).
- Server: `visits(id, anon_id, zone_id, entered_at, last_seen_at, exited_at, exit_speed_bucket, accuracy_bucket, rushed)`. No IP, UA,
  fingerprint or coordinates are stored (the Worker doesn't forward the IP to Turnstile). Visits are deleted after 48 h. Published values require k ≥ 5 (per tier, `app_config.k_anonymity`).
- `ingest_visits` checks the hashed session token (24 h expiry) and allows ≤ 30 calls per 10 min and ≤ 50 items per batch. It rejects any unknown field
  and validates zone IDs and timestamps (−6 h … +2 min). RLS is on for every table, and the anon role has no table access.
- Tests: `npm run test:privacy` (no coordinates/IPs stored; anon cannot read any table).

## Sources & licences

| Source | Use | Terms |
|---|---|---|
| LTA traffic images via data.gov.sg (`api.data.gov.sg/v1/transport/traffic-images`, keyless), or LTA DataMall `Traffic-Imagesv2` if `LTA_DATAMALL_KEY` is set | Checkpoint camera stills every 5 min, shown with "Source: LTA" | Singapore Open Data Licence v1.0, attribution |
| LTA DataMall `BusStops` / `BusRoutes` | Planned weekly Tier 2 SG stop import for 160/170/170X/950 (no key, so a sample is used) | DataMall API terms + SODL |
| OpenStreetMap (one-off Nominatim geocoding of places) | Place coordinates | ODbL, © OpenStreetMap contributors |
| OpenFreeMap liberty / fiord | Base map | Free; © OpenMapTiles, © OpenStreetMap |
| data.gov.my GTFS `mybas-johor` | Checked: BAS.MY JB city buses only, not the cross-border CW routes; not imported | CC BY 4.0 |
| jalanow.com | Outbound link only (MY-side traffic); no official MY camera API found | — |
| Crowd reports | All live waiting times | Own data |

## Assumptions

- Crowd level 1–5 compares live active devices and dwell time with the median for the same weekday and hour over the last 8 weeks
  (thresholds 0.6 / 0.9 / 1.25 / 1.75). Without a baseline, dwell is compared with the zone's typical dwell.
- Typical wait = median dwell of `vehicle` exits at a stop over 60 min. When there's no live data: half the headway, scaled by crowd level.
- A bus departure is inferred when ≥ 3 waiting devices leave at vehicle speed within 60 s. The route guess is taken from the next zone those devices reach.
- A journey option (route + direction + crossing) is the sum of its legs, precomputed per area pair by `tools/build-network-seed.mjs`.
  Leg sources: live → this hour's history → timetable/default. Totals outside 5–600 min are dropped.
- Shared queues: Woodlands → JB (160/170/170X/950) and JB CIQ → SG (160/170/170X), each modelled as one bay stop.
- RTS Link: `rts_enabled=false` shows a "Coming soon" card.

## Unverified network data

All rows are seeded with `verified=false`. The following need checking against operator timetables:
- LTA stop codes (01109, 45139, 46008, 28009, 22009, 46101, 46109, 40011, 59009) and every SG/MY stop position.
- Endpoints of AC7, TS1, TS3, TS6, TS8, CW3, CW4, CW4S, CW6, CW7; whether WTS9 uses the Causeway.
- 950 skipping JB Sentral (weekends, weekday 17:00–20:00); the share of 160 trips that turn back at JB CIQ (30%, peaks).
- Connector destinations: CW3L Lima Kedai, CW3S Sutera via TUTA, CW4G GP Sentral, CW7L Legoland via EduCity, CW7S Puteri Harbour via
  Sunway Citrine (peak only), FC1 Forest City. No connector was found for Medini or Horizon Hills, so those stops have no options.
- Positions of Forest City hub, Sunway Citrine and Buona Vista are approximate. Headways and operating hours are estimates.

## Known issues (Phase 1)

- Crowd levels skew high in simulator runs, because the live simulator's volume is heavier than the 14-day history profile it is compared with.
- Best time doesn't account for operating hours yet: it can suggest 01:00.
- Map route lines are straight segments between zone centroids, not road geometry.
- Camera images are full-size LTA frames (~1920 px) loaded directly from the LTA/data.gov.sg URL. Image links expire in ~5–15 min, so they are refreshed every 5 min.
- Edge caching (Cache API) only works when the Worker is on a custom domain, not on `*.workers.dev`.
- Inferred departures at shared bays usually match many routes, so no route is shown.
- The weekly LTA BusStops/BusRoutes import is not built (no key). Tier 2 SG stops are a hand-made sample.
- Mocked: bus load (Phase 2), camera vision factor (1.0), Malaysian cameras (link only).
