/**
 * Realistic 3D-coupled soccer physics with symmetric swept goal-line detection on BOTH ends
 * (works identically for carried/dribbled goals, ground shots, and rising top-corner volleys).
 */

import { PITCH, PHYSICS } from './config.js';

export function createBall() {
  return {
    x: PITCH.centerX,
    y: PITCH.centerY,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
    topspin: 0,
    angle: 0,
    rollX: 0,
    rollZ: 0,
    owner: null,
    lastTouchTeam: null,
    lastTouchPlayer: null,
    pickupCooldown: 0,
    trail: [],
    netRipple: { side: null, timer: 0, impactY: PITCH.centerY },
  };
}

export function launchBall(ball, { vx, vy, vz = 0, spin = 0, topspin = 0, kicker = null }) {
  ball.owner = null;
  ball.vx = vx;
  ball.vy = vy;
  ball.vz = vz;
  ball.spin = spin;
  ball.topspin = topspin !== 0 ? topspin : (vz > 105 ? 0.52 : -0.12);
  ball.pickupCooldown = 0.16;
  if (kicker) {
    ball.lastTouchTeam = kicker.team;
    ball.lastTouchPlayer = kicker;
  }
}

/**
 * Symmetric goal-line crossing check used for BOTH free and dribbled balls on BOTH ends.
 */
function checkGoalLineCrossing(ball, prevX) {
  const goalTop = PITCH.centerY - PITCH.goalHalfHeight;
  const goalBottom = PITCH.centerY + PITCH.goalHalfHeight;
  const maxGoalZ = PITCH.goalCrossbarZ + 10;

  // Check RIGHT goal (Home / Solaris FC scores)
  if (ball.x >= PITCH.right - 1 || (prevX < PITCH.right && ball.x >= PITCH.right - 1)) {
    const t = ball.x !== prevX ? Math.max(0, Math.min(1, (PITCH.right - prevX) / (ball.x - prevX))) : 1;
    const crossY = ball.y + (t - 1) * (ball.vy * 0.016);
    if (crossY >= goalTop + 2 && crossY <= goalBottom - 2 && ball.z <= maxGoalZ) {
      ball.owner = null;
      ball.netRipple = { side: 'right', timer: 1.8, impactY: crossY };
      ball.x = Math.min(PITCH.right + PITCH.goalDepth - 7, Math.max(PITCH.right + 10, ball.x));
      ball.vx *= 0.22;
      ball.vy *= 0.30;
      return { type: 'goal', scoringTeam: 'home' };
    }
  }

  // Check LEFT goal (Away / Aurora United scores)
  if (ball.x <= PITCH.left + 1 || (prevX > PITCH.left && ball.x <= PITCH.left + 1)) {
    const t = ball.x !== prevX ? Math.max(0, Math.min(1, (PITCH.left - prevX) / (ball.x - prevX))) : 1;
    const crossY = ball.y + (t - 1) * (ball.vy * 0.016);
    if (crossY >= goalTop + 2 && crossY <= goalBottom - 2 && ball.z <= maxGoalZ) {
      ball.owner = null;
      ball.netRipple = { side: 'left', timer: 1.8, impactY: crossY };
      ball.x = Math.max(PITCH.left - PITCH.goalDepth + 7, Math.min(PITCH.left - 10, ball.x));
      ball.vx *= 0.22;
      ball.vy *= 0.30;
      return { type: 'goal', scoringTeam: 'away' };
    }
  }

  return null;
}

export function stepBallPhysics(ball, dt, callbacks = {}) {
  if (ball.pickupCooldown > 0) {
    ball.pickupCooldown = Math.max(0, ball.pickupCooldown - dt);
  }
  if (ball.netRipple.timer > 0) {
    ball.netRipple.timer = Math.max(0, ball.netRipple.timer - dt);
  }

  const prevX = ball.x;
  const prevY = ball.y;

  // Soft-tether stride dribble physics (also checks goal-line crossing if ball is walked into net!)
  if (ball.owner) {
    const p = ball.owner;
    const speed = Math.hypot(p.vx, p.vy);
    const sprintPush = speed > 140 ? 4.5 : 1.5;
    const fatigueTouch = (1 - p.stamina / 100) * 3.0;
    const strideTap = Math.max(0, Math.sin(p.stridePhase * 2.1)) * (2.4 + sprintPush * 0.35);
    const desiredDist = PHYSICS.playerRadius + PHYSICS.ballRadius + 2.5 + sprintPush + fatigueTouch + strideTap;
    const targetX = p.x + Math.cos(p.facing) * desiredDist;
    const targetY = p.y + Math.sin(p.facing) * desiredDist;

    const stiffness = Math.min(1, 20 * dt);
    ball.x += (targetX - ball.x) * stiffness;
    ball.y += (targetY - ball.y) * stiffness;
    ball.z = 0;
    ball.vx = (ball.x - prevX) / Math.max(0.001, dt);
    ball.vy = (ball.y - prevY) / Math.max(0.001, dt);
    ball.vz = 0;
    ball.spin *= 0.85;
    ball.topspin = 0;

    const dx = ball.x - prevX;
    const dy = ball.y - prevY;
    ball.rollZ -= dx / Math.max(4, PHYSICS.ballRadius);
    ball.rollX += dy / Math.max(4, PHYSICS.ballRadius);
    ball.angle += Math.hypot(dx, dy) * 0.14;
    updateBallTrail(ball);

    // Allow walking/dribbling the ball cleanly across either goal line!
    return checkGoalLineCrossing(ball, prevX);
  }

  const speed2d = Math.hypot(ball.vx, ball.vy);
  const speed3d = Math.hypot(speed2d, ball.vz);

  // 1. Quadratic aerodynamic drag in air
  if (ball.z > 0.5 && speed3d > 5) {
    const dragDecel = (PHYSICS.aeroDragCoeff || 0.00055) * speed3d * dt;
    const factor = Math.max(0.86, 1 - dragDecel);
    ball.vx *= factor;
    ball.vy *= factor;
    ball.vz *= factor;
  }

  // 2. Lateral Magnus curve & topspin dip
  if (speed2d > 30) {
    if (Math.abs(ball.spin) > 0.01) {
      const nx = -ball.vy / speed2d;
      const ny = ball.vx / speed2d;
      const curveAccel = ball.spin * PHYSICS.spinCurveStrength * Math.min(speed2d, 520);
      ball.vx += nx * curveAccel * dt;
      ball.vy += ny * curveAccel * dt;
      ball.spin *= Math.pow(0.48, dt);
    }
    if (ball.z > 2 && Math.abs(ball.topspin) > 0.01) {
      const dipAccel = ball.topspin * (PHYSICS.topspinDipStrength || 1.75) * Math.min(speed2d, 460) * 0.35;
      ball.vz -= dipAccel * dt;
      ball.topspin *= Math.pow(0.7, dt);
    }
  }

  // Integrate 3D position
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;

  // 3. Vertical gravity & spin-coupled turf bounce
  if (ball.z > 0 || ball.vz > 0) {
    ball.vz -= PHYSICS.gravity * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      if (Math.abs(ball.vz) > 45) {
        ball.vz = -ball.vz * PHYSICS.bounceRestitution;
        const spinKick = 1 + Math.max(-0.18, Math.min(0.14, ball.topspin * 0.16));
        ball.vx *= 0.89 * spinKick;
        ball.vy *= 0.89 * spinKick;
        ball.topspin *= 0.4;
      } else {
        ball.vz = 0;
      }
    }
  }

  // 4. Grass rolling friction
  if (ball.z <= 0.1 && speed2d > 0.5) {
    const rollDecel = (PHYSICS.turfRollFriction || 96) * dt;
    const newSpeed = Math.max(0, speed2d - rollDecel) * Math.pow(PHYSICS.groundDrag, dt * 60);
    const ratio = newSpeed / speed2d;
    ball.vx *= ratio;
    ball.vy *= ratio;
    if (newSpeed < 3.5) {
      ball.vx = 0;
      ball.vy = 0;
    }
  }

  ball.rollZ -= (ball.x - prevX) / Math.max(4, PHYSICS.ballRadius);
  ball.rollX += (ball.y - prevY) / Math.max(4, PHYSICS.ballRadius);
  ball.angle += speed2d * dt * 0.11;
  updateBallTrail(ball);

  // 5. Post collisions on BOTH goals symmetrically
  const goalTop = PITCH.centerY - PITCH.goalHalfHeight;
  const goalBottom = PITCH.centerY + PITCH.goalHalfHeight;
  const posts = [
    { x: PITCH.left, y: goalTop },
    { x: PITCH.left, y: goalBottom },
    { x: PITCH.right, y: goalTop },
    { x: PITCH.right, y: goalBottom },
  ];
  for (const post of posts) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const dist = Math.hypot(dx, dy);
    const minDist = PHYSICS.ballRadius + 4;
    if (dist < minDist && dist > 0.001 && ball.z <= PITCH.goalCrossbarZ + 6) {
      const nx = dx / dist;
      const ny = dy / dist;
      ball.x = post.x + nx * minDist;
      ball.y = post.y + ny * minDist;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx = (ball.vx - 2 * dot * nx) * 0.78;
        ball.vy = (ball.vy - 2 * dot * ny) * 0.78;
        callbacks.onPostHit?.();
      }
    }
  }

  // 6. Symmetric Goal-Line Crossing Check on BOTH ends!
  const goalEvent = checkGoalLineCrossing(ball, prevX);
  if (goalEvent) return goalEvent;

  // 7. Endline rebounds ONLY outside the open goal mouth (or above crossbar) so balls enter BOTH nets cleanly!
  const inMouth = ball.y > goalTop + 2 && ball.y < goalBottom - 2;
  const underBar = ball.z <= PITCH.goalCrossbarZ + 10;
  if (ball.x < PITCH.left + PHYSICS.ballRadius && !(inMouth && underBar)) {
    if (inMouth && ball.z > PITCH.goalCrossbarZ + 10 && ball.z < PITCH.goalCrossbarZ + 20) {
      ball.vx = Math.abs(ball.vx) * 0.65;
      ball.vz = Math.abs(ball.vz) * 0.4 + 60;
      ball.x = PITCH.left + PHYSICS.ballRadius;
      callbacks.onPostHit?.();
    } else {
      ball.x = PITCH.left + PHYSICS.ballRadius;
      ball.vx = Math.abs(ball.vx) * 0.68;
    }
  } else if (ball.x > PITCH.right - PHYSICS.ballRadius && !(inMouth && underBar)) {
    if (inMouth && ball.z > PITCH.goalCrossbarZ + 10 && ball.z < PITCH.goalCrossbarZ + 20) {
      ball.vx = -Math.abs(ball.vx) * 0.65;
      ball.vz = Math.abs(ball.vz) * 0.4 + 60;
      ball.x = PITCH.right - PHYSICS.ballRadius;
      callbacks.onPostHit?.();
    } else {
      ball.x = PITCH.right - PHYSICS.ballRadius;
      ball.vx = -Math.abs(ball.vx) * 0.68;
    }
  }

  // 8. Touchlines
  if (ball.y < PITCH.top + PHYSICS.ballRadius) {
    ball.y = PITCH.top + PHYSICS.ballRadius;
    ball.vy = Math.abs(ball.vy) * 0.72;
  } else if (ball.y > PITCH.bottom - PHYSICS.ballRadius) {
    ball.y = PITCH.bottom - PHYSICS.ballRadius;
    ball.vy = -Math.abs(ball.vy) * 0.72;
  }

  return null;
}

function updateBallTrail(ball) {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 210 || ball.z > 7) {
    ball.trail.push({ x: ball.x, y: ball.y, z: ball.z, alpha: 0.76 });
    if (ball.trail.length > 16) ball.trail.shift();
  } else if (ball.trail.length > 0) {
    ball.trail.shift();
  }
  for (const pt of ball.trail) {
    pt.alpha *= 0.88;
  }
}

export function stepPlayerKinematics(player, moveX, moveY, sprinting, hasBall, dt) {
  if (player.tackleTimer > 0) player.tackleTimer = Math.max(0, player.tackleTimer - dt);
  if (player.stunTimer > 0) player.stunTimer = Math.max(0, player.stunTimer - dt);

  const mag = Math.hypot(moveX, moveY);
  const nx = mag > 0.01 ? moveX / mag : 0;
  const ny = mag > 0.01 ? moveY / mag : 0;
  const wantsSprint = sprinting && mag > 0.1 && player.stamina > 8;

  if (wantsSprint) {
    player.stamina = Math.max(0, player.stamina - PHYSICS.staminaDrainSprint * dt);
  } else if (mag > 0.1) {
    player.stamina = Math.min(100, player.stamina + PHYSICS.staminaRecoverWalk * dt);
  } else {
    player.stamina = Math.min(100, player.stamina + PHYSICS.staminaRecoverIdle * dt);
  }

  const fatigueFactor = 0.75 + 0.25 * (player.stamina / 100);
  let maxSpeed = (PHYSICS.baseRunSpeed + (wantsSprint ? PHYSICS.sprintBonus : 0)) * fatigueFactor;
  if (player.role === 'GK') maxSpeed *= 0.88;
  if (hasBall) maxSpeed *= PHYSICS.dribbleSpeedFactor;
  if (player.stunTimer > 0) maxSpeed *= 0.35;

  if (player.slideAnimTimer > 0) {
    const slideDecay = Math.pow(0.92, dt * 60);
    player.vx *= slideDecay;
    player.vy *= slideDecay;
  } else {
    const targetVx = nx * maxSpeed;
    const targetVy = ny * maxSpeed;
    const accel = (wantsSprint ? 8.5 : 11.8) * dt;
    player.vx += (targetVx - player.vx) * Math.min(1, accel);
    player.vy += (targetVy - player.vy) * Math.min(1, accel);
  }

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  const padX = player.role === 'GK' ? 4 : 10;
  player.x = Math.max(PITCH.left - padX, Math.min(PITCH.right + padX, player.x));
  player.y = Math.max(PITCH.top - 10, Math.min(PITCH.bottom + 10, player.y));

  const speed = Math.hypot(player.vx, player.vy);
  if (speed > 10 && player.slideAnimTimer <= 0) {
    const targetAngle = Math.atan2(player.vy, player.vx);
    let diff = targetAngle - player.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    player.facing += diff * Math.min(1, 14 * dt);
    player.stridePhase += speed * dt * 0.072;
  }
}

export function resolvePlayerSeparation(players) {
  const minDist = PHYSICS.playerRadius * 2.08;
  const impulseK = PHYSICS.shoulderImpulse || 0.38;
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.001 && dist < minDist) {
        const push = (minDist - dist) * 0.52;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const relAlongNormal = rvx * nx + rvy * ny;
        if (relAlongNormal < 0) {
          const massA = 0.8 + (a.stamina / 100) * 0.4;
          const massB = 0.8 + (b.stamina / 100) * 0.4;
          const jImp = -(1 + impulseK) * relAlongNormal / (1 / massA + 1 / massB);
          a.vx -= (jImp / massA) * nx;
          a.vy -= (jImp / massA) * ny;
          b.vx += (jImp / massB) * nx;
          b.vy += (jImp / massB) * ny;
        }
      }
    }
  }
}
