/**
 * What happens round the cards: the stage going dark, the flash, the front
 * and the flare of a blast, the sparks, and the shake. Baked textures moved
 * and tinted, no filters.
 */
import {Container, Sprite, Texture} from 'pixi.js';
import {toNumber} from '../../runtime/color';
import {ScreenFlash, ShockFront, Starflare} from '../shared/blast';
import {easeOut} from '../shared/geometry';
import {makeBloomTexture} from '../shared/textures';
import {Sparks} from './sparks';
import {approach} from './tween';

const VIGNETTE = 256;
/** The size `ShockFront` and `Starflare` bake at, in css px. */
const BLAST_TEXTURE = 512;
/** How dark the middle of the stage is against its edges. */
const MIDDLE = 0.72;
const SHAKE_MS = 360;
const SHAKE_HZ = 17;
/** The hardest shake, in shares of the stage's shorter side. */
const SHAKE_REACH = 0.022;

// Perfectly round on purpose: its ragged edge is a cut one, and a hard line on a phone-sized stage
const FRONT = {thickness: 0.42, ragged: 0};
const BLAST = {ringMs: 620, ringStagger: 0.18, ringReach: 2.2, ringSquash: 0, ringAlpha: 0.5, ringCoreAlpha: 0.14};
const FLARE = {flareReach: 1.35, flareAlpha: 0.5, flareSpin: 0.35};
/** The ball of light at the middle: how long it burns, and how far it swells, in sizes of the blast. */
const CORE_MS = 480;
const CORE_REACH = 3.4;
/** How long a flash stays full before it goes, as a share of it. */
const FLASH_HOLD = 0.16;

/** A dark that is deepest at the stage's edges, white for the caller to tint. */
function makeVignetteTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = VIGNETTE;
  canvas.height = VIGNETTE;
  const ctx = canvas.getContext('2d');
  const half = VIGNETTE / 2;
  const gradient = ctx.createRadialGradient(half, half, 0, half, half, half * Math.SQRT2);
  gradient.addColorStop(0, `rgba(255,255,255,${MIDDLE})`);
  gradient.addColorStop(0.45, `rgba(255,255,255,${MIDDLE + 0.06})`);
  gradient.addColorStop(1, 'rgba(255,255,255,1)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIGNETTE, VIGNETTE);
  return Texture.from(canvas);
}

export class Effects {
  /** `world` holds what a shake moves; the dark is under it and the flash over it, and neither moves. */
  constructor(app, options) {
    this.app = app;
    this.o = options;
    this.dim = new Sprite(makeVignetteTexture());
    this.dim.anchor.set(0.5);
    this.dim.alpha = 0;
    app.stage.addChild(this.dim);
    this.world = new Container();
    app.stage.addChild(this.world);
    // Behind the pack and the cards
    this.front = new ShockFront(this.world, 2, FRONT);
    this.core = new Sprite(makeBloomTexture(192, '#ffffff'));
    this.core.anchor.set(0.5);
    this.core.blendMode = 'add';
    this.core.visible = false;
    this.world.addChild(this.core);
    this.flare = new Starflare(this.world, 1);
    this.flash = new ScreenFlash(app.stage);
    this.dimTo = 0;
    this.dimMs = 300;
    this.blast = null;
    this.struck = null;
    this.shaken = null;
    this.setOptions(options);
    this.resize();
  }

  /** The sparks, over everything `world` holds by now. */
  addSparks() {
    this.sparks = new Sparks(this.world);
    this.sparks.share = this.o.cardFan.sparks;
  }

  setOptions(options) {
    this.o = options;
    const theme = options.theme;
    this.colors = {glow: toNumber(theme.glow), beam: toNumber(theme.beam), rim: toNumber(theme.rim), seam: toNumber(theme.seam)};
    this.dim.tint = toNumber(options.cardFan.dimColor, 0);
    if (this.sparks) this.sparks.share = options.cardFan.sparks;
  }

  resize() {
    const {width, height} = this.app.screen;
    this.dim.position.set(width / 2, height / 2);
    this.dim.width = width * 1.02;
    this.dim.height = height * 1.02;
    this.flash.layout(this.app.screen);
  }

  /** The stage as dark as `alpha` 0..1, over about `ms`; at once with none. */
  darken(alpha, ms = 0) {
    this.dimTo = alpha;
    this.dimMs = ms;
    if (!ms) this.dim.alpha = alpha;
  }

  /** A blast at `at`: a front and a flare `size` px large in `color`, `hard` 0..1 how much stage they take. */
  burst(at, size, color, hard = 1) {
    this.blast = {age: 0, hard, size, colors: {...this.colors, glow: color}};
    this.core.position.set(at.x, at.y);
    this.core.tint = color;
    // Both take their textures for one px to a css px; baked for a sharp screen they are larger
    const sharp = this.flare.sprite.texture.width / BLAST_TEXTURE;
    this.front.layout(at, (size * (0.5 + 0.5 * hard)) / sharp);
    this.flare.layout(at, (size * (0.45 + 0.55 * hard)) / sharp);
  }

  strike(alpha, ms, color = 0xffffff) {
    const level = alpha * this.o.cardFan.flash;
    if (level > 0) this.struck = {age: 0, alpha: level, ms, colors: {rim: color}};
  }

  /** The world shaken, `strength` 0..1 of the hardest. */
  shake(strength) {
    const level = Math.min(1, Math.max(0, strength)) * this.o.cardFan.shake;
    if (level > 0) this.shaken = {age: 0, level};
  }

  get still() {
    return !this.blast && !this.struck && !this.shaken && !this.sparks.alive && Math.abs(this.dim.alpha - this.dimTo) < 0.004;
  }

  update(dt) {
    this.sparks.update(dt);
    if (this.dim.alpha !== this.dimTo) {
      this.dim.alpha = this.dimMs ? approach(this.dim.alpha, this.dimTo, dt, this.dimMs) : this.dimTo;
      if (Math.abs(this.dim.alpha - this.dimTo) < 0.004) this.dim.alpha = this.dimTo;
    }
    this.dim.visible = this.dim.alpha > 0;
    if (this.blast) {
      const {hard, colors} = this.blast;
      this.blast.age += dt;
      const ms = 420 + 200 * hard;
      this.front.play(this.blast.age, {...BLAST, ringAlpha: BLAST.ringAlpha * (0.5 + 0.5 * hard)}, colors);
      this.flare.play(this.blast.age, ms, {...FLARE, flareAlpha: 0.55 + 0.45 * hard}, {rim: colors.glow});
      const burnt = this.blast.age / CORE_MS;
      this.core.visible = burnt < 1;
      if (burnt < 1) {
        this.core.setSize(this.blast.size * CORE_REACH * (0.35 + 0.65 * easeOut(burnt)) * (0.5 + 0.5 * hard));
        this.core.alpha = Math.pow(1 - burnt, 1.4);
      }
      if (this.blast.age > ms + BLAST.ringMs) this.quiet();
    }
    if (this.struck) {
      this.struck.age += dt;
      this.flash.play(this.struck.age, this.struck.ms, this.struck.alpha, this.struck.colors, FLASH_HOLD);
      if (this.struck.age >= this.struck.ms) this.struck = null;
    }
    this.sway(dt);
  }

  sway(dt) {
    if (!this.shaken) return;
    this.shaken.age += dt;
    const {age, level} = this.shaken;
    const left = Math.max(0, 1 - age / SHAKE_MS);
    if (!left) this.shaken = null;
    const reach = Math.min(this.app.screen.width, this.app.screen.height) * SHAKE_REACH * level * left * left;
    const beat = (age / 1000) * SHAKE_HZ * Math.PI * 2;
    this.world.position.set(Math.sin(beat) * reach, Math.cos(beat * 0.83) * reach * 0.8);
  }

  quiet() {
    this.blast = null;
    this.front.clear();
    this.flare.clear();
    this.core.visible = false;
  }

  /** Nothing in the air: how a skip and a reset leave it. */
  clear() {
    this.quiet();
    this.struck = null;
    this.flash.clear();
    this.shaken = null;
    this.world.position.set(0, 0);
    this.sparks.clear();
  }

  destroy() {
    this.front.dispose();
    this.flare.sprite.texture.destroy(true);
    this.core.texture.destroy(true);
    this.dim.texture.destroy(true);
    this.sparks.destroy();
    this.world.destroy({children: true});
  }
}
