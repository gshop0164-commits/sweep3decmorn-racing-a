// Sunset Circuit: a closed loop defined by control points, sampled into a dense
// centerline with Catmull-Rom splines. The race logic measures progress along this
// line, and the renderer draws the road, kerbs, sand and the checkered start line.

export const TRACK = {
  roadHalfWidth: 52,
  controlPoints: [
    [300, 700], [330, 420], [520, 260], [820, 210], [1080, 260],
    [1240, 430], [1180, 640], [1380, 760], [1560, 640], [1700, 420],
    [1900, 300], [2120, 420], [2160, 700], [2000, 900], [2100, 1150],
    [1900, 1330], [1560, 1280], [1420, 1450], [1120, 1450], [900, 1300],
    [700, 1420], [420, 1360], [260, 1120], [180, 900],
  ],
  width: 2400,
  height: 1680,
};

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (p2[0] - p0[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (p2[1] - p0[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Dense centerline samples, one every ~6 world units, each with its tangent angle
// and cumulative distance from the start/finish line (sample 0).
export function buildCenterline() {
  const pts = TRACK.controlPoints;
  const samples = [];
  const stepsPerSegment = 24;
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[(i - 1 + pts.length) % pts.length];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const p3 = pts[(i + 2) % pts.length];
    for (let s = 0; s < stepsPerSegment; s++) {
      samples.push(catmullRom(p0, p1, p2, p3, s / stepsPerSegment));
    }
  }
  let total = 0;
  const out = [];
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const seg = Math.hypot(dx, dy);
    out.push({ x: a[0], y: a[1], angle: Math.atan2(dy, dx), dist: total });
    total += seg;
  }
  return { samples: out, totalLength: total };
}

// Nearest centerline sample to a world point (coarse stride, then refine).
export function nearestSample(centerline, x, y) {
  const { samples } = centerline;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < samples.length; i += 4) {
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  for (let k = -4; k <= 4; k++) {
    const i = (best + k + samples.length) % samples.length;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, sample: samples[best], lateral: Math.sqrt(bestD) };
}

// Signed progress along the lap: sample distance, unwrapped across the line.
export function progressAlong(centerline, index, prevProgress) {
  const n = centerline.samples.length;
  const raw = centerline.samples[index].dist;
  let p = raw;
  if (prevProgress !== null) {
    while (p < prevProgress - centerline.totalLength / 2) p += centerline.totalLength;
    while (p > prevProgress + centerline.totalLength / 2) p -= centerline.totalLength;
  }
  return p;
}

// Draw the whole track: sand, grass tufts, asphalt, kerbs, centre dashes and
// the checkered start/finish line. Camera transform is applied by the caller.
export function drawTrack(ctx, centerline) {
  const { samples } = centerline;
  const W = TRACK.roadHalfWidth;

  // Sand apron and grass base are painted by the caller background; here the road.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Wide sand shoulder.
  ctx.beginPath();
  samples.forEach((s, i) => { if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y); });
  ctx.closePath();
  ctx.strokeStyle = '#c9a86a';
  ctx.lineWidth = W * 2 + 26;
  ctx.stroke();

  // Asphalt.
  ctx.beginPath();
  samples.forEach((s, i) => { if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y); });
  ctx.closePath();
  ctx.strokeStyle = '#3a3f4a';
  ctx.lineWidth = W * 2;
  ctx.stroke();

  // Edge lines.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    samples.forEach((s, i) => {
      const nx = Math.cos(s.angle + Math.PI / 2) * side * (W - 4);
      const ny = Math.sin(s.angle + Math.PI / 2) * side * (W - 4);
      if (i === 0) ctx.moveTo(s.x + nx, s.y + ny); else ctx.lineTo(s.x + nx, s.y + ny);
    });
    ctx.closePath();
    ctx.strokeStyle = '#e8e8e8';
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  // Red-white kerbs on the tight corners: every sample whose turn is sharp.
  for (let i = 0; i < samples.length; i += 2) {
    const a = samples[i].angle;
    const b = samples[(i + 2) % samples.length].angle;
    let turn = b - a;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    if (Math.abs(turn) < 0.045) continue;
    const s = samples[i];
    const side = turn > 0 ? 1 : -1;
    const nx = Math.cos(s.angle + Math.PI / 2) * side;
    const ny = Math.sin(s.angle + Math.PI / 2) * side;
    ctx.fillStyle = (Math.floor(i / 2) % 2 === 0) ? '#e33f3f' : '#f5f5f5';
    ctx.fillRect(s.x + nx * (W - 2) - 4, s.y + ny * (W - 2) - 4, 8, 8);
  }

  // Centre dashes.
  ctx.setLineDash([26, 34]);
  ctx.beginPath();
  samples.forEach((s, i) => { if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y); });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255, 214, 77, 0.85)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.setLineDash([]);

  // Checkered start/finish line across the road at sample 0.
  const s0 = samples[0];
  const nx = Math.cos(s0.angle + Math.PI / 2);
  const ny = Math.sin(s0.angle + Math.PI / 2);
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(s0.angle + Math.PI / 2);
  const cell = 13;
  for (let r = -2; r < 2; r++) {
    for (let c = -4; c < 4; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#111111';
      ctx.fillRect(c * cell - cell / 2, r * 7 - 3.5, cell, 7);
    }
  }
  ctx.restore();
  // Start gantry posts.
  ctx.fillStyle = '#ffd34d';
  ctx.fillRect(s0.x + nx * (W + 6) - 5, s0.y + ny * (W + 6) - 5, 10, 10);
  ctx.fillRect(s0.x - nx * (W + 6) - 5, s0.y - ny * (W + 6) - 5, 10, 10);
}
