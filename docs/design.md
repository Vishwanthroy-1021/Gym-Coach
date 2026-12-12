# Gym Coach — design (approved in chat, 2026-12-11)

## Why
A beginner starting at the gym wants to build muscle and visible abs, and wants a
coach that tells them what to train today and watches their form live.

## What it does
- **Today screen**: tells you the day of a 4-day body-part split (rotates when you
  finish a day, so any number of gym days per week works). Abs finish every day.
  Sets × reps per exercise; targets rise a little every ~2 weeks of completed days.
- **Live coach**: phone propped 2–3 m away; camera tracks 33 body points in the
  browser (MediaPipe Pose Landmarker). Voice counts reps out loud and calls out
  fixes as they happen. Beep mode switch for no-earbud days.
- **16 exercises coached in detail** (every exercise in the plan), plus
  **"Any exercise"** general coaching: rep counting, too fast, left/right uneven,
  body swinging, reps getting shorter.
- **Summary** after each set: reps (or seconds), score out of 100, top fix. Save set.

## Plan
1. Chest + triceps: push-up, chest press, dumbbell fly, overhead triceps extension
2. Back + biceps: dumbbell row, lat pulldown, bicep curl, hammer curl
3. Legs: squat, lunge, glute bridge
4. Shoulders: shoulder press, lateral raise
Abs every day: plank, crunch, leg raise. Start 3 × 10–12, light weights.

## Constraints
- Camera feed never leaves the phone. No accounts, no server, no cost.
- Claude-hosted pages cannot use the camera → app is static files for GitHub Pages.
  The Claude preview shows the plan screens; the coach says to open the real link.
- Progress kept in the phone's browser storage (lost if browser data is cleared).

## Approaches considered
1. Static web page + on-device pose tracking (chosen: free, private, no install).
2. Native app (app stores, far more work, no gain).
3. Cloud AI video analysis (costs per use, uploads video, slower).

## Non-goals (for now)
Score history charts, diet, accounts, exercises beyond the list (general coaching covers them).

## Builder's calls
Thresholds per exercise are first guesses, tuned with synthetic tests; expect
tuning after real use. "Keep your back straight" in general mode is implemented
as "keep your body still" (spine curvature isn't measurable from 33 points).
