import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCoach } from '../js/coach.js';

// --- synthetic side-view poses (pixels, y down, facing +x) ---
const D = Math.PI / 180;
const add = (p, d, len, ) => ({ x: p.x + d.x * len, y: p.y + d.y * len });
const rot = (v, a) => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });

function body({ ankle = { x: 300, y: 650 }, knee, hip, sh, el, wr, ear }) {
  const P = Array.from({ length: 33 }, () => ({ x: 300, y: 300, v: 0.9 }));
  const set = (i, p) => { P[i] = { x: p.x, y: p.y, v: 0.9 }; };
  for (const [l, r, p] of [[7, 8, ear], [11, 12, sh], [13, 14, el], [15, 16, wr], [23, 24, hip], [25, 26, knee], [27, 28, ankle]]) { set(l, p); set(r, p); }
  set(0, { x: ear.x + 15, y: ear.y + 5 });
  return P;
}
function standing({ kneeAngle = 175, lean = 5, elbow = 170, drift = 0 } = {}) {
  const ankle = { x: 300, y: 650 }, knee = { x: 300, y: 520 };
  const hip = add(knee, { x: -Math.sin(kneeAngle * D), y: Math.cos(kneeAngle * D) }, 130);
  const sh = add(hip, { x: Math.sin(lean * D), y: -Math.cos(lean * D) }, 190);
  const ear = add(sh, { x: Math.sin(lean * D), y: -Math.cos(lean * D) }, 40);
  const el = add(sh, { x: Math.sin(drift * D), y: Math.cos(drift * D) }, 100);
  const u = { x: -Math.sin(drift * D), y: -Math.cos(drift * D) };
  const wr = add(el, rot(u, elbow * D), 90);
  return body({ ankle, knee, hip, sh, el, wr, ear });
}
function plank(sag = 0) {
  return body({ ankle: { x: 600, y: 500 }, knee: { x: 500, y: 500 + sag / 2 }, hip: { x: 400, y: 500 + sag },
    sh: { x: 200, y: 500 }, el: { x: 200, y: 600 }, wr: { x: 260, y: 600 }, ear: { x: 160, y: 490 } });
}

function run(coach, frames, t0 = 0) {
  const ev = []; let t = t0;
  for (const f of frames) { ev.push(...coach.update(f, t)); t += 33; }
  return { ev, t };
}
const ramp = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * (i / (n - 1)));
const reps = (fn, lo, hi, n, frames = 20) => {
  const out = [];
  for (let i = 0; i < n; i++) out.push(...ramp(hi, lo, frames).map(fn), ...ramp(lo, hi, frames).map(fn));
  return out;
};
const cues = ev => ev.filter(e => e.type === 'cue').map(e => e.text);
const rest = (fn, n = 15) => Array.from({ length: n }, fn);

function pushup(elbow) {
  const sh = { x: 200, y: 450 }, el = add(sh, { x: 0.3, y: 0.95 }, 90);
  const u = { x: (sh.x - el.x) / 90, y: (sh.y - el.y) / 90 };
  return body({ ankle: { x: 600, y: 480 }, knee: { x: 500, y: 472 }, hip: { x: 400, y: 465 }, sh, el,
    wr: add(el, rot(u, -elbow * D), 90), ear: { x: 160, y: 440 } });
}

test('push-up: counted when the body is horizontal', () => {
  const c = createCoach('pushup');
  const { ev } = run(c, [...rest(() => pushup(170)), ...reps(pushup, 85, 170, 3)]);
  assert.equal(ev.filter(e => e.type === 'rep').length, 3);
});

test('push-up: standing and bending the arms is not a push-up', () => {
  const c = createCoach('pushup');
  const { ev } = run(c, [...rest(() => standing()), ...reps(a => standing({ elbow: a }), 75, 170, 3)]);
  assert.equal(ev.filter(e => e.type === 'rep').length, 0);
  assert.ok(cues(ev).some(t => /push-up position/i.test(t)), JSON.stringify(cues(ev)));
});

test('squat: full-depth reps counted with no cue', () => {
  const c = createCoach('squat');
  const fr = [...rest(() => standing()), ...reps(a => standing({ kneeAngle: a }), 90, 175, 3)];
  const { ev } = run(c, fr);
  assert.ok(ev.some(e => e.type === 'ready'));
  assert.equal(ev.filter(e => e.type === 'rep').length, 3);
  assert.deepEqual(cues(ev), []);
  assert.equal(c.summary().reps, 3);
  assert.equal(c.summary().score, 100);
});

test('squat: shallow reps get "Go lower"', () => {
  const c = createCoach('squat');
  const { ev } = run(c, [...rest(() => standing()), ...reps(a => standing({ kneeAngle: a }), 115, 175, 2)]);
  assert.equal(ev.filter(e => e.type === 'rep').length, 2);
  assert.ok(cues(ev).some(t => /lower/i.test(t)));
  assert.ok(c.summary().score < 100);
  assert.match(c.summary().topFix, /lower/i);
});

test('squat: leaning far forward gets "Chest up"', () => {
  const c = createCoach('squat');
  const { ev } = run(c, [...rest(() => standing()), ...reps(a => standing({ kneeAngle: a, lean: a < 130 ? 60 : 5 }), 90, 175, 1)]);
  assert.ok(cues(ev).some(t => /chest up/i.test(t)));
});

test('curl: elbow drifting forward gets a cue', () => {
  const c = createCoach('curl');
  const { ev } = run(c, [...rest(() => standing()), ...reps(a => standing({ elbow: a, drift: a < 120 ? 45 : 0 }), 40, 170, 2)]);
  assert.equal(ev.filter(e => e.type === 'rep').length, 2);
  assert.ok(cues(ev).some(t => /elbow/i.test(t)));
});

test('plank: counts seconds and calls out sagging hips', () => {
  const c = createCoach('plank');
  const good = run(c, rest(() => plank(0), 200));
  assert.ok(good.ev.some(e => e.type === 'count'));
  assert.ok(c.summary().seconds >= 5);
  assert.deepEqual(cues(good.ev), []);
  const bad = run(c, rest(() => plank(60), 30), good.t);
  assert.ok(cues(bad.ev).some(t => /hips/i.test(t)));
});

test('out of frame: says so and counts nothing', () => {
  const c = createCoach('squat');
  const hide = P => { P[27].v = P[28].v = 0.1; P[25].v = P[26].v = 0.1; return P; };
  const { ev } = run(c, [...rest(() => hide(standing()), 40), ...reps(a => hide(standing({ kneeAngle: a })), 90, 175, 2)]);
  assert.equal(ev.filter(e => e.type === 'rep').length, 0);
  assert.ok(cues(ev).some(t => /can't see/i.test(t)));
});

test('same cue is not repeated within 4 seconds', () => {
  const c = createCoach('squat');
  const { ev } = run(c, [...rest(() => standing()), ...reps(a => standing({ kneeAngle: a }), 115, 175, 3, 15)]);
  assert.equal(cues(ev).filter(t => /lower/i.test(t)).length, 1);
});

test('any exercise: finds the moving joint and counts reps', () => {
  const c = createCoach('any');
  const { ev } = run(c, [...rest(() => standing()), ...reps(a => standing({ elbow: a }), 50, 170, 4, 25)]);
  const n = ev.filter(e => e.type === 'rep').length;
  assert.ok(n >= 3 && n <= 4, `got ${n}`);
  assert.ok(!cues(ev).some(t => /slow/i.test(t)));
});

test('any exercise: very fast reps get "Slow down"', () => {
  const c = createCoach('any');
  const { ev } = run(c, [...rest(() => standing()), ...reps(a => standing({ elbow: a }), 50, 170, 6, 8)]);
  assert.ok(cues(ev).some(t => /slow/i.test(t)));
});

test('any exercise: shrinking reps get called out', () => {
  const c = createCoach('any');
  const fr = [...rest(() => standing()), ...reps(a => standing({ elbow: a }), 50, 170, 3, 25),
    ...reps(a => standing({ elbow: a }), 120, 170, 3, 25)];
  const { ev } = run(c, fr);
  assert.ok(cues(ev).some(t => /shorter/i.test(t)), JSON.stringify(cues(ev)));
});
