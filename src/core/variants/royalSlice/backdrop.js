/**
 * What the stage wears once a pack has been picked: a sky of glinting stars
 * behind everything, and the light the opening throws into it — the beam and
 * its glow along the cut, fireworks over it, streaks of light rising through
 * the stage, and the dust and glints about each card as it comes up.
 */
import {Container, Graphics, Sprite} from 'pixi.js';
import {mixNumbers, toNumber} from '../../runtime/color';
import {clamp, easeOut, jitterAt} from '../shared/geometry';
import {makeBloomTexture, makeTwinkleTexture} from '../shared/textures';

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

/** The share of `dustMs` a card gives off specks over; the rest is the last of them fading. */
const DUST_SPAWN = 0.55;
/** A speck: how long it lives, at least and at most, and how fast it drifts off the edge, in card widths a second. */
const SPECK_MIN_MS = 900;
const SPECK_MAX_MS = 1700;
const SPECK_DRIFT = 0.2;
/** The soft light round a speck: its size against the speck's, and how bright it is against it. */
const SPECK_HALO = 3;
const SPECK_HALO_ALPHA = 0.2;
/** A glint's lap of the card's edge, and its tail, in shares of the lap. */
const GLINT_LAP_MS = 1500;
const GLINT_TAIL = 0.07;
const GLINT_TAIL_DOTS = 6;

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
    this.flakes = [];
    // The cards that came up giving off dust, and the specks they gave off
    this.dusts = [];
    this.specks = [];
    const at = stage.getChildIndex(behind);
    stage.addChildAt(this.sky, at);
    stage.addChildAt(this.light, at + 1);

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
    // The glints that run round a card that came up: over it, as the beam is
    this.nearLight = new Graphics();
    this.nearLight.blendMode = 'add';
    this.beam.addChild(this.beamWash, this.beamGlow, this.beamCore, this.nearLight);
  }

  get busy() {
    return (
      !!this.cut ||
      this.sealLevel > 0 ||
      this.level !== this.target ||
      this.dusts.length > 0 ||
      this.specks.length > 0 ||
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
   * A card has come up: flakes of `color` coming down for a while. No blink
   * of the stage: the landing is loud enough without a flash across the whole
   * field.
   */
  flakesOf(color, fx) {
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

  /**
   * The card whose box on the stage is `box` has come up: specks of `color`
   * drift off its edge for `dustMs` and `glints` lights run round it, as the
   * reference lays dust about a card turned over.
   */
  dust(box, color) {
    this.dusts.push({box, color, elapsed: 0, given: 0});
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
    this.seal = null;
    this.sealAt = null;
    this.sealLevel = 0;
    this.sealNext = 0;
    this.flakes = [];
    this.dusts = [];
    this.specks = [];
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
    this.drawDust(deltaMS, fx);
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
   * Each card that came up gives off specks over the first `DUST_SPAWN` of
   * `dustMs`, which drift off its edge, twinkle and fade, under the cards;
   * its glints run round its edge over them, coming up and going with it.
   */
  drawDust(deltaMS, fx) {
    this.dusts = this.dusts.filter(dust => dust.elapsed < fx.dustMs);
    for (const dust of this.dusts) {
      dust.elapsed += deltaMS;
      const due = Math.floor(fx.dust * clamp(dust.elapsed / (fx.dustMs * DUST_SPAWN), 0, 1));
      for (; dust.given < due; dust.given++) this.specks.push(speckOff(dust.box, dust.color));
      const t = clamp(dust.elapsed / fx.dustMs, 0, 1);
      this.drawGlints(dust, Math.sin(Math.PI * t), fx);
    }
    this.specks = this.specks.filter(speck => speck.age < speck.life);
    for (const speck of this.specks) {
      speck.age += deltaMS;
      const seconds = speck.age / 1000;
      const u = speck.age / speck.life;
      const twinkle = 0.65 + 0.35 * Math.sin(speck.age / 90 + speck.phase);
      const alpha = Math.sin(Math.PI * u) * twinkle;
      const x = speck.x + speck.vx * seconds;
      const y = speck.y + speck.vy * seconds;
      this.light.circle(x, y, speck.size * SPECK_HALO).fill({color: speck.color, alpha: alpha * SPECK_HALO_ALPHA});
      this.light.circle(x, y, speck.size).fill({color: speck.color, alpha});
    }
  }

  /** The lights that run round a card's edge, `level` of the way up, each with a short tail behind it. */
  drawGlints(dust, level, fx) {
    for (let i = 0; i < fx.glints; i++) {
      const lap = dust.elapsed / GLINT_LAP_MS + i / fx.glints;
      for (let k = GLINT_TAIL_DOTS; k >= 0; k--) {
        const {x, y} = edgePoint(dust.box, lap - (k / GLINT_TAIL_DOTS) * GLINT_TAIL);
        const head = 1 - k / GLINT_TAIL_DOTS;
        this.nearLight.circle(x, y, 1 + 2.2 * head).fill({color: k ? dust.color : 0xffffff, alpha: level * head});
      }
      // The head is a little star
      const {x, y} = edgePoint(dust.box, lap);
      const arm = 9 * level;
      this.nearLight
        .moveTo(x - arm, y)
        .lineTo(x + arm, y)
        .moveTo(x, y - arm)
        .lineTo(x, y + arm)
        .stroke({color: 0xffffff, width: 1.4, alpha: level});
    }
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
    this.light.destroy();
    this.beam.destroy({children: true});
    this.starTexture.destroy(true);
    this.glowTexture.destroy(true);
  }
}

/**
 * The point `share` of the way round a box's edge, clockwise from its top
 * left corner, and the way out of the box there.
 */
function edgePoint(box, share) {
  const {left, top, width, height} = box;
  let along = (((share % 1) + 1) % 1) * 2 * (width + height);
  if (along < width) return {x: left + along, y: top, nx: 0, ny: -1};
  along -= width;
  if (along < height) return {x: left + width, y: top + along, nx: 1, ny: 0};
  along -= height;
  if (along < width) return {x: left + width - along, y: top + height, nx: 0, ny: 1};
  along -= width;
  return {x: left, y: top + height - along, nx: -1, ny: 0};
}

/** A speck given off somewhere along a card's edge: drifting out, a little up, in the card's colour or near white. */
function speckOff(box, color) {
  const {x, y, nx, ny} = edgePoint(box, Math.random());
  const speed = box.width * SPECK_DRIFT * (0.4 + 0.6 * Math.random());
  const aside = (Math.random() - 0.5) * speed;
  // Off the edge, clear of the card's own glow
  const out = 4 + 10 * Math.random();
  return {
    x: x + nx * out,
    y: y + ny * out,
    vx: nx * speed + ny * aside,
    vy: ny * speed - nx * aside - speed * 0.3,
    size: 1 + 1.8 * Math.random(),
    color: mixNumbers(color, 0xffffff, 0.6 * Math.random()),
    phase: Math.random() * TURN,
    age: 0,
    life: SPECK_MIN_MS + (SPECK_MAX_MS - SPECK_MIN_MS) * Math.random(),
  };
}
