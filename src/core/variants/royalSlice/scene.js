/**
 * Carousel and slice as one opening: a pack is picked off the ring, carried
 * down the stage and cut open there. Two stages, one after the other — each
 * the mechanic it comes from, with the part that differs replaced (`ring`,
 * `cut`) — and this scene, which is what the engine talks to: it passes every
 * call to the stage that is on.
 *
 * What comes out of the cut is a third (`RoyalSpread`): the back that rises
 * out of the pack is a back for every card of the purchase
 * (`royalSlice.count`), one or several, which whirl and turn into the cards
 * the host sends (`setCards`). For several packs one pack is cut for all of
 * them; there is nothing to pick then, so there is no ring: the pack stands
 * at the cut from the start.
 *
 * A host that opens one pack the way it does a slice — the card's artwork
 * with `setCardTexture`, its colour as the theme's glow, `revealed` at the
 * end — never sends cards: the scene makes the one card of them itself
 * (`solo`), and the ceremony is the same one.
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
    // The one card of a host that sends none, once the pack is cut; its artwork, whenever it came
    this.solo = false;
    this.soloFace = null;
    this.spread = new RoyalSpread(
      app,
      options,
      (type, payload) => {
        this.emit(type, payload);
        // What such a host waits for: its one card is up
        if (this.solo && type === MESSAGES.ALL_REVEALED) this.emit(MESSAGES.REVEALED, {card: payload.cards[0]});
      },
      this.backdrop,
    );
    this.cut.onRisen = () => this.spreadOut();
    // Several cards: the back rises out of the pack as wide as they will be on the grid, and only parts to their places
    this.cut.riseWidth = () => {
      const widest = this.widest;
      return countOf(this.o) > 1 ? this.spread.cardWidth(widest) : widest;
    };
    this.spreading = false;
    // Several packs: the opening begins at the cut, and says so once it runs
    this.startsAtCut = false;
    this.sealDue = false;
    this.fitStart();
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
    return this.spreading ? this.spread.rect : this.cut.rect;
  }

  /** As wide as a card may whirl: `whirlWidth` widths of the pack that is cut. */
  get widest() {
    return this.cut.rect.width * this.o.royalSlice.whirlWidth;
  }

  /**
   * Where the opening begins: at the cut for several packs, on the ring for
   * one. Decided again only while nothing has been picked or cut — a count
   * that changes under the player's finger waits for the next opening.
   */
  fitStart() {
    const atCut = countOf(this.o) > 1;
    if (atCut === this.startsAtCut || this.spreading) return;
    const untouched = this.startsAtCut
      ? !this.cut.lidOpen && !this.cut.tracking
      : !this.cutting && this.ring.stage === 'ring' && !this.ring.tracking;
    if (!untouched) return;
    this.startsAtCut = atCut;
    this.cutting = atCut;
    this.ring.root.visible = !atCut;
    if (atCut) {
      this.cut.enter();
      this.sealDue = true;
    } else {
      this.cut.hide();
      this.sealDue = false;
    }
  }

  /** The back is out of the pack: the grid's ceremony begins where the whirl would. */
  spreadOut() {
    this.spreading = true;
    this.cut.shown = false;
    this.cutFade = CUT_FADE_MS;
    const card = this.cut.card;
    this.spread.begin(
      {x: card.node.x, y: card.node.y + this.cut.root.y, width: card.size.width * card.node.scale.x},
      this.widest,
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
    } else {
      this.solo = true;
      const texture = this.soloFace;
      this.spread.setCards([{color: this.o.theme.glow, pending: !texture, ...(texture ? {texture} : {})}]);
    }
    if (this.skipHeld) {
      this.skipHeld = false;
      this.spread.skipToEnd();
    }
  }

  get awaitingCards() {
    return this.spreading ? this.spread.awaitingCards : true;
  }

  get cardHeight() {
    return this.spread.cardHeight;
  }

  get cardsToken() {
    return this.spreading ? this.spread.cardsToken : this.held?.token;
  }

  /** The ceremony starts with the cut, not on a host's word: a new one goes back to the ring. */
  start() {
    if (this.spreading) this.reset();
  }

  setCards(entries, combo) {
    if (this.spreading) {
      this.solo = false;
      this.handed = null;
      this.spread.setCards(entries, combo);
      return;
    }
    this.held = {entries, combo, token: {}, faces: new Map(), sold: [], vaulted: []};
  }

  giveFace(token, i, texture) {
    if (!token) return false;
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
    if (this.spreading) {
      this.spread.skipToEnd();
      return;
    }
    this.skipHeld = true;
  }

  setSpeed(multiplier) {
    this.spread.setSpeed(multiplier);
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
    this.saySeal();
    if (this.autoCut) {
      this.autoCut = false;
      this.cut.autoSlice();
    }
  }

  /**
   * The pack is at the cut. `pack` is its box on the stage, in css px: a host
   * that writes how to open it over the pack hangs the line off that. Said
   * again when the stage is resized under a pack still sealed.
   */
  saySeal() {
    const {left, top, width, height} = this.cut.rect;
    this.emit(MESSAGES.PHASE, {name: 'seal', durationMs: 0, pack: {left, top, width, height}});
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
    this.spread.setEnabled(value);
  }

  /** The artwork of the one card a host opens without sending cards (`solo`). */
  setCardTexture(texture) {
    this.soloFace = texture;
    if (this.solo) this.spread.giveFace(this.spread.cardsToken, 0, texture);
  }

  /** The card of this mechanic hangs in the stars: it has no stand, whatever a host sends for one. */
  setPedestalTexture() {}

  setOptions(next) {
    this.o = next;
    // One card or several: decided again once the opening on show is over
    if (!this.spreading) this.fitStart();
    this.spread.setOptions(next);
    // The pull's colour reaches such a host's scene as the theme's glow, when the card is known
    if (this.solo) this.spread.setGlow(0, next.theme.glow);
    const ring = this.ring.setOptions(ringOptions(next));
    const cut = this.cut.setOptions(next);
    return ring && cut;
  }

  resize() {
    this.ring.resize();
    this.cut.resize();
    this.spread.resize();
    if (this.cutting && !this.cut.lidOpen) this.saySeal();
  }

  update(deltaMS) {
    const c = this.o.royalSlice;
    if (this.sealDue) {
      // Said from a frame, not from the constructor: a host listens only once the scene is its
      this.sealDue = false;
      this.saySeal();
    }
    // The sky comes up as the pack is carried down, and goes once the faces are up: the result is on the host's page,
    // as the reference has it
    const chosen = this.cutting || this.ring.stage !== 'ring';
    this.backdrop.show(chosen && !this.spread.revealed, c.starFadeMs);
    this.backdrop.wait(this.cutting && !this.spreading ? this.cut.seal : null);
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
    this.solo = false;
    this.startsAtCut = false;
    this.sealDue = false;
    this.spread.reset();
    this.backdrop.reset();
    this.cut.reset();
    this.cut.hide();
    this.ring.reset();
    this.ring.root.visible = true;
    this.fitStart();
  }

  destroy() {
    this.backdrop.destroy();
    this.ring.destroy();
    this.cut.destroy();
    this.spread.destroy();
  }
}
