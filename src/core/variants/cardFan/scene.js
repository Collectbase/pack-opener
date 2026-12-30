/**
 * The ceremony: a sealed pack, tapped; a blast of card backs that fly past
 * the viewer and out of the stage; a dark beat; the backs coming back down
 * onto the table; and then the player's own time, turning them over.
 *
 * One pack stands for the whole purchase: as many backs fly out of it as
 * cards were bought. The scene never waits on the network: the backs are all
 * alike, so they can lie on the table before anyone knows what they are, and
 * a card asked to open before its artwork is in opens the moment it is.
 */
import {MESSAGES} from '../../config/protocol';
import {releaseTexture} from '../../runtime/ownTexture';
import {clamp} from '../shared/geometry';
import {CardLook} from './cardLook';
import {Effects} from './effects';
import {backPose, flightsOf, loomPose, outPose, settlePose} from './flight';
import {Hand} from './hand';
import {bandOf, zoomSlot} from './layout';
import {SealedPack} from './pack';

/** The longest step a frame may take, in ms: a stage that slept does not leap. */
const MAX_STEP_MS = 100;
/** A press that wanders further than this is no tap, and one drawn this far across opens the pack, in css px. */
const TAP_SLOP = 10;
const SWIPE = 28;
/** Between one back leaving the pack and the next, and the longest all of them take to start coming back, in ms. */
const LEAVE_STAGGER_MS = 24;
const RETURN_SPAN_MS = {table: 560, row: 900};
/** The last card's light is seen out before the stage moves on, in ms. */
const REST_MS = 460;
const SWEEP_OFF_MS = 320;
/** One card alone lies closed for so long, in ms, and then turns over by itself. */
const ALONE_MS = 240;
/** How much longer than the others' flight and their dark beat it is held before the viewer, for its light to be seen. */
const LIGHT_MS = 260;
/** Motes rising off a closed card in its light, and round the sealed pack: one every so many ms. */
const MOTE_MS = 55;
const AMBIENT_MS = 170;
const WHITE = 0xffffff;
/** The phases in which the player has the cards. */
const LIVE = new Set(['table', 'done']);

export class CardFanScene {
  constructor(app, texture, options, emit) {
    this.app = app;
    this.o = options;
    this.emit = emit;
    this.fx = new Effects(app, options);
    this.pack = new SealedPack(this.fx.world, texture, options, app);
    this.look = new CardLook(options, app.renderer.resolution);
    this.hand = new Hand(this.fx.world, app, options, this.look, emit, (name, card) => this.onCard(name, card));
    this.fx.addSparks();
    this.enabled = true;
    this.entries = null;
    this.toSealed();
  }

  /* ─── what the engine reads ─── */

  get rect() {
    return this.hand.cards.length && this.phase !== 'charge' ? this.hand.box : this.pack.rect;
  }

  get awaitingCards() {
    return !this.entries;
  }

  get cardHeight() {
    return zoomSlot(this.app.screen, bandOf(this.app.screen, this.o.layout), this.look.aspect).height;
  }

  get activity() {
    if (this.phase === 'sealed') return this.fx.still ? 'hint' : 'busy';
    if (!LIVE.has(this.phase) || !this.fx.still || !this.hand.still) return 'busy';
    const watched = this.hand.active !== null || this.hand.zoomed !== null;
    return this.phase === 'table' || watched ? 'hint' : 'idle';
  }

  /* ─── the ceremony ─── */

  /** Begins `phase`, told to the host with how long it runs. */
  enter(phase, durationMs = 0) {
    this.phase = phase;
    this.since = this.clock;
    this.emit(MESSAGES.PHASE, {name: phase, durationMs});
  }

  toSealed() {
    // Whatever an event set going before belongs to a ceremony that is over
    this.run = (this.run ?? 0) + 1;
    this.phase = 'sealed';
    this.clock = 0;
    this.since = 0;
    this.speed = 1;
    this.skipWanted = false;
    this.openWanted = false;
    this.restFrom = null;
    this.press = null;
    this.pointer = null;
    this.moteClock = 0;
    this.hand.clear();
    this.free(this.leaving);
    this.leaving = null;
    this.fx.clear();
    this.pack.reset();
    this.fx.darken(0);
    this.fx.darken(this.o.cardFan.sealDim, this.o.motion.introMs);
  }

  get count() {
    return this.entries?.length || Math.max(1, Math.round(this.o.cardFan.count) || 1);
  }

  open() {
    if (this.phase !== 'sealed') return;
    const c = this.o.cardFan;
    this.emit(MESSAGES.COMMITTED);
    this.fx.darken(c.burstDim, c.chargeMs);
    // Made while the pack shakes: made as it blows, they would hold up the one frame that must not be late
    this.deal();
    this.enter('charge', c.chargeMs);
  }

  blow() {
    const c = this.o.cardFan;
    const at = this.pack.centre;
    const {height} = this.pack.rect;
    const reach = Math.min(this.app.screen.width, this.app.screen.height) / 800;
    const {seam, beam} = this.fx.colors;
    this.pack.hide();
    this.fx.darken(c.burstDim, 120);
    this.fx.burst(at, height * 0.95, seam, 1);
    this.fx.strike(1, 420);
    this.fx.shake(1);
    const colors = [WHITE, seam, beam];
    this.fx.sparks.throw({...at, count: 96, colors, speed: 2300 * reach, life: 950, size: 11, spread: height * 0.12, fall: 260, slow: 2.6});
    this.fx.sparks.throw({...at, count: 26, colors, speed: 900 * reach, life: 1500, size: 34, spread: height * 0.2, fall: 120, slow: 1.8, star: true});
    this.emit(MESSAGES.OPENED);
    this.enter('burst', this.outMs);
  }

  /** The backs, as many as were bought, in the air. */
  deal() {
    this.hand.lay(this.count);
    if (this.entries) this.hand.take(this.entries);
    this.plan();
  }

  /** The way each back flies, for the stage as it is. */
  plan() {
    if (this.hand.cards.length) this.flights = flightsOf(this.hand.slots, this.hand.size, this.app.screen, this.hand.mode);
  }

  get alone() {
    return this.hand.cards.length === 1;
  }

  /** From the blast to the last back gone; one alone is held before the viewer instead. */
  get outMs() {
    const {burstMs, hushMs} = this.o.cardFan;
    return this.alone ? burstMs + hushMs + LIGHT_MS : burstMs + (this.hand.cards.length - 1) * LEAVE_STAGGER_MS;
  }

  get returnStagger() {
    return Math.min(this.o.cardFan.returnStaggerMs, RETURN_SPAN_MS[this.hand.mode] / Math.max(1, this.hand.cards.length - 1));
  }

  comeBack() {
    const {returnMs, tableDim} = this.o.cardFan;
    const ms = returnMs + (this.hand.cards.length - 1) * this.returnStagger;
    this.fx.darken(tableDim, ms * 1.6);
    // A row is dealt from its last card to its first, each into the middle, pushing the ones before it along
    if (this.hand.inRow) this.hand.row.put(this.hand.cards.length - 1);
    this.enter('return', ms);
  }

  /** Everything still in the air on the table, now. */
  layDown() {
    if (this.hand.inRow) this.hand.row.go(0);
    for (const card of this.hand.cards) if (card.state === 'air') this.land(card);
    this.toTable();
  }

  land(card) {
    card.node.visible = true;
    card.land();
    const {x, y, width, height} = this.hand.slots[card.index];
    this.fx.shake(this.alone ? 0.35 : 0.13);
    this.fx.sparks.throw({x, y: y + height * 0.46, count: this.alone ? 22 : 8, colors: [WHITE], speed: width * 1.6, life: 460, size: 7, spread: width * 0.46, spreadY: 3, slow: 4});
    this.tellDown(card);
  }

  tellDown(card, skipped = false) {
    if (card.toldDown) return;
    card.toldDown = true;
    this.emit(MESSAGES.CARD_SETTLED, skipped ? {index: card.index, skipped: true} : {index: card.index});
  }

  toTable() {
    if (this.phase === 'table') return;
    this.fx.darken(this.o.cardFan.tableDim, 500);
    this.enter('table');
    if (this.openWanted) this.openAll();
    else this.openAlone();
  }

  /** With one card there is nothing to choose: it was asked for by the tap that opened the pack. */
  openAlone() {
    if (this.alone) this.hand.openAll(ALONE_MS);
  }

  /** What a card does as it turns, and what it throws off. */
  onCard(name, card) {
    const {tier, index} = card;
    const slot = {x: card.node.x, y: card.node.y, width: card.pose.width, height: card.pose.width / this.look.aspect};
    const {sparks} = this.fx;
    if (name === 'hold') {
      this.emit(MESSAGES.CUE, {name: 'rattle', index, value: tier.rank});
    } else if (name === 'turn') {
      this.emit(MESSAGES.CUE, {name: 'turn', index, value: tier.rank});
    } else if (name === 'face') {
      const colors = [tier.color, tier.color, WHITE];
      const edge = {spread: slot.width * 0.4, spreadY: slot.height * 0.4};
      sparks.throw({...slot, ...edge, count: 8 + 26 * tier.share, colors, speed: slot.width * (2.4 + 2.6 * tier.share), life: 700 + 300 * tier.share, size: 9, fall: 160, slow: 2.8});
      if (tier.share > 0.4) {
        sparks.throw({...slot, ...edge, count: 14 * tier.share, colors, speed: slot.width * 1.5, life: 1300, size: 26, slow: 1.7, star: true});
      }
      if (tier.hit) {
        this.fx.burst(slot, slot.width * 1.25, tier.color, 0.55);
        this.fx.strike(0.3, 360, tier.color);
        this.fx.shake(0.5);
      }
      // The row may have moved on by the time the card is all the way over
      if (this.hand.inRow) this.hand.writeLabel(card);
      this.emit(MESSAGES.CUE, {name: 'face', index, value: tier.rank});
      if (tier.hit) this.emit(MESSAGES.CUE, {name: 'hit', index, value: tier.rank});
    } else if (name === 'up') {
      this.hand.writeLabel(card);
      this.hand.showMark(card);
      this.tellUp(card);
    }
  }

  tellUp(card, skipped = false) {
    if (card.toldUp) return;
    card.toldUp = true;
    const box = this.hand.boxAt(card.index);
    this.emit(MESSAGES.CARD_REVEALED, skipped ? {index: card.index, card: box, skipped: true} : {index: card.index, card: box});
  }

  /** Every card open: the last one's light seen out, a row gone back to its best card, and then it is over. */
  afterAll() {
    this.restFrom ??= this.clock;
    if (this.clock - this.restFrom < REST_MS || this.hand.zoomed !== null) return;
    if (this.hand.restOnBest()) this.finish();
  }

  finish(skipped = false) {
    if (this.phase === 'done') return;
    const {run} = this;
    this.fx.darken(0, skipped ? 0 : 420);
    this.enter('done');
    if (this.run !== run) return;
    const cards = this.hand.cards.map(card => this.hand.boxAt(card.index));
    this.emit(MESSAGES.ALL_REVEALED, skipped ? {cards, skipped: true} : {cards});
  }

  /** Where the ceremony is by now. */
  advance() {
    const c = this.o.cardFan;
    const t = this.clock - this.since;
    const {cards, slots} = this.hand;
    const {screen} = this.app;
    if (this.phase === 'charge') {
      if (t >= c.chargeMs) this.blow();
    } else if (this.phase === 'burst') {
      for (const [i, card] of cards.entries()) {
        const share = this.alone ? t / this.outMs : (t - i * LEAVE_STAGGER_MS) / c.burstMs;
        card.node.visible = share >= 0 && (this.alone || share < 1);
        card.pose = this.alone ? loomPose(slots[0], screen, clamp(share, 0, 1)) : outPose(this.flights[i], clamp(share, 0, 1));
      }
      if (t < this.outMs) return;
      if (this.alone) this.comeBack();
      else this.enter('hush', c.hushMs);
    } else if (this.phase === 'hush') {
      for (const card of cards) card.node.visible = false;
      if (t >= c.hushMs) this.comeBack();
    } else if (this.phase === 'return') {
      this.bringBack(t);
    } else if (this.phase === 'table') {
      if (this.hand.allUp) this.afterAll();
    } else if (this.phase === 'leave' && t >= SWEEP_OFF_MS) {
      this.release(this.leaving);
    }
  }

  bringBack(t) {
    const {cards, slots, inRow, row} = this.hand;
    const {run, returnStagger} = this;
    const {returnMs} = this.o.cardFan;
    const last = cards.length - 1;
    if (inRow) row.go(last - clamp((t - returnMs) / returnStagger, 0, last));
    for (const [i, card] of cards.entries()) {
      if (card.state !== 'air') continue;
      const share = (t - (inRow ? last - i : i) * returnStagger) / returnMs;
      card.node.visible = share >= 0;
      if (share < 0) continue;
      if (!card.flown) {
        card.flown = true;
        this.emit(MESSAGES.CUE, {name: 'fly', index: i});
      }
      if (share < 1) {
        card.pose = this.alone ? settlePose(slots[0], this.app.screen, share) : backPose(this.flights[i], slots[i], share);
      } else {
        this.land(card);
      }
      if (this.run !== run) return;
    }
    if (cards.every(card => card.state !== 'air')) this.toTable();
  }

  /** Light rising off a closed card that is looked at or about to turn, and off the sealed pack. */
  motes(dt) {
    const sealed = this.phase === 'sealed';
    this.moteClock += dt;
    if (this.moteClock < (sealed ? AMBIENT_MS : MOTE_MS)) return;
    this.moteClock = 0;
    if (sealed) {
      const {width, height} = this.pack.rect;
      this.fx.sparks.throw({...this.pack.centre, count: 1, colors: [WHITE, this.fx.colors.seam], speed: 26, life: 1900, size: 15, spread: width * 0.72, spreadY: height * 0.56, fall: -26, slow: 0.6, star: true});
      return;
    }
    for (const card of this.hand.cards) {
      const looked = card.state === 'down' && card.index === this.hand.active;
      if (!looked && card.state !== 'hold') continue;
      const width = card.pose.width * (1 + card.raised * 0.3);
      const height = width / this.look.aspect;
      const {tier} = card;
      this.fx.sparks.throw({x: card.node.x, y: card.node.y + height * 0.3, count: 1 + tier.share * 2, colors: [tier.color, WHITE], speed: 40, life: 900, size: 8 + 6 * tier.share, spread: width * 0.56, spreadY: height * 0.3, fall: -190, slow: 1.2});
    }
  }

  update(deltaMS) {
    const lively = this.activity !== 'idle';
    const dt = Math.min(MAX_STEP_MS, deltaMS);
    const paced = LIVE.has(this.phase) ? dt : dt * this.speed;
    const {run} = this;
    this.clock += paced;
    const before = this.phase;
    this.advance();
    // A phase that has just begun poses its cards in this very frame, not the one after
    if (this.run === run && this.phase !== before) this.advance();
    if (this.run !== run) return;
    const charge = this.phase === 'charge' ? clamp((this.clock - this.since) / this.o.cardFan.chargeMs, 0, 1) : 0;
    this.pack.update(paced, charge, this.pointer);
    this.hand.update(dt, LIVE.has(this.phase), lively);
    if (this.phase === 'sealed' || this.phase === 'table') this.motes(dt);
    this.fx.update(dt);
  }

  /* ─── the player's hand ─── */

  onHover(x, y) {
    this.pointer = {x, y};
    if (this.enabled && LIVE.has(this.phase)) this.hand.point(x, y);
  }

  onLeave() {
    this.pointer = null;
    this.hand.unpoint(false);
  }

  onDown(x, y) {
    if (!this.enabled) return;
    this.pointer = {x, y};
    this.press = {x, y, moved: false, phase: this.phase};
    if (this.phase === 'sealed') this.emit(MESSAGES.INTERACTION_START);
    // On the raised card the press is that card's, whatever lies under it in the hand
    else if (LIVE.has(this.phase) && !this.hand.onRaised(x, y)) this.hand.point(x, y);
  }

  onMove(x, y) {
    const {press} = this;
    if (!press) return;
    this.pointer = {x, y};
    if (!press.moved && Math.hypot(x - press.x, y - press.y) > TAP_SLOP) {
      press.moved = true;
      if (LIVE.has(this.phase)) this.hand.grab(x);
    }
    if (press.phase === 'sealed') {
      if (Math.abs(x - press.x) < SWIPE) return;
      this.press = null;
      this.open();
    } else if (LIVE.has(this.phase) && (press.moved || this.hand.zoomed !== null)) {
      this.hand.point(x, y);
      this.hand.drag(x);
    }
  }

  onUp() {
    const {press} = this;
    this.press = null;
    this.pointer = null;
    this.hand.drop();
    this.hand.unpoint(true);
    if (!press || !this.enabled) return;
    if (press.phase === 'sealed') {
      if (press.moved) this.emit(MESSAGES.RETRACTED);
      else this.open();
    } else if (!press.moved && this.phase === 'return') {
      this.layDown();
    } else if (!press.moved && press.phase === this.phase && LIVE.has(this.phase)) {
      this.hand.tap(press.x, press.y);
    }
  }

  onCancel() {
    if (this.press?.phase === 'sealed') this.emit(MESSAGES.RETRACTED);
    this.press = null;
    this.pointer = null;
    this.hand.drop();
    this.hand.unpoint(true);
  }

  /* ─── the host's commands ─── */

  autoSlice() {
    this.open();
  }

  /** A new purchase: a sealed pack again. Cards sent a moment before are its own. */
  start() {
    if (this.phase === 'sealed') return;
    this.reset();
  }

  setCards(list) {
    const entries = Array.isArray(list) ? list : [];
    this.cardsToken = {};
    if (!entries.length) {
      this.reset();
      this.pack.hide();
      this.finish(true);
      return;
    }
    const before = this.entries;
    this.entries = entries;
    if (this.phase === 'sealed') {
      this.free(before);
    } else if (before) {
      // The cards on show give way to another batch, straight onto the table
      this.leaving = before;
      this.hand.sweepOff();
      this.emit(MESSAGES.CUE, {name: 'leave', index: -1});
      this.enter('leave', SWEEP_OFF_MS);
    } else if (this.hand.cards.length) {
      this.meet(entries);
    }
    if (this.skipWanted) this.finishNow();
  }

  /** The cards behind backs dealt already: as many as was thought, or dealt again. */
  meet(entries) {
    if (entries.length === this.hand.cards.length) {
      this.hand.take(entries);
      return;
    }
    this.deal();
    if (this.phase !== 'table') return;
    for (const card of this.hand.cards) this.land(card);
    this.openAlone();
  }

  /** The batch that was swept off let go, and the next one dealt in its place. */
  release(before) {
    this.run += 1;
    this.leaving = null;
    this.restFrom = null;
    this.hand.clear();
    this.free(before);
    this.deal();
    this.comeBack();
  }

  giveFace(token, i, texture) {
    const entry = this.entries?.[i];
    if (!token || token !== this.cardsToken || !entry?.pending) return false;
    entry.pending = false;
    entry.texture = texture;
    this.hand.dress(entry);
    return !!texture;
  }

  /** Artwork the engine handed over, shown by nobody any more. */
  free(entries) {
    for (const texture of new Set((entries ?? []).map(entry => entry.texture))) releaseTexture(texture);
  }

  setSpeed(multiplier) {
    this.speed = clamp(Number(multiplier) || 1, 1, 8);
  }

  openAll() {
    if (this.phase === 'sealed' || this.phase === 'done') return;
    if (this.phase !== 'table') {
      this.openWanted = true;
      return;
    }
    this.openWanted = false;
    this.hand.zoom(null);
    this.hand.openAll();
  }

  zoom(index) {
    if (LIVE.has(this.phase)) this.hand.zoom(typeof index === 'number' ? index : null);
  }

  /** Every card open in its place at once, from wherever the ceremony is — kept for the cards if they are not here yet. */
  skipToEnd() {
    if (this.phase === 'done') return;
    this.skipWanted = true;
    if (this.entries) this.finishNow();
  }

  finishNow() {
    this.skipWanted = false;
    if (this.leaving) {
      this.hand.clear();
      this.free(this.leaving);
      this.leaving = null;
    }
    this.fx.clear();
    this.pack.hide();
    if (this.hand.cards.length !== this.entries.length) this.deal();
    this.hand.openNow();
    const {run} = this;
    const cards = [...this.hand.cards];
    for (const card of cards) {
      card.node.visible = true;
      this.tellDown(card, true);
      if (this.run !== run) return;
    }
    for (const card of cards) {
      this.tellUp(card, true);
      if (this.run !== run) return;
    }
    this.finish(true);
  }

  markSold(indices) {
    this.hand.decide(indices, 'sold');
  }

  markVaulted(indices) {
    this.hand.decide(indices, 'vaulted');
  }

  shake(strength = 1) {
    this.fx.shake(strength);
  }

  reset() {
    this.toSealed();
    this.free(this.entries);
    this.entries = null;
    this.cardsToken = null;
  }

  setEnabled(value) {
    this.enabled = !!value;
    if (!this.enabled) this.onCancel();
  }

  setCardTexture() {}

  setPedestalTexture() {}

  setBackTexture(texture) {
    this.look.setBack(texture);
  }

  setOptions(options) {
    this.o = options;
    this.fx.setOptions(options);
    this.pack.layout(options, this.app.screen);
    const free = this.hand.setOptions(options);
    this.plan();
    free?.();
    if (this.phase === 'sealed') this.fx.darken(options.cardFan.sealDim, 200);
    if (this.phase === 'table') this.fx.darken(options.cardFan.tableDim, 200);
    return true;
  }

  resize() {
    this.fx.resize();
    this.pack.layout(this.o, this.app.screen);
    this.hand.arrange();
    this.plan();
    this.emit(MESSAGES.LAYOUT, {rect: this.rect});
  }

  destroy() {
    this.hand.destroy();
    this.free(this.leaving);
    this.free(this.entries);
    this.entries = null;
    this.pack.destroy();
    this.look.destroy();
    this.fx.destroy();
  }
}
