// Geometry on pixel landmarks {x, y, v}; y points down.
const R2D = 180 / Math.PI;
export function angle(a, b, c) {
  const v1 = Math.atan2(a.y - b.y, a.x - b.x), v2 = Math.atan2(c.y - b.y, c.x - b.x);
  let d = Math.abs(v1 - v2) * R2D;
  return d > 180 ? 360 - d : d;
}
// Acute angle of segment a→b from the vertical (0 = upright line).
export const fromVertical = (a, b) => Math.atan2(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * R2D;
export const fromHorizontal = (a, b) => 90 - fromVertical(a, b);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// Is b below the straight line from a to c?
const below = (a, b, c) => b.y > a.y + (c.y - a.y) * ((b.x - a.x) / ((c.x - a.x) || 1e-6));

const IDX = { L: { ear: 7, sh: 11, el: 13, wr: 15, hip: 23, kn: 25, an: 27 },
              R: { ear: 8, sh: 12, el: 14, wr: 16, hip: 24, kn: 26, an: 28 } };
export function joints(P, side) {
  const o = {}; for (const k in IDX[side]) o[k] = P[IDX[side][k]]; return o;
}

const elbow = J => angle(J.sh, J.el, J.wr);
const knee = J => angle(J.hip, J.kn, J.an);
const bodyLine = { when: 'always', bad: ({ J }) => angle(J.sh, J.hip, J.an) < 160 && below(J.sh, J.hip, J.an), cue: 'Lift your hips, tighten your core' };
const pike = { when: 'always', bad: ({ J }) => angle(J.sh, J.hip, J.an) < 160 && !below(J.sh, J.hip, J.an), cue: 'Lower your hips, keep a straight line' };
// Only count while lying / face-down: torso roughly horizontal.
const lying = cue => ({ test: ({ J }) => fromHorizontal(J.sh, J.hip) < 40, cue });
const curlDef = name => ({
  name, view: 'side', need: ['sh', 'el', 'wr', 'hip'], metric: ({ J }) => elbow(J),
  start: 'high', enter: 110, exit: 140, goal: { value: 60, cue: 'Curl all the way up' },
  checks: [
    { when: 'rep', bad: ({ J }) => fromVertical(J.sh, J.el) > 30, cue: 'Keep your elbow pinned to your side' },
    { when: 'rep', bad: ({ J }) => fromVertical(J.hip, J.sh) > 20, cue: "Don't swing your body" }],
  tip: 'Stand side-on to the camera, whole body in view.',
});

// start: which end of the metric is the resting position. A rep goes past `enter`,
// then back past `exit`. `goal` is how far the rep should reach.
export const EXERCISES = {
  squat: { name: 'Squat', view: 'side', need: ['sh', 'hip', 'kn', 'an'], metric: ({ J }) => knee(J),
    start: 'high', enter: 125, exit: 160, goal: { value: 100, cue: 'Go lower' },
    checks: [{ when: 'rep', bad: ({ J }) => fromVertical(J.hip, J.sh) > 50, cue: 'Chest up' }],
    tip: 'Side-on, whole body in view, feet shoulder-width apart.' },
  lunge: { name: 'Lunge', view: 'side', need: ['sh', 'hip', 'kn', 'an'],
    metric: ({ L, R }) => Math.min(knee(L), knee(R)),
    start: 'high', enter: 125, exit: 160, goal: { value: 100, cue: 'Go lower, back knee toward the floor' },
    checks: [{ when: 'rep', bad: ({ J }) => fromVertical(J.hip, J.sh) > 25, cue: 'Keep your body upright' }],
    tip: 'Side-on, whole body in view. Step forward and drop straight down.' },
  bridge: { name: 'Glute bridge', view: 'side', need: ['sh', 'hip', 'kn'], metric: ({ J }) => angle(J.sh, J.hip, J.kn),
    start: 'low', enter: 155, exit: 140, goal: { value: 168, cue: 'Squeeze your hips higher' }, checks: [],
    tip: 'Lie on your back, knees bent, side-on to the camera.' },
  pushup: { name: 'Push-up', view: 'side', need: ['sh', 'el', 'wr', 'hip', 'an'], metric: ({ J }) => elbow(J),
    start: 'high', enter: 120, exit: 150, goal: { value: 95, cue: 'Go lower, chest to the floor' },
    position: lying('Get into push-up position'),
    checks: [bodyLine, pike], tip: 'Phone on the floor, side-on, whole body in view.' },
  chestpress: { name: 'Dumbbell chest press', view: 'side', need: ['sh', 'el', 'wr'], metric: ({ J }) => elbow(J),
    start: 'high', enter: 120, exit: 150, goal: { value: 95, cue: 'Lower the weights more' }, checks: [],
    position: lying('Lie back on the bench'),
    tip: 'Lie on a bench, side-on to the camera.' },
  fly: { name: 'Dumbbell fly', view: 'side', need: ['sh', 'el', 'wr'],
    metric: ({ J }) => 100 * (J.sh.y - J.wr.y) / (dist(J.sh, J.el) + dist(J.el, J.wr) || 1),
    start: 'high', enter: 60, exit: 80, goal: { value: 35, cue: 'Open your arms wider' },
    checks: [{ when: 'rep', bad: ({ J }) => elbow(J) < 110, cue: 'Keep just a slight bend in your elbows' }],
    tip: 'Lie on a bench, side-on to the camera. Start with arms straight up.' },
  triceps: { name: 'Overhead triceps extension', view: 'side', need: ['sh', 'el', 'wr'], metric: ({ J }) => elbow(J),
    start: 'high', enter: 110, exit: 145, goal: { value: 75, cue: 'Lower the weight further behind your head' },
    checks: [{ when: 'rep', bad: ({ J }) => fromVertical(J.sh, J.el) > 35, cue: 'Keep your elbows pointing up' }],
    tip: 'Side-on, upper body in view.' },
  row: { name: 'Dumbbell row', view: 'side', need: ['sh', 'el', 'wr', 'hip'], metric: ({ J }) => elbow(J),
    start: 'high', enter: 120, exit: 150, goal: { value: 90, cue: 'Pull higher, elbow to your hip' },
    checks: [{ when: 'always', bad: ({ J }) => fromHorizontal(J.hip, J.sh) > 50, cue: 'Bend forward more, keep your back flat' }],
    tip: 'Side-on. Hand and knee on a bench, back flat.' },
  pulldown: { name: 'Lat pulldown', view: 'front', need: ['sh', 'el', 'wr'],
    metric: ({ L, R }) => (elbow(L) + elbow(R)) / 2,
    start: 'high', enter: 120, exit: 150, goal: { value: 80, cue: 'Pull the bar down to your chest' },
    checks: [{ when: 'rep', bad: ({ L, R }) => Math.abs(elbow(L) - elbow(R)) > 30, cue: 'Pull evenly with both arms' }],
    tip: 'Face the camera, arms and head in view.' },
  curl: curlDef('Bicep curl'),
  hammer: curlDef('Hammer curl'),
  press: { name: 'Shoulder press', view: 'side', need: ['sh', 'el', 'wr', 'hip'], metric: ({ J }) => elbow(J),
    start: 'low', enter: 130, exit: 110, goal: { value: 160, cue: 'Push all the way up' },
    checks: [{ when: 'rep', bad: ({ J }) => fromVertical(J.hip, J.sh) > 15, cue: "Don't arch your back, squeeze your glutes" }],
    tip: 'Side-on, upper body in view. Start with weights at your shoulders.' },
  lateral: { name: 'Lateral raise', view: 'front', need: ['sh', 'el', 'hip'],
    metric: ({ L, R }) => (angle(L.hip, L.sh, L.el) + angle(R.hip, R.sh, R.el)) / 2,
    start: 'low', enter: 50, exit: 35, goal: { value: 75, cue: 'Raise to shoulder height' },
    checks: [
      { when: 'rep', bad: ({ L, R }) => (angle(L.hip, L.sh, L.el) + angle(R.hip, R.sh, R.el)) / 2 > 110, cue: 'Stop at shoulder height' },
      { when: 'rep', bad: ({ L, R }) => Math.abs(angle(L.hip, L.sh, L.el) - angle(R.hip, R.sh, R.el)) > 20, cue: 'Raise both arms evenly' }],
    tip: 'Face the camera, upper body in view.' },
  plank: { name: 'Plank', view: 'side', kind: 'hold', need: ['sh', 'hip', 'an'],
    inPosition: ({ J }) => fromHorizontal(J.sh, J.an) < 35,
    checks: [bodyLine, pike], tip: 'Phone on the floor, side-on, whole body in view.' },
  crunch: { name: 'Crunch', view: 'side', need: ['ear', 'sh', 'hip'], metric: ({ J }) => fromHorizontal(J.hip, J.sh),
    start: 'low', enter: 18, exit: 10, goal: { value: 28, cue: 'Curl up a little higher' },
    checks: [{ when: 'rep', bad: ({ J }) => angle(J.ear, J.sh, J.hip) < 135, cue: "Relax your neck, don't pull your head" }],
    tip: 'Lie on your back, knees bent, side-on to the camera.' },
  legraise: { name: 'Leg raise', view: 'side', need: ['sh', 'hip', 'an'], metric: ({ J }) => angle(J.sh, J.hip, J.an),
    start: 'high', enter: 140, exit: 160, goal: { value: 105, cue: 'Raise your legs higher' }, checks: [],
    position: lying('Lie on your back'),
    tip: 'Lie on your back, side-on, whole body in view.' },
  any: { name: 'Any exercise', view: 'any', kind: 'any', need: ['sh', 'el', 'hip'], checks: [],
    tip: 'Put your whole body in view. I count reps and watch your control.' },
};
