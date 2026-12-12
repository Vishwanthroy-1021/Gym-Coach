# Gym Coach Implementation Plan

> Executed natively in this session (user asked to build now).

**Goal:** Static web app: daily split plan + live voice form coach.
**Architecture:** Pure logic modules (`plan.js`, `exercises.js`, `coach.js`) tested in Node;
`app.js` wires camera, MediaPipe, speech and DOM. No build step.
**Tech Stack:** Vanilla ES modules, MediaPipe tasks-vision 0.10.21 (jsdelivr), Web Speech, node:test.
**Spec:** docs/design.md

## Global Constraints
- No server, no uploads, no dependencies beyond MediaPipe CDN.
- Works on a phone in a 360px-wide viewport.

## Review Focus
1. Body partly out of frame → coach must say so, not count garbage reps.
2. Jittery landmarks → a fault must persist several frames before a cue.
3. Same cue spammed → per-cue cooldown (4 s).
4. No localStorage (private mode) → plan still renders, state in memory.
5. No camera (Claude preview / denied) → clear message, no crash.

### Task 1: plan.js
`PLAN`, `loadState(store)`, `saveState(store, s)`, `today(s)`, `logSet(s, exId)`, `finishDay(s)`, `target(item, level)`.
Tests: rotation wraps 4→1, sets reset on finish, level = floor(daysDone/8), reps +2 per level, plank +10 s, works without store.

### Task 2: exercises.js + coach.js
`EXERCISES` map of defs `{id,name,view,kind,need,metric,start,enter,exit,goal,checks,tip}`;
`createCoach(id) → {update(points,t) → events[], summary()}`; events `ready|rep|count|cue`.
Tests (synthetic poses): squat full reps counted w/o cue; shallow squat → "Go lower"; curl elbow drift → cue;
plank sag → cue + seconds; out of frame → visibility cue and no reps; generic: oscillation counted, fast reps → "Slow down";
cue cooldown.

### Task 3: app.js + index.html
Screens: today, coach, summary. Camera + MediaPipe loop, skeleton overlay, speech/beeps, wake lock.
Verify: headless Chromium loads page, no console errors, today screen renders, coach shows camera-unavailable message.
