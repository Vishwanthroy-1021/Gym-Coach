import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAN, ABS, loadState, saveState, today, logSet, finishDay, target } from '../js/plan.js';
import { EXERCISES } from '../js/exercises.js';

const mem = () => { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } }; };

test('every planned exercise is coached in detail', () => {
  for (const d of PLAN) for (const it of [...d.items, ...ABS]) assert.ok(EXERCISES[it.ex], it.ex);
});

test('starts on day 1 and rotates, wrapping after day 4', () => {
  let s = loadState(mem());
  assert.equal(today(s).number, 1);
  assert.equal(today(s).name, 'Chest + triceps');
  for (let i = 0; i < 4; i++) s = finishDay(s);
  assert.equal(today(s).number, 1);
  assert.equal(s.daysDone, 4);
});

test('abs are added to every day', () => {
  const s = loadState(mem());
  const ids = today(s).items.map(i => i.ex);
  assert.deepEqual(ids.slice(-3), ['plank', 'crunch', 'legraise']);
});

test('logSet counts sets and finishDay resets them', () => {
  let s = loadState(mem());
  s = logSet(s, 'pushup'); s = logSet(s, 'pushup');
  assert.equal(s.sets.pushup, 2);
  s = finishDay(s);
  assert.deepEqual(s.sets, {});
  assert.equal(today(s).name, 'Back + biceps');
});

test('targets rise every 8 finished days', () => {
  assert.equal(target({ ex: 'squat', sets: 3, reps: 10 }, 0).text, '3 × 10–12');
  assert.equal(target({ ex: 'squat', sets: 3, reps: 10 }, 1).text, '3 × 12–14');
  assert.equal(target({ ex: 'plank', sets: 3, secs: 20 }, 2).text, '3 × 40 s');
  let s = loadState(mem());
  for (let i = 0; i < 8; i++) s = finishDay(s);
  assert.equal(today(s).level, 1);
});

test('state survives save/load and works with no storage', () => {
  const st = mem();
  let s = finishDay(loadState(st));
  saveState(st, s);
  assert.equal(today(loadState(st)).number, 2);
  const broken = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
  assert.equal(today(loadState(broken)).number, 1);
  assert.doesNotThrow(() => saveState(broken, s));
  assert.equal(today(loadState(null)).number, 1);
});
