/**
 * Core configuration: pitch geometry, realistic FIFA-tempo physics tuning, formations, and original club rosters.
 */

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;

export const PITCH = {
  left: 112,
  right: 1168,
  top: 86,
  bottom: 634,
  width: 1056,
  height: 548,
  centerX: 640,
  centerY: 360,
  goalHalfHeight: 76,
  goalDepth: 36,
  goalCrossbarZ: 54,
  penaltyDepth: 158,
  penaltyHalfHeight: 162,
  sixYardDepth: 56,
  sixYardHalfHeight: 96,
  centerCircleRadius: 72,
  penaltySpotOffset: 112,
};

export const PHYSICS = {
  ballRadius: 5.5,
  playerRadius: 14,
  gravity: 640,
  aeroDragCoeff: 0.00055,
  turfRollFriction: 96,
  topspinDipStrength: 1.75,
  shoulderImpulse: 0.38,
  groundDrag: 0.986,
  airDrag: 0.996,
  bounceRestitution: 0.56,
  spinCurveStrength: 1.45,
  // Realistic, readable FIFA match tempo (~35% calmer than arcade speed)
  baseRunSpeed: 122,
  sprintBonus: 46,
  dribbleSpeedFactor: 0.90,
  staminaDrainSprint: 20,
  staminaDrainPress: 11,
  staminaRecoverWalk: 15,
  staminaRecoverIdle: 24,
  tackleCooldown: 0.85,
  tackleReach: 34,
};

export const TACTICS = {
  balanced: { label: 'BALANCED', linePush: 0, pressIntensity: 0.55 },
  press: { label: 'HIGH PRESS', linePush: 62, pressIntensity: 0.88 },
  counter: { label: 'COUNTER', linePush: -58, pressIntensity: 0.35 },
};

export const CLUBS = {
  home: {
    id: 'home',
    name: 'SOLARIS FC',
    short: 'SOL',
    jersey: '#f5b727',
    trim: '#c82333',
    shorts: '#991b1b',
    gkJersey: '#10b981',
    gkTrim: '#064e3b',
    numberColor: '#111827',
    roster: [
      { num: 1, name: 'NAVARRO', role: 'GK' },
      { num: 4, name: 'KOVAČ', role: 'CB' },
      { num: 5, name: 'LINDQVIST', role: 'CB' },
      { num: 6, name: 'OKONKWO', role: 'CM' },
      { num: 8, name: 'MENDIETA', role: 'CM' },
      { num: 7, name: 'SOLIS', role: 'RW' },
      { num: 9, name: 'VARGA', role: 'ST' },
    ],
  },
  away: {
    id: 'away',
    name: 'AURORA UNITED',
    short: 'AUR',
    jersey: '#2563eb',
    trim: '#67e8f9',
    shorts: '#f8fafc',
    gkJersey: '#f97316',
    gkTrim: '#7c2d12',
    numberColor: '#ffffff',
    roster: [
      { num: 1, name: 'BIANCHI', role: 'GK' },
      { num: 3, name: 'PETROV', role: 'CB' },
      { num: 4, name: 'SORENSEN', role: 'CB' },
      { num: 6, name: 'DIALLO', role: 'CM' },
      { num: 8, name: 'AL-MANSOOR', role: 'CM' },
      { num: 11, name: 'TAKAHASHI', role: 'LW' },
      { num: 10, name: 'REYES', role: 'ST' },
    ],
  },
};

export const FORMATIONS = {
  '2-3-1': [
    { x: 0.055, y: 0.50, role: 'GK' },
    { x: 0.23, y: 0.30, role: 'CB' },
    { x: 0.23, y: 0.70, role: 'CB' },
    { x: 0.44, y: 0.50, role: 'CM' },
    { x: 0.50, y: 0.22, role: 'LW' },
    { x: 0.50, y: 0.78, role: 'RW' },
    { x: 0.68, y: 0.50, role: 'ST' },
  ],
  '3-2-1': [
    { x: 0.055, y: 0.50, role: 'GK' },
    { x: 0.21, y: 0.24, role: 'LB' },
    { x: 0.19, y: 0.50, role: 'CB' },
    { x: 0.21, y: 0.76, role: 'RB' },
    { x: 0.46, y: 0.35, role: 'CM' },
    { x: 0.46, y: 0.65, role: 'CM' },
    { x: 0.70, y: 0.50, role: 'ST' },
  ],
  '2-2-2': [
    { x: 0.055, y: 0.50, role: 'GK' },
    { x: 0.24, y: 0.32, role: 'CB' },
    { x: 0.24, y: 0.68, role: 'CB' },
    { x: 0.48, y: 0.28, role: 'CM' },
    { x: 0.48, y: 0.72, role: 'CM' },
    { x: 0.70, y: 0.36, role: 'ST' },
    { x: 0.70, y: 0.64, role: 'ST' },
  ],
};

export const SPONSOR_BOARDS = [
  { text: 'VELO-X ATHLETICS', bg: '#0f172a', fg: '#f5b727' },
  { text: 'KINETIC LABS', bg: '#1e293b', fg: '#67e8f9' },
  { text: 'ORBITAL AIRWAYS', bg: '#172554', fg: '#f8fafc' },
  { text: 'NORTHSTAR ENERGY', bg: '#14532d', fg: '#bef264' },
  { text: 'SOLARIS CUP 2026', bg: '#450a0a', fg: '#fcd34d' },
];
