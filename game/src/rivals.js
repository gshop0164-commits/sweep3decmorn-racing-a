// Rival drivers: AI cars that chase the racing line with their own pace, a little
// wobble, and rubber-banding so the field stays close for the whole race.

import { makeCar, stepCar } from './car.js';

const RIVAL_DEFS = [
  { name: 'MIRA', color: '#ff5a5a', pace: 0.94, wobble: 0.9 },
  { name: 'KENTO', color: '#4da6ff', pace: 0.97, wobble: 1.2 },
  { name: 'LUNA', color: '#b06bff', pace: 0.91, wobble: 0.7 },
];

export function makeRivals(centerline, startSlots) {
  return RIVAL_DEFS.map((def, i) => {
    const slot = startSlots[i + 1];
    const car = makeCar({
      x: slot.x, y: slot.y, angle: slot.angle, color: def.color, name: def.name,
    });
    car.pace = def.pace;
    car.wobble = def.wobble;
    car.targetIndex = 0;
    car.progress = 0;
    car.lap = 1;
    return car;
  });
}

// Steer a rival toward a point a little ahead on the centerline, with a lateral
// offset that wanders so rivals do not stack on one line. Rubber-banding: a rival
// far behind the player gets a pace lift, one far ahead eases off.
export function stepRival(car, centerline, dt, playerProgress, lapLength) {
  const samples = centerline.samples;
  const ahead = (car.targetIndex + 26) % samples.length;
  const target = samples[ahead];
  const wobble = Math.sin(car.progress * 0.004 + car.name.length) * 16 * car.wobble;
  const nx = Math.cos(target.angle + Math.PI / 2) * wobble;
  const ny = Math.sin(target.angle + Math.PI / 2) * wobble;
  const tx = target.x + nx - car.x;
  const ty = target.y + ny - car.y;
  const wantAngle = Math.atan2(ty, tx);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;

  let gap = playerProgress - car.progress;
  while (gap > lapLength / 2) gap -= lapLength;
  while (gap < -lapLength / 2) gap += lapLength;
  const rubber = Math.max(-0.06, Math.min(0.09, gap / lapLength * 2.2));

  const input = {
    up: true,
    down: false,
    left: diff < -0.05,
    right: diff > 0.05,
    drift: Math.abs(diff) > 0.55 && car.speed > 260,
    nitro: false,
  };
  // Ease off the throttle into sharp corners instead of ploughing wide.
  if (Math.abs(diff) > 0.9) input.up = false;
  if (Math.abs(diff) > 0.5) input.down = false;

  // Pace is a throttle cap: slower rivals lift off the gas in bursts.
  const paceOn = Math.random() < car.pace + rubber;
  if (!paceOn) input.up = false;

  stepCar(car, input, dt, true);
  car.targetIndex = ahead;
}
