/**
 * Intelligent Referee & Foul Evaluation Engine + Expressive On-Pitch Referee + VAR System.
 * Properly detects genuine mistimed tackles, reliably triggers playable Free Kicks / Penalties,
 * enforces Yellow Card cautions (2nd yellow = Red Card ejection), and animates the referee's card sequence.
 */

import { PITCH } from './config.js';

export function isInsidePenaltyBox(x, y, defendingTeam) {
  const inY = Math.abs(y - PITCH.centerY) <= PITCH.penaltyHalfHeight;
  if (!inY) return false;
  if (defendingTeam === 'home') {
    return x <= PITCH.left + PITCH.penaltyDepth;
  }
  return x >= PITCH.right - PITCH.penaltyDepth;
}

export function isDenialOfGoalOpportunity(victim, opponents) {
  const targetGoalX = victim.team === 'home' ? PITCH.right : PITCH.left;
  const distToGoal = Math.hypot(targetGoalX - victim.x, PITCH.centerY - victim.y);
  if (distToGoal > 265) return false;

  const covering = opponents.filter((o) => {
    if (o.role === 'GK' || o.sentOff) return false;
    return victim.team === 'home' ? o.x > victim.x + 14 : o.x < victim.x - 14;
  }).length;
  return covering === 0;
}

export function evaluateTackleDecision({ tackler, victim, ball, isSlide, players, timeSinceLastFoul = 99 }) {
  const ballDist = Math.hypot(ball.x - tackler.x, ball.y - tackler.y);
  const victimDist = Math.hypot(victim.x - tackler.x, victim.y - tackler.y);

  const tx = Math.cos(tackler.facing);
  const ty = Math.sin(tackler.facing);
  const vx = Math.cos(victim.facing);
  const vy = Math.sin(victim.facing);
  const fromBehindDot = tx * vx + ty * vy;
  const fromBehind = fromBehindDot > 0.42;

  const closingSpeed = Math.hypot(tackler.vx - victim.vx, tackler.vy - victim.vy);
  const hitBallFirst = ballDist <= victimDist + (isSlide ? 1 : 9);

  // Clean ball-first challenge is fair play unless reckless slide from straight behind
  if (hitBallFirst && !(isSlide && fromBehind && closingSpeed > 185)) {
    return {
      foul: false,
      severity: 10,
      card: 'none',
      restart: null,
      varCheck: false,
      reason: 'Clean ball-first tackle',
      spot: { x: victim.x, y: victim.y },
    };
  }

  // Normal standing tackles are physical unless late from behind
  if (!isSlide && (!fromBehind || closingSpeed < 120 || timeSinceLastFoul < 10)) {
    return {
      foul: false,
      severity: 20,
      card: 'none',
      restart: null,
      varCheck: false,
      reason: 'Fair shoulder-to-shoulder play',
      spot: { x: victim.x, y: victim.y },
    };
  }

  // Severity score (0..100) tuned for realistic slower tempo
  let severity = 0;
  if (!hitBallFirst) severity += 30;
  if (isSlide) severity += 26;
  if (fromBehind) severity += 24;
  severity += Math.min(22, (closingSpeed / 220) * 22);

  const foulThreshold = timeSinceLastFoul < 9 ? 66 : 46;
  if (severity < foulThreshold) {
    return {
      foul: false,
      severity: Math.round(severity),
      card: 'none',
      restart: null,
      varCheck: false,
      reason: 'Play on — advantage',
      spot: { x: victim.x, y: victim.y },
    };
  }

  const inBox = isInsidePenaltyBox(victim.x, victim.y, tackler.team);
  const opponents = players.filter((p) => p.team === tackler.team);
  const dogso = isDenialOfGoalOpportunity(victim, opponents);

  let card = 'none';
  let reason = fromBehind ? 'Late challenge from behind' : isSlide ? 'Mistimed sliding tackle' : 'Trip on ball carrier';

  if (severity >= 82 || (dogso && isSlide && fromBehind)) {
    card = 'red';
    reason = dogso ? 'DOGSO — Last-defender foul' : 'Serious foul play (reckless lunge from behind)';
  } else if (severity >= 54 || (isSlide && !hitBallFirst)) {
    card = 'yellow';
    reason = fromBehind ? 'Unsporting foul from behind' : 'Reckless sliding tackle — yellow card';
  }

  if (card === 'yellow' && tackler.yellowCards >= 1) {
    card = 'red';
    reason = 'Second yellow card — player sent off';
  }

  const varCheck = inBox || card === 'red';

  return {
    foul: true,
    severity: Math.round(severity),
    card,
    restart: inBox ? 'penalty' : 'free_kick',
    varCheck,
    reason,
    spot: { x: victim.x, y: victim.y },
    metrics: {
      angle: fromBehind ? 'FROM BEHIND' : 'SIDE / FRONT',
      contact: hitBallFirst ? 'BALL + FOLLOW-THROUGH' : 'PLAYER FIRST',
      zone: inBox ? 'PENALTY AREA' : 'OUTFIELD',
      speedKmh: Math.round(14 + (closingSpeed / 200) * 18),
    },
  };
}

export class MatchReferee {
  constructor() {
    this.x = PITCH.centerX;
    this.y = PITCH.centerY - 90;
    this.vx = 0;
    this.vy = 0;
    this.facing = Math.PI * 0.5;
    this.stridePhase = 0;
    this.showingCard = 'none'; // 'none' | 'whistle' | 'yellow' | 'red' | 'var'
    this.cardTimer = 0;
    this.cardRaiseProgress = 0;
    this.targetX = this.x;
    this.targetY = this.y;
  }

  update(dt, ball, foulSpot = null) {
    if (this.cardTimer > 0) {
      this.cardTimer = Math.max(0, this.cardTimer - dt);
      if (this.showingCard === 'yellow' || this.showingCard === 'red') {
        this.cardRaiseProgress = Math.min(1, this.cardRaiseProgress + dt * 3.4);
      }
      if (this.cardTimer === 0) {
        this.showingCard = 'none';
        this.cardRaiseProgress = 0;
      }
    } else {
      this.cardRaiseProgress = Math.max(0, this.cardRaiseProgress - dt * 4);
    }

    if (foulSpot) {
      this.targetX = foulSpot.x - 26;
      this.targetY = foulSpot.y - 22;
    } else {
      const desiredX = PITCH.centerX + (ball.x - PITCH.centerX) * 0.72;
      const sideOffset = ball.y > PITCH.centerY ? -105 : 105;
      this.targetX = Math.max(PITCH.left + 60, Math.min(PITCH.right - 60, desiredX));
      this.targetY = Math.max(PITCH.top + 40, Math.min(PITCH.bottom - 40, ball.y + sideOffset));
    }

    const dx = this.targetX - this.x;
    const dy = this.targetY - this.y;
    const dist = Math.hypot(dx, dy);
    const speed = foulSpot ? 175 : 115;

    if (dist > 8) {
      this.vx = (dx / dist) * Math.min(speed, dist * 3.5);
      this.vy = (dy / dist) * Math.min(speed, dist * 3.5);
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.facing = Math.atan2(this.vy, this.vx);
      this.stridePhase += Math.hypot(this.vx, this.vy) * dt * 0.065;
    } else {
      this.vx *= 0.8;
      this.vy *= 0.8;
      const lookX = foulSpot ? foulSpot.x : ball.x;
      const lookY = foulSpot ? foulSpot.y : ball.y;
      this.facing = Math.atan2(lookY - this.y, lookX - this.x);
    }
  }

  showSignal(type, duration = 2.6) {
    this.showingCard = type;
    this.cardTimer = duration;
    this.cardRaiseProgress = type === 'yellow' || type === 'red' ? 0.05 : 0;
  }
}
