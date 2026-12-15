/**
 * The cut and what comes out of it: the slice's pack, blade and lid, but the
 * card is not charged and turned over — a back rises out of the pack growing,
 * and is handed on (`onRisen`) to the ceremony of the purchase's cards.
 */
import {clamp, easeOut} from '../shared/geometry';
import {computeSliceRect} from '../slice/geometry';
import {PackScene} from '../slice/scene';
import {drawGlare} from './glare';

export class CutStage extends PackScene {
  constructor(app, texture, options, emit, backdrop) {
    super(app, texture, options, emit);
    this.backdrop = backdrop;
    // Brought in by the ring handing its pack over, not by an intro of its own
    this.intro = 1;
    this.shown = false;
    this.lidOpen = false;
    /** Set by the scene: the back is out of the pack. */
    this.onRisen = () => {};
    /** Set by the scene where the cards are several: how wide the back rises, in css px. */
    this.riseWidth = () => this.rect.width * this.o.royalSlice.whirlWidth;
  }

  /** Where the sealed pack stands on the stage while it waits for its cut; null before it is shown and once it is cut. */
  get seal() {
    if (!this.shown || this.lidOpen) {
      return null;
    }
    const {left, top, width, height} = this.rect;
    const dy = this.wrapper.offsetY + this.root.y;
    return {x: left + width / 2, y: top + height / 2 + dy, radius: width / 2, top: top + dy};
  }

  /**
   * The cut pack's box. Like the ring it has the whole stage: the bands the
   * host keeps back are for the winner's chrome around the card, and none of
   * it is up while the pack is being cut. Sized into the band between them,
   * the pack came out smaller than the copy it was picked as. Its foot stays
   * `cutFloor` of the stage off the bottom edge, where a host keeps a button,
   * and `cutFloorMin` css px off it at the least.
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
    // A share of a short stage is less than a button is tall: never nearer the edge than `cutFloorMin`
    const {cutFloor, cutFloorMin} = this.o.royalSlice;
    const floor = height - Math.max(height * cutFloor, cutFloorMin);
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

  /** With no ring to hand it over, the pack comes in as the slice's does: faded in where it is cut. */
  enter() {
    this.shown = true;
    this.intro = 0;
    this.root.alpha = 0;
  }

  get activity() {
    return this.shown ? super.activity : 'idle';
  }

  /** The names 0.4 hosts listen for belong to the slice; this mechanic has only its own. */
  announceLegacyPhase() {}

  announceLegacyUnveil() {}

  openLid() {
    this.lidOpen = true;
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
   * The share of its resting size the back rises to: `riseWidth()` across,
   * the size the cards whirl at — `whirlWidth` pack widths for one.
   */
  whirlScale() {
    return Math.min(1, this.riseWidth() / Math.max(1, this.card.size.width));
  }

  /** In place of the charge: the back that rose is handed on to the cards' own ceremony (`RoyalSliceScene.spreadOut`). */
  startCharge() {
    this.anim = null;
    this.onRisen();
  }

  update(deltaMS) {
    if (!this.shown) {
      return;
    }
    const anim = this.anim;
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
      // The metal shines as it comes out, as it will all through the whirl
      this.glare = drawGlare(this.card, this.glare, 0, c.glare);
    }
  }

  reset() {
    super.reset();
    this.lidOpen = false;
    if (this.glare && !this.glare.destroyed) this.glare.clear();
  }
}
