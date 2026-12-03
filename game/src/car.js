// Car physics: a top-down arcade model with real drift. The car has a heading and
// a velocity vector; grip pulls velocity toward the heading, and holding the
// handbrake cuts that grip so the tail slides. Sliding charges the drift meter,
// which converts into nitro. Nitro is a timed boost with flames and a speed cap lift.

export function makeCar({ x, y, angle, color, name, isPlayer }) {
  return {
    x, y, angle, color, name, isPlayer: !!isPlayer,
    vx: 0, vy: 0,
    speed: 0,
    drifting: false,
    driftScore: 0,
    driftMeter: 0,
    nitro: isPlayer ? 0.35 : 0,
    nitroActive: false,
    nitroTimer: 0,
    steerVisual: 0,
    offRoad: false,
    smoke: [],
  };
}

export const CAR = {
  accel: 620,          // px/s^2 on throttle
  brake: 900,
  reverseAccel: 320,
  maxSpeed: 560,       // px/s (~200 km/h on the HUD scale)
  nitroMaxSpeed: 760,
  drag: 0.55,          // per-second velocity decay
  grip: 7.5,           // how fast velocity aligns to heading
  driftGrip: 2.1,      // grip while the handbrake is held
  steerRate: 3.1,      // rad/s at full lock, scaled down with speed
  offRoadDrag: 1.9,
};

// One physics step. input: { up, down, left, right, drift, nitro }.
// dt in seconds. Returns nothing; mutates the car.
export function stepCar(car, input, dt, onTrack) {
  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const forwardSpeed = car.vx * forwardX + car.vy * forwardY;

  // Nitro: only while the meter has charge and the player holds SHIFT.
  car.nitroActive = false;
  if (input.nitro && car.nitro > 0.02 && forwardSpeed > 40) {
    car.nitroActive = true;
    car.nitroTimer += dt;
    car.nitro = Math.max(0, car.nitro - dt * 0.45);
  } else {
    car.nitroTimer = 0;
  }

  const topSpeed = car.nitroActive ? CAR.nitroMaxSpeed : CAR.maxSpeed;
  if (input.up) {
    const a = (car.nitroActive ? CAR.accel * 1.7 : CAR.accel) * (onTrack ? 1 : 0.55);
    car.vx += forwardX * a * dt;
    car.vy += forwardY * a * dt;
  }
  if (input.down) {
    if (forwardSpeed > 30) {
      car.vx -= forwardX * CAR.brake * dt;
      car.vy -= forwardY * CAR.brake * dt;
    } else {
      car.vx -= forwardX * CAR.reverseAccel * dt;
      car.vy -= forwardY * CAR.reverseAccel * dt;
    }
  }

  // Steering: sharper at low speed, and the handbrake adds extra yaw for slides.
  const steerInput = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const speedFactor = Math.min(1, Math.abs(forwardSpeed) / 220);
  const steerAmount = steerInput * CAR.steerRate * (0.45 + 0.55 * (1 - speedFactor * 0.55)) * dt;
  const direction = forwardSpeed >= 0 ? 1 : -1;
  car.angle += steerAmount * direction * (input.drift ? 1.45 : 1);
  car.steerVisual += (steerInput * 0.5 - car.steerVisual) * Math.min(1, dt * 10);

  // Grip: pull velocity toward the heading. Drifting cuts grip, so the car slides.
  const grip = input.drift ? CAR.driftGrip : CAR.grip;
  const k = Math.min(1, grip * dt);
  const newForwardX = Math.cos(car.angle);
  const newForwardY = Math.sin(car.angle);
  const newForwardSpeed = car.vx * newForwardX + car.vy * newForwardY;
  const rightX = -newForwardY;
  const rightY = newForwardX;
  const lateralSpeed = car.vx * rightX + car.vy * rightY;
  car.vx -= rightX * lateralSpeed * k;
  car.vy -= rightY * lateralSpeed * k;

  // Drag and the speed cap.
  const drag = onTrack ? CAR.drag : CAR.offRoadDrag;
  const decay = Math.max(0, 1 - drag * dt);
  car.vx *= decay;
  car.vy *= decay;
  const spd = Math.hypot(car.vx, car.vy);
  if (spd > topSpeed) {
    car.vx *= topSpeed / spd;
    car.vy *= topSpeed / spd;
  }

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  car.offRoad = !onTrack;

  // Drift state: sliding sideways fast while the handbrake is held.
  const slipAngle = Math.atan2(lateralSpeed, Math.abs(newForwardSpeed) + 1);
  car.drifting = input.drift && Math.abs(slipAngle) > 0.22 && car.speed > 180;
  if (car.drifting) {
    car.driftScore += car.speed * dt * 0.02;
    car.driftMeter = Math.min(1, car.driftMeter + dt * 0.34);
    if (car.driftMeter >= 1) {
      // A full meter banks into nitro and resets.
      car.nitro = Math.min(1, car.nitro + 0.4);
      car.driftMeter = 0;
    }
  } else {
    car.driftMeter = Math.max(0, car.driftMeter - dt * 0.12);
  }

  // Tyre smoke while drifting or spinning the wheels from a standstill.
  if ((car.drifting || (input.up && car.speed < 90)) && Math.random() < 0.6) {
    car.smoke.push({
      x: car.x - Math.cos(car.angle) * 16 + (Math.random() - 0.5) * 14,
      y: car.y - Math.sin(car.angle) * 16 + (Math.random() - 0.5) * 14,
      life: 0.7, maxLife: 0.7, size: 8 + Math.random() * 8,
    });
  }
  for (const puff of car.smoke) puff.life -= dt;
  car.smoke = car.smoke.filter((p) => p.life > 0);
}

// Draw one car from above: body, cabin, spoiler, headlights, drift smoke and
// nitro flames. The car is ~34 x 18 px, big enough to read at race zoom.
export function drawCar(ctx, car) {
  for (const puff of car.smoke) {
    const a = (puff.life / puff.maxLife) * 0.35;
    ctx.fillStyle = `rgba(230,230,230,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(puff.x, puff.y, puff.size * (1.6 - puff.life / puff.maxLife), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);

  // Nitro flames.
  if (car.nitroActive) {
    const flick = 14 + Math.random() * 12;
    ctx.fillStyle = '#ff9a3d';
    ctx.beginPath();
    ctx.moveTo(-18, -6); ctx.lineTo(-18 - flick, 0); ctx.lineTo(-18, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe08a';
    ctx.beginPath();
    ctx.moveTo(-18, -3); ctx.lineTo(-18 - flick * 0.6, 0); ctx.lineTo(-18, 3); ctx.closePath(); ctx.fill();
  }

  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(-16, -7, 36, 18);

  // Body.
  ctx.fillStyle = car.color;
  roundRect(ctx, -18, -9, 36, 18, 5);
  ctx.fill();
  // Nose stripe.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(8, -9, 4, 18);
  // Cabin.
  ctx.fillStyle = '#1b2436';
  roundRect(ctx, -6, -6, 12, 12, 3);
  ctx.fill();
  // Spoiler.
  ctx.fillStyle = '#141a28';
  ctx.fillRect(-20, -10, 4, 20);
  // Headlights.
  ctx.fillStyle = '#fff8c0';
  ctx.fillRect(17, -7, 2, 4);
  ctx.fillRect(17, 3, 2, 4);
  // Wheels (front wheels angle with steering).
  ctx.fillStyle = '#0c0c0c';
  const fw = car.steerVisual;
  drawWheel(ctx, 10, -10, fw);
  drawWheel(ctx, 10, 8, fw);
  drawWheel(ctx, -11, -10, 0);
  drawWheel(ctx, -11, 8, 0);

  ctx.restore();
}

function drawWheel(ctx, x, y, steer) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(steer);
  ctx.fillRect(-4, -2, 8, 4);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
