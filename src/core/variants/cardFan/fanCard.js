/**
 * One card of the purchase: its place, its turn, and the light round it.
 *
 * `state`: `air` — flown by the scene, the far side of one alone nothing but light; `down` — face down on the table;
 * `wait` — asked to open while its artwork is still on its way; `hold` — a
 * hit trembling in its light; `turn` — turning over; `up` — open.
 */
import {Container, Sprite} from 'pixi.js';
import {mixNumbers} from '../../runtime/color';
import {clamp, easeInOut} from '../shared/geometry';
import {CardMesh} from './cardMesh';
import {REF, tierOf} from './cardLook';
import {approach, easeOutBack, follow, isNear, wheel} from './tween';

/** How long a card takes to come to a new place, rise under the pointer and lean after it, in ms. */
const MOVE_MS = 260;
const RISE_MS = 190;
const LEAN_MS = 220;
/** How far an open card, and a closed one, lean towards the pointer, in radians. */
const LEAN_UP = 0.36;
const LEAN_DOWN = 0.16;
/** How high the turn lifts it, in shares of its size, and how much it tips. */
const TURN_LIFT = 0.26;
const TURN_TIP = 0.3;
const SWEEP_MS = 760;
const BUMP_MS = 260;
const BREATH_MS = 2400;
const RAINBOW_MS = 3600;
/** How far the two highest tiers' light strays from their own colour as it runs the rainbow. */
const RAINBOW = 0.32;
/** A decided card is left this much of itself, over so long. */
const DECIDED = 0.32;
const DECIDED_MS = 650;
/** Where in its turn a card's face is first seen. */
const FACE_AT = 0.42;
/** How much of the light behind a card alone comes round its back. */
const SPILL = 0.4;
const WHITE = 0xffffff;

export class FanCard {
  constructor(parent, look, index) {
    this.look = look;
    this.index = index;
    this.node = new Container();
    parent.addChild(this.node);
    this.shadow = this.lightOf(look.halo, 'normal');
    this.shadow.tint = 0x000000;
    this.bloom = this.lightOf(look.bloom, 'add');
    this.halo = new CardMesh(look.halo);
    this.halo.node.blendMode = 'add';
    this.mesh = new CardMesh(look.back.texture);
    this.node.addChild(this.halo.node, this.mesh.node);
    this.rays = null;
    this.showFace(look.back);
    this.pose = {x: 0, y: 0, width: REF, rotation: 0, yaw: 0, pitch: 0, height: 0};
    this.home = null;
    this.state = 'air';
    this.since = 0;
    this.entry = null;
    this.face = null;
    // 0..1: how far it has risen under the pointer, the light round it, its lean
    this.raised = 0;
    this.aura = 0;
    this.lean = {x: 0, y: 0};
    this.sweep = Infinity;
    this.bump = Infinity;
    this.fade = 1;
    this.glowClock = index * 370;
    this.decided = false;
  }

  lightOf(texture, blend) {
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.blendMode = blend;
    this.node.addChild(sprite);
    return sprite;
  }

  /** Drawn again from the look they share, which has been baked anew. */
  reskin() {
    this.shadow.texture = this.look.halo;
    this.bloom.texture = this.look.bloom;
    if (this.entry && !this.entry.pending) this.setArt(this.entry.texture);
    // Off the old look now: it is let go of before the next frame
    this.showFace(this.open && this.face ? this.face : this.look.back);
  }

  showFace(face) {
    this.mesh.show(face);
    this.halo.show(this.look.haloOf(face));
    this.rays?.show(this.look.raysOf(face));
  }

  /** For a card alone: its light pours out all round it. */
  pourLight() {
    this.rays = new CardMesh(this.look.pouring);
    this.rays.node.blendMode = 'add';
    this.rays.node.visible = false;
    this.node.addChildAt(this.rays.node, 0);
  }

  get open() {
    return this.state === 'up';
  }

  get closed() {
    return this.state === 'down' || this.state === 'air';
  }

  get turning() {
    return this.state === 'wait' || this.state === 'hold' || this.state === 'turn';
  }

  /** Its artwork is here, or will never come. */
  get ready() {
    return !!this.entry && !this.entry.pending;
  }

  setEntry(entry, options) {
    this.entry = entry;
    this.tier = tierOf(entry, options);
    this.decided = !!(entry?.sold || entry?.vaulted);
    if (entry && !entry.pending) this.setArt(entry.texture);
  }

  setArt(texture) {
    this.entry.pending = false;
    this.face = texture ? this.look.faceOf(texture) : this.look.blank;
  }

  /** Asked to open; false when it is open or opening already. */
  ask() {
    if (!this.closed) return false;
    this.state = 'wait';
    this.since = 0;
    return true;
  }

  /** Open at once, in its place. */
  openNow() {
    this.state = 'up';
    this.sweep = Infinity;
    this.bump = Infinity;
    this.fade = this.decided ? DECIDED : 1;
    if (this.home) Object.assign(this.pose, this.home, {yaw: 0, pitch: 0, height: 0});
  }

  land() {
    this.state = 'down';
    this.bump = 0;
    Object.assign(this.pose, this.home, {yaw: 0, pitch: 0, height: 0});
  }

  /** `on` — what the card tells as it goes: `turn`, `face`, `up`. */
  step(dt, options, on) {
    const c = options.cardFan;
    this.since += dt;
    if (this.state === 'wait' && this.ready) {
      this.state = this.tier.hit ? 'hold' : 'turn';
      this.since = 0;
      on(this.state === 'hold' ? 'hold' : 'turn', this);
    } else if (this.state === 'hold' && this.since >= c.hitHoldMs) {
      this.state = 'turn';
      this.since = 0;
      on('turn', this);
    }
    if (this.state !== 'turn') return;
    const before = this.past;
    this.past = this.since / c.flipMs > FACE_AT;
    if (this.past && !before) {
      this.sweep = 0;
      on('face', this);
    }
    if (this.since < c.flipMs) return;
    this.state = 'up';
    this.past = false;
    this.bump = 0;
    on('up', this);
  }

  /**
   * One frame. `raise`: it is the one under the pointer; `rise`: how far that
   * lifts it, `{swell, lift}`; `pointer`; `stage`: its width, to keep a risen
   * card on it, or null for one free to leave it; `glide`: how long a move takes.
   */
  update(dt, {options, raise, rise, pointer, stage, glide = MOVE_MS, lively}) {
    if (lively) this.glowClock += dt;
    const flying = this.state === 'air';
    if (!flying && this.home) follow(this.pose, this.home, dt, glide);
    this.raised = approach(this.raised, raise ? 1 : 0, dt, RISE_MS);
    this.sweep += dt;
    this.bump += dt;
    const fadeTo = this.decided && this.open ? DECIDED : 1;
    if (this.fade !== fadeTo) this.fade = clamp(this.fade + (Math.sign(fadeTo - this.fade) * dt * (1 - DECIDED)) / DECIDED_MS, DECIDED, 1);

    const t = this.state === 'turn' ? clamp(this.since / options.cardFan.flipMs, 0, 1) : 0;
    const hold = this.state === 'hold' ? clamp(this.since / options.cardFan.hitHoldMs, 0, 1) : 0;
    this.leanTo(dt, pointer);
    this.place(t, hold, rise, stage);
    if (flying && this.rays) this.shineUp();
    else this.lightUp(dt, t, hold, options);
  }

  leanTo(dt, pointer) {
    const {pose} = this;
    const half = pose.width / 2;
    const reach = this.open ? LEAN_UP : LEAN_DOWN;
    const on = pointer && !this.turning && this.state !== 'air';
    this.lean.x = approach(this.lean.x, on ? -clamp((pointer.x - pose.x) / half, -1, 1) * reach : 0, dt, LEAN_MS);
    this.lean.y = approach(this.lean.y, on ? clamp(((pointer.y - pose.y) / half) * this.look.aspect, -1, 1) * reach : 0, dt, LEAN_MS);
  }

  place(t, hold, rise, stage) {
    const {pose} = this;
    const lifted = Math.sin(Math.PI * Math.min(1, t * 1.08));
    const bump = this.bump < BUMP_MS ? Math.sin((Math.PI * 2 * this.bump) / BUMP_MS) * (1 - this.bump / BUMP_MS) * 0.035 : 0;
    const swell = (1 + rise.swell * this.raised) * (1 + TURN_LIFT * lifted) * (1 + 0.06 * hold) * (1 - bump);
    const width = pose.width * swell;
    const tremble = hold * hold * pose.width * 0.018;
    const upright = 1 - 0.85 * this.raised;
    // A risen card grows towards the middle of the stage, not off its edge
    const spare = Math.max(0, stage - width) / 2;
    const kept = stage === null ? pose.x : clamp(pose.x, stage / 2 - spare, stage / 2 + spare);
    this.node.position.set(
      pose.x + (kept - pose.x) * this.raised + Math.sin(this.since * 0.11) * tremble,
      pose.y - (pose.width / this.look.aspect) * rise.lift * this.raised + Math.cos(this.since * 0.093) * tremble,
    );
    this.node.rotation = pose.rotation * upright;
    this.node.scale.set(width / REF);

    const yaw = this.state === 'turn' ? Math.PI * easeOutBack(easeInOut(t) * 0.35 + t * 0.65) : 0;
    const faceUp = this.open || (this.state === 'turn' && Math.cos(yaw) < 0);
    const spun = yaw + pose.yaw;
    const away = Math.cos(spun) < 0;
    this.glaring = this.state === 'air' && away;
    this.faceSeen = this.state === 'turn' && faceUp;
    this.showFace(this.glaring ? this.look.light : faceUp && this.face ? this.face : this.look.back);
    // Either side is shown the right way round
    const facing = away ? spun - Math.PI : spun;
    const across = facing + this.lean.x;
    const down = pose.pitch + this.lean.y + TURN_TIP * lifted;
    this.mesh.turn(across, down);
    this.halo.turn(across, down);
    this.rays?.turn(across, down);
    this.facing = Math.abs(Math.cos(across));
    const {haloScale, box} = this.look;
    this.shadow.scale.set(
      ((haloScale * this.mesh.width) / box.width) * Math.abs(Math.cos(across)),
      ((haloScale * this.mesh.height) / box.height) * Math.abs(Math.cos(down)),
    );

    const height = clamp(pose.height + this.raised * 0.45 + lifted * 0.7, 0, 1);
    this.shadow.position.set(REF * 0.03 * height, REF * (0.03 + 0.1 * height));
    this.shadow.alpha = this.state === 'air' ? 0.5 * (1 - height) : (0.62 - 0.22 * height) * this.fade;
  }

  /**
   * Alone in the air: the far side blinds, so nothing is given away of the card, and its light pours out round the
   * back at first, and then, as the card turns, like a door coming open.
   */
  shineUp() {
    const {glaring, facing, rays} = this;
    const halo = this.halo.node;
    const spill = SPILL * this.pose.height;
    halo.scale.set(1);
    halo.tint = WHITE;
    halo.alpha = glaring ? 1 : spill;
    halo.visible = halo.alpha > 0.01;
    this.bloom.tint = WHITE;
    this.bloom.width = this.mesh.width * 3.6;
    this.bloom.height = this.mesh.height * 2.8;
    this.bloom.alpha = (glaring ? facing : spill) * 0.5;
    this.bloom.visible = this.bloom.alpha > 0.01;
    rays.node.tint = WHITE;
    rays.node.alpha = glaring ? SPILL + (1 - SPILL) * facing : spill;
    rays.node.visible = rays.node.alpha > 0.01;
    this.mesh.light({pixel: 1 / (this.node.scale.x * this.look.resolution)});
    this.mesh.node.alpha = 1;
  }

  /** The tier's light: none till the card is looked at, all of it as it turns, some of it for good once it is open. */
  lightUp(dt, t, hold, options) {
    const tier = this.tier ?? tierOf(null, options);
    const strength = 0.42 + 0.58 * tier.share;
    let to = 0;
    if (hold) to = 0.5 + 0.8 * hold;
    else if (this.state === 'turn') to = 1.25;
    else if (this.open) to = 0.4 + 0.45 * this.raised;
    else if (this.state !== 'air') to = 0.95 * this.raised;
    this.aura = approach(this.aura, to * strength * (this.decided && this.open ? 0 : 1), dt, 180);

    const breath = 0.5 + 0.5 * Math.sin((this.glowClock / BREATH_MS) * Math.PI * 2);
    // Turning over it tells its tier, and left alone, open, it rests in it: in its own colour, then
    const stray = !tier.rainbow || this.turning ? 0 : RAINBOW * (this.open ? this.raised : 1);
    const color = stray > 0.01 ? mixNumbers(tier.color, wheel(this.glowClock / RAINBOW_MS), stray) : tier.color;
    const {width, height} = this.mesh;
    const halo = this.halo.node;
    halo.scale.set(1 + 0.02 * breath, 1);
    halo.tint = color;
    halo.alpha = Math.min(1, this.aura * (0.88 + 0.2 * breath));
    this.bloom.tint = color;
    this.bloom.width = width * (1.9 + 0.5 * tier.share + 0.1 * breath);
    this.bloom.height = height * (1.65 + 0.4 * tier.share + 0.08 * breath);
    this.bloom.alpha = Math.min(1, this.aura * (0.4 + 0.35 * tier.share));
    halo.visible = halo.alpha > 0.01;
    this.bloom.visible = this.bloom.alpha > 0.01;

    const cooling = this.faceSeen ? clamp(1 - (t - FACE_AT) / (1 - FACE_AT), 0, 1) : 0;
    if (this.rays) this.answer(t, hold, cooling, color);

    const swept = clamp(this.sweep / SWEEP_MS, 0, 1);
    const looked = this.open ? this.raised : this.raised * 0.4;
    this.mesh.light({
      band: swept < 1 ? -0.35 + 1.9 * swept : 0.6 - this.lean.x * 1.5 + this.lean.y * 0.9,
      sheen: swept < 1 ? 0.9 : 0.55 * looked,
      bright: 1 + 0.35 * hold + (this.state === 'turn' ? 0.5 * Math.sin(Math.PI * t) ** 2 : 0),
      holo: this.open ? options.cardFan.holo * looked * (0.45 + 0.55 * tier.share) : 0,
      rim: Math.min(0.6, this.aura * 0.45),
      color,
      burn: this.rays ? cooling : 0,
      tiltX: this.lean.x * 1.6,
      tiltY: this.lean.y * 1.6,
      pixel: 1 / (this.node.scale.x * this.look.resolution),
    });
    this.mesh.node.alpha = this.fade;
  }

  /**
   * The last turn of a card alone: the light behind it is its tier's now. It comes round the back as the card trembles
   * and turns, and the face, `cooling` 1..0, comes out of it.
   */
  answer(t, hold, cooling, color) {
    const {node} = this.rays;
    const behind = SPILL * Math.max(hold, clamp(t / FACE_AT, 0, 1), this.state === 'turn' && this.tier.hit ? 1 : 0);
    node.tint = color;
    node.alpha = this.faceSeen ? cooling : this.open ? 0 : behind;
    node.visible = node.alpha > 0.01;
  }

  /** Nothing about it is on the move. */
  get still() {
    const settled = this.state === 'up' || this.state === 'down';
    const level = Math.abs(this.lean.x) + Math.abs(this.lean.y) < 0.003;
    return settled && level && this.sweep > SWEEP_MS && this.bump > BUMP_MS && (this.raised < 0.004 || this.raised > 0.996) && (this.fade === 1 || this.fade === DECIDED) && (!this.home || isNear(this.pose, this.home));
  }

  destroy() {
    this.rays?.destroy();
    this.halo.destroy();
    this.mesh.destroy();
    this.node.destroy({children: true});
  }
}
