/**
 * Animated stadium crowd, goal celebration confetti, floodlight flares, and swaying corner flags.
 */

import { CANVAS_WIDTH, CANVAS_HEIGHT, PITCH, CLUBS } from './config.js';

export class StadiumCrowd {
  constructor() {
    this.spectators = [];
    this.confetti = [];
    this.excitement = 0.15;
    this.goalFlash = 0;
    this.wavePhase = 0;
    this.mood = 'calm';
    this.moodTimer = 0;
    this.seedSpectators();
  }

  seedSpectators() {
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const palette = [
      CLUBS.home.jersey, CLUBS.home.trim, '#fde68a',
      CLUBS.away.jersey, CLUBS.away.accent, '#e2e8f0',
      '#64748b', '#94a3b8', '#f8fafc',
    ];

    // North stand (top)
    for (let row = 0; row < 3; row++) {
      const y = 14 + row * 18;
      for (let x = 76; x <= CANVAS_WIDTH - 76; x += 17) {
        const isHomeSide = x < CANVAS_WIDTH * 0.52;
        const color = rand() < 0.58
          ? (isHomeSide ? CLUBS.home.jersey : CLUBS.away.jersey)
          : palette[Math.floor(rand() * palette.length)];
        this.spectators.push({
          x: x + (rand() - 0.5) * 4,
          y,
          color,
          phase: rand() * Math.PI * 2,
          teamBias: isHomeSide ? 'home' : 'away',
        });
      }
    }

    // South stand (bottom)
    for (let row = 0; row < 3; row++) {
      const y = PITCH.bottom + 36 + row * 17;
      for (let x = 76; x <= CANVAS_WIDTH - 76; x += 17) {
        const isHomeSide = x < CANVAS_WIDTH * 0.52;
        const color = rand() < 0.55
          ? (isHomeSide ? CLUBS.home.jersey : CLUBS.away.jersey)
          : palette[Math.floor(rand() * palette.length)];
        this.spectators.push({
          x: x + (rand() - 0.5) * 4,
          y,
          color,
          phase: rand() * Math.PI * 2,
          teamBias: isHomeSide ? 'home' : 'away',
        });
      }
    }

    // West & East stands behind goals
    for (const side of ['left', 'right']) {
      for (let col = 0; col < 2; col++) {
        const x = side === 'left' ? 18 + col * 18 : CANVAS_WIDTH - 36 + col * 18;
        for (let y = PITCH.top + 8; y <= PITCH.bottom - 8; y += 18) {
          const teamBias = side === 'left' ? 'home' : 'away';
          const color = rand() < 0.72
            ? (teamBias === 'home' ? CLUBS.home.jersey : CLUBS.away.jersey)
            : '#e2e8f0';
          this.spectators.push({
            x,
            y: y + (rand() - 0.5) * 3,
            color,
            phase: rand() * Math.PI * 2,
            teamBias,
          });
        }
      }
    }
  }

  setMood(mood, duration = 1.6) {
    this.mood = mood;
    this.moodTimer = Math.max(this.moodTimer, duration);
  }

  triggerExcitement(level = 0.6) {
    this.excitement = Math.min(1.0, Math.max(this.excitement, level));
  }

  triggerGoalCelebration(scoringTeam, goalX, goalY) {
    this.excitement = 1.0;
    this.goalFlash = 1.0;
    this.setMood('goal', 3.0);
    const colors = scoringTeam === 'home'
      ? [CLUBS.home.jersey, CLUBS.home.trim, '#ffffff', '#fde047']
      : [CLUBS.away.jersey, CLUBS.away.accent, '#ffffff', '#93c5fd'];

    for (let i = 0; i < 95; i++) {
      const angle = (Math.PI * 2 * i) / 95 + (Math.random() - 0.5) * 0.4;
      const speed = 90 + Math.random() * 280;
      this.confetti.push({
        x: goalX + (Math.random() - 0.5) * 80,
        y: goalY + (Math.random() - 0.5) * 140,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        size: 4 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 10,
        color: colors[i % colors.length],
        life: 2.2 + Math.random() * 1.1,
      });
    }
  }

  update(dt) {
    this.wavePhase += dt * (2.6 + this.excitement * 6.5);
    this.excitement = Math.max(0.14, this.excitement - dt * 0.28);
    this.goalFlash = Math.max(0, this.goalFlash - dt * 1.4);
    if (this.moodTimer > 0) {
      this.moodTimer = Math.max(0, this.moodTimer - dt);
      if (this.moodTimer === 0) this.mood = 'calm';
    }

    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vx *= 0.97;
      c.vy = c.vy * 0.97 + 45 * dt;
      c.rot += c.vrot * dt;
      c.life -= dt;
      if (c.life <= 0) this.confetti.splice(i, 1);
    }
  }
}
