import { EXERCISES, joints, angle, fromVertical } from './exercises.js';

const VIS = 0.5;        // landmark visibility needed
const PERSIST = 4;      // frames a fault must last before it counts
const COOLDOWN = 4000;  // ms before the same cue is spoken again
const FAST = 900;       // ms; a quicker rep is "too fast"
const H = 15;           // degrees of reversal that confirm a turn (any-exercise mode)
const MIN_AMP = 30;     // degrees a movement must cover to be a rep (any-exercise mode)
const WINDOW = 3000;    // ms of history used to find the moving joint
const SLOW = 'Slow down, control it';
const SHORT = 'Your reps are getting shorter. Full range!';

const SIGNALS = {
  elbow: J => angle(J.sh, J.el, J.wr), shoulder: J => angle(J.hip, J.sh, J.el),
  knee: J => angle(J.hip, J.kn, J.an), hip: J => angle(J.sh, J.hip, J.kn),
};
const SIG_POINTS = { elbow: ['sh', 'el', 'wr'], shoulder: ['hip', 'sh', 'el'], knee: ['hip', 'kn', 'an'], hip: ['sh', 'hip', 'kn'] };

// points: 33 landmarks {x, y, v} in pixels. update() returns events:
// {type:'ready'} {type:'rep', n} {type:'count', n} (hold seconds) {type:'cue', text} {type:'tracking', joint}
export function createCoach(id) {
  const ex = EXERCISES[id];
  if (!ex) throw new Error('Unknown exercise ' + id);
  const lastCue = {}, persist = {}, reps = [];
  const seenNow = { missing: [], value: null, inPos: true };
  let ready = false, seen = 0, unseen = 0, lastT = null;

  const say = (text, t, out) => {
    if (lastCue[text] != null && t - lastCue[text] < COOLDOWN) return;
    lastCue[text] = t; out.push({ type: 'cue', text });
  };

  function checks(ctx, t, out, inRep) {
    const bad = [];
    for (const c of ex.checks) {
      if ((c.when === 'rep' && !inRep) || !c.bad(ctx)) { persist[c.cue] = 0; continue; }
      persist[c.cue] = (persist[c.cue] || 0) + 1;
      if (persist[c.cue] >= PERSIST) { bad.push(c.cue); say(c.cue, t, out); }
    }
    return bad;
  }

  function finishRep(faults, amp, dur, t, out, cues = []) {
    if (dur < FAST) { faults.add(SLOW); cues.push(SLOW); }
    if (reps.length >= 2 && amp < 0.7 * (reps[0].amp + reps[1].amp) / 2) { faults.add(SHORT); cues.push(SHORT); }
    reps.push({ faults, amp, score: Math.max(40, 100 - 20 * faults.size) });
    out.push({ type: 'rep', n: reps.length });
    for (const c of cues) say(c, t, out);
  }

  // --- fixed-threshold exercises ---
  const hi = ex.start === 'high';
  const past = (v, th) => hi ? v < th : v > th;
  const back = (v, th) => hi ? v > th : v < th;
  let phase = 'rest', ext = 0, sm = null, restT = null, cMin = Infinity, cMax = -Infinity, pend = new Set(), cur = null;
  let offPos = 0;
  function threshold(ctx, t, out) {
    seenNow.inPos = !ex.position || ex.position.test(ctx);
    if (!seenNow.inPos) {
      if (++offPos >= PERSIST) { say(ex.position.cue, t, out); phase = 'rest'; sm = null; restT = null; cMin = Infinity; cMax = -Infinity; }
      return;
    }
    offPos = 0;
    const raw = ex.metric(ctx);
    seenNow.value = raw;
    const m = sm = sm == null ? raw : 0.5 * sm + 0.5 * raw;
    cMin = Math.min(cMin, m); cMax = Math.max(cMax, m);
    const f = checks(ctx, t, out, phase === 'rep');
    if (phase === 'rest') {
      f.forEach(x => pend.add(x));
      if (back(m, ex.exit) || restT == null) restT = t;
      if (past(m, ex.enter)) { phase = 'rep'; ext = m; cur = pend; pend = new Set(); }
      return;
    }
    f.forEach(x => cur.add(x));
    ext = hi ? Math.min(ext, m) : Math.max(ext, m);
    if (!back(m, ex.exit)) return;
    const cues = [];
    if (!(hi ? ext <= ex.goal.value : ext >= ex.goal.value)) { cur.add(ex.goal.cue); cues.push(ex.goal.cue); }
    finishRep(cur, cMax - cMin, t - restT, t, out, cues);
    phase = 'rest'; cMin = cMax = m; restT = t;
  }

  // --- holds (plank) ---
  let holdTotal = 0, holdGood = 0, lastCount = 0;
  const holdFaults = {};
  function hold(ctx, t, out) {
    if (!ex.inPosition(ctx)) return;
    const dt = lastT == null ? 0 : Math.min(t - lastT, 200);
    holdTotal += dt;
    const f = checks(ctx, t, out, true);
    if (!f.length) holdGood += dt;
    for (const x of f) holdFaults[x] = (holdFaults[x] || 0) + dt;
    const s = Math.floor(holdTotal / 1000);
    if (s >= lastCount + 5) { lastCount = s - (s % 5); out.push({ type: 'count', n: lastCount }); }
  }

  // --- any exercise: follow the joint that moves most, count its swings ---
  const hist = [], ema = {};
  let active = null, ctr = null;
  const newCounter = () => ({ mode: null, hi: -Infinity, lo: Infinity, cur: 0, rest: 0, restType: null, far: null, counted: true, departT: 0, o: [Infinity, -Infinity], s: [Infinity, -Infinity] });
  const other = name => (name[0] === 'L' ? 'R' : 'L') + name.slice(1);
  function feed(frame, out) {
    const c = ctr, v = frame.vals[active], t = frame.t;
    if (v == null) return;
    const depart = () => { c.departT = t; c.o = [Infinity, -Infinity]; c.s = [Infinity, -Infinity]; };
    const turn = (type, val) => { if (type === c.restType) { c.rest = val; depart(); } else { c.far = val; c.counted = false; } };
    if (c.mode == null) {
      c.hi = Math.max(c.hi, v); c.lo = Math.min(c.lo, v);
      if (v < c.hi - H) { c.mode = 'down'; c.restType = 'peak'; c.rest = c.hi; c.cur = v; depart(); }
      else if (v > c.lo + H) { c.mode = 'up'; c.restType = 'valley'; c.rest = c.lo; c.cur = v; depart(); }
    } else if (c.mode === 'down') {
      c.cur = Math.min(c.cur, v);
      if (v > c.cur + H) { turn('valley', c.cur); c.mode = 'up'; c.cur = v; }
    } else {
      c.cur = Math.max(c.cur, v);
      if (v < c.cur - H) { turn('peak', c.cur); c.mode = 'down'; c.cur = v; }
    }
    const ov = frame.vals[other(active)];
    if (ov != null) { c.o[0] = Math.min(c.o[0], ov); c.o[1] = Math.max(c.o[1], ov); }
    c.s[0] = Math.min(c.s[0], frame.torso); c.s[1] = Math.max(c.s[1], frame.torso);
    if (c.counted || c.far == null) return;
    const amp = Math.abs(c.rest - c.far);
    if (amp < MIN_AMP || Math.abs(v - c.far) < 0.7 * amp) return;
    c.counted = true;
    const faults = new Set(), cues = [];
    const oAmp = c.o[1] - c.o[0];
    if (ov != null && oAmp > 20 && Math.abs(amp - oAmp) > 30) { faults.add('Left and right are uneven'); cues.push('Left and right are uneven'); }
    if (/elbow|shoulder/.test(active) && c.s[1] - c.s[0] > 15) { faults.add("Keep your body still, don't swing"); cues.push("Keep your body still, don't swing"); }
    finishRep(faults, amp, t - c.departT, t, out, cues);
  }
  function generic(ctx, t, out) {
    const vals = {};
    for (const s of ['L', 'R']) {
      const J = ctx[s];
      for (const k in SIGNALS) {
        if (!SIG_POINTS[k].every(p => J[p].v >= VIS)) continue;
        const n = s + ' ' + k, raw = SIGNALS[k](J);
        vals[n] = ema[n] = ema[n] == null ? raw : 0.5 * ema[n] + 0.5 * raw;
      }
    }
    const frame = { t, vals, torso: fromVertical(ctx.J.hip, ctx.J.sh) };
    hist.push(frame);
    while (hist.length && t - hist[0].t > WINDOW) hist.shift();
    const range = n => { let a = Infinity, b = -Infinity; for (const f of hist) if (f.vals[n] != null) { a = Math.min(a, f.vals[n]); b = Math.max(b, f.vals[n]); } return b - a; };
    let best = null, br = 0;
    for (const n in vals) { const r = range(n); if (r > br) { best = n; br = r; } }
    if (best && br >= 35 && (!active || (best !== active && br > 1.5 * range(active)))) {
      active = best; ctr = newCounter();
      out.push({ type: 'tracking', joint: best.split(' ')[1] });
      for (const f of hist) feed(f, out);
      return;
    }
    if (active) feed(frame, out);
  }

  function update(P, t) {
    const out = [];
    const L = joints(P, 'L'), R = joints(P, 'R');
    const sum = J => ex.need.reduce((a, k) => a + J[k].v, 0);
    const J = sum(L) >= sum(R) ? L : R;
    const vis = ex.view === 'front' ? ex.need.every(k => L[k].v >= VIS && R[k].v >= VIS) : ex.need.every(k => J[k].v >= VIS);
    seenNow.missing = ex.need.filter(k => J[k].v < VIS || (ex.view === 'front' && (L[k].v < VIS || R[k].v < VIS)));
    if (!vis) {
      seen = 0;
      if (++unseen > 15) say("I can't see your whole body. Step back a bit.", t, out);
    } else if (!ready) {
      unseen = 0;
      if (++seen >= 10) { ready = true; out.push({ type: 'ready' }); }
    } else {
      unseen = 0;
      const ctx = { J, L, R };
      if (ex.kind === 'hold') hold(ctx, t, out);
      else if (ex.kind === 'any') generic(ctx, t, out);
      else threshold(ctx, t, out);
    }
    lastT = t;
    return out;
  }

  function summary() {
    const top = counts => { let b = null, n = 0; for (const k in counts) if (counts[k] > n) { b = k; n = counts[k]; } return b; };
    if (ex.kind === 'hold') {
      return { kind: 'hold', seconds: Math.floor(holdTotal / 1000), score: holdTotal ? Math.round(100 * holdGood / holdTotal) : null, topFix: top(holdFaults) };
    }
    const counts = {};
    for (const r of reps) for (const f of r.faults) counts[f] = (counts[f] || 0) + 1;
    return { kind: 'reps', reps: reps.length, score: reps.length ? Math.round(reps.reduce((a, r) => a + r.score, 0) / reps.length) : null,
      topFix: top(counts), repScores: reps.map(r => r.score) };
  }

  // What the coach can see right now, for the on-screen readout.
  const status = () => ({ ...seenNow, ready });
  return { update, summary, status, exercise: ex };
}
