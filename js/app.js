import { PLAN, ABS, loadState, saveState, today, logSet, finishDay, target } from './plan.js';
import { EXERCISES } from './exercises.js';
import { createCoach } from './coach.js';

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];

const $ = id => document.getElementById(id);
let store = null; try { store = window.localStorage; } catch {}
let state = loadState(store);
let sound = 'voice'; try { sound = store?.getItem('gymcoach.sound') || 'voice'; } catch {}

// ---------- Today ----------
function show(id) { for (const s of ['today', 'coach', 'summary']) $(s).hidden = s !== id; window.scrollTo(0, 0); }

function renderToday() {
  const d = today(state);
  $('dayNo').textContent = `Day ${d.number} of ${PLAN.length}` + (d.level ? ` · level ${d.level + 1}` : '');
  $('dayName').textContent = d.name;
  const total = d.items.reduce((a, i) => a + i.sets, 0);
  const done = d.items.reduce((a, i) => a + Math.min(state.sets[i.ex] || 0, i.sets), 0);
  $('prog').style.width = (100 * done / total) + '%';
  $('progTxt').textContent = `${done} of ${total} sets done`;
  const row = (it, i) => {
    const n = state.sets[it.ex] || 0;
    const dots = Array.from({ length: it.sets }, (_, k) => `<i class="${k < n ? 'on' : ''}"></i>`).join('');
    return (i === d.items.length - ABS.length ? '<p class="abs">Abs finisher</p>' : '') +
      `<div class="ex"><div><b>${EXERCISES[it.ex].name}</b><small>${target(it, d.level).text}</small><div class="dots">${dots}</div></div>` +
      `<button class="go" data-ex="${it.ex}" data-i="${i}">Coach me</button></div>`;
  };
  $('list').innerHTML = d.items.map(row).join('');
  $('plan').innerHTML = PLAN.map((p, i) => `<p><b>Day ${i + 1}: ${p.name}</b></p><ul>${p.items.map(it => `<li>${EXERCISES[it.ex].name} — ${target(it, d.level).text}</li>`).join('')}</ul>`).join('') +
    `<p><b>Every day: abs</b></p><ul>${ABS.map(it => `<li>${EXERCISES[it.ex].name} — ${target(it, d.level).text}</li>`).join('')}</ul>` +
    '<p class="note">Targets go up a little every 8 workouts. When the top of the range feels easy, use slightly heavier weights.</p>';
  $('sVoice').setAttribute('aria-pressed', sound === 'voice');
  $('sBeep').setAttribute('aria-pressed', sound === 'beep');
}

$('list').addEventListener('click', e => {
  const b = e.target.closest('button[data-ex]'); if (!b) return;
  const d = today(state); openCoach(b.dataset.ex, target(d.items[+b.dataset.i], d.level));
});
$('pick').innerHTML = Object.entries(EXERCISES).filter(([k]) => k !== 'any').map(([k, v]) => `<button data-ex="${k}">${v.name}</button>`).join('');
$('pick').addEventListener('click', e => { const b = e.target.closest('button[data-ex]'); if (b) openCoach(b.dataset.ex, null); });
$('anyBtn').onclick = () => openCoach('any', null);
$('finish').onclick = () => { state = finishDay(state); saveState(store, state); renderToday(); };
const setSound = s => { sound = s; try { store?.setItem('gymcoach.sound', s); } catch {} renderToday(); };
$('sVoice').onclick = () => setSound('voice');
$('sBeep').onclick = () => setSound('beep');

// ---------- Sound ----------
let audio = null;
function beep(freq, ms, at = 0) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
  o.frequency.value = freq; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + ms / 1000);
}
function speak(text, urgent) {
  if (sound !== 'voice' || !window.speechSynthesis) return;
  if (urgent) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.rate = 1.1; speechSynthesis.speak(u);
}
const signal = {
  rep: n => sound === 'voice' ? speak(String(n), true) : beep(880, 120),
  count: n => sound === 'voice' ? speak(`${n} seconds`, true) : beep(660, 150),
  cue: t => sound === 'voice' ? speak(t) : (beep(330, 120), beep(330, 120, 0.2)),
  go: () => sound === 'voice' ? speak('Go!', true) : beep(990, 300),
};

// ---------- Coach ----------
let exId = null, tgt = null, coach = null, landmarker = null, stream = null, running = false, facing = 'user';
let raf = 0, lastVT = -1, lastSeen = 0, wake = null, cueTimer = 0;
const ctx = $('canvas').getContext('2d');

function openCoach(id, t) {
  exId = id; tgt = t;
  const ex = EXERCISES[id];
  $('cName').textContent = ex.name;
  $('cSub').textContent = (t ? 'Target ' + t.text.replace(/^\d+ × /, '') + (ex.kind === 'hold' ? '' : ' reps') + ' · ' : '') + ex.tip;
  $('count').hidden = true; $('cue').hidden = true; $('status').textContent = '';
  $('startStop').textContent = 'Start';
  show('coach');
  msg(ex.view === 'front' ? 'Prop your phone 2–3 m away, facing you.' : 'Prop your phone 2–3 m away, side-on to you.');
  startCamera();
}
const msg = t => { $('msg').hidden = !t; $('msg').textContent = t || ''; };

async function startCamera() {
  stopCamera();
  if (!navigator.mediaDevices?.getUserMedia) return msg("Camera isn't available here. Open the app from its website link on your phone.");
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch {
    return msg("I couldn't open the camera. Allow camera access for this site in your browser settings, then try again.");
  }
  const v = $('video'); v.srcObject = stream; await v.play().catch(() => {});
  $('stage').classList.toggle('mirror', facing === 'user');
}
function stopCamera() { stream?.getTracks().forEach(t => t.stop()); stream = null; }

async function loadModel() {
  if (landmarker) return landmarker;
  msg('Loading the coach… the first time takes a few seconds.');
  const { PoseLandmarker, FilesetResolver } = await import(MP + '/vision_bundle.mjs');
  const files = await FilesetResolver.forVisionTasks(MP + '/wasm');
  const opts = d => ({ baseOptions: { modelAssetPath: MODEL, delegate: d }, runningMode: 'VIDEO', numPoses: 1 });
  try { landmarker = await PoseLandmarker.createFromOptions(files, opts('GPU')); }
  catch { landmarker = await PoseLandmarker.createFromOptions(files, opts('CPU')); }
  return landmarker;
}

async function start() {
  if (!stream) return;
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch {} }
  audio?.resume?.();
  speak('Get in position', true);
  try { await loadModel(); } catch { return msg("Couldn't load the coach. Check your internet connection and try again."); }
  coach = createCoach(exId); running = true; lastSeen = performance.now();
  msg('Get your whole body in view…');
  $('startStop').textContent = 'Stop';
  $('count').textContent = '0'; $('count').hidden = EXERCISES[exId].kind === 'hold';
  try { wake = await navigator.wakeLock?.request('screen'); } catch {}
  loop();
}

function loop() {
  if (!running) return;
  const v = $('video');
  if (v.readyState >= 2 && v.currentTime !== lastVT) {
    lastVT = v.currentTime;
    const now = performance.now();
    const r = landmarker.detectForVideo(v, now);
    handle(r.landmarks?.[0], v.videoWidth, v.videoHeight, now);
  }
  raf = requestAnimationFrame(loop);
}

function handle(lms, w, h, now) {
  const c = $('canvas'); if (c.width !== w) { c.width = w; c.height = h; }
  ctx.clearRect(0, 0, w, h);
  const pts = lms ? lms.map(l => ({ x: l.x * w, y: l.y * h, v: l.visibility ?? 1 })) : Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0 }));
  if (lms) { lastSeen = now; draw(pts, w); }
  for (const e of coach.update(pts, now)) {
    if (e.type === 'ready') { msg(''); signal.go(); }
    else if (e.type === 'rep') { $('count').textContent = e.n; signal.rep(e.n); }
    else if (e.type === 'count') { $('count').hidden = false; $('count').textContent = e.n + 's'; signal.count(e.n); }
    else if (e.type === 'tracking') $('cSub').textContent = 'Watching your ' + e.joint + 's';
    else if (e.type === 'cue') {
      $('cue').textContent = e.text; $('cue').hidden = false; signal.cue(e.text);
      clearTimeout(cueTimer); cueTimer = setTimeout(() => { $('cue').hidden = true; }, 3000);
    }
  }
  showStatus(coach.status());
  const s = coach.summary();
  if (now - lastSeen > 3000 && (s.reps || s.seconds)) stop(); // stepped out of frame = done
}

const PART = { ear: 'head', sh: 'shoulders', el: 'elbows', wr: 'wrists', hip: 'hips', kn: 'knees', an: 'ankles' };
function showStatus(st) {
  const bits = [];
  bits.push(st.missing.length ? "Can't see your " + st.missing.map(k => PART[k]).join(', ') : 'Body in view ✓');
  if (st.value != null) bits.push(Math.round(st.value) + '°');
  if (!st.inPos) bits.push('not in position');
  $('status').textContent = bits.join(' · ');
}

function draw(P, w) {
  const lw = Math.max(3, w / 220);
  ctx.lineWidth = lw; ctx.strokeStyle = '#ffffffd9'; ctx.lineCap = 'round';
  for (const [a, b] of BONES) {
    if (P[a].v < 0.5 || P[b].v < 0.5) continue;
    ctx.beginPath(); ctx.moveTo(P[a].x, P[a].y); ctx.lineTo(P[b].x, P[b].y); ctx.stroke();
  }
  ctx.fillStyle = '#ff4d2e';
  for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    if (P[i].v < 0.5) continue;
    ctx.beginPath(); ctx.arc(P[i].x, P[i].y, lw * 1.6, 0, 7); ctx.fill();
  }
}

function stop() {
  if (!running) return;
  running = false; cancelAnimationFrame(raf);
  try { wake?.release(); } catch {} wake = null;
  speechSynthesis?.cancel?.();
  stopCamera();
  const s = coach.summary();
  $('sName').textContent = EXERCISES[exId].name;
  $('sCount').textContent = s.kind === 'hold' ? s.seconds : s.reps;
  $('sUnit').textContent = s.kind === 'hold' ? 'seconds' : 'reps';
  $('sScore').textContent = s.score ?? '–';
  $('sFix').textContent = s.topFix || (s.score ? 'Clean set. Keep it up, and add a little weight when it feels easy.' : "I didn't catch any reps. Check the whole body is in view.");
  $('save').hidden = !(s.reps || s.seconds) || !today(state).items.some(i => i.ex === exId);
  show('summary');
}

$('startStop').onclick = () => running ? stop() : start();
$('close').onclick = () => { running = false; cancelAnimationFrame(raf); stopCamera(); show('today'); renderToday(); };
$('flip').onclick = () => { facing = facing === 'user' ? 'environment' : 'user'; if (!running) startCamera(); };
$('save').onclick = () => { state = logSet(state, exId); saveState(store, state); show('today'); renderToday(); };
$('again').onclick = () => openCoach(exId, tgt);
$('discard').onclick = () => { show('today'); renderToday(); };

renderToday();
