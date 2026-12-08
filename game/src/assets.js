/**
 * Offline image texture loader for 3D stadium stands, mowed turf pitch, and championship ball.
 */

export class GameAssets {
  constructor() {
    this.turfPitch = null;
    this.crowdStands = null;
    this.ballSprite = null;
    this.crestSolaris = null;
    this.crestAurora = null;
    this.ready = false;
  }

  async loadAll(overrideMap = null) {
    const sources = overrideMap || {
      turfPitch: './assets/turf-pitch.jpg',
      crowdStands: './assets/crowd-stands.jpg',
      ballSprite: './assets/ball-sprite.png',
      crestSolaris: './assets/crest-solaris.png',
      crestAurora: './assets/crest-aurora.png',
    };

    const loadImg = (src) => new Promise((resolve) => {
      if (!src) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

    const [turfPitch, crowdStands, ballSprite, crestSolaris, crestAurora] = await Promise.all([
      loadImg(sources.turfPitch),
      loadImg(sources.crowdStands),
      loadImg(sources.ballSprite),
      loadImg(sources.crestSolaris),
      loadImg(sources.crestAurora),
    ]);

    this.turfPitch = turfPitch;
    this.crowdStands = crowdStands;
    this.ballSprite = ballSprite;
    this.crestSolaris = crestSolaris;
    this.crestAurora = crestAurora;
    this.ready = true;
    return this;
  }
}
