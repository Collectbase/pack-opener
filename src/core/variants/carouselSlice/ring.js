/**
 * The choosing: the carousel's turntable and its gestures, but the copy that
 * is picked is not lifted to be tapped open — it is carried to where the cut
 * is made and handed over to the slice.
 */
import {clamp} from '../shared/geometry';
import {CarouselScene} from '../carousel/scene';

export class RingStage extends CarouselScene {
  /**
   * `landing` answers where the picked copy is carried to — the box the
   * slice draws the pack's image in; `onHandOff` is called once it is there.
   */
  constructor(app, texture, options, emit, landing, onHandOff) {
    super(app, texture, options, emit);
    this.landing = landing;
    this.onHandOff = onHandOff;
  }

  /** Where the picked copy goes: onto the slice's pack, pixel for pixel. */
  heldRect() {
    const image = this.landing?.();
    if (!image) {
      return super.heldRect();
    }
    return {
      left: image.left,
      top: image.top,
      right: image.left + image.width,
      bottom: image.top + image.height,
      width: image.width,
      height: image.height,
    };
  }

  /**
   * Copy `index` tapped: its neighbours fade where they stand and it is
   * carried straight to the cut — no drop off the ring first, which would
   * take it down the stage and back. No `committed` here: nothing is opened
   * by choosing; the cut commits.
   */
  choose(index) {
    if (this.stage !== 'ring') return;
    const from = this.turntable.boundsOf(index) ?? this.rect;
    this.stage = 'held';
    this.locked = true;
    this.riseFrom = {
      x: from.left + from.width / 2,
      y: from.top + from.height / 2,
      w: from.width,
      h: from.height,
    };
    // Over the copy it stands for, so the ring can fade under it whole
    this.held.position.set(this.riseFrom.x, this.riseFrom.y);
    this.held.width = this.riseFrom.w;
    this.held.height = this.riseFrom.h;
    this.held.alpha = 1;
    this.held.visible = true;
    const c = this.o.carousel;
    this.animate('rise', c.dropMs + c.riseMs, () => {
      this.turntable.setAlpha(0);
      this.stage = 'done';
      this.onHandOff();
    });
  }

  update(deltaMS) {
    super.update(deltaMS);
    const anim = this.anim;
    if (anim?.kind === 'rise') {
      this.turntable.setAlpha(1 - clamp(anim.elapsed / this.o.carousel.dropMs, 0, 1));
    }
  }

  /** The slice opens the pack, not a second tap. */
  open() {}
}
