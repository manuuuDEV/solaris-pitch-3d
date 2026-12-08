/**
 * 100% Team-Blind Symmetric Tactical AI:
 * Every AI-controlled player on BOTH Solaris FC and Aurora United executes the exact same
 * positioning, off-ball runs, defensive marking, pressing, tackling, passing, shooting, and GK logic.
 * Zero team-specific buffs, zero user-side penalties.
 */

import { PITCH, FORMATIONS, TACTICS, PHYSICS } from './config.js';

export const AI_STYLES = [
  { id: 'gegenpress', label: 'GEGENPRESS', pressBias: 0.12, holdSec: 0.90, shootRange: 270, slideRisk: 0.05 },
  { id: 'tikitaka', label: 'POSSESSION', pressBias: 0.02, holdSec: 0.78, shootRange: 255, slideRisk: 0.03 },
  { id: 'counter', label: 'WING COUNTER', pressBias: -0.10, holdSec: 1.02, shootRange: 285, slideRisk: 0.04 },
  { id: 'direct', label: 'DIRECT ATTACK', pressBias: 0.08, holdSec: 0.94, shootRange: 295, slideRisk: 0.055 },
];

export function pickMatchAiStyle() {
  return AI_STYLES[Math.floor(Math.random() * AI_STYLES.length)];
}

/**
 * Shared pass velocity calculation used identically by BOTH user passes and AI passes.
 */
export function computePassVelocity(passer, target, aimX, aimY, power, isThroughBall = false) {
  const attackDir = passer.team === 'home' ? 1 : -1;
  let dirX = aimX;
  let dirY = aimY;
  let speed = (isThroughBall ? 305 : 265) + power * 170;

  if (target) {
    const leadTime = isThroughBall ? 0.34 + power * 0.22 : 0.12 + power * 0.16;
    const tx = target.x + target.vx * leadTime + (isThroughBall ? 42 * attackDir : 0);
    const ty = target.y + target.vy * leadTime;
    const dx = tx - passer.x;
    const dy = ty - passer.y;
    const dist = Math.hypot(dx, dy) || 1;
    dirX = dx / dist;
    dirY = dy / dist;
    speed = Math.max(250, Math.min(455, dist * 1.32 + power * 115));
  }

  const vz = isThroughBall && power > 0.62 ? 125 : (power > 0.76 ? 100 : 0);
  return { vx: dirX * speed, vy: dirY * speed, vz };
}

export function computeFormationAnchor(player, formationName, ball, possessionTeam, tacticMode, styleOffset = 0) {
  const slots = FORMATIONS[formationName] || FORMATIONS['2-3-1'];
  const slot = slots[player.slotIndex] || { x: 0.5, y: 0.5 };
  const isHome = player.team === 'home';
  const dir = isHome ? 1 : -1;

  const baseX = isHome
    ? PITCH.left + slot.x * PITCH.width
    : PITCH.right - slot.x * PITCH.width;
  const baseY = PITCH.top + slot.y * PITCH.height;

  if (player.role === 'GK') {
    const goalX = isHome ? PITCH.left + 26 : PITCH.right - 26;
    const ballThreat = isHome
      ? Math.max(0, 1 - (ball.x - PITCH.left) / 400)
      : Math.max(0, 1 - (PITCH.right - ball.x) / 400);
    const stepOut = ballThreat * 20 * dir;
    const goalY = Math.max(
      PITCH.centerY - PITCH.goalHalfHeight + 14,
      Math.min(PITCH.centerY + PITCH.goalHalfHeight - 14, PITCH.centerY + (ball.y - PITCH.centerY) * 0.40),
    );
    return { x: goalX + stepOut, y: goalY };
  }

  const ballShiftX = (ball.x - PITCH.centerX) * 0.44;
  const ballShiftY = (ball.y - PITCH.centerY) * 0.30;
  const tactic = TACTICS[tacticMode] || TACTICS.balanced;
  const attackBias = possessionTeam === player.team ? 54 : -22;
  const push = (tactic.linePush + attackBias + styleOffset) * dir;

  let runBonusX = 0;
  let runBonusY = 0;
  if (possessionTeam === player.team && (player.role === 'ST' || player.role === 'RW' || player.role === 'LW' || player.role === 'CM')) {
    runBonusX = (player.role === 'CM' ? 40 : 74) * dir;
    runBonusY = (player.slotIndex % 2 === 0 ? -1 : 1) * 28;
  }

  const x = Math.max(PITCH.left + 44, Math.min(PITCH.right - 44, baseX + ballShiftX + push + runBonusX));
  const y = Math.max(PITCH.top + 32, Math.min(PITCH.bottom - 32, baseY + ballShiftY + runBonusY));
  return { x, y };
}

export function findBestPassTarget(passer, teammates, opponents, aimX, aimY) {
  let best = null;
  let bestScore = -Infinity;
  const aimMag = Math.hypot(aimX, aimY);
  const ax = aimMag > 0.01 ? aimX / aimMag : Math.cos(passer.facing);
  const ay = aimMag > 0.01 ? aimY / aimMag : Math.sin(passer.facing);

  for (const mate of teammates) {
    if (mate === passer || mate.role === 'GK' || mate.sentOff) continue;
    const dx = mate.x - passer.x;
    const dy = mate.y - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 42 || dist > 540) continue;

    const dot = (dx / dist) * ax + (dy / dist) * ay;
    if (dot < 0.20) continue;

    let laneRisk = 0;
    for (const opp of opponents) {
      if (opp.sentOff) continue;
      const t = Math.max(0, Math.min(1, ((opp.x - passer.x) * dx + (opp.y - passer.y) * dy) / (dist * dist)));
      const px = passer.x + dx * t;
      const py = passer.y + dy * t;
      const clearance = Math.hypot(opp.x - px, opp.y - py);
      if (clearance < 34) laneRisk += (34 - clearance) * 0.045;
    }

    const forwardBonus = passer.team === 'home' ? (dx > 0 ? 0.24 : 0) : (dx < 0 ? 0.24 : 0);
    const distScore = 1 - Math.abs(dist - 215) / 430;
    const score = dot * 1.8 + distScore * 0.72 + forwardBonus - laneRisk;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/**
 * Team-blind AI decision function: identical for Solaris FC and Aurora United.
 */
export function decideAiMove(player, match, dt) {
  if (player.sentOff) return { mx: 0, my: 0, sprint: false, action: null };

  const { ball, players, homeFormation, awayFormation, tacticMode, aiStyle, score, elapsedSec, matchDurationSec } = match;
  const isHome = player.team === 'home';
  const formationName = isHome ? homeFormation : awayFormation;
  const style = aiStyle || AI_STYLES[0];
  const targetGoalX = isHome ? PITCH.right : PITCH.left;
  const teammates = players.filter((p) => p.team === player.team && !p.sentOff);
  const opponents = players.filter((p) => p.team !== player.team && !p.sentOff);
  const possessionTeam = ball.owner ? ball.owner.team : ball.lastTouchTeam;

  // 1. Goalkeeper AI (100% identical for both clubs)
  if (player.role === 'GK') {
    const anchor = computeFormationAnchor(player, formationName, ball, possessionTeam, tacticMode, 0);
    const ballInBox = isHome ? ball.x < PITCH.left + PITCH.penaltyDepth + 30 : ball.x > PITCH.right - PITCH.penaltyDepth - 30;
    const shotHeadingToMyGoal = !ball.owner && (isHome ? ball.vx < -130 : ball.vx > 130);

    let tx = anchor.x;
    let ty = anchor.y;
    let sprint = false;

    if (shotHeadingToMyGoal && ballInBox) {
      const timeToLine = Math.max(0, Math.min(0.7, (player.x - ball.x) / (ball.vx || 1)));
      const predY = ball.y + ball.vy * timeToLine;
      ty = Math.max(
        PITCH.centerY - PITCH.goalHalfHeight - 2,
        Math.min(PITCH.centerY + PITCH.goalHalfHeight + 2, predY),
      );
      tx = isHome ? Math.max(PITCH.left + 14, Math.min(PITCH.left + 40, anchor.x)) : Math.min(PITCH.right - 14, Math.max(PITCH.right - 40, anchor.x));
      sprint = true;

      const dyToShot = predY - player.y;
      if (timeToLine < 0.36 && Math.abs(dyToShot) > 14 && Math.abs(dyToShot) < 74 && player.diveTimer <= 0) {
        return {
          mx: tx - player.x,
          my: dyToShot,
          sprint: true,
          action: { type: 'gkDive', dirY: Math.sign(dyToShot) },
        };
      }
    } else if (!ball.owner && ballInBox && Math.hypot(ball.x - player.x, ball.y - player.y) < 110) {
      tx = ball.x;
      ty = ball.y;
      sprint = true;
    }

    if (ball.owner === player) {
      player.aiHoldTimer = (player.aiHoldTimer || 0) + dt;
      if (player.aiHoldTimer > 0.6) {
        player.aiHoldTimer = 0;
        const forwardX = isHome ? 1 : -1;
        const target = findBestPassTarget(player, teammates, opponents, forwardX, 0);
        if (target) {
          return { mx: forwardX, my: 0, sprint: false, action: { type: 'pass', target, power: 0.58 } };
        }
        return { mx: forwardX, my: 0, sprint: false, action: { type: 'clear', power: 0.78 } };
      }
    }
    return { mx: tx - player.x, my: ty - player.y, sprint, action: null };
  }

  // 2. Identical scoreline urgency for both teams
  const myScore = isHome ? score.home : score.away;
  const oppScore = isHome ? score.away : score.home;
  const trailing = myScore < oppScore;
  const lateGame = elapsedSec > matchDurationSec * 0.65;
  const urgencyPush = trailing ? (lateGame ? 48 : 22) : (myScore > oppScore && lateGame ? -32 : 0);

  // 3. Outfield AI with the ball (identical for both teams)
  if (ball.owner === player) {
    player.aiHoldTimer = (player.aiHoldTimer || 0) + dt;
    const distToGoal = Math.hypot(targetGoalX - player.x, PITCH.centerY - player.y);
    const nearestOpp = opponents.reduce((best, o) => {
      const d = Math.hypot(o.x - player.x, o.y - player.y);
      return d < best.d ? { d, o } : best;
    }, { d: Infinity, o: null });

    if (distToGoal < style.shootRange && player.aiHoldTimer > 0.42) {
      player.aiHoldTimer = 0;
      const aimY = PITCH.centerY + (Math.random() - 0.5) * (PITCH.goalHalfHeight * 1.65);
      return {
        mx: targetGoalX - player.x,
        my: aimY - player.y,
        sprint: false,
        action: { type: 'shoot', aimX: targetGoalX, aimY, power: 0.56 + Math.random() * 0.30 },
      };
    }

    if ((nearestOpp.d < 64 && player.aiHoldTimer > 0.38) || player.aiHoldTimer > style.holdSec) {
      const forwardX = isHome ? 1 : -1;
      const target = findBestPassTarget(player, teammates, opponents, forwardX, (PITCH.centerY - player.y) * 0.004);
      if (target) {
        player.aiHoldTimer = 0;
        return {
          mx: target.x - player.x,
          my: target.y - player.y,
          sprint: false,
          action: { type: 'pass', target, power: 0.44 + Math.random() * 0.30 },
        };
      }
    }

    let dx = targetGoalX - player.x;
    let dy = (PITCH.centerY - player.y) * 0.42;
    if (nearestOpp.o && nearestOpp.d < 88) {
      dx += (player.x - nearestOpp.o.x) * 1.2;
      dy += (player.y - nearestOpp.o.y) * 1.45;
    }
    return { mx: dx, my: dy, sprint: player.stamina > 36 && distToGoal > 180, action: null };
  }

  // 4. 100% IDENTICAL defending, pressing, and loose-ball pursuit for EVERY non-controlled player on BOTH teams!
  const distToBall = Math.hypot(ball.x - player.x, ball.y - player.y);
  const otherAiTeammates = teammates.filter((m) => m !== player && m.role !== 'GK' && m !== match.controlledPlayer);
  const closerAiTeammates = otherAiTeammates.filter((m) => Math.hypot(ball.x - m.x, ball.y - m.y) < distToBall).length;

  const teamHasBall = ball.owner && ball.owner.team === player.team;
  const shouldPress =
    (!teamHasBall && closerAiTeammates === 0) ||
    match.secondPressPlayer === player;

  if (shouldPress) {
    const canTackle = ball.owner && ball.owner.team !== player.team && distToBall < PHYSICS.tackleReach + 2 && player.tackleTimer <= 0;
    let action = null;
    if (canTackle) {
      const allowSlide = player.yellowCards === 0 && distToBall > 22;
      const doSlide = allowSlide && Math.random() < style.slideRisk;
      if (doSlide || Math.random() < 0.24) {
        action = { type: doSlide ? 'slideTackle' : 'tackle' };
      }
    }
    return {
      mx: ball.x - player.x,
      my: ball.y - player.y,
      sprint: distToBall > 55 && player.stamina > 26,
      action,
    };
  }

  // 5. Identical defensive marking & attacking support runs for BOTH teams
  if (possessionTeam && possessionTeam !== player.team) {
    const unmarkedOpp = opponents.find((o) => o.role !== 'GK' && o !== ball.owner && Math.hypot(o.x - player.x, o.y - player.y) < 120);
    if (unmarkedOpp) {
      const goalSideX = isHome ? unmarkedOpp.x - 24 : unmarkedOpp.x + 24;
      return {
        mx: goalSideX - player.x,
        my: unmarkedOpp.y - player.y,
        sprint: Math.hypot(goalSideX - player.x, unmarkedOpp.y - player.y) > 90 && player.stamina > 34,
        action: null,
      };
    }
  }

  const anchor = computeFormationAnchor(player, formationName, ball, possessionTeam, tacticMode, urgencyPush);
  const dx = anchor.x - player.x;
  const dy = anchor.y - player.y;
  const dist = Math.hypot(dx, dy);
  return {
    mx: dist > 12 ? dx : 0,
    my: dist > 12 ? dy : 0,
    sprint: dist > 135 && player.stamina > 42,
    action: null,
  };
}
