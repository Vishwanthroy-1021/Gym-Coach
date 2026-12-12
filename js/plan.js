// 4-day body-part split for a beginner; abs at the end of every day.
export const PLAN = [
  { name: 'Chest + triceps', items: [
    { ex: 'pushup', sets: 3, reps: 10 }, { ex: 'chestpress', sets: 3, reps: 10 },
    { ex: 'fly', sets: 3, reps: 10 }, { ex: 'triceps', sets: 3, reps: 10 }] },
  { name: 'Back + biceps', items: [
    { ex: 'row', sets: 3, reps: 10 }, { ex: 'pulldown', sets: 3, reps: 10 },
    { ex: 'curl', sets: 3, reps: 10 }, { ex: 'hammer', sets: 3, reps: 10 }] },
  { name: 'Legs', items: [
    { ex: 'squat', sets: 3, reps: 10 }, { ex: 'lunge', sets: 3, reps: 10 },
    { ex: 'bridge', sets: 3, reps: 12 }] },
  { name: 'Shoulders', items: [
    { ex: 'press', sets: 3, reps: 10 }, { ex: 'lateral', sets: 3, reps: 10 }] },
];
export const ABS = [
  { ex: 'plank', sets: 3, secs: 20 }, { ex: 'crunch', sets: 3, reps: 12 }, { ex: 'legraise', sets: 3, reps: 10 },
];

const KEY = 'gymcoach.v1';
const fresh = () => ({ day: 0, daysDone: 0, sets: {} });

export function loadState(store) {
  try {
    const s = JSON.parse(store?.getItem(KEY) || 'null');
    if (s && Number.isInteger(s.day)) return { ...fresh(), ...s };
  } catch {}
  return fresh();
}

export function saveState(store, s) {
  try { store?.setItem(KEY, JSON.stringify(s)); } catch {}
}

export const level = s => Math.floor(s.daysDone / 8);

export function target(item, lvl) {
  if (item.secs) return { secs: item.secs + 10 * lvl, text: `${item.sets} × ${item.secs + 10 * lvl} s` };
  const r = item.reps + 2 * lvl;
  return { reps: r, text: `${item.sets} × ${r}–${r + 2}` };
}

export function today(s) {
  const d = PLAN[s.day % PLAN.length];
  return { number: (s.day % PLAN.length) + 1, name: d.name, level: level(s), items: [...d.items, ...ABS] };
}

export const logSet = (s, ex) => ({ ...s, sets: { ...s.sets, [ex]: (s.sets[ex] || 0) + 1 } });
export const finishDay = s => ({ ...s, day: (s.day + 1) % PLAN.length, daysDone: s.daysDone + 1, sets: {} });
