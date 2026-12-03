// Race state: laps, timing, positions, nitro pickups, HUD and the minimap.
// The player and the rivals share one rule: cross the start line after a full
// lap and the lap counter moves; three laps and the race is over.

import { buildCenterline, nearestSample, progressAlong, TRACK } from './track.js';
import { makeCar, stepCar } from './car.js';
import { makeRivals, stepRival } from './rivals.js';

export const TOTAL_LAPS = 3;

export function makeRace() {
  const centerline = buildCenterline();
  const s0 = centerline.samples[0];
  const nx = Math.cos(s0.angle + Math.PI / 2);
  const ny = Math.sin(s0.angle + Math.PI / 2);
  // Grid slots: two rows of two, just behind the start line.
  const slots = [0, 1, 2, 3].map((i) => {
    const back = 34 + Math.floor(i / 2) * 46;
    const side = (i % 2 === 0 ? -1 : 1) * 24;
    const bx = s0.x - Math.cos(s0.angle) * back + nx * side;
    const by = s0.y - Math.sin(s0.angle) * back + ny * side;
    return { x: bx, y: by, angle: s0.angle };
  });
  const player = makeCar({
    x: slots[0].x, y: slots[0].y, angle: slots[0].angle,
    color: '#ffd34d', name: 'YOU', isPlayer: true,
  });
  const rivals = makeRivals(centerline, slots);
  return {
    centerline,
    player,
    rivals,
    slots,
    state: 'menu', // menu | countdown | racing | finished | paused
    countdownT: 0,
    raceTime: 0,
    lapStartTime: 0,
    lapTimes: [],
    playerLap: 1,
    playerProgress: -40,
    playerPrevProgress: -40,
    bestTime: readBestTime(),
    finishTime: null,
    finishPosition: null,
    message: '',
    messageT: 0,
    pickups: makePickups(centerline),
    lapFlash: 0,
  };
}

// Nitro cans sit on the racing line: two on the straights, one after the hairpin.
function makePickups(centerline) {
  const at = [0.18, 0.46, 0.72, 0.9];
  return at.map((f) => {
    const idx = Math.floor(f * centerline.samples.length);
    const s = centerline.samples[idx];
    const side = (f * 7) % 2 < 1 ? -18 : 18;
    const nx = Math.cos(s.angle + Math.PI / 2) * side;
    const ny = Math.sin(s.angle + Math.PI / 2) * side;
    return { x: s.x + nx, y: s.y + ny, taken: false, respawnT: 0, pulse: Math.random() * 6 };
  });
}

function readBestTime() {
  try {
    const v = localStorage.getItem('senja-drift-best');
    return v ? parseFloat(v) : null;
  } catch {
    return null;
  }
}

function saveBestTime(t) {
  try { localStorage.setItem('senja-drift-best', String(t)); } catch { /* private mode */ }
}

export function startCountdown(race) {
  race.state = 'countdown';
  race.countdownT = 3.2;
  race.raceTime = 0;
  race.lapStartTime = 0;
  race.lapTimes = [];
  race.playerLap = 1;
  race.playerProgress = -40;
  race.playerPrevProgress = -40;
  race.finishTime = null;
  race.finishPosition = null;
  race.pickups = makePickups(race.centerline);
  for (const car of [race.player, ...race.rivals]) {
    car.vx = 0; car.vy = 0; car.speed = 0; car.nitro = car.isPlayer ? 0.35 : 0;
    car.driftMeter = 0; car.driftScore = 0;
  }
  const slots = race.slots;
  race.player.x = slots[0].x; race.player.y = slots[0].y; race.player.angle = slots[0].angle;
  race.rivals.forEach((r, i) => {
    r.x = slots[i + 1].x; r.y = slots[i + 1].y; r.angle = slots[i + 1].angle;
    r.progress = 0; r.lap = 1; r.targetIndex = 0;
  });
}

// Advance the race by dt seconds. input is the player's keyboard state.
export function stepRace(race, input, dt) {
  if (race.state === 'countdown') {
    race.countdownT -= dt;
    if (race.countdownT <= 0) {
      race.state = 'racing';
      race.message = 'GO!';
      race.messageT = 0.9;
    }
    return;
  }
  if (race.state !== 'racing') return;

  race.raceTime += dt;
  if (race.messageT > 0) race.messageT -= dt;
  if (race.lapFlash > 0) race.lapFlash -= dt;

  const lapLength = race.centerline.totalLength;
  const player = race.player;

  // Player progress and lap detection, measured before this step's move.
  const near = nearestSample(race.centerline, player.x, player.y);
  const onTrack = near.lateral < TRACK.roadHalfWidth + 6;
  stepCar(player, input, dt, onTrack);
  for (const rival of race.rivals) stepRival(rival, race.centerline, dt, race.playerProgress, lapLength);

  race.playerProgress = progressAlong(race.centerline, near.index, race.playerPrevProgress);
  if (race.playerPrevProgress !== null) {
    const crossed = Math.floor(race.playerProgress / lapLength) - Math.floor(race.playerPrevProgress / lapLength);
    if (crossed > 0 && race.playerProgress > lapLength * 0.5) {
      const lapTime = race.raceTime - race.lapStartTime;
      race.lapTimes.push(lapTime);
      race.lapStartTime = race.raceTime;
      if (race.playerLap >= TOTAL_LAPS) {
        finishRace(race);
        return;
      }
      race.playerLap += 1;
      race.message = `LAP ${race.playerLap}`;
      race.messageT = 1.4;
      race.lapFlash = 1.4;
    }
  }
  race.playerPrevProgress = race.playerProgress;

  // Rivals: progress and laps, same rule.
  for (const rival of race.rivals) {
    const rNear = nearestSample(race.centerline, rival.x, rival.y);
    const rp = progressAlong(race.centerline, rNear.index, rival.progress);
    if (Math.floor(rp / lapLength) > Math.floor(rival.progress / lapLength) && rp > lapLength * 0.5) {
      rival.lap += 1;
    }
    rival.progress = rp;
  }

  // Nitro pickups.
  for (const p of race.pickups) {
    p.pulse += dt * 4;
    if (p.taken) {
      p.respawnT -= dt;
      if (p.respawnT <= 0) p.taken = false;
      continue;
    }
    const dx = p.x - player.x;
    const dy = p.y - player.y;
    if (dx * dx + dy * dy < 34 * 34) {
      p.taken = true;
      p.respawnT = 9;
      player.nitro = Math.min(1, player.nitro + 0.5);
      race.message = 'NITRO +50%';
      race.messageT = 1.0;
    }
  }
}

// Player position among the four cars, by lap then progress.
export function racePosition(race) {
  const entries = [
    { name: 'YOU', score: race.playerLap * 1e7 + race.playerProgress },
    ...race.rivals.map((r) => ({ name: r.name, score: r.lap * 1e7 + r.progress })),
  ];
  entries.sort((a, b) => b.score - a.score);
  return entries.findIndex((e) => e.name === 'YOU') + 1;
}

function finishRace(race) {
  race.state = 'finished';
  race.finishTime = race.raceTime;
  race.finishPosition = racePosition(race);
  if (race.bestTime === null || race.finishTime < race.bestTime) {
    race.bestTime = race.finishTime;
    saveBestTime(race.finishTime);
    race.message = 'NEW BEST TIME!';
  }
}

export function formatTime(t) {
  if (t === null || t === undefined || !isFinite(t)) return '—';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

export function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

// ---- HUD ----

const $ = (id) => document.getElementById(id);

export function updateHud(race) {
  $('lap-num').textContent = Math.min(race.playerLap, TOTAL_LAPS);
  $('pos-text').textContent = `${ordinal(race.state === 'finished' ? race.finishPosition : racePosition(race))} / 4`;
  $('time-text').textContent = formatTime(race.raceTime);
  $('best-text').textContent = `BEST ${formatTime(race.bestTime)}`;
  const kmh = Math.round(race.player.speed * 0.36);
  $('speed-num').textContent = String(kmh);
  $('gear-text').textContent = race.player.nitroActive
    ? 'NITRO BOOST!'
    : race.player.drifting
      ? `DRIFTING +${race.player.driftScore.toFixed(0)}`
      : race.player.offRoad ? 'OFF TRACK — SLOW' : `DRIFT x${(1 + race.player.driftScore / 400).toFixed(1)}`;
  $('nitro-fill').style.width = `${Math.round(race.player.nitro * 100)}%`;
  $('drift-fill').style.width = `${Math.round(race.player.driftMeter * 100)}%`;
  if (race.state === 'countdown') {
    $('center-msg').textContent = race.countdownT > 2.2 ? '3' : race.countdownT > 1.2 ? '2' : race.countdownT > 0.2 ? '1' : 'GO!';
    $('sub-msg').textContent = 'Hold W to launch — drift with SPACE';
  } else if (race.messageT > 0) {
    $('center-msg').textContent = race.message;
    $('sub-msg').textContent = '';
  } else {
    $('center-msg').textContent = '';
    $('sub-msg').textContent = '';
  }
}

// ---- Minimap ----

export function drawMinimap(race) {
  const canvas = $('minimap');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const sx = W / TRACK.width;
  const sy = H / TRACK.height;
  ctx.beginPath();
  race.centerline.samples.forEach((s, i) => {
    const x = s.x * sx;
    const y = s.y * sy;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.stroke();
  const dot = (car, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(car.x * sx, car.y * sy, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const r of race.rivals) dot(r, r.color, 3);
  dot(race.player, '#ffd34d', 4.5);
}
