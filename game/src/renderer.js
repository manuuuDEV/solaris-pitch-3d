/**
 * Sharp FIFA-Inspired 3D Three.js Broadcast Stadium Renderer:
 * - High-DPI crisp rendering, anisotropic filtering, sharp directional + rim floodlight lighting & PCF shadows
 * - Sculpted articulated 3D soccer players with sprint lean, kick follow-through, and horizontal 3D slide tackles
 * - Visible On-Pitch 3D Referee with animated card-raising arm (Yellow / Red / VAR signal)
 * - Photorealistic mowed turf pitch, 3D sloped stadium grandstands, floodlight towers, rippling 3D nets, and radar minimap
 */

import * as THREE from '../vendor/three.module.min.js';
import { PITCH, CLUBS, SPONSOR_BOARDS } from './config.js';

const WORLD_SCALE = 0.1;

function toWorldX(px) {
  return (px - PITCH.centerX) * WORLD_SCALE;
}

function toWorldZ(py) {
  return (py - PITCH.centerY) * WORLD_SCALE;
}

function toWorldY(pz) {
  return pz * WORLD_SCALE;
}

export class PitchRenderer {
  constructor(canvas, assets = null) {
    this.canvas = canvas;
    this.assets = assets;
    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#07101d');
    this.scene.fog = new THREE.FogExp2('#091526', 0.0032);

    this.camera = new THREE.PerspectiveCamera(41, 1280 / 720, 0.5, 460);
    this.camera.position.set(0, 47, 81);
    this.camera.lookAt(0, 0.5, -3);
    this.camTargetX = 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(1280, 720, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;

    this.playerMeshes = new Map();
    this.refereeMesh = null;
    this.trailMeshes = [];
    this.confettiMeshes = [];
    this.cornerFlags = [];
    this.goalNets = {};
    this.standMeshes = [];
    this.tacticalGroup = new THREE.Group();
    this.scene.add(this.tacticalGroup);

    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.initializedScene = false;
  }

  initScene() {
    if (this.initializedScene) return;
    this.initializedScene = true;

    this.buildLights();
    this.buildPitch();
    this.buildStadiumStands();
    this.buildSponsorBoards();
    this.buildFloodlights();
    this.buildGoals();
    this.buildCornerFlags();
    this.buildBall();
    this.buildTacticalGuides();
    this.refereeMesh = this.createRefereeModel();
  }

  buildLights() {
    const hemi = new THREE.HemisphereLight('#e0f2fe', '#143820', 0.95);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#fff9eb', 1.9);
    key.position.set(-26, 60, 32);
    key.castShadow = true;
    key.shadow.mapSize.width = 2048;
    key.shadow.mapSize.height = 2048;
    key.shadow.camera.near = 10;
    key.shadow.camera.far = 175;
    key.shadow.camera.left = -66;
    key.shadow.camera.right = 66;
    key.shadow.camera.top = 44;
    key.shadow.camera.bottom = -44;
    key.shadow.bias = -0.0004;
    this.scene.add(key);

    // Cool stadium rim light from behind to sharpen 3D player silhouettes
    const rim = new THREE.DirectionalLight('#93c5fd', 0.85);
    rim.position.set(34, 42, -38);
    this.scene.add(rim);
  }

  buildPitch() {
    const outer = new THREE.Mesh(
      new THREE.PlaneGeometry(250, 180),
      new THREE.MeshStandardMaterial({ color: '#0c2317', roughness: 0.92 }),
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.06;
    outer.receiveShadow = true;
    this.scene.add(outer);

    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(118, 66),
      new THREE.MeshStandardMaterial({ color: '#144428', roughness: 0.88 }),
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.02;
    apron.receiveShadow = true;
    this.scene.add(apron);

    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 1064;
    const ctx = c.getContext('2d');

    if (this.assets && this.assets.turfPitch) {
      ctx.drawImage(this.assets.turfPitch, 0, 0, c.width, c.height);
    } else {
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#1d6b3c' : '#247f47';
        ctx.fillRect((i * c.width) / 12, 0, c.width / 12 + 1, c.height);
      }
    }

    const sx = c.width / PITCH.width;
    const sy = c.height / PITCH.height;
    const my = (y) => (y - PITCH.top) * sy;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 5.2;

    ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
    ctx.beginPath();
    ctx.moveTo(c.width / 2, 0);
    ctx.lineTo(c.width / 2, c.height);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(c.width / 2, c.height / 2, PITCH.centerCircleRadius * sx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c.width / 2, c.height / 2, 9, 0, Math.PI * 2);
    ctx.fill();

    // Left box
    ctx.strokeRect(4, my(PITCH.centerY - PITCH.penaltyHalfHeight), PITCH.penaltyDepth * sx, PITCH.penaltyHalfHeight * 2 * sy);
    ctx.strokeRect(4, my(PITCH.centerY - PITCH.sixYardHalfHeight), PITCH.sixYardDepth * sx, PITCH.sixYardHalfHeight * 2 * sy);
    ctx.beginPath();
    ctx.arc(PITCH.penaltySpotOffset * sx, c.height / 2, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(PITCH.penaltySpotOffset * sx, c.height / 2, 56 * sx, -0.62, 0.62);
    ctx.stroke();

    // Right box
    ctx.strokeRect(c.width - PITCH.penaltyDepth * sx - 4, my(PITCH.centerY - PITCH.penaltyHalfHeight), PITCH.penaltyDepth * sx, PITCH.penaltyHalfHeight * 2 * sy);
    ctx.strokeRect(c.width - PITCH.sixYardDepth * sx - 4, my(PITCH.centerY - PITCH.sixYardHalfHeight), PITCH.sixYardDepth * sx, PITCH.sixYardHalfHeight * 2 * sy);
    ctx.beginPath();
    ctx.arc(c.width - PITCH.penaltySpotOffset * sx, c.height / 2, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(c.width - PITCH.penaltySpotOffset * sx, c.height / 2, 56 * sx, Math.PI - 0.62, Math.PI + 0.62);
    ctx.stroke();

    const cr = 16 * sx;
    ctx.beginPath(); ctx.arc(4, 4, cr, 0, Math.PI * 0.5); ctx.stroke();
    ctx.beginPath(); ctx.arc(c.width - 4, 4, cr, Math.PI * 0.5, Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(c.width - 4, c.height - 4, cr, Math.PI, Math.PI * 1.5); ctx.stroke();
    ctx.beginPath(); ctx.arc(4, c.height - 4, cr, Math.PI * 1.5, Math.PI * 2); ctx.stroke();

    const pitchTex = new THREE.CanvasTexture(c);
    pitchTex.colorSpace = THREE.SRGBColorSpace;
    pitchTex.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());

    const pitchMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(PITCH.width * WORLD_SCALE, PITCH.height * WORLD_SCALE),
      new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.82, metalness: 0.04 }),
    );
    pitchMesh.rotation.x = -Math.PI / 2;
    pitchMesh.receiveShadow = true;
    this.scene.add(pitchMesh);
  }

  buildStadiumStands() {
    let crowdTex = null;
    if (this.assets && this.assets.crowdStands) {
      crowdTex = new THREE.Texture(this.assets.crowdStands);
      crowdTex.needsUpdate = true;
      crowdTex.colorSpace = THREE.SRGBColorSpace;
      crowdTex.wrapS = THREE.RepeatWrapping;
      crowdTex.wrapT = THREE.ClampToEdgeWrapping;
      crowdTex.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    }

    const makeStandMat = (repeatX) => {
      if (crowdTex) {
        const cloned = crowdTex.clone();
        cloned.needsUpdate = true;
        cloned.repeat.set(repeatX, 1);
        return new THREE.MeshStandardMaterial({ map: cloned, roughness: 0.82, metalness: 0.05 });
      }
      return new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.9 });
    };

    const wallMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.7, metalness: 0.25 });

    const northStand = new THREE.Mesh(new THREE.PlaneGeometry(136, 24), makeStandMat(3));
    northStand.position.set(0, 9.2, -41);
    northStand.rotation.x = -0.58;
    this.scene.add(northStand);
    this.standMeshes.push(northStand);

    const northRoof = new THREE.Mesh(new THREE.BoxGeometry(140, 1.4, 14), roofMat);
    northRoof.position.set(0, 20.5, -49);
    this.scene.add(northRoof);

    const westStand = new THREE.Mesh(new THREE.PlaneGeometry(78, 22), makeStandMat(2));
    westStand.position.set(-67, 8.6, 0);
    westStand.rotation.order = 'YXZ';
    westStand.rotation.y = Math.PI / 2;
    westStand.rotation.x = -0.58;
    this.scene.add(westStand);
    this.standMeshes.push(westStand);

    const eastStand = new THREE.Mesh(new THREE.PlaneGeometry(78, 22), makeStandMat(2));
    eastStand.position.set(67, 8.6, 0);
    eastStand.rotation.order = 'YXZ';
    eastStand.rotation.y = -Math.PI / 2;
    eastStand.rotation.x = -0.58;
    this.scene.add(eastStand);
    this.standMeshes.push(eastStand);

    const northWall = new THREE.Mesh(new THREE.BoxGeometry(132, 2.2, 1.2), wallMat);
    northWall.position.set(0, 1.0, -32.2);
    this.scene.add(northWall);

    // Lightweight waving supporter flags & camera flashes over crisp 2D-textured grandstands (60fps mobile smooth)
    // Squad-crested waving supporter flags in Home (Solaris FC) & Away (Aurora United) sections
    const makeSquadFlagMat = (team) => {
      const isHome = team === 'home';
      const fc = document.createElement('canvas');
      fc.width = 256; fc.height = 148;
      const fctx = fc.getContext('2d');
      // Club striped flag field
      fctx.fillStyle = isHome ? '#991b1b' : '#1e3a8a';
      fctx.fillRect(0, 0, 256, 148);
      fctx.fillStyle = isHome ? '#f5b727' : '#2563eb';
      fctx.fillRect(0, 24, 256, 100);
      // Diagonal accent sash
      fctx.fillStyle = isHome ? 'rgba(200, 35, 51, 0.72)' : 'rgba(56, 189, 248, 0.55)';
      fctx.beginPath();
      fctx.moveTo(0, 148); fctx.lineTo(110, 0); fctx.lineTo(165, 0); fctx.lineTo(55, 148);
      fctx.closePath();
      fctx.fill();
      // Gold/Ice border trim
      fctx.strokeStyle = isHome ? '#fde047' : '#67e8f9';
      fctx.lineWidth = 6;
      fctx.strokeRect(3, 3, 250, 142);
      // Draw real generated club crest on the flag!
      const crestImg = this.assets ? (isHome ? this.assets.crestSolaris : this.assets.crestAurora) : null;
      if (crestImg) {
        fctx.drawImage(crestImg, 22, 24, 96, 96);
      }
      // Squad short name
      fctx.fillStyle = isHome ? '#111827' : '#ffffff';
      fctx.font = '900 30px sans-serif';
      fctx.textAlign = 'left';
      fctx.textBaseline = 'middle';
      fctx.fillText(isHome ? 'SOLARIS' : 'AURORA', 124, 64);
      fctx.font = '800 18px sans-serif';
      fctx.fillStyle = isHome ? '#7f1d1d' : '#bae6fd';
      fctx.fillText(isHome ? 'FC • HOME' : 'UTD • AWAY', 124, 96);

      const tex = new THREE.CanvasTexture(fc);
      tex.colorSpace = THREE.SRGBColorSpace;
      return new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.48 });
    };

    const homeFlagMat = makeSquadFlagMat('home');
    const awayFlagMat = makeSquadFlagMat('away');
    this.supporterFlags = [];
    const flagSpecs = [
      { x: -42, z: -36.5, team: 'home' }, { x: -24, z: -37.2, team: 'home' }, { x: -9, z: -36.5, team: 'home' },
      { x: 12, z: -36.5, team: 'away' }, { x: 28, z: -37.2, team: 'away' }, { x: 44, z: -36.5, team: 'away' },
    ];
    for (const fs of flagSpecs) {
      const g = new THREE.Group();
      g.position.set(fs.x, 5.2, fs.z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 4.6, 6), new THREE.MeshStandardMaterial({ color: '#e2e8f0' }));
      pole.position.y = 2.3;
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.0, 5, 1), fs.team === 'home' ? homeFlagMat : awayFlagMat);
      cloth.position.set(1.7, 3.6, 0);
      g.add(pole, cloth);
      this.scene.add(g);
      this.supporterFlags.push({ group: g, cloth, baseX: fs.x });
    }

    // Stadium camera flash sparkles across stands
    this.flashSprites = [];
    const flashMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false });
    for (let i = 0; i < 14; i++) {
      const sp = new THREE.Mesh(new THREE.CircleGeometry(0.55, 8), flashMat.clone());
      sp.position.set(-54 + (i * 8.3) % 108, 4.5 + (i % 4) * 3.2, -35 - (i % 3) * 3.5);
      this.scene.add(sp);
      this.flashSprites.push({ mesh: sp, phase: i * 1.7 });
    }
  }

  buildSponsorBoards() {
    const segLen = (PITCH.width * WORLD_SCALE) / SPONSOR_BOARDS.length;
    SPONSOR_BOARDS.forEach((b, i) => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 64;
      const ctx = c.getContext('2d');
      ctx.fillStyle = b.bg;
      ctx.fillRect(0, 0, 512, 64);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 508, 60);
      ctx.fillStyle = b.fg;
      ctx.font = '900 32px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.text, 256, 33);

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: new THREE.Color(b.fg),
        emissiveMap: tex,
        emissiveIntensity: 0.28,
        roughness: 0.38,
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(segLen - 0.3, 1.65, 0.35), mat);
      board.position.set(-52.8 + (i + 0.5) * segLen, 0.85, -30.5);
      this.scene.add(board);
    });
  }

  buildFloodlights() {
    const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.6, roughness: 0.4 });
    const lampMat = new THREE.MeshBasicMaterial({ color: '#fffbe6' });
    const glowMat = new THREE.MeshBasicMaterial({
      color: '#fff7d6',
      transparent: true,
      opacity: 0.075,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const towers = [[-64, -36], [64, -36], [-64, 36], [64, 36]];
    for (const [tx, tz] of towers) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 34, 8), poleMat);
      pole.position.set(tx, 17, tz);
      this.scene.add(pole);

      const head = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.6, 1.2), lampMat);
      head.position.set(tx, 34, tz);
      head.lookAt(0, 0, 0);
      this.scene.add(head);

      const cone = new THREE.Mesh(new THREE.ConeGeometry(16, 46, 14, 1, true), glowMat);
      cone.position.set(tx * 0.68, 17, tz * 0.68);
      cone.lookAt(0, 0, 0);
      cone.rotateX(Math.PI / 2);
      this.scene.add(cone);
    }
  }

  buildGoals() {
    const postMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.35, roughness: 0.25 });

    const nc = document.createElement('canvas');
    nc.width = 128;
    nc.height = 128;
    const nctx = nc.getContext('2d');
    nctx.strokeStyle = 'rgba(255, 255, 255, 0.64)';
    nctx.lineWidth = 4;
    for (let i = 0; i <= 128; i += 16) {
      nctx.beginPath(); nctx.moveTo(i, 0); nctx.lineTo(i, 128); nctx.stroke();
      nctx.beginPath(); nctx.moveTo(0, i); nctx.lineTo(128, i); nctx.stroke();
    }
    const netTex = new THREE.CanvasTexture(nc);
    netTex.wrapS = THREE.RepeatWrapping;
    netTex.wrapT = THREE.RepeatWrapping;
    netTex.repeat.set(4, 2);

    const netMat = new THREE.MeshBasicMaterial({
      map: netTex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const goalW = PITCH.goalHalfHeight * 2 * WORLD_SCALE;
    const goalH = PITCH.goalCrossbarZ * WORLD_SCALE;
    const goalD = PITCH.goalDepth * WORLD_SCALE;

    for (const side of ['left', 'right']) {
      const isLeft = side === 'left';
      const dir = isLeft ? -1 : 1;
      const gx = isLeft ? toWorldX(PITCH.left) : toWorldX(PITCH.right);
      const group = new THREE.Group();

      const postGeo = new THREE.CylinderGeometry(0.18, 0.18, goalH, 10);
      const p1 = new THREE.Mesh(postGeo, postMat);
      p1.position.set(gx, goalH / 2, -goalW / 2);
      p1.castShadow = true;
      const p2 = new THREE.Mesh(postGeo, postMat);
      p2.position.set(gx, goalH / 2, goalW / 2);
      p2.castShadow = true;

      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, goalW + 0.36, 10), postMat);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(gx, goalH, 0);
      bar.castShadow = true;
      group.add(p1, p2, bar);

      const backNet = new THREE.Mesh(new THREE.PlaneGeometry(goalW, goalH, 10, 6), netMat);
      backNet.position.set(gx + dir * goalD, goalH / 2, 0);
      backNet.rotation.y = Math.PI / 2;
      group.add(backNet);

      const topNet = new THREE.Mesh(new THREE.PlaneGeometry(goalD, goalW), netMat);
      topNet.rotation.x = Math.PI / 2;
      topNet.position.set(gx + dir * (goalD / 2), goalH, 0);
      group.add(topNet);

      const sideNet1 = new THREE.Mesh(new THREE.PlaneGeometry(goalD, goalH), netMat);
      sideNet1.position.set(gx + dir * (goalD / 2), goalH / 2, -goalW / 2);
      const sideNet2 = new THREE.Mesh(new THREE.PlaneGeometry(goalD, goalH), netMat);
      sideNet2.position.set(gx + dir * (goalD / 2), goalH / 2, goalW / 2);
      group.add(sideNet1, sideNet2);

      this.scene.add(group);
      this.goalNets[side] = backNet;
    }
  }

  buildCornerFlags() {
    const poleMat = new THREE.MeshStandardMaterial({ color: '#ffffff' });
    const flagMat = new THREE.MeshStandardMaterial({ color: '#f5b727', side: THREE.DoubleSide });
    const corners = [
      [PITCH.left, PITCH.top],
      [PITCH.right, PITCH.top],
      [PITCH.left, PITCH.bottom],
      [PITCH.right, PITCH.bottom],
    ];
    for (const [cx, cy] of corners) {
      const g = new THREE.Group();
      g.position.set(toWorldX(cx), 0, toWorldZ(cy));
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 6), poleMat);
      pole.position.y = 1.2;
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.7), flagMat);
      flag.position.set(0.55, 2.05, 0);
      g.add(pole, flag);
      this.scene.add(g);
      this.cornerFlags.push(flag);
    }
  }

  buildBall() {
    let ballTex = null;
    if (this.assets && this.assets.ballSprite) {
      ballTex = new THREE.Texture(this.assets.ballSprite);
      ballTex.needsUpdate = true;
      ballTex.colorSpace = THREE.SRGBColorSpace;
    }
    this.ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 24, 24),
      new THREE.MeshStandardMaterial({ map: ballTex, color: '#ffffff', roughness: 0.28, metalness: 0.1 }),
    );
    this.ballMesh.castShadow = true;
    this.scene.add(this.ballMesh);

    this.ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.58, 18),
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.45, depthWrite: false }),
    );
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.04;
    this.scene.add(this.ballShadow);

    const orbGeo = new THREE.SphereGeometry(0.30, 10, 10);
    for (let i = 0; i < 16; i++) {
      const orb = new THREE.Mesh(
        orbGeo,
        new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0, depthWrite: false }),
      );
      orb.visible = false;
      this.scene.add(orb);
      this.trailMeshes.push(orb);
    }
  }

  buildTacticalGuides() {
    this.passLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineDashedMaterial({ color: '#fde047', dashSize: 1.4, gapSize: 0.9 }),
    );
    this.passLine.visible = false;
    this.tacticalGroup.add(this.passLine);

    this.passReticle = new THREE.Mesh(
      new THREE.RingGeometry(1.85, 2.35, 28),
      new THREE.MeshBasicMaterial({ color: '#fde047', side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    this.passReticle.rotation.x = -Math.PI / 2;
    this.passReticle.position.y = 0.08;
    this.passReticle.visible = false;
    this.tacticalGroup.add(this.passReticle);

    this.shotLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: '#f97316' }),
    );
    this.shotLine.visible = false;
    this.tacticalGroup.add(this.shotLine);

    this.pressRing = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 2.2, 24),
      new THREE.MeshBasicMaterial({ color: '#ef4444', side: THREE.DoubleSide, transparent: true, opacity: 0.88 }),
    );
    this.pressRing.rotation.x = -Math.PI / 2;
    this.pressRing.position.y = 0.08;
    this.pressRing.visible = false;
    this.tacticalGroup.add(this.pressRing);
  }

  createHumanRig({ jerseyColor, trimColor, shortsColor, sockColor, skin, hair, numberText, numberColor, isGk = false, isRef = false }) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const jc = document.createElement('canvas');
    jc.width = 128;
    jc.height = 128;
    const jctx = jc.getContext('2d');
    jctx.fillStyle = jerseyColor;
    jctx.fillRect(0, 0, 128, 128);
    jctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let sx = 0; sx < 128; sx += 16) jctx.fillRect(sx, 0, 7, 128);
    jctx.fillStyle = trimColor;
    jctx.fillRect(0, 0, 128, 18);
    jctx.fillRect(0, 110, 128, 18);
    jctx.fillStyle = '#ffffff';
    jctx.fillRect(16, 28, 18, 18);
    if (numberText) {
      jctx.fillStyle = numberColor;
      jctx.font = '900 58px sans-serif';
      jctx.textAlign = 'center';
      jctx.textBaseline = 'middle';
      jctx.fillText(numberText, 64, 66);
    }
    const jerseyTex = new THREE.CanvasTexture(jc);
    jerseyTex.colorSpace = THREE.SRGBColorSpace;

    const jerseyMat = new THREE.MeshStandardMaterial({ map: jerseyTex, roughness: 0.55, metalness: 0.08 });
    const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.55 });
    const shortsMat = new THREE.MeshStandardMaterial({ color: shortsColor, roughness: 0.68 });
    const sockMat = new THREE.MeshStandardMaterial({ color: sockColor, roughness: 0.72 });
    const skinMat = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.58 });
    const hairMat = new THREE.MeshStandardMaterial({ color: hair, roughness: 0.72 });
    const bootMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.35, metalness: 0.15 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });

    // Crisp 6-face athletic jersey torso with large unmistakable back jersey number & front chest stripe
    const backC = document.createElement('canvas');
    backC.width = 128; backC.height = 128;
    const bctx = backC.getContext('2d');
    bctx.fillStyle = jerseyColor;
    bctx.fillRect(0, 0, 128, 128);
    bctx.fillStyle = trimColor;
    bctx.fillRect(0, 0, 128, 16);
    bctx.fillRect(0, 112, 128, 16);
    if (numberText) {
      bctx.fillStyle = numberColor;
      bctx.strokeStyle = numberColor === '#ffffff' ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.45)';
      bctx.lineWidth = 4;
      bctx.font = '900 76px sans-serif';
      bctx.textAlign = 'center';
      bctx.textBaseline = 'middle';
      bctx.strokeText(numberText, 64, 68);
      bctx.fillText(numberText, 64, 68);
    }
    const backTex = new THREE.CanvasTexture(backC);
    backTex.colorSpace = THREE.SRGBColorSpace;
    const backMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.52, metalness: 0.08 });
    const plainMat = new THREE.MeshStandardMaterial({ color: jerseyColor, roughness: 0.55, metalness: 0.08 });
    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(1.62, 1.72, 0.94),
      [plainMat, plainMat, trimMat, plainMat, jerseyMat, backMat],
    );
    torso.position.y = 2.55;
    torso.castShadow = true;
    body.add(torso);

    const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 1.12, 6, 10), trimMat);
    shoulders.rotation.z = Math.PI / 2;
    shoulders.position.y = 3.22;
    shoulders.castShadow = true;
    body.add(shoulders);

    // Sculpted shorts
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.74, 10), shortsMat);
    shorts.scale.set(1.12, 1, 0.76);
    shorts.position.y = 1.46;
    shorts.castShadow = true;
    body.add(shorts);

    // Articulated legs with thigh, sock, and cleat
    const makeLeg = (xOff) => {
      const pivot = new THREE.Group();
      pivot.position.set(xOff, 1.24, 0);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.62, 8), skinMat);
      thigh.position.y = -0.32;
      thigh.castShadow = true;
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.56, 8), sockMat);
      sock.position.y = -0.84;
      sock.castShadow = true;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.78), bootMat);
      boot.position.set(0, -1.14, 0.16);
      boot.castShadow = true;
      pivot.add(thigh, sock, boot);
      return pivot;
    };
    const leftLeg = makeLeg(-0.38);
    const rightLeg = makeLeg(0.38);
    body.add(leftLeg, rightLeg);

    // Articulated arms
    const makeArm = (xOff) => {
      const pivot = new THREE.Group();
      pivot.position.set(xOff, 3.22, 0);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.58, 8), jerseyMat);
      sleeve.position.y = -0.26;
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.88, 8), skinMat);
      forearm.position.y = -0.86;
      forearm.castShadow = true;
      pivot.add(sleeve, forearm);
      if (isGk) {
        const glove = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.34), gloveMat);
        glove.position.set(0, -1.36, 0.08);
        pivot.add(glove);
      }
      return pivot;
    };
    const leftArm = makeArm(-0.96);
    const rightArm = makeArm(0.96);
    body.add(leftArm, rightArm);

    // Neck, sculpted head & hair
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.3, 8), skinMat);
    neck.position.y = 3.55;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.54, 14, 14), skinMat);
    head.position.y = 4.02;
    head.castShadow = true;
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.57, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
    hairCap.position.y = 4.07;
    body.add(neck, head, hairCap);

    // Glossy textured 3D Yellow & Red referee card prop
    let cardMesh = null;
    if (isRef) {
      const makeCardTex = (bg, border, label) => {
        const cc = document.createElement('canvas');
        cc.width = 64; cc.height = 96;
        const cctx = cc.getContext('2d');
        cctx.fillStyle = bg;
        cctx.fillRect(0, 0, 64, 96);
        cctx.strokeStyle = border;
        cctx.lineWidth = 6;
        cctx.strokeRect(4, 4, 56, 88);
        cctx.fillStyle = 'rgba(255,255,255,0.28)';
        cctx.fillRect(8, 10, 48, 12);
        cctx.fillStyle = border;
        cctx.font = '900 18px sans-serif';
        cctx.textAlign = 'center';
        cctx.textBaseline = 'middle';
        cctx.fillText(label, 32, 54);
        const t = new THREE.CanvasTexture(cc);
        t.colorSpace = THREE.SRGBColorSpace;
        return t;
      };
      this.yellowCardTex = makeCardTex('#facc15', '#713f12', 'YC');
      this.redCardTex = makeCardTex('#ef4444', '#7f1d1d', 'RC');
      cardMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 1.08, 0.08),
        new THREE.MeshStandardMaterial({ map: this.yellowCardTex, emissive: new THREE.Color('#facc15'), emissiveIntensity: 0.35, roughness: 0.2 }),
      );
      cardMesh.position.set(0, -1.62, 0.24);
      cardMesh.visible = false;
      rightArm.add(cardMesh);
    }

    return { root, body, leftLeg, rightLeg, leftArm, rightArm, cardMesh };
  }

  createPlayerModel(p) {
    const club = CLUBS[p.team];
    const isGk = p.role === 'GK';
    const skinTones = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#d2996c', '#a5694f'];
    const hairTones = ['#1c1917', '#451a03', '#78350f', '#27272a', '#92400e', '#111827', '#b45309'];

    const rig = this.createHumanRig({
      jerseyColor: isGk ? club.gkJersey : club.jersey,
      trimColor: isGk ? club.gkTrim : club.trim,
      shortsColor: isGk ? '#111827' : club.shorts,
      sockColor: isGk ? '#111827' : (p.team === 'home' ? club.trim : '#f8fafc'),
      skin: skinTones[(p.num + p.slotIndex) % skinTones.length],
      hair: hairTones[(p.num * 3 + p.slotIndex) % hairTones.length],
      numberText: String(p.num),
      numberColor: isGk ? '#ffffff' : club.numberColor,
      isGk,
    });

    const selectRing = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 1.92, 28),
      new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, transparent: true, opacity: 0.0 }),
    );
    selectRing.rotation.x = -Math.PI / 2;
    selectRing.position.y = 0.06;
    rig.root.add(selectRing);

    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 256;
    labelCanvas.height = 64;
    const lctx = labelCanvas.getContext('2d');
    lctx.fillStyle = 'rgba(7, 16, 25, 0.88)';
    lctx.fillRect(14, 12, 228, 40);
    lctx.strokeStyle = p.team === 'home' ? CLUBS.home.jersey : CLUBS.away.accent;
    lctx.lineWidth = 4;
    lctx.strokeRect(14, 12, 228, 40);
    lctx.fillStyle = '#ffffff';
    lctx.font = '900 24px sans-serif';
    lctx.textAlign = 'center';
    lctx.textBaseline = 'middle';
    lctx.fillText(`#${p.num} ${p.name}`, 128, 33);

    const labelTex = new THREE.CanvasTexture(labelCanvas);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const labelSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthTest: false }));
    labelSprite.scale.set(7.0, 1.75, 1);
    labelSprite.position.set(0, 5.8, 0);
    labelSprite.visible = false;
    rig.root.add(labelSprite);

    this.scene.add(rig.root);
    return { ...rig, selectRing, labelSprite };
  }

  createRefereeModel() {
    const rig = this.createHumanRig({
      jerseyColor: '#d9f99d',
      trimColor: '#111827',
      shortsColor: '#0f172a',
      sockColor: '#0f172a',
      skin: '#e0ac69',
      hair: '#1f2937',
      numberText: 'REF',
      numberColor: '#111827',
      isRef: true,
    });

    const badgeCanvas = document.createElement('canvas');
    badgeCanvas.width = 160;
    badgeCanvas.height = 48;
    const bctx = badgeCanvas.getContext('2d');
    bctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    bctx.fillRect(8, 6, 144, 36);
    bctx.strokeStyle = '#bef264';
    bctx.lineWidth = 3;
    bctx.strokeRect(8, 6, 144, 36);
    bctx.fillStyle = '#bef264';
    bctx.font = '900 20px sans-serif';
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillText('REFEREE', 80, 24);
    const bTex = new THREE.CanvasTexture(badgeCanvas);
    bTex.colorSpace = THREE.SRGBColorSpace;
    const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: bTex, transparent: true, depthTest: false }));
    badge.scale.set(5.2, 1.5, 1);
    badge.position.set(0, 5.8, 0);
    badge.visible = false;
    rig.root.add(badge);

    this.scene.add(rig.root);
    return { ...rig, badge };
  }

  ensurePlayers(players) {
    for (const p of players) {
      if (!this.playerMeshes.has(p.id)) {
        this.playerMeshes.set(p.id, this.createPlayerModel(p));
      }
    }
  }

  screenToPitch(normX, normY) {
    const ndc = new THREE.Vector2(normX * 2 - 1, -(normY * 2 - 1));
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      return {
        x: PITCH.centerX + hit.x / WORLD_SCALE,
        y: PITCH.centerY + hit.z / WORLD_SCALE,
      };
    }
    return { x: PITCH.centerX, y: PITCH.centerY };
  }

  render(match, input, timeSec) {
    this.initScene();
    this.ensurePlayers(match.players);

    const desiredCamX = Math.max(-7, Math.min(7, toWorldX(match.ball.x) * 0.12));
    this.camTargetX += (desiredCamX - this.camTargetX) * 0.05;
    const shakeX = match.screenShake > 0.01 ? (Math.random() - 0.5) * match.screenShake * 1.4 : 0;
    const shakeY = match.screenShake > 0.01 ? (Math.random() - 0.5) * match.screenShake * 1.0 : 0;

    this.camera.position.set(this.camTargetX + shakeX, 47.0 + shakeY, 81.5);
    this.camera.lookAt(this.camTargetX * 0.45, 0.5, -3.0);

    // Update all 14 articulated 3D players with dynamic running, kicking, and sliding animations
    for (const p of match.players) {
      const m = this.playerMeshes.get(p.id);
      if (!m) continue;
      if (p.sentOff) {
        m.root.visible = false;
        continue;
      }
      m.root.visible = true;
      m.root.position.set(toWorldX(p.x), 0, toWorldZ(p.y));
      m.root.rotation.y = Math.atan2(Math.cos(p.facing), Math.sin(p.facing));

      const speed = Math.hypot(p.vx, p.vy);
      if (p.celebrateMode) {
        if (p.celebrateMode === 'knee_slide') {
          m.body.rotation.z = 0;
          m.body.rotation.x = -0.35;
          m.body.position.y = -0.65;
          m.leftLeg.rotation.x = 1.25;
          m.rightLeg.rotation.x = 1.25;
          m.leftArm.rotation.x = -2.4;
          m.rightArm.rotation.x = -2.4;
        } else if (p.celebrateMode === 'fist_pump') {
          m.body.rotation.z = 0;
          m.body.rotation.x = -0.1;
          m.body.position.y = Math.abs(Math.sin(timeSec * 10)) * 0.65;
          m.leftArm.rotation.x = -2.85;
          m.rightArm.rotation.x = -2.85;
          m.leftLeg.rotation.x = Math.sin(timeSec * 10) * 0.35;
          m.rightLeg.rotation.x = -Math.sin(timeSec * 10) * 0.35;
        } else {
          m.body.rotation.z = 0;
          m.body.rotation.x = 0.14;
          m.body.position.y = Math.abs(Math.sin(p.stridePhase * 2)) * 0.3;
          m.leftArm.rotation.z = 1.25;
          m.rightArm.rotation.z = -1.25;
          m.leftArm.rotation.x = -0.4;
          m.rightArm.rotation.x = -0.4;
        }
      } else if (p.diveTimer > 0) {
        // Full-stretch 3D goalkeeper diving save pose with outstretched gloved hands!
        const dirSign = p.diveDirY >= 0 ? 1 : -1;
        m.body.rotation.z = dirSign * 1.32;
        m.body.rotation.x = 0.15;
        m.body.position.y = 1.25;
        m.leftArm.rotation.x = -2.95;
        m.rightArm.rotation.x = -2.95;
        m.leftLeg.rotation.x = 0.28;
        m.rightLeg.rotation.x = -0.18;
      } else if (p.slideAnimTimer > 0) {
        // Horizontal 3D turf slide tackle pose
        m.body.rotation.z = 0;
        m.body.rotation.x = -1.18;
        m.body.position.y = 0.65;
        m.rightLeg.rotation.x = -0.45;
        m.leftLeg.rotation.x = 0.65;
        m.leftArm.rotation.x = -0.8;
        m.rightArm.rotation.x = 0.5;
      } else {
        // Fluid sprint forward lean, stride, and kick follow-through
        m.body.rotation.z = Math.sin(p.stridePhase * 1.9) * Math.min(0.06, speed / 2200);
        const lean = Math.min(0.30, (speed / 235) * 0.28);
        m.body.rotation.x = lean;
        m.body.position.y = Math.abs(Math.sin(p.stridePhase * 2.0)) * Math.min(0.28, speed / 540);
        const swing = Math.sin(p.stridePhase * 2.0) * Math.min(0.88, speed / 130);
        m.leftLeg.rotation.x = swing;
        m.rightLeg.rotation.x = p.kickAnimTimer > 0 ? -1.18 : -swing;
        m.leftArm.rotation.z = 0;
        m.rightArm.rotation.z = 0;
        m.leftArm.rotation.x = -swing * 0.85;
        m.rightArm.rotation.x = p.kickAnimTimer > 0 ? 0.72 : swing * 0.85;
      }

      const isCtrl = p === match.controlledPlayer;
      const isCarrier = match.ball.owner === p;
      m.selectRing.material.opacity = isCtrl ? 0.94 : 0.38;
      m.selectRing.material.color.set(
        isCtrl ? '#facc15' : (p.stamina > 45 ? '#4ade80' : '#f87171'),
      );
      m.labelSprite.visible = isCtrl || isCarrier;
    }

    // Update visible On-Pitch 3D Referee
    if (this.refereeMesh && match.referee) {
      const ref = match.referee;
      const rm = this.refereeMesh;
      rm.root.position.set(toWorldX(ref.x), 0, toWorldZ(ref.y));
      rm.root.rotation.y = Math.atan2(Math.cos(ref.facing), Math.sin(ref.facing));
      const rSpeed = Math.hypot(ref.vx, ref.vy);
      const rSwing = Math.sin(ref.stridePhase * 2.0) * Math.min(0.72, rSpeed / 140);
      rm.body.rotation.x = Math.min(0.2, rSpeed / 700);
      rm.leftLeg.rotation.x = rSwing;
      rm.rightLeg.rotation.x = -rSwing;
      rm.leftArm.rotation.x = -rSwing * 0.6;

      if (ref.showingCard === 'yellow' || ref.showingCard === 'red') {
        const prog = Math.min(1, ref.cardRaiseProgress || 1);
        const eased = 1 - Math.pow(1 - prog, 3);
        rm.rightArm.rotation.x = -0.4 - eased * 2.55;
        rm.leftArm.rotation.x = -0.35 * eased;
        rm.cardMesh.visible = true;
        const isRed = ref.showingCard === 'red';
        rm.cardMesh.material.map = isRed ? this.redCardTex : this.yellowCardTex;
        rm.cardMesh.material.emissive.set(isRed ? '#ef4444' : '#facc15');
        rm.cardMesh.material.needsUpdate = true;
        rm.badge.visible = true;
      } else if (ref.showingCard === 'goal_point') {
        rm.rightArm.rotation.x = -1.55;
        rm.leftArm.rotation.x = -0.25;
        rm.cardMesh.visible = false;
        rm.badge.visible = true;
      } else if (ref.showingCard === 'var') {
        rm.rightArm.rotation.x = -1.6;
        rm.leftArm.rotation.x = -1.6;
        rm.cardMesh.visible = false;
        rm.badge.visible = true;
      } else {
        rm.rightArm.rotation.x = rSwing * 0.6;
        rm.cardMesh.visible = false;
        rm.badge.visible = match.state === 'var_review' || match.state === 'foul_stop';
      }
    }

    // Update 3D ball & shadow
    const bx = toWorldX(match.ball.x);
    const by = 0.52 + toWorldY(match.ball.z);
    const bz = toWorldZ(match.ball.y);
    this.ballMesh.position.set(bx, by, bz);
    this.ballMesh.rotation.x = match.ball.rollX || match.ball.angle * 0.7;
    this.ballMesh.rotation.z = match.ball.rollZ || -match.ball.angle * 0.5;
    this.ballMesh.rotation.y = (match.ball.spin || 0) * 1.4;

    this.ballShadow.position.set(bx, 0.05, bz);
    const sScale = Math.max(0.45, 1 - match.ball.z / 110);
    this.ballShadow.scale.set(sScale, sScale, 1);

    // 3D shot trail
    for (let i = 0; i < this.trailMeshes.length; i++) {
      const orb = this.trailMeshes[i];
      const pt = match.ball.trail[i];
      if (pt) {
        orb.visible = true;
        orb.position.set(toWorldX(pt.x), 0.52 + toWorldY(pt.z), toWorldZ(pt.y));
        const frac = (i + 1) / match.ball.trail.length;
        orb.scale.setScalar(0.45 + frac * 0.85);
        orb.material.opacity = pt.alpha * 0.58;
      } else {
        orb.visible = false;
      }
    }

    // Tactical pass/shot/press ground guides
    const ctrl = match.controlledPlayer;
    if (ctrl && match.state === 'playing' && match.passPreviewTarget && match.ball.owner === ctrl) {
      const t = match.passPreviewTarget;
      this.passLine.geometry.setFromPoints([
        new THREE.Vector3(toWorldX(ctrl.x), 0.14, toWorldZ(ctrl.y)),
        new THREE.Vector3(toWorldX(t.x), 0.14, toWorldZ(t.y)),
      ]);
      this.passLine.computeLineDistances();
      this.passLine.visible = true;
      this.passReticle.position.set(toWorldX(t.x), 0.1, toWorldZ(t.y));
      this.passReticle.visible = true;
    } else {
      this.passLine.visible = false;
      this.passReticle.visible = false;
    }

    const shot = match.shotPreviewArc || (input.chargingShot && ctrl && match.ball.owner === ctrl
      ? { aimX: Math.cos(ctrl.facing), aimY: Math.sin(ctrl.facing), power: input.shotCharge }
      : null);
    if (shot && ctrl) {
      const len = (75 + shot.power * 130) * WORLD_SCALE;
      const sx = toWorldX(ctrl.x);
      const sz = toWorldZ(ctrl.y);
      this.shotLine.geometry.setFromPoints([
        new THREE.Vector3(sx, 0.25, sz),
        new THREE.Vector3(sx + shot.aimX * len, 0.25 + shot.power * 2.2, sz + shot.aimY * len),
      ]);
      this.shotLine.visible = true;
    } else {
      this.shotLine.visible = false;
    }

    if (match.secondPressPlayer && match.state === 'playing') {
      this.pressRing.position.set(toWorldX(match.secondPressPlayer.x), 0.1, toWorldZ(match.secondPressPlayer.y));
      this.pressRing.visible = true;
    } else {
      this.pressRing.visible = false;
    }

    this.cornerFlags.forEach((f, idx) => {
      f.rotation.y = Math.sin(timeSec * 4.2 + idx) * 0.35;
    });
    const ripple = match.ball.netRipple;
    if (ripple && ripple.side && ripple.timer > 0 && this.goalNets[ripple.side]) {
      const net = this.goalNets[ripple.side];
      net.position.x = (ripple.side === 'left' ? -56.4 : 56.4) + Math.sin(timeSec * 32) * ripple.timer * 0.45;
    }

    const bounce = Math.abs(Math.sin(timeSec * (4 + match.crowd.excitement * 10))) * match.crowd.excitement * 0.32;
    this.standMeshes.forEach((st) => {
      st.position.y = 8.9 + bounce;
    });
    if (this.supporterFlags) {
      const mood = match.crowd.mood || 'calm';
      const isGoal = mood === 'goal';
      // Wave giant supporter flags
      const flagSpeed = isGoal ? 9.5 : 3.2;
      const flagAmp = isGoal ? 0.45 : 0.16;
      for (const fl of this.supporterFlags) {
        fl.group.rotation.z = Math.sin(timeSec * flagSpeed + fl.baseX) * flagAmp;
        fl.cloth.rotation.y = Math.cos(timeSec * flagSpeed * 1.3 + fl.baseX) * 0.35;
      }

      // Sparkling stadium camera flashes
      for (const sp of this.flashSprites) {
        const pulse = Math.sin(timeSec * (isGoal ? 16 : 6) + sp.phase);
        sp.mesh.material.opacity = pulse > (isGoal ? 0.65 : 0.92) ? (pulse - 0.6) * 2.4 : 0;
      }
    }

    this.syncConfetti(match.crowd);
    this.syncVfxAndSetPiece(match);
    this.renderer.render(this.scene, this.camera);
    this.drawMinimap(match);
  }

  syncConfetti(crowd) {
    while (this.confettiMeshes.length < crowd.confetti.length) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.65, 0.42),
        new THREE.MeshBasicMaterial({ color: '#fde047', side: THREE.DoubleSide }),
      );
      this.scene.add(m);
      this.confettiMeshes.push(m);
    }
    for (let i = 0; i < this.confettiMeshes.length; i++) {
      const m = this.confettiMeshes[i];
      const c = crowd.confetti[i];
      if (c) {
        m.visible = true;
        m.position.set(toWorldX(c.x), 1.5 + Math.max(0, c.life) * 3.8, toWorldZ(c.y));
        m.rotation.set(c.rot, c.rot * 0.7, 0);
        m.material.color.set(c.color);
      } else {
        m.visible = false;
      }
    }
  }


  syncVfxAndSetPiece(match) {
    if (!this.vfxMeshes) {
      this.vfxMeshes = [];
      for (let i = 0; i < 8; i++) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.8, 1.35, 24),
          new THREE.MeshBasicMaterial({ color: '#fde047', side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.09;
        ring.visible = false;
        this.scene.add(ring);
        this.vfxMeshes.push(ring);
      }
      this.setPieceRing = new THREE.Mesh(
        new THREE.RingGeometry(1.4, 2.0, 28),
        new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false }),
      );
      this.setPieceRing.rotation.x = -Math.PI / 2;
      this.setPieceRing.position.y = 0.08;
      this.setPieceRing.visible = false;
      this.scene.add(this.setPieceRing);
    }

    const bursts = match.vfxBursts || [];
    for (let i = 0; i < this.vfxMeshes.length; i++) {
      const mesh = this.vfxMeshes[i];
      const b = bursts[i];
      if (b) {
        const t = b.age / b.maxAge;
        mesh.visible = true;
        mesh.position.set(toWorldX(b.x), 0.1, toWorldZ(b.y));
        const sc = 0.8 + t * 2.8;
        mesh.scale.set(sc, sc, 1);
        mesh.material.color.set(b.color);
        mesh.material.opacity = (1 - t) * 0.82;
      } else {
        mesh.visible = false;
      }
    }

    if (match.setPieceSpot && match.state === 'playing') {
      this.setPieceRing.visible = true;
      this.setPieceRing.position.set(toWorldX(match.setPieceSpot.x), 0.08, toWorldZ(match.setPieceSpot.y));
      this.setPieceRing.material.color.set(match.setPieceSpot.type === 'penalty' ? '#facc15' : '#38bdf8');
    } else {
      this.setPieceRing.visible = false;
    }
  }

  drawMinimap(match) {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const mw = this.minimapCanvas.width;
    const mh = this.minimapCanvas.height;

    ctx.clearRect(0, 0, mw, mh);
    ctx.fillStyle = 'rgba(8, 28, 18, 0.9)';
    ctx.fillRect(0, 0, mw, mh);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(1, 1, mw - 2, mh - 2);
    ctx.beginPath();
    ctx.moveTo(mw / 2, 0);
    ctx.lineTo(mw / 2, mh);
    ctx.stroke();

    for (const p of match.players) {
      if (p.sentOff) continue;
      const px = ((p.x - PITCH.left) / PITCH.width) * mw;
      const py = ((p.y - PITCH.top) / PITCH.height) * mh;
      ctx.fillStyle = p.team === 'home' ? CLUBS.home.jersey : CLUBS.away.accent;
      ctx.beginPath();
      ctx.arc(px, py, p === match.controlledPlayer ? 3.8 : 2.7, 0, Math.PI * 2);
      ctx.fill();
    }

    if (match.referee) {
      const rx = ((match.referee.x - PITCH.left) / PITCH.width) * mw;
      const ry = ((match.referee.y - PITCH.top) / PITCH.height) * mh;
      ctx.fillStyle = '#bef264';
      ctx.beginPath();
      ctx.arc(rx, ry, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    const bx = ((match.ball.x - PITCH.left) / PITCH.width) * mw;
    const by = ((match.ball.y - PITCH.top) / PITCH.height) * mh;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(bx, by, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}
