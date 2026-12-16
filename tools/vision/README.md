# Vision (Phase 2 — not started)

Planned: count vehicles in the LTA checkpoint camera frames listed in `cameras.json`, either with
Workers AI `@cf/facebook/detr-resnet-50` (inside the free 10k Neurons/day) or with a scheduled
GitHub Actions job, and write a congestion index per camera view to Supabase. The journey estimator
already has the hook: `ride` legs carry `cam` (the crossing/direction view) and use factor 1.0 today.
