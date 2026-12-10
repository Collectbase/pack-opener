/**
 * Carousel and slice as one opening: a pack is picked off the ring, carried
 * down the stage and cut open there. Two stages, one after the other — each
 * the mechanic it comes from, with the part that differs replaced (`ring`,
 * `cut`) — and this scene, which is what the engine talks to: it passes every
 * call to the stage that is on.
 */
import {MESSAGES} from '../../config/protocol';
import {Backdrop} from './backdrop';
import {CutStage} from './cut';
import {RingStage} from './ring';

/** The ring is laid out by its own pack box; everything else is shared. */
const ringOptions = o => ({
  ...o,
  layout: {...o.layout, pack: {...o.layout.pack, ...o.carouselSlice.ringPack}},
});

export class CarouselSliceScene {
  constructor(app, texture, options, emit) {
    this.app = app;
    this.o = options;
    this.emit = emit || (() => {});
    this.cutting = false;
    this.autoCut = false;

    this.ring = new RingStage(
      app,
      texture,
      ringOptions(options),
      // Where the ring is laid out is not where the host's UI goes: the cut's is
      (type, payload) => type !== MESSAGES.LAYOUT && this.emit(type, payload),
      () => this.cut.rect.image,
      () => this.handOff(),
    );
    this.backdrop = new Backdrop(app.stage, this.ring.root, app.screen);
    this.cut = new CutStage(app, texture, options, this.emit, this.backdrop);
    // The beam crosses over the pack as well
    app.stage.addChild(this.backdrop.beam);
  }

  get stage() {
    return this.cutting ? this.cut : this.ring;
  }

  get rect() {
    return this.cut.rect;
  }

  get points() {
    return this.cut.points;
  }

  get activity() {
    if (this.backdrop.busy) {
      return 'busy';
    }
    const activity = this.stage.activity;
    // The stars go on twinkling once the card is out. Asleep, the engine
    // draws a frame a second, and a sky that moves once a second reads as
    // the page stuttering — so a lit sky keeps the idle rate instead
    return activity === 'idle' && this.backdrop.twinkling ? 'hint' : activity;
  }

  /** The picked copy has reached the cut: the slice's pack takes its place. */
  handOff() {
    this.cutting = true;
    this.ring.root.visible = false;
    this.cut.show();
    this.emit(MESSAGES.PHASE, {name: 'seal', durationMs: 0});
    if (this.autoCut) {
      this.autoCut = false;
      this.cut.autoSlice();
    }
  }

  onDown(x, y) {
    this.stage.onDown(x, y);
  }

  onMove(x, y) {
    this.stage.onMove(x, y);
  }

  onUp() {
    this.stage.onUp();
  }

  shuffle() {
    if (!this.cutting) {
      this.ring.shuffle();
    }
  }

  /** Without a gesture: the front copy is picked, then cut. */
  autoSlice() {
    if (this.cutting) {
      this.cut.autoSlice();
      return;
    }
    if (this.ring.stage !== 'ring' || this.ring.tracking) {
      return;
    }
    this.autoCut = true;
    this.ring.anim = null;
    this.emit(MESSAGES.INTERACTION_START);
    this.ring.choose(this.ring.turntable.nearest);
  }

  setEnabled(value) {
    this.ring.setEnabled(value);
    this.cut.setEnabled(value);
  }

  setCardTexture(texture) {
    this.cut.setCardTexture(texture);
  }

  setPedestalTexture(texture) {
    this.cut.setPedestalTexture(texture);
  }

  setOptions(next) {
    this.o = next;
    const ring = this.ring.setOptions(ringOptions(next));
    const cut = this.cut.setOptions(next);
    return ring && cut;
  }

  resize() {
    this.ring.resize();
    this.cut.resize();
  }

  update(deltaMS) {
    const c = this.o.carouselSlice;
    // The sky comes up as the pack is carried down, and stays for the rest
    const chosen = this.cutting || this.ring.stage !== 'ring';
    this.backdrop.show(chosen, c.starFadeMs);
    this.backdrop.update(deltaMS, c);
    this.stage.update(deltaMS);
  }

  reset() {
    this.cutting = false;
    this.autoCut = false;
    this.backdrop.reset();
    this.cut.reset();
    this.cut.hide();
    this.ring.reset();
    this.ring.root.visible = true;
  }

  destroy() {
    this.backdrop.destroy();
    this.ring.destroy();
    this.cut.destroy();
  }
}
