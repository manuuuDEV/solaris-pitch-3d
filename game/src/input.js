/**
 * Multi-button FIFA-inspired keyboard and mouse input controller:
 * Passing, through balls, charged lofted shots, sprinting, standing tackles, slide tackles, switching, and pressing.
 */

import { CANVAS_WIDTH, CANVAS_HEIGHT } from './config.js';

export class InputController {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouse = { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2, active: false };
    this.screenToPitch = null;
    this.passCharge = 0;
    this.shotCharge = 0;
    this.throughCharge = 0;
    this.chargingPass = false;
    this.chargingShot = false;
    this.chargingThrough = false;
    this.pendingActions = [];
    this.bindEvents();
  }

  bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!this.keys.has(e.code)) {
        if (e.code === 'Space') this.startPassCharge();
        if (e.code === 'KeyE') this.startThroughCharge();
        if (e.code === 'KeyK') this.startShotCharge();
        if (e.code === 'KeyX' || e.code === 'KeyV') this.pendingActions.push({ type: 'slideTackle' });
        if (e.code === 'KeyQ') this.pendingActions.push({ type: 'switch' });
        if (e.code === 'Digit1') this.pendingActions.push({ type: 'tactic', mode: 'balanced' });
        if (e.code === 'Digit2') this.pendingActions.push({ type: 'tactic', mode: 'press' });
        if (e.code === 'Digit3') this.pendingActions.push({ type: 'tactic', mode: 'counter' });
        if (e.code === 'KeyM') this.pendingActions.push({ type: 'toggleMute' });
      }
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space') this.releasePassCharge();
      if (e.code === 'KeyE') this.releaseThroughCharge();
      if (e.code === 'KeyK') this.releaseShotCharge();
    });

    this.canvas.addEventListener('mousemove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      if (this.screenToPitch) {
        const pt = this.screenToPitch(nx, ny);
        this.mouse.x = pt.x;
        this.mouse.y = pt.y;
      } else {
        this.mouse.x = nx * CANVAS_WIDTH;
        this.mouse.y = ny * CANVAS_HEIGHT;
      }
      this.mouse.active = true;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (e.button === 0) this.startPassCharge();
      if (e.button === 1) this.startThroughCharge();
      if (e.button === 2) this.startShotCharge();
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.chargingPass) this.releasePassCharge();
      if (e.button === 1 && this.chargingThrough) this.releaseThroughCharge();
      if (e.button === 2 && this.chargingShot) this.releaseShotCharge();
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  startPassCharge() {
    this.chargingPass = true;
    this.passCharge = 0.1;
  }

  releasePassCharge() {
    if (!this.chargingPass) return;
    this.pendingActions.push({ type: 'passOrTackle', power: this.passCharge });
    this.chargingPass = false;
    this.passCharge = 0;
  }

  startThroughCharge() {
    this.chargingThrough = true;
    this.throughCharge = 0.18;
  }

  releaseThroughCharge() {
    if (!this.chargingThrough) return;
    this.pendingActions.push({ type: 'throughBall', power: this.throughCharge });
    this.chargingThrough = false;
    this.throughCharge = 0;
  }

  startShotCharge() {
    this.chargingShot = true;
    this.shotCharge = 0.14;
  }

  releaseShotCharge() {
    if (!this.chargingShot) return;
    this.pendingActions.push({ type: 'shoot', power: this.shotCharge });
    this.chargingShot = false;
    this.shotCharge = 0;
  }

  update(dt) {
    if (this.chargingPass) this.passCharge = Math.min(1, this.passCharge + dt * 1.5);
    if (this.chargingThrough) this.throughCharge = Math.min(1, this.throughCharge + dt * 1.45);
    if (this.chargingShot) this.shotCharge = Math.min(1, this.shotCharge + dt * 1.35);
  }

  getMoveVector() {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    return { x, y };
  }

  isSprinting() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  isPressing() {
    return this.keys.has('KeyF') || this.keys.has('KeyC');
  }

  getActiveCharge() {
    return Math.max(this.passCharge, this.throughCharge, this.shotCharge);
  }

  consumeActions() {
    const out = this.pendingActions;
    this.pendingActions = [];
    return out;
  }
}
