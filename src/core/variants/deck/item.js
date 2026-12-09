/**
 * One card of the deck's grid: a flat card back — grey artwork multiplied by
 * the colour the scene hands it, so one back serves every tier — that spins,
 * stops on its tier's colour and turns over, as the climb's item does
 * (`ClimbItem`, which it is built on). What is its own happens round the stop:
 * told to `arm`, a neon frame of its colour comes up round it over a field of
 * dots and holds; a hit sways once (`rattle`); a band of light crosses the
 * back (`glint`) and the card turns; face up, the frame leaves as rings that
 * widen and fade while the card punches towards the eye (`strike`).
 *
 * The frame, the rings and the dots stand still while the card turns inside
 * them. A sold card is not dimmed or stamped: what is written under it says so.
 */
import {Graphics, Sprite} from 'pixi.js';
import {mixNumbers} from '../../runtime/color';
import {clamp, easeInOut, easeOut} from '../shared/geometry';
import {ClimbItem} from '../climb/item';
import {FAN, FRAME, GLINT, IMPACT, RASTER, SWAY, frameLevel, punchAt, ringAt, swayAt} from './motion';
import {glintTexture, rasterTexture} from './textures';

/** How much of the climb's swell of light a hit keeps here. */
const HIT_SWELL = 0.3;
/**
 * How much of the climb's light a card keeps, of the line round its edge and of the soft light behind it: a back
 * stands in a faint light of its colour and no outline (the frame is what lights it, when its turn comes); a face
 * keeps a soft glow of its tier and a hairline of it.
 */
const LIGHT = {back: {edge: 0, behind: 0.3}, face: {edge: 0.22, behind: 0.7}};
/** How far the frame's light is lifted towards white: a neon tube is brighter than its glow. */
const FRAME_LIFT = 0.45;

export class DeckItem extends ClimbItem {
  constructor(parent, backTexture, glowTextures, options) {
    super(parent, backTexture, glowTextures, options);
    // Behind everything of its own: the dots
    this.raster = new Sprite(rasterTexture());
    this.raster.anchor.set(0.5);
    this.raster.blendMode = 'add';
    this.raster.alpha = 0;
    this.node.addChildAt(this.raster, 0);
    // Round the card, under it: the frame, and the rings it leaves as
    this.frame = new Graphics();
    this.frame.blendMode = 'add';
    this.frame.alpha = 0;
    this.rings = Array.from({length: IMPACT.rings.hit}, () => {
      const ring = new Graphics();
      ring.blendMode = 'add';
      ring.alpha = 0;
      return ring;
    });
    this.node.addChildAt(this.frame, this.node.getChildIndex(this.art));
    // Under the card, over its light: the shadow it casts lying in the fan
    this.shadow = new Graphics();
    this.shadow.alpha = 0;
    this.node.addChildAt(this.shadow, this.node.getChildIndex(this.art));
    for (const ring of this.rings) this.node.addChildAt(ring, this.node.getChildIndex(this.art));
    // Over the back: the band of light that crosses it before it turns
    this.glint = new Sprite(glintTexture());
    this.glint.anchor.set(0.5);
    this.glint.blendMode = 'add';
    this.glint.alpha = 0;
    this.node.addChildAt(this.glint, this.node.getChildIndex(this.art) + 1);

    // The scale the scene moved it to, before its own punch
    this.baseScale = 1;
    // The frame: how long it has been coming up, whether a hit's, and how long it has been leaving
    this.armClock = Infinity;
    this.strong = false;
    this.armed = false;
    // Face up: the rings and the punch, in ms since, and how many rings
    this.impactClock = Infinity;
    this.ringCount = 0;
    this.glintClock = Infinity;
    this.swayClock = Infinity;
    this.frameBox = null;
    // Leant over, in radians, and drawn over the items under `order`: where it lies in the fan
    this.tilt = 0;
    this.laid = 0;
  }

  /** A card back is flat: nothing swells over a card inside it. */
  backSwell() {
    return 0;
  }

  /** A hit's light stays close to its card: the frame and the rings single it out, not a flood. */
  hitSwell() {
    return HIT_SWELL;
  }

  moveTo(x, y, scale) {
    this.baseScale = scale;
    super.moveTo(x, y, scale);
  }

  /**
   * Off its box and leant over: centred on (`x`, `y`), `scale` times its
   * size, turned `tilt` radians, drawn `order`th — and `laid` (0..1) of the
   * way into the fan, where its light is out and it casts a shadow instead.
   */
  lay(x, y, scale, tilt, order, laid) {
    this.tilt = tilt;
    this.laid = laid;
    this.node.zIndex = order;
    this.moveTo(x, y, scale);
    this.paint();
    this.pose();
  }

  /** Back in its box, upright. */
  unlay() {
    this.tilt = 0;
    this.laid = 0;
    this.node.zIndex = 0;
    if (this.home) this.moveTo(this.home.x, this.home.y, 1);
    this.pose();
  }

  /** The frame is drawn again for the side that shows: a card's face may be another shape than its back. */
  dress() {
    super.dress();
    if (!this.frame || !this.bodyBox) return;
    const box = this.bodyBox;
    const width = box.right - box.left;
    const key = `${Math.round(width)}x${Math.round(box.bottom - box.top)}`;
    if (key === this.frameKey) return;
    this.frameKey = key;
    this.frameBox = box;
    drawFrame(this.frame, box, width);
    drawShadow(this.shadow, box, width);
    for (const ring of this.rings) drawFrame(ring, box, width);
    this.glint.height = box.bottom - box.top;
    this.glint.width = width * GLINT.width;
    const reach = Math.max(width, box.bottom - box.top) * RASTER.reach;
    this.raster.width = reach;
    this.raster.height = reach;
  }

  /** The frame comes up round the card and holds: its turn is next. A hit's is brighter, over more dots. */
  arm(strong = false) {
    if (this.armed) return;
    this.armed = true;
    this.strong = !!strong;
    this.armClock = 0;
  }

  /** One sway before it comes round, `ms` of the wall clock long: a hit about to turn. */
  rattle(ms) {
    this.swayMs = Math.max(1, ms);
    this.swayClock = 0;
  }

  still() {
    this.swayClock = Infinity;
    super.still();
  }

  /**
   * Slows to rest as the climb's item does, but comes round already in its
   * colour: it takes `hex` the last time it stands edge-on, where the change
   * is not seen — the climb's takes it only once at rest. One told to stop
   * past its last edge eases into the colour on what is left of the way.
   */
  settle(hex) {
    super.settle(hex);
    const stop = this.stop;
    if (!stop || this.final === null) return;
    this.lastEdge = stop.from + stop.distance - Math.PI / 2;
    if (this.lastEdge > stop.from) return;
    this.ease(this.final);
    this.final = null;
  }

  rotate(deltaMS) {
    super.rotate(deltaMS);
    if (!this.stop || this.final === null || this.yaw < this.lastEdge) return;
    this.ease(this.final, true);
    this.final = null;
  }

  /** The band of light across the back, as it starts to turn. */
  turn(durationMs, lift = 0, burst = false) {
    if (!this.turning && !this.revealed) this.glintClock = 0;
    super.turn(durationMs, lift, burst);
  }

  /** Face up and still: the frame leaves as rings, and the card punches towards the eye. */
  strike(hit = false) {
    this.impactClock = 0;
    this.ringCount = hit ? IMPACT.rings.hit : IMPACT.rings.plain;
    this.armed = false;
  }

  /** Sold or kept, a card stands as it is: what is written under it says which. */
  setSold() {}

  finish(hex) {
    this.clearMoments();
    super.finish(hex);
  }

  reset() {
    this.clearMoments();
    this.tilt = 0;
    this.laid = 0;
    this.node.zIndex = 0;
    super.reset();
  }

  clearMoments() {
    this.armClock = Infinity;
    this.armed = false;
    this.strong = false;
    this.impactClock = Infinity;
    this.glintClock = Infinity;
    this.swayClock = Infinity;
  }

  get animating() {
    return (
      super.animating ||
      this.armed ||
      this.impactClock < IMPACT.ms ||
      this.glintClock < GLINT.ms ||
      this.swayClock < (this.swayMs ?? SWAY.ms)
    );
  }

  /** Its own moments run on the wall clock: Speed up hurries the spin, never the reveal. */
  update(deltaMS, wallMS = deltaMS) {
    if (this.armed && this.armClock < FRAME.inMs) this.armClock += wallMS;
    if (this.impactClock < IMPACT.ms) this.impactClock += wallMS;
    if (this.glintClock < GLINT.ms) this.glintClock += wallMS;
    if (this.swayClock < (this.swayMs ?? SWAY.ms)) {
      this.swayClock += wallMS;
      if (this.swayClock >= (this.swayMs ?? SWAY.ms)) this.still();
    }
    this.pulseT = ((this.pulseT ?? 0) + wallMS) % RASTER.pulseMs;
    super.update(deltaMS, wallMS);
  }

  paint() {
    super.paint();
    if (!this.frame) return;
    this.glow.alpha *= (this.faceUp ? LIGHT.face.edge : LIGHT.back.edge) * (1 - this.laid);
    this.shadow.alpha = this.laid;
    const light = mixNumbers(this.shown, 0xffffff, FRAME_LIFT);
    const level = this.armed ? frameLevel(this.armClock) : 0;
    const struck = this.impactClock < IMPACT.ms ? this.impactClock / IMPACT.ms : 1;
    // The frame holds while armed and is gone the moment the rings take over
    this.frame.tint = light;
    this.frame.alpha = level * (this.strong ? FRAME.alphaHit : FRAME.alpha);
    this.rings.forEach((ring, k) => {
      const at = k < this.ringCount && struck < 1 ? ringAt(this.impactClock, k) : null;
      ring.alpha = at ? at.alpha : 0;
      if (at) ring.scale.set(at.scale);
      ring.tint = light;
    });
    const dots = this.o.climb.raster === false ? 0 : 1;
    const breath = 0.85 + 0.15 * Math.sin((2 * Math.PI * (this.pulseT ?? 0)) / RASTER.pulseMs);
    const held = level * (this.strong ? RASTER.alphaHit : RASTER.alpha) * breath;
    const burst = struck < 1 ? RASTER.alphaStruck * (1 - easeOut(struck)) : 0;
    this.raster.tint = this.shown;
    this.raster.alpha = dots * clamp(held + burst, 0, 1);
    // The band crosses the back from one side to the other and is gone before the card is edge-on
    const g = this.glintClock < GLINT.ms ? this.glintClock / GLINT.ms : 1;
    this.glint.alpha = g < 1 && this.frameBox ? Math.sin(Math.PI * g) * GLINT.alpha * Math.cos(this.facing()) : 0;
    if (g < 1 && this.frameBox) {
      const {left, right} = this.frameBox;
      const inset = this.glint.width / 2;
      this.glint.x = (left + inset + (right - left - 2 * inset) * easeInOut(g)) * Math.cos(this.facing());
    }
  }

  /** How far from facing the eye it is turned, in radians. */
  facing() {
    return this.yaw - Math.PI * Math.round(this.yaw / Math.PI);
  }

  pose() {
    super.pose();
    if (!this.size) return;
    const swayMs = this.swayMs ?? SWAY.ms;
    this.node.rotation = this.swayClock < swayMs ? swayAt(this.swayClock / swayMs) : (this.tilt ?? 0);
    const punch = this.impactClock < IMPACT.ms ? punchAt(this.impactClock) : 1;
    this.node.scale.set(this.baseScale * punch);
    this.bloom.alpha *= (this.faceUp ? LIGHT.face.behind : LIGHT.back.behind) * (1 - (this.laid ?? 0));
  }
}

/** A neon tube round `box`: a wide soft line under a thin bright one, white for the caller to tint. */
function drawFrame(graphics, box, width) {
  const pad = width * FRAME.pad;
  const line = Math.max(1.5, width * FRAME.line);
  const x = box.left - pad;
  const y = box.top - pad;
  const w = box.right - box.left + pad * 2;
  const h = box.bottom - box.top + pad * 2;
  const radius = width * FRAME.radius;
  graphics.clear();
  graphics.roundRect(x, y, w, h, radius).stroke({width: line * 3.2, color: 0xffffff, alpha: 0.22});
  graphics.roundRect(x, y, w, h, radius).stroke({width: line, color: 0xffffff, alpha: 1});
}

/** The shadow of a card `box` lying on another: black, soft at the edge, fallen a little below it. */
function drawShadow(graphics, box, width) {
  const {drop, spread, layers, alpha} = FAN.shadow;
  graphics.clear();
  for (let k = 0; k < layers; k++) {
    const grow = width * spread * ((k + 1) / layers - 0.4);
    graphics
      .roundRect(box.left - grow, box.top - grow + width * drop, box.right - box.left + grow * 2, box.bottom - box.top + grow * 2, width * FRAME.radius + Math.max(0, grow))
      .fill({color: 0x000000, alpha: alpha / layers});
  }
}
