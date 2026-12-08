/**
 * Application bootstrap: offline texture loading, fixed-timestep simulation loop,
 * DOM HUD synchronization, formation/match-length selection, and optional ?scene= preview hook.
 */

import { TACTICS, CLUBS, FORMATIONS } from './config.js';
import { GameAssets } from './assets.js';
import { StadiumAudio } from './audio.js';
import { StadiumCrowd } from './crowd.js';
import { InputController } from './input.js';
import { MatchEngine } from './match.js';
import { PitchRenderer } from './renderer.js';

const canvas = document.getElementById('pitch-canvas');
const assets = new GameAssets();
const audio = new StadiumAudio();
const crowd = new StadiumCrowd();
const input = new InputController(canvas);
const match = new MatchEngine(audio, crowd);
const renderer = new PitchRenderer(canvas, assets);
input.screenToPitch = (nx, ny) => renderer.screenToPitch(nx, ny);

const els = {
  scoreHome: document.getElementById('score-home'),
  scoreAway: document.getElementById('score-away'),
  redHome: document.getElementById('red-home'),
  redAway: document.getElementById('red-away'),
  ycHome: document.getElementById('yc-home'),
  ycAway: document.getElementById('yc-away'),
  activeYc: document.getElementById('active-player-yc'),
  matchHalf: document.getElementById('match-half'),
  matchClock: document.getElementById('match-clock'),
  tacticMode: document.getElementById('tactic-mode'),
  possHud: document.getElementById('poss-hud'),
  muteBtn: document.getElementById('mute-btn'),
  goalBanner: document.getElementById('goal-banner'),
  goalTeamName: document.getElementById('goal-team-name'),
  goalScorerLine: document.getElementById('goal-scorer-line'),
  varBanner: document.getElementById('var-banner'),
  varKicker: document.getElementById('var-kicker'),
  varHeadline: document.getElementById('var-headline'),
  varDetail: document.getElementById('var-detail'),
  varVerdict: document.getElementById('var-verdict'),
  varCardChip: document.getElementById('var-card-chip'),
  activeNum: document.getElementById('active-player-num'),
  activeName: document.getElementById('active-player-name'),
  activeRole: document.getElementById('active-player-role'),
  staminaFill: document.getElementById('stamina-fill'),
  powerFill: document.getElementById('power-fill'),
  titleOverlay: document.getElementById('title-overlay'),
  fulltimeOverlay: document.getElementById('fulltime-overlay'),
  ftHeadline: document.getElementById('ft-result-headline'),
  ftScoreHome: document.getElementById('ft-score-home'),
  ftScoreAway: document.getElementById('ft-score-away'),
  statPossH: document.getElementById('stat-poss-h'),
  statPossA: document.getElementById('stat-poss-a'),
  statShotsH: document.getElementById('stat-shots-h'),
  statShotsA: document.getElementById('stat-shots-a'),
  statPassH: document.getElementById('stat-pass-h'),
  statPassA: document.getElementById('stat-pass-a'),
  statTacklesH: document.getElementById('stat-tackles-h'),
  statTacklesA: document.getElementById('stat-tackles-a'),
  statXgH: document.getElementById('stat-xg-h'),
  statXgA: document.getElementById('stat-xg-a'),
  ftMotm: document.getElementById('ft-motm'),
};

let selectedFormation = '2-3-1';
let selectedLengthSec = 120;
let selectedTeam = 'home';


function updateMenuShowcase() {
  const overlay = document.getElementById('title-overlay');
  const heroCrest = document.getElementById('hero-selected-crest');
  const capEl = document.getElementById('rat-cap');
  if (overlay) {
    overlay.classList.toggle('theme-home', selectedTeam === 'home');
    overlay.classList.toggle('theme-away', selectedTeam === 'away');
  }
  if (heroCrest) {
    const srcBtn = document.querySelector(`#team-select .club-pick[data-team="${selectedTeam}"] img`);
    if (srcBtn) heroCrest.src = srcBtn.src;
  }
  if (capEl) {
    capEl.textContent = selectedTeam === 'home' ? '#9 VARGA' : '#10 REYES';
  }
  const slots = FORMATIONS[selectedFormation] || FORMATIONS['2-3-1'];
  document.querySelectorAll('#formation-mini-pitch .f-dot').forEach((dot) => {
    const idx = Number(dot.dataset.slot) || 0;
    const slot = slots[idx] || { x: 0.5, y: 0.5 };
    const lx = selectedTeam === 'home' ? slot.x * 100 : (1 - slot.x) * 100;
    dot.style.left = `${lx}%`;
    dot.style.top = `${slot.y * 100}%`;
  });
}

function bindMenuControls() {
  document.querySelectorAll('#team-select .club-pick').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#team-select .club-pick').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      selectedTeam = btn.dataset.team === 'away' ? 'away' : 'home';
      document.getElementById('meta-home').textContent = selectedTeam === 'home' ? 'Gold & Crimson • YOU' : 'Gold & Crimson • HOME';
      document.getElementById('meta-away').textContent = selectedTeam === 'away' ? 'Sapphire & Ice • YOU' : 'Sapphire & Ice • AWAY';
      updateMenuShowcase();
    });
  });

  document.querySelectorAll('#formation-select .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#formation-select .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      selectedFormation = btn.dataset.formation;
      updateMenuShowcase();
    });
  });

  document.querySelectorAll('#length-select .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#length-select .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      selectedLengthSec = Number(btn.dataset.seconds) || 120;
    });
  });

  document.getElementById('kickoff-btn').addEventListener('click', () => {
    audio.unlock();
    match.startNewMatch(selectedFormation, selectedLengthSec, selectedTeam);
    syncHud();
  });

  document.getElementById('rematch-btn').addEventListener('click', () => {
    audio.unlock();
    match.startNewMatch(selectedFormation, selectedLengthSec, selectedTeam);
    syncHud();
  });

  document.getElementById('menu-btn').addEventListener('click', () => {
    match.state = 'title';
    syncHud();
  });

  els.muteBtn.addEventListener('click', () => {
    audio.unlock();
    audio.setMuted(!audio.muted);
    els.muteBtn.textContent = audio.muted ? '🔇' : '🔊';
  });
}

function syncHud() {
  const clock = match.getDisplayMinute();
  els.scoreHome.textContent = String(match.score.home);
  els.scoreAway.textContent = String(match.score.away);
  if (els.redHome) els.redHome.classList.toggle('hidden', (match.stats.redCards?.home || 0) === 0);
  if (els.redAway) els.redAway.classList.toggle('hidden', (match.stats.redCards?.away || 0) === 0);
  if (els.ycHome) els.ycHome.classList.toggle('hidden', (match.stats.yellowCards?.home || 0) === 0);
  if (els.ycAway) els.ycAway.classList.toggle('hidden', (match.stats.yellowCards?.away || 0) === 0);
  els.matchHalf.textContent = clock.halfLabel;
  els.matchClock.textContent = clock.formatted;
  els.tacticMode.textContent = (TACTICS[match.tacticMode] || TACTICS.balanced).label;

  const totalPoss = match.stats.possessionSec.home + match.stats.possessionSec.away;
  const homePossPct = Math.round((match.stats.possessionSec.home / Math.max(0.01, totalPoss)) * 100);
  els.possHud.textContent = `${homePossPct}%`;

  if (match.controlledPlayer) {
    els.activeNum.textContent = String(match.controlledPlayer.num);
    els.activeName.textContent = match.controlledPlayer.name;
    els.activeRole.textContent = match.controlledPlayer.role;
    if (els.activeYc) els.activeYc.classList.toggle('hidden', (match.controlledPlayer.yellowCards || 0) === 0);
    els.staminaFill.style.width = `${Math.round(match.controlledPlayer.stamina)}%`;
  }
  const charge = match.shotPreviewArc ? match.shotPreviewArc.power : input.getActiveCharge();
  els.powerFill.style.width = `${Math.round(charge * 100)}%`;

  els.titleOverlay.classList.toggle('hidden', match.state !== 'title');
  els.fulltimeOverlay.classList.toggle('hidden', match.state !== 'fulltime');

  if (match.goalBanner) {
    els.goalBanner.classList.remove('hidden');
    els.goalTeamName.textContent = match.goalBanner.teamName;
    els.goalScorerLine.textContent = match.goalBanner.scorerLine;
  } else {
    els.goalBanner.classList.add('hidden');
  }

  if (match.varBanner && els.varBanner) {
    els.varBanner.classList.remove('hidden');
    els.varKicker.textContent = match.varBanner.kicker;
    els.varHeadline.textContent = match.varBanner.headline;
    els.varDetail.textContent = match.varBanner.detail;
    els.varVerdict.textContent = match.varBanner.verdict;
    els.varCardChip.className = `var-card-chip ${match.varBanner.card || 'none'}`;
  } else if (els.varBanner) {
    els.varBanner.classList.add('hidden');
  }

  if (match.state === 'fulltime') {
    const h = match.score.home;
    const a = match.score.away;
    els.ftHeadline.textContent = h > a ? 'SOLARIS FC WIN!' : a > h ? 'AURORA UNITED WIN!' : 'MATCH DRAWN!';
    els.ftScoreHome.textContent = String(h);
    els.ftScoreAway.textContent = String(a);
    els.statPossH.textContent = `${homePossPct}%`;
    els.statPossA.textContent = `${100 - homePossPct}%`;
    els.statShotsH.textContent = `${match.stats.shots.home} (${match.stats.shotsOnTarget.home})`;
    els.statShotsA.textContent = `${match.stats.shots.away} (${match.stats.shotsOnTarget.away})`;
    const passAccH = Math.round((match.stats.passesCompleted.home / Math.max(1, match.stats.passesAttempted.home)) * 100);
    const passAccA = Math.round((match.stats.passesCompleted.away / Math.max(1, match.stats.passesAttempted.away)) * 100);
    els.statPassH.textContent = `${passAccH}%`;
    els.statPassA.textContent = `${passAccA}%`;
    els.statTacklesH.textContent = String(match.stats.tacklesWon.home);
    els.statTacklesA.textContent = String(match.stats.tacklesWon.away);
    els.statXgH.textContent = match.stats.xg.home.toFixed(2);
    els.statXgA.textContent = match.stats.xg.away.toFixed(2);
    const motm = match.getManOfTheMatch();
    if (motm) {
      els.ftMotm.textContent = `MAN OF THE MATCH: #${motm.num} ${motm.name} (${CLUBS[motm.team].name})`;
    }
  }
}

bindMenuControls();
updateMenuShowcase();

const params = new URLSearchParams(window.location.search);
const previewScene = params.get('scene');
const assetOverrides = window.__SOLARIS_ASSET_OVERRIDES__ || null;

assets.loadAll(assetOverrides).then(() => {
  if (previewScene) {
    match.applyPreviewScene(previewScene);
    syncHud();
    renderer.render(match, input, 1.25);
    window.__SOLARIS_RENDERED__ = true;
  } else {
    let lastTime = performance.now();
    function frame(now) {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      match.update(dt, input);
      renderer.render(match, input, now / 1000);
      syncHud();
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
});
