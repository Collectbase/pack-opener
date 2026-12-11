/**
 * The cut and what comes out of it: the slice's pack, blade and lid, but the
 * card is not charged and turned over — it rises growing, whirls face down
 * through a run of colours until it stops on the pull's, and its back then
 * comes apart in squares over the artwork.
 */
import {clamp, easeOut} from '../shared/geometry';
import {toNumber} from '../../runtime/color';
import {computeSliceRect} from '../slice/geometry';
import {PackScene} from '../slice/scene';

const TURN = Math.PI * 2;

export class CutStage extends PackScene {
  constructor(app, texture, options, emit, backdrop) {
    super(app, texture, options, emit);
    this.backdrop = backdrop;
    // Brought in by the ring handing its pack over, not by an intro of its own
    this.intro = 1;
    this.shown = false;
    this.whirlClock = 0;
    this.whirlHalf = -1;
    this.whirlStep = 0;
    this.landing = false;
  }

  /**
   * The cut pack's box. Like the ring it has the whole stage: the bands the
   * host keeps back are for the winner's chrome around the card, and none of
   * it is up while the pack is being cut. Sized into the band between them,
   * the pack came out smaller than the copy it was picked as. Its foot stays
   * `cutFloor` of the stage off the bottom edge, where a host keeps a button.
   */
  layoutRect(width, height, aspect) {
    const {pack} = this.o.layout;
    const place = anchorY =>
      computeSliceRect(
        width,
        height,
        aspect,
        this.o.interaction,
        pack,
        undefined,
        anchorY,
        this.bounds,
      );
    const sized = place(undefined);
    const floor = height * (1 - this.o.royalSlice.cutFloor);
    return sized.bottom > floor ? place(floor - sized.height / 2) : sized;
  }

  /** The ring's copy is where the pack is drawn: swapped for it within a frame. */
  show() {
    this.shown = true;
    this.root.alpha = 1;
  }

  hide() {
    this.shown = false;
    this.root.alpha = 0;
  }

  get activity() {
    return this.shown ? super.activity : 'idle';
  }

  /** The names 0.4 hosts listen for belong to the slice; this mechanic has only its own. */
  announceLegacyPhase() {}

  announceLegacyUnveil() {}

  openLid() {
    const first = this.trail[0];
    const last = this.trail[this.trail.length - 1];
    if (first && last && first !== last) {
      const dy = this.wrapper.offsetY;
      this.backdrop.flash(
        {x: first.x, y: first.y + dy},
        {x: last.x, y: last.y + dy},
        this.o.royalSlice,
      );
    }
    super.openLid();
  }

  /**
   * The share of its resting size the card whirls at: `whirlWidth` pack
   * widths across. A host may rest the card far bigger than the pack it came
   * out of; whirling at that size it dwarfs the ring and the pack before it,
   * so it whirls near the pack's size and grows into its place as it lands.
   */
  whirlScale() {
    const wide = this.rect.width * this.o.royalSlice.whirlWidth;
    return Math.min(1, wide / Math.max(1, this.card.size.width));
  }

  /** In place of the charge: the whirl, a whole number of turns so it ends facing. */
  startCharge() {
    // Several cards: the back that rose is the first of a grid (`RoyalSliceScene.spreadOut`)
    if (this.onRisen) {
      this.anim = null;
      this.onRisen();
      return;
    }
    const c = this.o.royalSlice;
    this.card.setScale(this.whirlScale());
    this.whirlClock = 0;
    this.whirlHalf = -1;
    this.whirlStep = 0;
    this.landing = false;
    this.beginWhirl('whirl', Math.max(1, Math.round(c.turns)));
  }

  beginWhirl(kind, turns) {
    const c = this.o.royalSlice;
    // The half-turn the phase ends in: the colour it shows is the one it stops on
    this.lastHalf = Math.round(this.whirlClock / c.turnMs + turns) * 2;
    this.animate(kind, turns * c.turnMs, () => this.afterWhirl(), kind !== 'whirl');
  }

  /** Artwork still on its way: one more turn at a time, until it is here or given up on. */
  afterWhirl() {
    if (!this.landing) {
      if (!this.artWaitStart) {
        this.artWaitStart = Date.now();
      }
      this.beginWhirl('whirlWait', 1);
      return;
    }
    const c = this.o.royalSlice;
    this.animate('poise', c.poiseMs, () => {
      this.card.beginMosaic(c.mosaicColumns, c.mosaicRows, this.colors.glow);
      this.animate('mosaic', c.mosaicMs, () => {
        this.card.endMosaic();
        this.land();
      });
    });
  }

  get artSettled() {
    const waited = this.artWaitStart ? Date.now() - this.artWaitStart : 0;
    return this.card.hasArt || waited >= this.o.assets.card.timeoutMs;
  }

  /**
   * The colour changes where nobody can see it change: edge-on. On the last
   * half-turn it is the pull's — if the artwork is here to be shown after it.
   */
  drawWhirl(deltaMS) {
    const c = this.o.royalSlice;
    this.whirlClock += deltaMS;
    const yaw = (this.whirlClock / c.turnMs) * TURN;
    const half = Math.floor(yaw / Math.PI + 0.5);
    if (half !== this.whirlHalf) {
      this.whirlHalf = half;
      // A colour a half-turn. Safe at that pace only because the colour
      // stays on the card: nothing of the stage changes with it
      this.whirlStep += 1;
      this.kick = 1;
      if (half >= this.lastHalf && this.artSettled) {
        this.landing = true;
      }
      // Built to the artwork's shape where it has no width to jump by
      if (this.card.refitDue) {
        this.card.refitDue = false;
        this.card.refit();
        this.buildPedestal();
      }
    }
    // Tipped back while it turns; upright again as it comes round the last time
    const anim = this.anim;
    const left = this.landing ? clamp((anim.duration - anim.elapsed) / c.turnMs, 0, 1) : 1;
    const tilt = c.tilt * clamp(this.whirlClock / c.turnMs, 0, 1) * left;
    const tint = this.whirlTint();
    this.kick = Math.max(0, (this.kick ?? 0) - deltaMS / c.kickMs);
    // Every frame: the artwork arriving mid-whirl resizes the card under it
    this.card.setScale(this.whirlScale());
    this.card.whirl(yaw, 1 + c.kickSwell * this.kick, tint, tilt);
    this.circleCard(tint, 1);
  }

  /** The sparks about the card, where the card is now. */
  circleCard(color, level) {
    const node = this.card.node;
    this.backdrop.circle({
      x: node.x,
      y: node.y + this.root.y,
      radius: this.card.size.width * this.o.royalSlice.orbitRadius,
      color,
      level,
      pulse: this.kick ?? 0,
    });
  }

  /** The pull's colour goes off round the card as it lands. */
  land() {
    const c = this.o.royalSlice;
    this.card.setScale(1);
    const {x, y} = this.card.node;
    this.backdrop.impact(x, y, this.card.size.height, this.colors.glow, c);
    for (let i = 0; i < c.landBursts; i++) {
      const angle = (i / c.landBursts) * TURN + 0.5;
      this.backdrop.burst(
        x + Math.cos(angle) * this.card.size.width * 0.75,
        y + Math.sin(angle) * this.card.size.height * 0.5,
        i % 2 ? 0xffffff : this.colors.glow,
        c,
        i * 70,
      );
    }
    super.land();
  }

  whirlTint() {
    if (this.landing) {
      return this.colors.glow;
    }
    const colors = this.o.royalSlice.colors;
    return toNumber(colors[(this.whirlStep - 1) % colors.length]);
  }

  update(deltaMS) {
    if (!this.shown) {
      return;
    }
    const anim = this.anim;
    this.backdrop.circle(null);
    super.update(deltaMS);
    // A phase that ended this frame has already drawn the next one's first
    if (!anim || this.anim !== anim) {
      return;
    }
    const c = this.o.royalSlice;
    const t = clamp(anim.elapsed / anim.duration, 0, 1);
    if (anim.kind === 'open') {
      // Out of the pack at the pack's size, at its whirling size once it is up
      const from = this.o.motion.open.cardFrom;
      const risen = easeOut(clamp((t - from) / (1 - from), 0, 1));
      const whole = this.whirlScale();
      const small = Math.min(whole, c.riseFrom);
      this.card.setScale(small + (whole - small) * risen);
      // The rim is not clipped at the lip as the card is, and this card is
      // bigger than its pack: unlit until the card is out, or its box shows
      // under the pack
      this.card.rim.alpha *= risen;
    } else if (anim.kind === 'whirl' || anim.kind === 'whirlWait') {
      this.drawWhirl(deltaMS);
    } else if (anim.kind === 'poise') {
      this.card.whirl(0, 1 + c.poiseSwell * Math.sin(Math.PI * t), this.colors.glow);
      this.circleCard(this.colors.glow, 1 - t);
    } else if (anim.kind === 'mosaic') {
      this.card.mosaic(t, c.mosaicFlash);
      // Into its resting size as the back comes apart
      const whole = this.whirlScale();
      this.card.setScale(whole + (1 - whole) * easeOut(t));
    }
  }

  reset() {
    super.reset();
    this.whirlClock = 0;
    this.whirlHalf = -1;
    this.whirlStep = 0;
    this.landing = false;
  }
}
