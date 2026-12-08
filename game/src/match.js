/**
 * Match state machine: pre-match team selection (Solaris FC or Aurora United),
 * balanced symmetric play, responsive diving goalkeeper saves for both clubs,
 * intelligent referee & VAR foul system with enforced yellow/red card ejections.
 */

import { PITCH, CLUBS, FORMATIONS, PHYSICS } from './config.js';
import { createBall, launchBall, stepBallPhysics, stepPlayerKinematics, resolvePlayerSeparation } from './physics.js';
import { decideAiMove, findBestPassTarget, pickMatchAiStyle, computePassVelocity } from './ai.js';
import { MatchReferee, evaluateTackleDecision } from './referee.js';

export class MatchEngine {
  constructor(audio, crowd) {
    this.audio = audio;
    this.crowd = crowd;
    this.referee = new MatchReferee();
    this.aiStyle = pickMatchAiStyle();

    this.state = 'title';
    this.userTeam = 'home'; // 'home' (Solaris FC) or 'away' (Aurora United)
    this.homeFormation = '2-3-1';
    this.awayFormation = '2-3-1';
    this.tacticMode = 'balanced';
    this.matchDurationSec = 120;
    this.elapsedSec = 0;
    this.lastFoulElapsed = -30;
    this.half = 1;
    this.score = { home: 0, away: 0 };
    this.goalBanner = null;
    this.varBanner = null;
    this.foulState = null;
    this.setPieceSpot = null;
    this.vfxBursts = [];
    this.celebrationTimer = 0;
    this.celebratingScorer = null;
    this.celebrationMates = [];
    this.halftimeTimer = 0;
    this.screenShake = 0;
    this.hitStopTimer = 0;

    this.ball = createBall();
    this.players = [];
    this.controlledPlayer = null;
    this.secondPressPlayer = null;
    this.passPreviewTarget = null;
    this.passAssistTimer = 0;
    this.shotPreviewArc = null;

    this.stats = this.createEmptyStats();
    this.spawnTeams();
    this.resetKickoff('home');
  }

  createEmptyStats() {
    return {
      possessionSec: { home: 1, away: 1 },
      shots: { home: 0, away: 0 },
      shotsOnTarget: { home: 0, away: 0 },
      passesAttempted: { home: 0, away: 0 },
      passesCompleted: { home: 0, away: 0 },
      tacklesWon: { home: 0, away: 0 },
      fouls: { home: 0, away: 0 },
      yellowCards: { home: 0, away: 0 },
      redCards: { home: 0, away: 0 },
      saves: { home: 0, away: 0 },
      xg: { home: 0, away: 0 },
      scorers: [],
      pendingPassTeam: null,
    };
  }

  spawnTeams() {
    this.players = [];
    for (const side of ['home', 'away']) {
      const club = CLUBS[side];
      club.roster.forEach((entry, idx) => {
        this.players.push({
          id: `${side}-${idx}`,
          team: side,
          slotIndex: idx,
          num: entry.num,
          name: entry.name,
          role: entry.role,
          x: PITCH.centerX,
          y: PITCH.centerY,
          vx: 0,
          vy: 0,
          facing: side === 'home' ? 0 : Math.PI,
          stamina: 100,
          stridePhase: idx * 0.9,
          tackleTimer: 0,
          stunTimer: 0,
          kickAnimTimer: 0,
          slideAnimTimer: 0,
          diveTimer: 0,
          diveDirY: 0,
          celebrateMode: null,
          yellowCards: 0,
          sentOff: false,
          aiHoldTimer: 0,
          goals: 0,
        });
      });
    }
    this.controlledPlayer = this.players.find((p) => p.team === this.userTeam && p.role === 'ST');
  }

  startNewMatch(formation = '2-3-1', durationSec = this.matchDurationSec, userTeam = this.userTeam) {
    this.userTeam = userTeam;
    if (userTeam === 'home') {
      this.homeFormation = formation;
      this.awayFormation = '2-3-1';
    } else {
      this.awayFormation = formation;
      this.homeFormation = '2-3-1';
    }
    this.matchDurationSec = durationSec;
    this.aiStyle = pickMatchAiStyle();
    this.elapsedSec = 0;
    this.lastFoulElapsed = -30;
    this.half = 1;
    this.score = { home: 0, away: 0 };
    this.stats = this.createEmptyStats();
    this.goalBanner = null;
    this.varBanner = null;
    this.foulState = null;
    this.setPieceSpot = null;
    this.vfxBursts = [];
    this.referee = new MatchReferee();
    this.state = 'playing';
    this.spawnTeams();
    this.resetKickoff(userTeam);
    this.audio.playWhistle('short');
    this.crowd.triggerExcitement(0.45);
  }

  resetKickoff(kickoffTeam) {
    this.ball = createBall();
    for (const p of this.players) {
      if (p.sentOff) continue;
      const slots = FORMATIONS[p.team === 'home' ? this.homeFormation : this.awayFormation] || FORMATIONS['2-3-1'];
      const slot = slots[p.slotIndex];
      const isHome = p.team === 'home';
      const clampedX = Math.min(0.46, slot.x * 0.72);
      p.x = isHome ? PITCH.left + clampedX * PITCH.width : PITCH.right - clampedX * PITCH.width;
      p.y = PITCH.top + slot.y * PITCH.height;
      p.vx = 0;
      p.vy = 0;
      p.facing = isHome ? 0 : Math.PI;
      p.stunTimer = 0;
      p.tackleTimer = 0;
      p.slideAnimTimer = 0;
      p.kickAnimTimer = 0;
      p.diveTimer = 0;
      if (p.role === 'ST' && p.team === kickoffTeam) {
        p.x = PITCH.centerX + (isHome ? -18 : 18);
        p.y = PITCH.centerY;
      }
    }
    this.controlledPlayer = this.players.find((p) => p.team === this.userTeam && !p.sentOff && p.role !== 'GK');
  }

  getDisplayMinute() {
    const progress = Math.min(1, this.elapsedSec / Math.max(1, this.matchDurationSec));
    const totalGameSec = Math.floor(progress * 90 * 60);
    const mins = Math.floor(totalGameSec / 60);
    const secs = totalGameSec % 60;
    return {
      mins,
      secs,
      formatted: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
      halfLabel: this.state === 'fulltime' ? 'FT' : this.half === 1 ? '1ST' : '2ND',
    };
  }

  update(dt, input) {
    this.crowd.update(dt);
    for (let i = this.vfxBursts.length - 1; i >= 0; i--) { this.vfxBursts[i].age += dt; if (this.vfxBursts[i].age >= this.vfxBursts[i].maxAge) this.vfxBursts.splice(i, 1); }
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 2.5);
    if (this.passAssistTimer > 0) this.passAssistTimer = Math.max(0, this.passAssistTimer - dt);
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }

    for (const p of this.players) {
      if (p.kickAnimTimer > 0) p.kickAnimTimer = Math.max(0, p.kickAnimTimer - dt);
      if (p.slideAnimTimer > 0) p.slideAnimTimer = Math.max(0, p.slideAnimTimer - dt);
      if (p.diveTimer > 0) p.diveTimer = Math.max(0, p.diveTimer - dt);
    }

    if (this.state === 'title' || this.state === 'fulltime') {
      return;
    }

    if (this.state === 'foul_stop' || this.state === 'var_review') {
      this.foulState.timer -= dt;
      this.referee.update(dt, this.ball, this.foulState.decision.spot);
      if (this.state === 'var_review' && this.foulState.timer <= 1.2 && !this.foulState.resolved) {
        this.foulState.resolved = true;
        this.applyCardAndVerdict(this.foulState);
      }
      if (this.foulState.timer <= 0) {
        this.setupSetPieceRestart(this.foulState);
        this.foulState = null;
    this.setPieceSpot = null;
    this.vfxBursts = [];
        this.varBanner = null;
        this.state = 'playing';
        this.audio.playWhistle('short');
      }
      return;
    }

    if (this.state === 'goal') {
      this.celebrationTimer -= dt;
      this.referee.update(dt, { x: PITCH.centerX, y: PITCH.centerY });
      stepBallPhysics(this.ball, dt * 0.25);
      if (this.celebratingScorer) {
        const sc = this.celebratingScorer;
        const targetX = sc.team === 'home' ? Math.min(PITCH.right - 90, sc.x + 12) : Math.max(PITCH.left + 90, sc.x - 12);
        const targetY = sc.y < PITCH.centerY ? PITCH.top + 48 : PITCH.bottom - 48;
        stepPlayerKinematics(sc, targetX - sc.x, targetY - sc.y, this.celebrationTimer > 1.2, false, dt);
        for (const mate of this.celebrationMates) {
          stepPlayerKinematics(mate, sc.x - mate.x, sc.y - mate.y, true, false, dt);
        }
      }
      if (this.celebrationTimer <= 0) {
        this.goalBanner = null;
        this.celebratingScorer = null;
        this.celebrationMates = [];
        for (const p of this.players) p.celebrateMode = null;
        this.state = 'playing';
        const conceding = this.lastGoalTeam === 'home' ? 'away' : 'home';
        this.resetKickoff(conceding);
        this.audio.playWhistle('short');
      }
      return;
    }

    if (this.state === 'halftime') {
      this.halftimeTimer -= dt;
      if (this.halftimeTimer <= 0) {
        this.half = 2;
        this.state = 'playing';
        this.resetKickoff(this.userTeam === 'home' ? 'away' : 'home');
        this.audio.playWhistle('short');
      }
      return;
    }

    this.elapsedSec += dt;
    if (this.half === 1 && this.elapsedSec >= this.matchDurationSec * 0.5) {
      this.state = 'halftime';
      this.halftimeTimer = 1.6;
      this.audio.playWhistle('halftime');
      for (const p of this.players) p.stamina = Math.min(100, p.stamina + 35);
      return;
    }
    if (this.elapsedSec >= this.matchDurationSec) {
      this.elapsedSec = this.matchDurationSec;
      this.state = 'fulltime';
      this.audio.playWhistle('fulltime');
      this.crowd.triggerExcitement(0.85);
      return;
    }

    const possTeam = this.ball.owner ? this.ball.owner.team : this.ball.lastTouchTeam;
    if (possTeam === 'home' || possTeam === 'away') {
      this.stats.possessionSec[possTeam] += dt;
    }

    this.handleUserInput(dt, input);
    this.updateAllPlayers(dt, input);
    resolvePlayerSeparation(this.players.filter((p) => !p.sentOff));
    this.handleBallPickupAndIntercepts();
    this.referee.update(dt, this.ball);
    if (this.ball.x < PITCH.left + PITCH.penaltyDepth + 20 || this.ball.x > PITCH.right - PITCH.penaltyDepth - 20) { if (this.crowd.mood === 'calm') this.crowd.setMood('anticipation', 0.6); }

    const event = stepBallPhysics(this.ball, dt, {
      onPostHit: () => {
        this.audio.playPostClang();
        this.crowd.triggerExcitement(0.82);
        this.crowd.setMood('near_miss', 1.6);
        this.screenShake = 0.4;
      },
    });

    if (event && event.type === 'goal') {
      this.handleGoalScored(event.scoringTeam);
    }
  }

  handleUserInput(dt, input) {
    input.update(dt);
    const actions = input.consumeActions();
    for (const act of actions) {
      if (act.type === 'switch') this.switchControlledPlayer();
      if (act.type === 'tactic') this.tacticMode = act.mode;
      if (act.type === 'toggleMute') this.audio.setMuted(!this.audio.muted);
      if (act.type === 'passOrTackle') {
        if (this.ball.owner === this.controlledPlayer) {
          this.executeUserPass(act.power, input, false);
        } else {
          this.executeTackle(this.controlledPlayer, false);
        }
      }
      if (act.type === 'throughBall' && this.ball.owner === this.controlledPlayer) {
        this.executeUserPass(Math.max(0.55, act.power), input, true);
      }
      if (act.type === 'slideTackle' && this.ball.owner !== this.controlledPlayer) {
        this.executeTackle(this.controlledPlayer, true);
      }
      if (act.type === 'shoot' && this.ball.owner === this.controlledPlayer) {
        this.executeUserShot(act.power, input);
      }
    }

    if (this.ball.owner && this.ball.owner.team === this.userTeam && this.ball.owner.role !== 'GK' && !this.ball.owner.sentOff) {
      this.controlledPlayer = this.ball.owner;
    }

    if (input.isPressing() && (!this.ball.owner || this.ball.owner.team !== this.userTeam)) {
      const candidates = this.players.filter(
        (p) => p.team === this.userTeam && p.role !== 'GK' && !p.sentOff && p !== this.controlledPlayer,
      );
      candidates.sort((a, b) => Math.hypot(a.x - this.ball.x, a.y - this.ball.y) - Math.hypot(b.x - this.ball.x, b.y - this.ball.y));
      this.secondPressPlayer = candidates[0] || null;
    } else {
      this.secondPressPlayer = null;
    }

    if (this.ball.owner === this.controlledPlayer) {
      const aim = this.getAimVector(this.controlledPlayer, input);
      const teammates = this.players.filter((p) => p.team === this.userTeam && !p.sentOff);
      const opponents = this.players.filter((p) => p.team !== this.userTeam && !p.sentOff);
      this.passPreviewTarget = findBestPassTarget(this.controlledPlayer, teammates, opponents, aim.x, aim.y);
      this.shotPreviewArc = input.chargingShot
        ? { aimX: aim.x, aimY: aim.y, power: input.shotCharge }
        : null;
    } else {
      this.passPreviewTarget = null;
    this.passAssistTimer = 0;
      this.shotPreviewArc = null;
    }
  }

  getAimVector(player, input) {
    if (input.mouse.active) {
      const dx = input.mouse.x - player.x;
      const dy = input.mouse.y - player.y;
      const mag = Math.hypot(dx, dy);
      if (mag > 8) return { x: dx / mag, y: dy / mag };
    }
    const mv = input.getMoveVector();
    const mag = Math.hypot(mv.x, mv.y);
    if (mag > 0.1) return { x: mv.x / mag, y: mv.y / mag };
    return { x: Math.cos(player.facing), y: Math.sin(player.facing) };
  }

  switchControlledPlayer() {
    const candidates = this.players.filter((p) => p.team === this.userTeam && p.role !== 'GK' && !p.sentOff);
    candidates.sort((a, b) => Math.hypot(a.x - this.ball.x, a.y - this.ball.y) - Math.hypot(b.x - this.ball.x, b.y - this.ball.y));
    if (candidates[0] === this.controlledPlayer && candidates[1]) {
      this.controlledPlayer = candidates[1];
    } else if (candidates[0]) {
      this.controlledPlayer = candidates[0];
    }
  }

  executeUserPass(power, input, isThroughBall = false) {
    const p = this.controlledPlayer;
    p.kickAnimTimer = 0.28;
    const aim = this.getAimVector(p, input);
    const target = this.passPreviewTarget;
    const vel = computePassVelocity(p, target, aim.x, aim.y, power, isThroughBall);
    launchBall(this.ball, { vx: vel.vx, vy: vel.vy, vz: vel.vz, spin: 0, kicker: p });
    this.stats.passesAttempted[p.team] += 1;
    this.stats.pendingPassTeam = p.team;
    this.setPieceSpot = null;
    this.vfxBursts.push({ x: p.x, y: p.y, color: '#fde047', age: 0, maxAge: 0.32 });
    this.audio.playKick(power * 0.72, vel.vz > 0);
    if (target) {
      this.controlledPlayer = target;
      this.passAssistTimer = 0.45;
    }
  }

  executeUserShot(power, input) {
    const p = this.controlledPlayer;
    p.kickAnimTimer = 0.36;
    const aim = this.getAimVector(p, input);
    const fatigueSpread = (1 - p.stamina / 100) * 0.11;
    const angle = Math.atan2(aim.y, aim.x) + (Math.random() - 0.5) * fatigueSpread;
    const speed = 375 + power * 235;
    const vz = 62 + power * 138;
    const spin = (aim.y < 0 ? -1 : 1) * (0.45 + power * 0.8);

    launchBall(this.ball, {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      vz,
      spin,
      kicker: p,
    });
    this.recordShotTelemetry(p.team, p, angle);
    this.setPieceSpot = null;
    this.vfxBursts.push({ x: p.x, y: p.y, color: "#f97316", age: 0, maxAge: 0.4 });
    this.audio.playKick(0.68 + power * 0.32, true);
    this.crowd.triggerExcitement(0.55 + power * 0.3);
    this.audio.swellCrowd(0.45, 1.0);
  }

  recordShotTelemetry(team, shooter, angle) {
    this.stats.shots[team] += 1;
    const targetGoalX = team === 'home' ? PITCH.right : PITCH.left;
    const dist = Math.hypot(targetGoalX - shooter.x, PITCH.centerY - shooter.y);
    const xgVal = Math.max(0.04, Math.min(0.68, 0.55 - dist / 760));
    this.stats.xg[team] += xgVal;

    const dx = targetGoalX - shooter.x;
    const cosA = Math.cos(angle);
    if ((team === 'home' && cosA > 0.25) || (team === 'away' && cosA < -0.25)) {
      const projectedY = shooter.y + Math.tan(angle) * dx;
      if (Math.abs(projectedY - PITCH.centerY) <= PITCH.goalHalfHeight + 12) {
        this.stats.shotsOnTarget[team] += 1;
      }
    }
  }

  executeTackle(player, isSlide = false) {
    if (!player || player.tackleTimer > 0 || player.sentOff) return;
    player.tackleTimer = isSlide ? PHYSICS.tackleCooldown * 1.45 : PHYSICS.tackleCooldown;
    if (isSlide) {
      player.slideAnimTimer = 0.52;
      player.vx += Math.cos(player.facing) * 180;
      player.vy += Math.sin(player.facing) * 180;
      this.vfxBursts.push({ x: player.x, y: player.y, color: "#cbd5e1", age: 0, maxAge: 0.45 });
      player.stamina = Math.max(0, player.stamina - 14);
    } else {
      player.kickAnimTimer = 0.24;
      player.vx += Math.cos(player.facing) * 112;
      player.vy += Math.sin(player.facing) * 112;
      player.stamina = Math.max(0, player.stamina - 7);
    }

    const reach = isSlide ? PHYSICS.tackleReach + 18 : PHYSICS.tackleReach + 8;
    const prevOwner = this.ball.owner;

    if (prevOwner && prevOwner.team !== player.team && !prevOwner.sentOff) {
      const distVictim = Math.hypot(prevOwner.x - player.x, prevOwner.y - player.y);
      if (distVictim <= reach + 6 && this.ball.z < 26) {
        const decision = evaluateTackleDecision({
          tackler: player,
          victim: prevOwner,
          ball: this.ball,
          isSlide,
          players: this.players,
          timeSinceLastFoul: this.elapsedSec - this.lastFoulElapsed,
        });

        if (decision.foul) {
          this.lastFoulElapsed = this.elapsedSec;
          this.triggerFoulIntervention(player, prevOwner, decision);
          return;
        }

        // Clean tackle
        prevOwner.stunTimer = 0.52;
        this.stats.tacklesWon[player.team] += 1;
        this.ball.owner = player;
        this.ball.lastTouchTeam = player.team;
        this.ball.lastTouchPlayer = player;
        this.audio.playKick(0.38, false);
        return;
      }
    }

    const distBall = Math.hypot(this.ball.x - player.x, this.ball.y - player.y);
    if (!prevOwner && distBall <= reach && this.ball.z < 24) {
      this.ball.owner = player;
      this.ball.lastTouchTeam = player.team;
      this.ball.lastTouchPlayer = player;
      this.audio.playKick(0.32, false);
    }
  }

  triggerFoulIntervention(tackler, victim, decision) {
    this.stats.fouls[tackler.team] += 1;
    this.ball.owner = null;
    this.ball.vx = 0;
    this.ball.vy = 0;
    victim.stunTimer = 1.2;
    this.screenShake = 0.35;
    this.audio.playWhistle('halftime');
    this.crowd.triggerExcitement(0.82);
    this.audio.swellCrowd(0.75, 1.8);

    this.foulState = {
      tackler,
      victim,
      decision,
      timer: decision.varCheck ? 2.6 : 1.8,
      resolved: !decision.varCheck,
    };

    if (decision.varCheck) {
      this.state = 'var_review';
      this.referee.showSignal('var', 1.4);
      this.crowd.setMood('var', 2.6);
      this.varBanner = {
        kicker: 'VAR CHECK IN PROGRESS',
        headline: decision.restart === 'penalty' ? 'CHECKING PENALTY' : 'CHECKING RED CARD',
        detail: `${decision.metrics.angle} • ${decision.metrics.contact} • ${decision.metrics.speedKmh} KM/H`,
        verdict: 'REVIEWING...',
        card: 'none',
      };
    } else {
      this.state = 'foul_stop';
      this.applyCardAndVerdict(this.foulState);
    }
  }

  applyCardAndVerdict(foulState) {
    const { tackler, decision } = foulState;
    if (decision.card === 'yellow') {
      tackler.yellowCards += 1;
      this.stats.yellowCards[tackler.team] += 1;
      this.vfxBursts.push({ x: tackler.x, y: tackler.y, color: "#facc15", age: 0, maxAge: 0.9 });
      this.referee.showSignal('yellow', 2.2);
    } else if (decision.card === 'red') {
      tackler.sentOff = true;
      tackler.x = PITCH.centerX;
      tackler.y = PITCH.top - 220;
      this.stats.redCards[tackler.team] += 1;
      this.vfxBursts.push({ x: tackler.x, y: tackler.y, color: "#ef4444", age: 0, maxAge: 1.1 });
      this.referee.showSignal('red', 2.5);
      if (this.controlledPlayer === tackler) this.switchControlledPlayer();
    }

    const restartLabel = decision.restart === 'penalty' ? 'PENALTY KICK AWARDED' : 'DIRECT FREE KICK';
    const cardLabel = decision.card === 'red'
      ? `RED CARD — #${tackler.num} ${tackler.name} EJECTED (${CLUBS[tackler.team].short})`
      : decision.card === 'yellow'
      ? `YELLOW CARD — #${tackler.num} ${tackler.name} (${CLUBS[tackler.team].short})`
      : 'FOUL — NO CARD';

    this.varBanner = {
      kicker: decision.varCheck ? 'VAR REVIEW COMPLETE' : 'REFEREE DECISION',
      headline: restartLabel,
      detail: decision.reason,
      verdict: cardLabel,
      card: decision.card,
    };
  }

  setupSetPieceRestart(foulState) {
    const { victim, decision } = foulState;
    const isHomeKick = victim.team === 'home';
    const spotX = decision.restart === 'penalty'
      ? (isHomeKick ? PITCH.right - PITCH.penaltySpotOffset : PITCH.left + PITCH.penaltySpotOffset)
      : Math.max(PITCH.left + 50, Math.min(PITCH.right - 50, decision.spot.x));
    const spotY = decision.restart === 'penalty' ? PITCH.centerY : decision.spot.y;

    this.ball = createBall();
    this.ball.x = spotX;
    this.ball.y = spotY;
    this.ball.owner = victim;
    victim.x = spotX + (isHomeKick ? -16 : 16);
    victim.y = spotY;
    victim.facing = isHomeKick ? 0 : Math.PI;
    victim.stunTimer = 0;

    for (const p of this.players) {
      if (p.sentOff || p.team === victim.team || p.role === 'GK') continue;
      const d = Math.hypot(p.x - spotX, p.y - spotY);
      if (d < 92) {
        p.x = isHomeKick ? Math.min(PITCH.right - 40, spotX + 86) : Math.max(PITCH.left + 40, spotX - 86);
      }
    }
    this.setPieceSpot = { x: spotX, y: spotY, type: decision.restart, timer: 4.5 };
    if (victim.team === this.userTeam) this.controlledPlayer = victim;
  }

  updateAllPlayers(dt, input) {
    for (const p of this.players) {
      if (p.sentOff) continue;
      if (p === this.controlledPlayer) {
        const mv = input.getMoveVector();
        let mx = mv.x;
        let my = mv.y;
        if (this.passAssistTimer > 0 && !this.ball.owner && Math.hypot(mx, my) < 0.15) {
          mx = this.ball.x - p.x;
          my = this.ball.y - p.y;
        }
        stepPlayerKinematics(p, mx, my, input.isSprinting(), this.ball.owner === p, dt);
        continue;
      }

      const ai = decideAiMove(p, this, dt);
      stepPlayerKinematics(p, ai.mx, ai.my, ai.sprint, this.ball.owner === p, dt);

      if (ai.action) {
        if (ai.action.type === 'gkDive') {
          p.diveTimer = 0.56;
          p.diveDirY = ai.action.dirY;
          p.vy = ai.action.dirY * 178;
        } else if (ai.action.type === 'pass' && this.ball.owner === p) {
          p.kickAnimTimer = 0.25;
          const vel = computePassVelocity(p, ai.action.target, Math.cos(p.facing), Math.sin(p.facing), ai.action.power || 0.5, false);
          launchBall(this.ball, { vx: vel.vx, vy: vel.vy, vz: vel.vz, spin: 0, kicker: p });
          this.stats.passesAttempted[p.team] += 1;
          this.stats.pendingPassTeam = p.team;
          this.audio.playKick(0.45, vel.vz > 0);
        } else if (ai.action.type === 'shoot' && this.ball.owner === p) {
          p.kickAnimTimer = 0.34;
          const angle = Math.atan2(ai.action.aimY - p.y, ai.action.aimX - p.x);
          const speed = 360 + ai.action.power * 210;
          const vz = 62 + ai.action.power * 132;
          launchBall(this.ball, {
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            vz,
            spin: (Math.random() - 0.5) * 0.9,
            kicker: p,
          });
          this.recordShotTelemetry(p.team, p, angle);
          this.audio.playKick(0.85, true);
          this.crowd.triggerExcitement(0.6);
        } else if (ai.action.type === 'clear' && this.ball.owner === p) {
          p.kickAnimTimer = 0.3;
          const dir = p.team === 'home' ? 1 : -1;
          launchBall(this.ball, { vx: dir * 560, vy: (Math.random() - 0.5) * 200, vz: 210, spin: 0, kicker: p });
          this.audio.playKick(0.8, true);
        } else if (ai.action.type === 'tackle') {
          this.executeTackle(p, false);
        } else if (ai.action.type === 'slideTackle') {
          this.executeTackle(p, true);
        }
      }
    }
  }

  handleBallPickupAndIntercepts() {
    if (this.ball.owner || this.ball.pickupCooldown > 0) return;

    // 1. Symmetric Goalkeeper diving save & parry check (handles aerial shots up to crossbar height!)
    for (const gk of this.players) {
      if (gk.role !== 'GK' || gk.sentOff || gk.stunTimer > 0) continue;
      if (this.ball.z > PITCH.goalCrossbarZ + 2) continue;
      const divingBonus = gk.diveTimer > 0 ? 15 : 6;
      const reach = PHYSICS.playerRadius + PHYSICS.ballRadius + divingBonus;
      const dist = Math.hypot(this.ball.x - gk.x, this.ball.y - gk.y);
      if (dist <= reach) {
        const ballSpeed = Math.hypot(this.ball.vx, this.ball.vy);
        if (ballSpeed > 250 && this.ball.lastTouchTeam !== gk.team) {
          // Dramatic diving parry away from goal!
          const parryDir = gk.team === 'home' ? 1 : -1;
          const sidePush = (this.ball.y >= gk.y ? 1 : -1) * (130 + Math.random() * 90);
          launchBall(this.ball, {
            vx: parryDir * (220 + Math.random() * 90),
            vy: sidePush,
            vz: 110,
            spin: 0,
            kicker: gk,
          });
          this.stats.saves[gk.team] += 1;
          this.vfxBursts.push({ x: this.ball.x, y: this.ball.y, color: "#38bdf8", age: 0, maxAge: 0.5 });
          this.audio.playKick(0.55, true);
          this.crowd.triggerExcitement(0.84);
          this.crowd.setMood('near_miss', 1.5);
          this.audio.swellCrowd(0.65, 1.3);
          return;
        }
        // Clean catch
        this.ball.owner = gk;
        this.ball.lastTouchTeam = gk.team;
        this.ball.lastTouchPlayer = gk;
        return;
      }
    }

    // 2. Closest-player outfield pickup (zero home/away array-order bias)
    if (this.ball.z > 24) return;
    let closest = null;
    let closestDist = PHYSICS.playerRadius + PHYSICS.ballRadius + 4;
    for (const p of this.players) {
      if (p.role === 'GK' || p.stunTimer > 0 || p.sentOff) continue;
      const dist = Math.hypot(this.ball.x - p.x, this.ball.y - p.y);
      if (dist <= closestDist) {
        closestDist = dist;
        closest = p;
      }
    }
    if (closest) {
      if (this.stats.pendingPassTeam === closest.team && this.ball.lastTouchPlayer !== closest) {
        this.stats.passesCompleted[closest.team] += 1;
      }
      this.stats.pendingPassTeam = null;
      this.passAssistTimer = 0;
      this.ball.owner = closest;
      this.ball.lastTouchTeam = closest.team;
      this.ball.lastTouchPlayer = closest;
      if (closest.team === this.userTeam) {
        this.controlledPlayer = closest;
      }
    }
  }

  handleGoalScored(scoringTeam) {
    this.score[scoringTeam] += 1;
    this.lastGoalTeam = scoringTeam;
    this.state = 'goal';
    this.celebrationTimer = 2.6;
    this.hitStopTimer = 0.08;
    this.screenShake = 0.85;

    const scorer = this.ball.lastTouchPlayer && this.ball.lastTouchPlayer.team === scoringTeam
      ? this.ball.lastTouchPlayer
      : this.players.find((p) => p.team === scoringTeam && p.role === 'ST');
    if (scorer) scorer.goals += 1;

    const min = Math.max(1, this.getDisplayMinute().mins);
    this.stats.scorers.push({ team: scoringTeam, player: scorer, minute: min });
    this.goalBanner = {
      teamName: CLUBS[scoringTeam].name,
      scorerLine: scorer ? `#${scorer.num} ${scorer.name} • ${min}'` : `${min}'`,
      team: scoringTeam,
    };

    const modes = ['knee_slide', 'arms_wide', 'fist_pump'];
    if (scorer) {
      scorer.celebrateMode = modes[(this.score.home + this.score.away) % modes.length];
      this.celebratingScorer = scorer;
      this.celebrationMates = this.players
        .filter((p) => p.team === scoringTeam && p !== scorer && p.role !== 'GK' && !p.sentOff)
        .sort((a, b) => Math.hypot(a.x - scorer.x, a.y - scorer.y) - Math.hypot(b.x - scorer.x, b.y - scorer.y))
        .slice(0, 2);
      this.celebrationMates.forEach((tm) => { tm.celebrateMode = 'arms_wide'; });
    }
    this.referee.showSignal('goal_point', 2.8);
    const goalX = scoringTeam === 'home' ? PITCH.right : PITCH.left;
    this.crowd.triggerGoalCelebration(scoringTeam, goalX, this.ball.y);
    this.audio.swellCrowd(1.0, 2.8);
    this.audio.playWhistle('short');
    this.audio.playGoalChant?.();
  }

  getManOfTheMatch() {
    let best = this.players.find((p) => p.team === this.userTeam && p.role === 'ST');
    for (const p of this.players) {
      if (p.goals > (best?.goals || 0)) best = p;
    }
    return best;
  }

  applyPreviewScene(sceneName) {
    this.spawnTeams();
    this.referee = new MatchReferee();
    this.stats = this.createEmptyStats();
    this.stats.possessionSec = { home: 54, away: 46 };
    this.stats.shots = { home: 9, away: 7 };
    this.stats.shotsOnTarget = { home: 5, away: 4 };
    this.stats.passesAttempted = { home: 34, away: 30 };
    this.stats.passesCompleted = { home: 29, away: 24 };
    this.stats.tacklesWon = { home: 7, away: 6 };
    this.stats.xg = { home: 2.18, away: 1.44 };

    const home = this.players.filter((p) => p.team === 'home');
    const away = this.players.filter((p) => p.team === 'away');

    if (sceneName === 'cover') {
      this.state = 'playing';
      this.half = 2;
      this.elapsedSec = this.matchDurationSec * 0.74;
      this.score = { home: 2, away: 1 };
      this.tacticMode = 'press';

      const hPos = [[142, 360], [340, 240], [370, 470], [600, 355], [750, 190], [830, 505], [885, 315]];
      const aPos = [[1134, 344], [985, 255], [965, 445], [805, 340], [720, 465], [645, 225], [490, 345]];
      home.forEach((p, i) => { p.x = hPos[i][0]; p.y = hPos[i][1]; p.vx = 135; p.vy = -12; p.facing = -0.12; p.stamina = 74 + (i % 3) * 8; });
      away.forEach((p, i) => { p.x = aPos[i][0]; p.y = aPos[i][1]; p.vx = -95; p.vy = 10; p.facing = Math.PI - 0.15; p.stamina = 68 + (i % 3) * 7; });
      home[6].kickAnimTimer = 0.25;
      away[0].diveTimer = 0.38;
      away[0].diveDirY = -1;

      this.referee.x = 700;
      this.referee.y = 265;
      this.referee.facing = 0.28;

      this.controlledPlayer = home[6];
      this.ball = createBall();
      this.ball.x = 1018;
      this.ball.y = 326;
      this.ball.z = 26;
      this.ball.vx = 520;
      this.ball.vy = -42;
      this.ball.vz = 75;
      this.ball.lastTouchTeam = 'home';
      this.ball.lastTouchPlayer = home[6];
      this.ball.trail = [
        { x: 905, y: 332, z: 4, alpha: 0.18 },
        { x: 930, y: 334, z: 10, alpha: 0.28 },
        { x: 956, y: 334, z: 16, alpha: 0.42 },
        { x: 980, y: 332, z: 22, alpha: 0.56 },
        { x: 1002, y: 329, z: 26, alpha: 0.72 },
      ];
      this.crowd.triggerExcitement(0.75);
    } else if (sceneName === 'goal') {
      this.state = 'goal';
      this.half = 2;
      this.elapsedSec = this.matchDurationSec * 0.76;
      this.score = { home: 2, away: 1 };
      this.celebrationTimer = 2.0;

      const hPos = [[145, 360], [390, 260], [410, 460], [680, 350], [875, 225], [910, 470], [980, 325]];
      const aPos = [[1136, 378], [1035, 290], [1020, 425], [840, 345], [760, 455], [690, 240], [530, 360]];
      home.forEach((p, i) => { p.x = hPos[i][0]; p.y = hPos[i][1]; p.vx = 110; p.facing = 0; p.stamina = 66 + (i % 3) * 9; });
      away.forEach((p, i) => { p.x = aPos[i][0]; p.y = aPos[i][1]; p.facing = Math.PI; p.stamina = 62 + (i % 3) * 8; });

      this.referee.x = 760;
      this.referee.y = 285;
      this.referee.facing = 0.12;

      this.controlledPlayer = home[6];
      home[6].goals = 2;
      this.ball = createBall();
      this.ball.x = PITCH.right + 22;
      this.ball.y = 324;
      this.ball.z = 20;
      this.ball.netRipple = { side: 'right', timer: 1.2, impactY: 324 };
      this.goalBanner = {
        teamName: 'SOLARIS FC',
        scorerLine: "#9 VARGA • 68'",
        team: 'home',
      };
      this.crowd.triggerGoalCelebration('home', PITCH.right, 324);
      this.crowd.update(0.18);
    } else if (sceneName === 'var') {
      this.state = 'var_review';
      this.half = 2;
      this.elapsedSec = this.matchDurationSec * 0.62;
      this.score = { home: 1, away: 1 };
      this.tacticMode = 'press';

      const hPos = [[144, 360], [360, 245], [385, 465], [690, 340], [835, 205], [870, 480], [1028, 325]];
      const aPos = [[1136, 355], [1002, 332], [960, 445], [810, 330], [725, 455], [650, 230], [500, 355]];
      home.forEach((p, i) => { p.x = hPos[i][0]; p.y = hPos[i][1]; p.facing = 0.08; p.stamina = 74; });
      away.forEach((p, i) => { p.x = aPos[i][0]; p.y = aPos[i][1]; p.facing = 0.1; p.stamina = 64; });

      away[1].slideAnimTimer = 0.45;
      away[1].facing = -0.18;
      this.controlledPlayer = home[6];
      this.ball = createBall();
      this.ball.x = 1042;
      this.ball.y = 318;

      this.referee.x = 960;
      this.referee.y = 285;
      this.referee.facing = 0.52;
      this.referee.showSignal('yellow', 5.0);

      this.varBanner = {
        kicker: 'VAR REVIEW COMPLETE',
        headline: 'PENALTY KICK AWARDED',
        detail: 'FROM BEHIND • PLAYER FIRST • PENALTY AREA • 29 KM/H',
        verdict: 'YELLOW CARD — #3 PETROV (AUR)',
        card: 'yellow',
      };
      this.crowd.triggerExcitement(0.85);
    } else if (sceneName === 'fulltime') {
      this.state = 'fulltime';
      this.half = 2;
      this.elapsedSec = this.matchDurationSec;
      this.score = { home: 3, away: 2 };
      home[6].goals = 2;
      home[4].goals = 1;
      const hPos = [[148, 360], [360, 250], [380, 465], [610, 360], [730, 210], [760, 490], [835, 340]];
      const aPos = [[1132, 360], [950, 260], [940, 455], [770, 355], [690, 465], [660, 240], [500, 350]];
      home.forEach((p, i) => { p.x = hPos[i][0]; p.y = hPos[i][1]; });
      away.forEach((p, i) => { p.x = aPos[i][0]; p.y = aPos[i][1]; });
    }
  }
}
