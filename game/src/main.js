// Senja Drift — entry point. Owns the canvas, the camera, the game loop, input
// and the menu / results screens. Race rules live in race.js, physics in car.js,
// the track in track.js, rivals in rivals.js and sound in audio.js.

import { drawTrack, TRACK } from './track.js';
import { drawCar } from './car.js';
import {
  makeRace, startCountdown, stepRace, racePosition, updateHud, drawMinimap,
  formatTime, ordinal, TOTAL_LAPS,
} from './race.js';
import { makeAudio, ensureAudio, updateEngineSound, playBlip } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const panel = document.getElementById('panel');
const card = document.getElementById('card');
const startBtn = document.getElementById('start-btn');
const statusEl = document.getElementById('status');

const race = makeRace();
const audio = makeAudio();
const keys = {};

// Screenshot mode (?shot=start|play|end): used only to capture the entry's own
// screenshots. "play" auto-drives the player; "end" fast-forwards a full
// auto-driven race and shows the real results screen.
const shotMode = new URLSearchParams(location.search).get('shot');

function autoDriveInput(car) {
  const samples = race.centerline.samples;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < samples.length; i += 4) {
    const dx = samples[i].x - car.x;
    const dy = samples[i].y - car.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  const target = samples[(best + 26) % samples.length];
  const wantAngle = Math.atan2(target.y - car.y, target.x - car.x);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return {
    up: Math.abs(diff) < 0.9,
    down: false,
    left: diff < -0.05,
    right: diff > 0.05,
    drift: Math.abs(diff) > 0.5 && car.speed > 260,
    nitro: car.nitro > 0.6 && Math.abs(diff) < 0.2,
  };
}

let lastTime = performance.now();
let resultsShown = false;
let camera = { x: race.player.x, y: race.player.y, zoom: 1 };
let skidMarks = [];
let prevLap = 1;
let prevCountdown = '';

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  keys[e.key.toLowerCase()] = true;
  ensureAudio(audio);
  if (e.key.toLowerCase() === 'r') restartRace();
  if (e.key.toLowerCase() === 'p') togglePause();
  if (e.key === 'Enter' && race.state === 'menu') beginRace();
  if (e.key === 'Enter' && race.state === 'finished') restartRace();
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

startBtn.addEventListener('click', () => {
  ensureAudio(audio);
  beginRace();
});

function readInput() {
  return {
    up: !!(keys['w'] || keys['arrowup']),
    down: !!(keys['s'] || keys['arrowdown']),
    left: !!(keys['a'] || keys['arrowleft']),
    right: !!(keys['d'] || keys['arrowright']),
    drift: !!keys[' '],
    nitro: !!(keys['shift']),
  };
}

function beginRace() {
  panel.classList.add('hidden');
  resultsShown = false;
  startCountdown(race);
  skidMarks = [];
  prevLap = 1;
  prevCountdown = '';
  statusEl.textContent = 'Race started. Three laps of the Sunset Circuit.';
}

function restartRace() {
  if (race.state === 'menu') return;
  beginRace();
}

function togglePause() {
  if (race.state === 'racing') {
    race.state = 'paused';
    showPanel('PAUSED', 'Take a breath. The sunset is not going anywhere.', 'RESUME');
  } else if (race.state === 'paused') {
    panel.classList.add('hidden');
    race.state = 'racing';
  }
}

function showPanel(title, subtitle, buttonLabel) {
  card.querySelector('h1').textContent = title;
  card.querySelector('h2').textContent = subtitle;
  const btn = document.getElementById('start-btn');
  if (btn) btn.textContent = buttonLabel;
  panel.classList.remove('hidden');
}

function showResults() {
  const laps = race.lapTimes.map((t, i) => `Lap ${i + 1} — ${formatTime(t)}`).join('<br>');
  const bestLine = race.finishTime <= race.bestTime
    ? '<p><strong>NEW BEST TIME!</strong></p>'
    : `<p>Best time: ${formatTime(race.bestTime)}</p>`;
  card.innerHTML = `
    <h1>RACE COMPLETE</h1>
    <h2>You finished ${ordinal(race.finishPosition)} of 4</h2>
    <p>Total time: <strong>${formatTime(race.finishTime)}</strong></p>
    <p>${laps}</p>
    ${bestLine}
    <p class="keys">Press R or click below to race again</p>
    <button id="start-btn" type="button">RACE AGAIN</button>`;
  const btn = document.getElementById('start-btn');
  btn.addEventListener('click', () => { ensureAudio(audio); beginRace(); });
  panel.classList.remove('hidden');
  statusEl.textContent = `Race complete. Finished ${ordinal(race.finishPosition)} in ${formatTime(race.finishTime)}.`;
}

// Camera: follows the player, zooms out with speed, looks slightly ahead.
function updateCamera(dt) {
  const targetZoom = Math.max(0.62, 1.05 - race.player.speed / 1400);
  camera.zoom += (targetZoom - camera.zoom) * Math.min(1, dt * 2);
  const lookX = race.player.x + Math.cos(race.player.angle) * 90;
  const lookY = race.player.y + Math.sin(race.player.angle) * 90;
  camera.x += (lookX - camera.x) * Math.min(1, dt * 4);
  camera.y += (lookY - camera.y) * Math.min(1, dt * 4);
}

function drawBackground() {
  // Sunset grass: warm gradient bands + scattered trees and bushes.
  const g = ctx.createLinearGradient(0, 0, TRACK.width, TRACK.height);
  g.addColorStop(0, '#7d9b57');
  g.addColorStop(0.5, '#6d8f4e');
  g.addColorStop(1, '#5d7f45');
  ctx.fillStyle = g;
  ctx.fillRect(-400, -400, TRACK.width + 800, TRACK.height + 800);
  // Decorative trees (deterministic positions, away from the road).
  for (let i = 0; i < 90; i++) {
    const tx = (i * 397) % TRACK.width;
    const ty = (i * 733) % TRACK.height;
    if (Math.abs(tx - 1200) < 60 && Math.abs(ty - 840) < 60) continue;
    ctx.fillStyle = '#3f6b2f';
    ctx.beginPath();
    ctx.arc(tx, ty, 14 + (i % 3) * 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2c4f22';
    ctx.beginPath();
    ctx.arc(tx - 5, ty - 5, 8 + (i % 2) * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Sandy patches near the circuit.
  ctx.fillStyle = 'rgba(201,168,106,0.5)';
  for (let i = 0; i < 14; i++) {
    const px = (i * 521 + 200) % TRACK.width;
    const py = (i * 311 + 150) % TRACK.height;
    ctx.beginPath();
    ctx.ellipse(px, py, 90, 46, i, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSkidMarks() {
  ctx.strokeStyle = 'rgba(20,20,20,0.4)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const mark of skidMarks) {
    ctx.beginPath();
    ctx.moveTo(mark.x1, mark.y1);
    ctx.lineTo(mark.x2, mark.y2);
    ctx.stroke();
  }
}

function drawPickups(t) {
  for (const p of race.pickups) {
    if (p.taken) continue;
    const pulse = 1 + Math.sin(p.pulse) * 0.15;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(255,61,104,0.25)';
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff3d68';
    ctx.fillRect(-7, -11, 14, 22);
    ctx.fillStyle = '#ffd34d';
    ctx.fillRect(-7, -4, 14, 5);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N2O', 0, 1);
    ctx.restore();
  }
}

function drawScene() {
  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const z = camera.zoom;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(z, z);
  ctx.translate(-camera.x, -camera.y);
  drawBackground();
  drawTrack(ctx, race.centerline);
  drawSkidMarks();
  drawPickups(performance.now() / 1000);
  // Rivals first, player on top.
  for (const rival of race.rivals) drawCar(ctx, rival);
  drawCar(ctx, race.player);
  ctx.restore();

  // Lap-flash vignette.
  if (race.lapFlash > 0) {
    ctx.fillStyle = `rgba(255,211,77,${(race.lapFlash * 0.12).toFixed(3)})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
}

function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (race.state === 'racing' || race.state === 'countdown') {
    const input = (shotMode === 'play' || shotMode === 'end') && race.state === 'racing'
      ? autoDriveInput(race.player)
      : readInput();
    stepRace(race, input, dt);
    // Skid marks while the player drifts.
    if (race.player.drifting) {
      const px = race.player.x - Math.cos(race.player.angle) * 14;
      const py = race.player.y - Math.sin(race.player.angle) * 14;
      skidMarks.push({ x1: px, y1: py, x2: px + race.player.vx * 0.03, y2: py + race.player.vy * 0.03 });
      if (skidMarks.length > 600) skidMarks.splice(0, skidMarks.length - 600);
    }
    // Countdown beeps and lap chime.
    const cd = race.state === 'countdown'
      ? (race.countdownT > 2.2 ? '3' : race.countdownT > 1.2 ? '2' : race.countdownT > 0.2 ? '1' : 'GO!')
      : '';
    if (cd && cd !== prevCountdown) { playBlip(audio, cd === 'GO!' ? 880 : 440, 0.15, 'square', 0.1); prevCountdown = cd; }
    if (race.playerLap !== prevLap) { playBlip(audio, 660, 0.25, 'sine', 0.14); prevLap = race.playerLap; }
    if (race.state === 'finished' && !resultsShown) { resultsShown = true; showResults(); }
    updateEngineSound(audio, race.player.speed, race.player.drifting, race.state === 'racing');
  }

  updateCamera(dt);
  drawScene();
  updateHud(race);
  drawMinimap(race);
  requestAnimationFrame(loop);
}

// Idle camera drift behind the menu so the title screen shows the circuit.
camera.x = race.centerline.samples[200].x;
camera.y = race.centerline.samples[200].y;

// Screenshot modes: start the race right away; "end" plays a whole race
// fast-forwarded with the auto-driver and lands on the real results screen.
if (shotMode === 'play' || shotMode === 'end') {
  beginRace();
  if (shotMode === 'end') {
    race.state = 'racing';
    let steps = 0;
    while (race.state === 'racing' && steps < 40000) {
      stepRace(race, autoDriveInput(race.player), 1 / 60);
      steps++;
    }
    if (race.state === 'finished') showResults();
  }
}
requestAnimationFrame(loop);
