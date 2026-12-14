/**
 * What the stage wears once a pack has been picked: a sky of glinting stars
 * behind everything, and the light the opening throws into it — the beam and
 * its glow along the cut, fireworks over it, streaks of light rising through
 * the stage, the sparks that circle the card while it whirls.
 */
import {Container, Graphics, Sprite} from 'pixi.js';
import {mixNumbers, toNumber} from '../../runtime/color';
import {clamp, easeOut, jitterAt} from '../shared/geometry';
import {
  makeBloomTexture,
  makeShockwaveTexture,
  makeTwinkleTexture,
} from '../shared/textures';

/** Far enough past either edge that a slanted beam still leaves the stage. */
const BEAM_REACH = 2;

/** px/s² the sparks of a firework fall by, and what is left of their speed after a second. */
const SPARK_GRAVITY = 140;
const SPARK_DRAG = 0.05;

/** A spark's first speed, in reaches a second: what the drag leaves of it is the reach. */
const LAUNCH = 3;

const TURN = Math.PI * 2;

/** How long the light behind the sealed pack takes to come up, and to go once it is cut. */
const SEAL_FADE_MS = 360;

export class Backdrop {
  /** The sky and the sparks go under `behind`; the beam is added over the scene by its owner. */
  constructor(stage, behind, screen) {
    this.screen = screen;
    this.clock = 0;
    this.level = 0;
    this.target = 0;
    this.cut = null;
    this.sparks = [];
    this.streaks = [];
    this.energy = 0;
    this.orbit = null;
    this.seal = null;
    this.sealAt = null;
    this.sealLevel = 0;
    this.sealNext = 0;

    this.sky = new Container();
    this.sky.alpha = 0;
    this.starTexture = makeTwinkleTexture(64);
    this.stars = [];
    this.light = new Graphics();
    this.light.blendMode = 'add';
    this.glowTexture = makeBloomTexture(256, '#ffffff');
    this.ringTexture = makeShockwaveTexture(256, 0.22, 0.05);
    // The card's colour thrown into the room behind it, and the wave it lands with
    this.aura = new Sprite(this.glowTexture);
    this.ring = new Sprite(this.ringTexture);
    for (const node of [this.aura, this.ring]) {
      node.anchor.set(0.5);
      node.blendMode = 'add';
      node.visible = false;
    }
    this.shock = null;
    this.flakes = [];
    const at = stage.getChildIndex(behind);
    stage.addChildAt(this.sky, at);
    stage.addChildAt(this.aura, at + 1);
    stage.addChildAt(this.light, at + 2);
    stage.addChildAt(this.ring, at + 3);

    this.beam = new Container();
    this.beamWash = new Sprite(this.glowTexture);
    this.beamGlow = new Sprite(this.glowTexture);
    this.beamCore = new Graphics();
    for (const node of [this.beamWash, this.beamGlow]) {
      node.anchor.set(0.5);
      node.blendMode = 'add';
      node.visible = false;
    }
    this.beamCore.blendMode = 'add';
    // The near half of the sparks that circle the card: over it, as the beam is
    this.nearLight = new Graphics();
    this.nearLight.blendMode = 'add';
    this.beam.addChild(this.beamWash, this.beamGlow, this.beamCore, this.nearLight);
  }

  get busy() {
    return (
      !!this.cut ||
      this.sealLevel > 0 ||
      this.level !== this.target ||
      !!this.shock ||
      this.sparks.length > 0 ||
      this.streaks.length > 0 ||
      this.flakes.length > 0
    );
  }

  /** Whether there are stars on show: something on the stage still moves. */
  get twinkling() {
    return this.level > 0 && this.stars.some(star => star.visible);
  }

  /** The sky comes up, or goes, over `fadeMs`. */
  show(on, fadeMs) {
    this.target = on ? 1 : 0;
    this.fadeMs = fadeMs;
    if (!(fadeMs > 0)) {
      this.level = this.target;
    }
  }

  /**
   * The seal has given: a beam through `from` and `to` — the ends of the cut —
   * run out past both edges of the stage, fireworks over it, and light let
   * loose into the stage for `streakMs`.
   */
  flash(from, to, fx) {
    this.cut = {from, to, elapsed: 0};
    this.energy = 1;
    const {width, height} = this.screen;
    const color = toNumber(fx.beamColor);
    for (let i = 0; i < fx.fireworks; i++) {
      this.burst(
        width * (0.12 + 0.76 * Math.random()),
        Math.min(from.y, to.y) * (0.12 + 0.6 * Math.random()),
        i % 2 ? color : 0xffffff,
        fx,
        (i * fx.fireworkGapMs) / Math.max(1, fx.fireworks - 1),
        height * fx.fireworkReach,
      );
    }
  }

  /** One firework at a point: sparks thrown every way, slowing and falling as they go out. */
  burst(x, y, color, fx, delay = 0, reach = this.screen.height * fx.fireworkReach) {
    for (let i = 0; i < fx.fireworkSparks; i++) {
      const angle = (i / fx.fireworkSparks) * TURN + Math.random() * 0.3;
      // Thrown hard and slowed at once: most of the reach is covered early
      const speed = reach * LAUNCH * (0.45 + 0.55 * Math.random());
      this.sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: -delay,
        life: fx.fireworkMs * (0.7 + 0.3 * Math.random()),
        color,
      });
    }
  }

  /**
   * The card has landed at `x`, `y`: a wave out from it, then flakes of
   * `color` coming down for a while. No blink of the stage: the landing is
   * loud enough without a flash across the whole field.
   */
  impact(x, y, size, color, fx) {
    this.shock = {x, y, size, color, elapsed: 0};
    const {width, height} = this.screen;
    for (let i = 0; i < fx.confetti; i++) {
      this.flakes.push({
        x: Math.random() * width,
        y: -height * 0.6 * Math.random(),
        speed: height * (0.3 + 0.35 * Math.random()),
        sway: 20 + 40 * Math.random(),
        spin: 3 + 6 * Math.random(),
        size: 3 + 4 * Math.random(),
        phase: Math.random() * TURN,
        age: 0,
        life: fx.confettiMs * (0.6 + 0.4 * Math.random()),
        color: i % 3 === 0 ? 0xffffff : color,
      });
    }
  }

  /** A wave out from `x`, `y` alone, `size` across at its start: several cards landing at once share one. */
  wave(x, y, size, color) {
    this.shock = {x, y, size, color, elapsed: 0};
  }

  /** The sparks that circle the card this frame, or none: `null`. */
  circle(orbit) {
    this.orbit = orbit;
  }

  /**
   * The sealed pack waiting for its cut this frame — `{x, y, radius, top}`,
   * its middle, half its width and its top edge — or `null` once it is cut: light
   * breathes out from behind it and a firework goes up over it now and then.
   */
  wait(seal) {
    this.seal = seal;
  }

  reset() {
    this.cut = null;
    this.sparks = [];
    this.streaks = [];
    this.energy = 0;
    this.orbit = null;
    this.seal = null;
    this.sealAt = null;
    this.sealLevel = 0;
    this.sealNext = 0;
    this.shock = null;
    this.flakes = [];
    this.roomColor = null;
    this.aura.visible = false;
    this.ring.visible = false;
    this.beamCore.clear();
    this.beamWash.visible = false;
    this.beamGlow.visible = false;
    this.light.clear();
    this.nearLight.clear();
    this.show(false, 0);
    this.sky.alpha = 0;
  }

  update(deltaMS, fx) {
    this.clock += deltaMS;
    if (this.level !== this.target) {
      const step = deltaMS / this.fadeMs;
      this.level =
        this.target > this.level
          ? Math.min(this.target, this.level + step)
          : Math.max(this.target, this.level - step);
    }
    this.drawStars(fx);
    this.drawBeam(deltaMS, fx);
    this.light.clear();
    this.nearLight.clear();
    this.drawSeal(deltaMS, fx);
    this.drawSparks(deltaMS);
    this.drawStreaks(deltaMS, fx);
    this.drawOrbit(deltaMS, fx);
    this.drawShock(deltaMS, fx);
    this.drawFlakes(deltaMS);
  }

  /** Scattered by a fixed noise, so the sky is the same one every time; each star on its own beat. */
  drawStars(fx) {
    this.sky.alpha = this.level * fx.starAlpha;
    const count = this.sky.alpha > 0 ? Math.max(0, Math.round(fx.stars)) : 0;
    while (this.stars.length < count) {
      const star = new Sprite(this.starTexture);
      star.anchor.set(0.5);
      star.blendMode = 'add';
      this.sky.addChild(star);
      this.stars.push(star);
    }
    const {width, height} = this.screen;
    const color = toNumber(fx.starColor);
    this.stars.forEach((star, i) => {
      star.visible = i < count;
      if (!star.visible) {
        return;
      }
      const beat = fx.starMs * (0.6 + 0.8 * Math.abs(jitterAt(i, 9.1)));
      const lit = 0.5 + 0.5 * Math.sin((this.clock / beat) * TURN + i);
      // A few are near and bright, most are far
      const near = i % 6 === 0 ? 3.2 : 1;
      const size = fx.starSize * near * (4 + 6 * Math.abs(jitterAt(i, 6.5))) * (0.55 + 0.45 * lit);
      star.position.set(
        (0.5 + 0.5 * jitterAt(i, 1.7)) * width,
        (0.5 + 0.5 * jitterAt(i, 4.3)) * height,
      );
      star.width = size;
      star.height = size;
      star.alpha = 0.25 + 0.75 * lit;
      star.tint = color;
    });
  }

  drawBeam(deltaMS, fx) {
    const cut = this.cut;
    if (!cut) {
      return;
    }
    cut.elapsed += deltaMS;
    const {from, to} = cut;
    const t = clamp(cut.elapsed / fx.beamMs, 0, 1);
    this.beamCore.clear();
    if (t >= 1) {
      this.cut = null;
      this.beamWash.visible = false;
      this.beamGlow.visible = false;
      return;
    }
    const {width, height} = this.screen;
    const dx = to.x - from.x || 1;
    const slope = (to.y - from.y) / dx;
    const x0 = -width * (BEAM_REACH - 1);
    const x1 = width * BEAM_REACH;
    const y0 = from.y + slope * (x0 - from.x);
    const y1 = from.y + slope * (x1 - from.x);
    // It is there at once and thins away: a flash, not a line being drawn
    const gone = easeOut(t);
    const color = toNumber(fx.beamColor);
    const thick = fx.beamWidth * (1 - gone);
    const midY = from.y + slope * (width / 2 - from.x);
    const angle = Math.atan(slope);
    // The light it throws across the stage, and the hot glow close along it
    for (const [node, tall, alpha] of [
      [this.beamWash, height * fx.beamWash, 0.8],
      [this.beamGlow, fx.beamWidth * 3.2, 1],
    ]) {
      node.visible = true;
      node.position.set(width / 2, midY);
      node.rotation = angle;
      node.width = width * 2.6;
      node.height = tall * (1 - gone * 0.6);
      node.tint = color;
      node.alpha = alpha * (1 - gone);
    }
    this.beamCore
      .moveTo(x0, y0)
      .lineTo(x1, y1)
      .stroke({color: 0xffffff, width: Math.max(1, thick * 0.5), alpha: 1 - t * t});
  }

  drawSparks(deltaMS) {
    const dt = deltaMS / 1000;
    const drag = Math.pow(SPARK_DRAG, dt);
    this.sparks = this.sparks.filter(spark => spark.age < spark.life);
    for (const spark of this.sparks) {
      spark.age += deltaMS;
      if (spark.age <= 0) {
        continue;
      }
      spark.vx *= drag;
      spark.vy = spark.vy * drag + SPARK_GRAVITY * dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      const left = 1 - spark.age / spark.life;
      // Drawn as the stretch it has just flown: a streak, not a dot
      this.light
        .moveTo(spark.x - spark.vx * 0.05, spark.y - spark.vy * 0.05)
        .lineTo(spark.x, spark.y)
        .stroke({color: spark.color, width: 2.2, alpha: left});
    }
  }

  /** Thin lights rising through the stage while the opening's energy lasts. */
  drawStreaks(deltaMS, fx) {
    const {width, height} = this.screen;
    if (this.energy > 0) {
      this.energy = Math.max(0, this.energy - deltaMS / fx.streakMs);
      const due = (fx.streaks * this.energy * deltaMS) / 1000;
      for (let n = due + Math.random(); n >= 1; n--) {
        this.streaks.push({
          x: Math.random() * width,
          y: height * (0.15 + 0.85 * Math.random()),
          speed: height * (0.25 + 0.5 * Math.random()),
          length: height * (0.02 + 0.05 * Math.random()),
          age: 0,
          life: 500 + 700 * Math.random(),
        });
      }
    }
    const color = toNumber(fx.beamColor);
    this.streaks = this.streaks.filter(streak => streak.age < streak.life);
    for (const streak of this.streaks) {
      streak.age += deltaMS;
      streak.y -= (streak.speed * deltaMS) / 1000;
      const lit = Math.sin(Math.PI * clamp(streak.age / streak.life, 0, 1));
      this.light
        .moveTo(streak.x, streak.y)
        .lineTo(streak.x, streak.y + streak.length)
        .stroke({color, width: 3.5, alpha: lit * 0.22})
        .moveTo(streak.x, streak.y)
        .lineTo(streak.x, streak.y + streak.length)
        .stroke({color: 0xffffff, width: 1.2, alpha: lit * 0.85});
    }
  }

  /**
   * Behind the pack that waits to be cut: a fan of rays turning slowly and
   * breathing — out and back over `sealBeatMs` — and a firework over the
   * pack every `sealFireworkMs`. It comes up and goes over `SEAL_FADE_MS`, so
   * the cut does not snap it off.
   */
  drawSeal(deltaMS, fx) {
    const seal = this.seal;
    const step = deltaMS / SEAL_FADE_MS;
    this.sealLevel = clamp(this.sealLevel + (seal ? step : -step), 0, 1);
    if (seal) {
      this.sealAt = seal;
    }
    const at = this.sealAt;
    if (!at || this.sealLevel <= 0) {
      return;
    }
    const breath = 0.5 - 0.5 * Math.cos((this.clock / fx.sealBeatMs) * TURN);
    const reach = at.radius * fx.sealRayReach * (0.55 + 0.45 * breath);
    const alpha = fx.sealRayAlpha * this.sealLevel * (0.35 + 0.65 * breath);
    for (let i = 0; i < fx.sealRays; i++) {
      const angle = (i / fx.sealRays) * TURN + (this.clock / fx.rayMs) * TURN;
      const length = reach * (0.6 + 0.4 * Math.abs(jitterAt(i, 2.9)));
      const half = 0.03 + 0.045 * Math.abs(jitterAt(i, 7.1));
      this.light
        .poly([
          at.x,
          at.y,
          at.x + Math.cos(angle - half) * length,
          at.y + Math.sin(angle - half) * length,
          at.x + Math.cos(angle + half) * length,
          at.y + Math.sin(angle + half) * length,
        ])
        .fill({color: 0xffffff, alpha});
    }
    if (!seal || !(fx.sealFireworkMs > 0)) {
      return;
    }
    this.sealNext -= deltaMS;
    if (this.sealNext > 0) {
      return;
    }
    this.sealNext = fx.sealFireworkMs * (0.7 + 0.6 * Math.random());
    const {width} = this.screen;
    // Over the pack, clear of it: in the sky above its top edge
    const ceiling = Math.max(0, at.top);
    this.burst(
      width * (0.14 + 0.72 * Math.random()),
      ceiling * (0.15 + 0.55 * Math.random()),
      0xffffff,
      fx,
      0,
      this.screen.height * fx.fireworkReach * 0.6,
    );
  }

  /**
   * What the whirling card throws round itself, in the colour it is on: a
   * glow into the room, a fan of rays turning behind it and a ring of sparks
   * going round it, tipped towards the eye. `pulse` is the kick a new colour gives them.
   */
  drawOrbit(deltaMS, fx) {
    const orbit = this.orbit;
    this.aura.visible = !!orbit;
    if (!orbit) {
      this.roomColor = null;
      return;
    }
    const kick = orbit.pulse ?? 0;
    // The room's light eases from one colour to the next and never jumps:
    // a large field switching colour several times a second is a flash
    this.roomColor =
      this.roomColor == null
        ? orbit.color
        : mixNumbers(this.roomColor, orbit.color, clamp(deltaMS / fx.roomFadeMs, 0, 1));
    const room = this.roomColor;
    this.aura.position.set(orbit.x, orbit.y);
    this.aura.width = orbit.radius * fx.auraSize;
    this.aura.height = this.aura.width;
    this.aura.tint = room;
    this.aura.alpha = orbit.level * fx.auraAlpha;

    const reach = orbit.radius * fx.rayReach;
    for (let i = 0; i < fx.rays; i++) {
      const angle = (i / fx.rays) * TURN + (this.clock / fx.rayMs) * TURN;
      const length = reach * (0.6 + 0.4 * Math.abs(jitterAt(i, 2.9))) * (1 + 0.12 * kick);
      const half = 0.035 + 0.05 * Math.abs(jitterAt(i, 7.1));
      this.light
        .poly([
          orbit.x,
          orbit.y,
          orbit.x + Math.cos(angle - half) * length,
          orbit.y + Math.sin(angle - half) * length,
          orbit.x + Math.cos(angle + half) * length,
          orbit.y + Math.sin(angle + half) * length,
        ])
        .fill({color: room, alpha: fx.rayAlpha * orbit.level});
    }

    // A ring round the card, not behind it: the half of the lap that is
    // nearer the eye is drawn over the card, bigger and brighter, the far
    // half under it
    for (let i = 0; i < fx.orbitSparks; i++) {
      const lane = 0.75 + 0.5 * Math.abs(jitterAt(i, 3.3));
      const angle = (i / fx.orbitSparks) * TURN + (this.clock / fx.orbitMs) * TURN * lane;
      const depth = Math.sin(angle);
      const x = orbit.x + Math.cos(angle) * orbit.radius * lane;
      const y =
        orbit.y +
        depth * orbit.radius * lane * 0.34 +
        orbit.radius * 0.5 * jitterAt(i, 8.2);
      const lit = 0.4 + 0.6 * Math.abs(Math.sin(this.clock / 260 + i));
      const near = 1 + 0.45 * depth;
      (depth > 0 ? this.nearLight : this.light)
        .circle(x, y, (1.4 + 2 * Math.abs(jitterAt(i, 5.9))) * near)
        .fill({
          color: i % 3 ? orbit.color : 0xffffff,
          alpha: lit * orbit.level * (0.7 + 0.3 * near),
        });
    }
  }

  drawShock(deltaMS, fx) {
    const shock = this.shock;
    this.ring.visible = !!shock;
    if (!shock) {
      return;
    }
    shock.elapsed += deltaMS;
    const t = clamp(shock.elapsed / fx.shockMs, 0, 1);
    if (t >= 1) {
      this.shock = null;
      this.ring.visible = false;
      return;
    }
    const out = easeOut(t);
    this.ring.position.set(shock.x, shock.y);
    this.ring.width = shock.size * (0.6 + fx.shockReach * out);
    this.ring.height = this.ring.width;
    this.ring.tint = shock.color;
    this.ring.alpha = 1 - t;
  }

  /** Flakes of the pull's colour coming down, turning as they fall. */
  drawFlakes(deltaMS) {
    this.flakes = this.flakes.filter(flake => flake.age < flake.life);
    for (const flake of this.flakes) {
      flake.age += deltaMS;
      const seconds = flake.age / 1000;
      const x = flake.x + Math.sin(seconds * 2 + flake.phase) * flake.sway;
      const y = flake.y + flake.speed * seconds;
      const angle = flake.phase + seconds * flake.spin;
      // Thin when it is edge-on to the eye, as a flake turning in the air is
      const wide = flake.size * (0.3 + 0.7 * Math.abs(Math.cos(seconds * flake.spin * 0.7)));
      const dx = Math.cos(angle) * flake.size;
      const dy = Math.sin(angle) * flake.size;
      const left = clamp((flake.life - flake.age) / 400, 0, 1);
      this.light
        .moveTo(x - dx, y - dy)
        .lineTo(x + dx, y + dy)
        .stroke({color: flake.color, width: wide, alpha: 0.9 * left});
    }
  }

  destroy() {
    this.sky.destroy({children: true});
    this.aura.destroy();
    this.ring.destroy();
    this.light.destroy();
    this.ringTexture.destroy(true);
    this.beam.destroy({children: true});
    this.starTexture.destroy(true);
    this.glowTexture.destroy(true);
  }
}
