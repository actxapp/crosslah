# Camera queue reach: design (19 Dec 2026)

## Why
The owner sees jams clearly in the LTA camera images and wants the estimate to use each camera's **location**. If a camera far back on the approach shows a queue, the queue stretches at least that far, so the wait is at least that long. Today each camera only nudges its part of the trip by the same weight, wherever it is, which underestimates long jams.

## Approaches (the owner picked A)
- **A. Queue reach (picked).** The furthest camera showing a queue sets an "at least" time for that part of the trip: its distance ÷ crawl speed. The cameras also keep their current nudge.
- B. Weight cameras by distance. It is simpler, but a far camera's queue still only nudges the number, so big jams stay underestimated.

## Facts
- The official feed lists 8 cameras. The 6 near the checkpoints are the ones already used, so no new cameras are added.
- The distances are straight-line from the camera's position in the feed to the checkpoint, rounded:

| Camera | Where | Direction counted | Trip part | Distance before the checkpoint |
|---|---|---|---|---|
| 2702 | Woodlands Checkpoint | towards JB | Causeway SG→JB, SG checkpoint | 0.1 km |
| 2704 | BKE / Woodlands approach | towards JB | Causeway SG→JB, SG checkpoint | 1.8 km |
| 2701 | Causeway bridge | towards JB | Causeway SG→JB, bridge (JB queue backing up) | 0.3 km |
| 2701 | Causeway bridge | towards SG | Causeway JB→SG, bridge (SG queue backing up) | 0.3 km |
| 4713 | Tuas Checkpoint | towards JB | Second Link SG→JB, SG checkpoint | 0.1 km |
| 4712 | Tuas approach | towards JB | Second Link SG→JB, SG checkpoint | 1.0 km |
| 4703 | Second Link bridge | towards JB | Second Link SG→JB, bridge | 0.3 km |
| 4703 | Second Link bridge | towards SG | Second Link JB→SG, SG checkpoint | 0.3 km |

## Behaviour
- **The Worker** (`lanes.ts`, `stageQueues`): for each trip part, a camera counts as **queued** when its count is at least **1.8×** its usual for that hour. The reach is the largest distance among the queued cameras. The part's "at least" time is `reach_km ÷ 4 km/h × 60`:
  - 1.8 km gives 27 min;
  - 1.0 km gives 15 min;
  - 0.3 km gives about 5 min.
- The Worker publishes it next to the existing ratio, as `queues[trip][part] = [ratio, at, floorMin]`, and only when there is a reach.
- **The app** (`drive.ts`): after the blend, each part is at least `floorMin × fresh(age) ×` the motorbike multiplier for that part. It is a floor, not an extra source, so it never lowers a number. Older readings fade out as other sources do (fully counted up to 10 min, gone at 20 min).
- **Switching on:** this uses the same gate as today's camera queues. A camera direction counts only when its count is under 20 minutes old, its usual is at least 3 vehicles, and it has at least 7 days of counts. So it switches itself on around 25 Dec, with nothing to deploy then.
- **Explaining it:** the minutes it adds show as the existing "Camera queues +N" chip. The "How we estimate" page gets one sentence in all four languages: a queue seen on a camera further back means the wait is at least the time to crawl that far.

## Constraints
- Official LTA camera images only. Counts cover cars, lorries and buses (no motorbikes). Nothing new is stored and nothing personal is involved.
- An old `cameras.json` without `floorMin` must still work.

## My calls (the owner can change them)
- The "queued" threshold: 1.8× the usual.
- Crawl speed: 4 km/h.
- Straight-line distances, which are a little shorter than the road distance, so this errs on the low side.
