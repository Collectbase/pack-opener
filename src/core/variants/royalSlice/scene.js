/**
 * Carousel and slice as one opening: a pack is picked off the ring, carried
 * down the stage and cut open there. Two stages, one after the other — each
 * the mechanic it comes from, with the part that differs replaced (`ring`,
 * `cut`) — and this scene, which is what the engine talks to: it passes every
 * call to the stage that is on.
 *
 * A purchase of several packs (`royalSlice.count`) has a third: one pack is
 * cut for all of them, and the back that rises out of it comes apart into a
 * back for every card (`RoyalSpread`), which takes the purchase's cards
 * (`setCards`).
 */
import {MESSAGES} from '../../config/protocol';
import {Backdrop} from './backdrop';
import {CutStage} from './cut';
import {RingStage} from './ring';
import {RoyalSpread} from './spread';

/** The ring is laid out by its own pack box; everything else is shared. */
const ringOptions = o => ({
  ...o,
  layout: {...o.layout, pack: {...o.layout.pack, ...o.royalSlice.ringPack}},
});

/** How many cards the purchase opens: a whole number, one at least. */
const countOf = o => Math.max(1, Math.round(o.royalSlice.count) || 1);

/** How long the cut pack takes to fade under the backs coming in, in ms. */
const CUT_FADE_MS = 260;

export class RoyalSliceScene {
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
    // Several packs: the cut ends in the deck's grid, not in one card
    this.spread = null;
    this.spreading = false;
    this.fitSpread();
    this.cutFade = 0;
    // Cards sent before the pack is cut, kept for the grid: `{entries, combo, token, faces, sold, vaulted}`
    this.held = null;
    // The token the engine holds for cards handed on, and the grid's own for them
    this.handed = null;
    this.skipHeld = false;
    // The beam crosses over the pack as well
    app.stage.addChild(this.backdrop.beam);
  }

  get stage() {
    if (this.spreading) {
      return this.spread;
    }
    return this.cutting ? this.cut : this.ring;
  }

  get rect() {
    return this.spreading && this.spread ? this.spread.rect : this.cut.rect;
  }

  /** The grid is there for a purchase of several cards, and not for one. */
  fitSpread() {
    const wanted = countOf(this.o) > 1;
    if (wanted === !!this.spread) return;
    if (wanted) {
      this.spread = new RoyalSpread(this.app, this.o, this.emit, this.backdrop);
      this.cut.onRisen = () => this.spreadOut();
      return;
    }
    this.spread.destroy();
    this.spread = null;
    this.cut.onRisen = null;
  }

  /** The back is out of the pack: the grid's ceremony begins where the whirl would. */
  spreadOut() {
    this.spreading = true;
    this.cut.shown = false;
    this.cutFade = CUT_FADE_MS;
    const card = this.cut.card;
    this.spread.begin(
      {x: card.node.x, y: card.node.y + this.cut.root.y, width: card.size.width * card.node.scale.x},
      this.cut.rect.width * this.o.royalSlice.whirlWidth,
    );
    const held = this.held;
    this.held = null;
    if (held) {
      this.spread.setCards(held.entries, held.combo);
      const token = this.spread.cardsToken;
      this.handed = {from: held.token, to: token};
      held.faces.forEach((texture, i) => this.spread.giveFace(token, i, texture));
      if (held.sold.length) this.spread.markSold(held.sold);
      if (held.vaulted.length) this.spread.markVaulted(held.vaulted);
    }
    if (this.skipHeld) {
      this.skipHeld = false;
      this.spread.skipToEnd();
    }
  }

  get awaitingCards() {
    if (!this.spread) return false;
    return this.spreading ? this.spread.awaitingCards : true;
  }

  get cardHeight() {
    return this.spread?.cardHeight;
  }

  get cardsToken() {
    return this.spreading ? this.spread.cardsToken : this.held?.token;
  }

  /** The ceremony starts with the cut, not on a host's word: a new one goes back to the ring. */
  start() {
    if (this.spreading) this.reset();
  }

  setCards(entries, combo) {
    if (!this.spread) return;
    if (this.spreading) {
      this.handed = null;
      this.spread.setCards(entries, combo);
      return;
    }
    this.held = {entries, combo, token: {}, faces: new Map(), sold: [], vaulted: []};
  }

  giveFace(token, i, texture) {
    if (!token || !this.spread) return false;
    if (this.spreading) {
      return this.spread.giveFace(this.handed?.from === token ? this.handed.to : token, i, texture);
    }
    if (token !== this.held?.token || this.held.faces.has(i)) return false;
    this.held.faces.set(i, texture);
    return true;
  }

  markSold(indices) {
    if (this.spreading) this.spread.markSold(indices);
    else this.held?.sold.push(...indices);
  }

  markVaulted(indices) {
    if (this.spreading) this.spread.markVaulted(indices);
    else this.held?.vaulted.push(...indices);
  }

  /**
   * The grid's end. Asked for before the cut it waits for it: picking the
   * pack and cutting it are the player's, and nothing skips them.
   */
  skipToEnd() {
    if (!this.spread) return;
    if (this.spreading) {
      this.spread.skipToEnd();
      return;
    }
    this.skipHeld = true;
  }

  setSpeed(multiplier) {
    this.spread?.setSpeed(multiplier);
  }

  stack() {
    if (this.spreading) this.spread.stack();
  }

  shake(strength) {
    if (this.spreading) this.spread.shake(strength);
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

  /** A stage that does not tell a gesture taken away from one let go hears it as let go, as the engine has it. */
  onCancel() {
    if (this.stage.onCancel) this.stage.onCancel();
    else this.stage.onUp();
  }

  shuffle() {
    if (!this.cutting) {
      this.ring.shuffle();
    }
  }

  /** Without a gesture: the front copy is picked, then cut. */
  autoSlice() {
    if (this.spreading) {
      return;
    }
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
    this.spread?.setEnabled(value);
  }

  setCardTexture(texture) {
    this.cut.setCardTexture(texture);
  }

  /** The card of this mechanic hangs in the stars: it has no stand, whatever a host sends for one. */
  setPedestalTexture() {}

  setOptions(next) {
    this.o = next;
    // One card or several: decided again once the opening on show is over
    if (!this.spreading) this.fitSpread();
    this.spread?.setOptions(next);
    const ring = this.ring.setOptions(ringOptions(next));
    const cut = this.cut.setOptions(next);
    return ring && cut;
  }

  resize() {
    this.ring.resize();
    this.cut.resize();
    this.spread?.resize();
  }

  update(deltaMS) {
    const c = this.o.royalSlice;
    // The sky comes up as the pack is carried down, and stays for the rest
    const chosen = this.cutting || this.ring.stage !== 'ring';
    this.backdrop.show(chosen, c.starFadeMs);
    this.backdrop.update(deltaMS, c);
    if (this.cutFade > 0) {
      this.cutFade = Math.max(0, this.cutFade - deltaMS);
      this.cut.root.alpha = this.cutFade / CUT_FADE_MS;
    }
    this.stage.update(deltaMS);
  }

  reset() {
    this.cutting = false;
    this.autoCut = false;
    this.spreading = false;
    this.cutFade = 0;
    this.held = null;
    this.handed = null;
    this.skipHeld = false;
    this.fitSpread();
    this.spread?.reset();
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
    this.spread?.destroy();
  }
}
