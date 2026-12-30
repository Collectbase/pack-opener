/**
 * Every spark, star and speck of dust the ceremony throws: one fixed pool of
 * sprites over two small baked textures, drawn additively in one batch. A
 * spark that burns out goes back to the pool; one asked for with the pool
 * empty takes the oldest's place, so nothing is ever made mid-ceremony.
 */
import {Container, Sprite} from 'pixi.js';
import {makeSoftDotTexture, makeTwinkleTexture} from '../shared/textures';

const POOL = 240;
const DOT = 32;
const STAR = 64;

export class Sparks {
  constructor(parent) {
    this.node = new Container();
    parent.addChild(this.node);
    this.dot = makeSoftDotTexture(DOT);
    this.star = makeTwinkleTexture(STAR);
    this.next = 0;
    this.alive = 0;
    // The share of what is asked for that is thrown: the host's, and less on a device that cannot keep up
    this.share = 1;
    this.pool = Array.from({length: POOL}, () => {
      const sprite = new Sprite(this.dot);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'add';
      sprite.visible = false;
      this.node.addChild(sprite);
      return {sprite, age: 0, life: 0};
    });
  }

  /**
   * `count` of them from round (x, y), `spread` px about it: `speed` px/s and
   * `life` ms at most, `size` px, in one of `colors`; `fall` px/s² down (up
   * when negative), `slow` how fast the air stops them, `star` for stars that
   * turn rather than streaks that point where they fly, `angle` and `arc` for
   * a jet rather than a burst.
   */
  throw({x, y, count, colors, speed, life, size, spread = 0, spreadY = spread, fall = 0, slow = 2.4, star = false, angle = 0, arc = Math.PI * 2}) {
    const n = Math.round(count * this.share);
    for (let i = 0; i < n; i++) {
      const p = this.pool[this.next];
      this.next = (this.next + 1) % POOL;
      const way = angle + (Math.random() - 0.5) * arc;
      const pace = speed * (0.25 + 0.75 * Math.random());
      p.x = x + (Math.random() - 0.5) * 2 * spread;
      p.y = y + (Math.random() - 0.5) * 2 * spreadY;
      p.vx = Math.cos(way) * pace;
      p.vy = Math.sin(way) * pace;
      p.age = 0;
      p.life = life * (0.45 + 0.55 * Math.random());
      p.size = size * (0.5 + 0.8 * Math.random());
      p.fall = fall;
      p.slow = slow;
      p.isStar = star;
      p.spin = (Math.random() - 0.5) * 5;
      p.sprite.texture = star ? this.star : this.dot;
      p.sprite.tint = colors[Math.floor(Math.random() * colors.length)];
      p.sprite.rotation = star ? Math.random() * Math.PI : 0;
    }
  }

  update(dt) {
    const s = dt / 1000;
    this.alive = 0;
    for (const p of this.pool) {
      if (p.age >= p.life) {
        p.sprite.visible = false;
        continue;
      }
      p.age += dt;
      const left = 1 - Math.min(1, p.age / p.life);
      const drag = Math.exp(-p.slow * s);
      p.vx *= drag;
      p.vy = p.vy * drag + p.fall * s;
      p.x += p.vx * s;
      p.y += p.vy * s;
      this.alive += 1;
      const sprite = p.sprite;
      sprite.visible = left > 0;
      sprite.position.set(p.x, p.y);
      sprite.alpha = Math.min(1, left * 1.8);
      if (p.isStar) {
        sprite.rotation += p.spin * s;
        // Caught by the light as it turns
        sprite.scale.set((p.size / sprite.texture.width) * (0.5 + 0.5 * Math.abs(Math.sin(p.age * 0.009 + p.spin))) * (0.4 + 0.6 * left));
      } else {
        const pace = Math.hypot(p.vx, p.vy);
        sprite.rotation = Math.atan2(p.vy, p.vx);
        const size = p.size / sprite.texture.width;
        sprite.scale.set(size * (1 + Math.min(5, pace / 170)), size * (0.4 + 0.6 * left));
      }
    }
  }

  clear() {
    for (const p of this.pool) {
      p.age = p.life;
      p.sprite.visible = false;
    }
    this.alive = 0;
  }

  destroy() {
    this.node.destroy({children: true});
    this.dot.destroy(true);
    this.star.destroy(true);
  }
}
