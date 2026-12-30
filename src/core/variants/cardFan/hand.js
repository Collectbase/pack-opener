/**
 * The cards of one purchase on the table: where each lies, which one the
 * pointer is on, which are being turned, which one stands large.
 */
import {Container, Sprite, Texture} from 'pixi.js';
import {MESSAGES} from '../../config/protocol';
import {toNumber} from '../../runtime/color';
import {clamp} from '../shared/geometry';
import {PriceLabel} from '../climb/priceLabel';
import {StatusMark} from '../royalSlice/statusMark';
import {REF} from './cardLook';
import {FanCard} from './fanCard';
import {bandOf, boxOf, covers, layFor, middleOf, pitchOf, rowSlots, tableSlots, zoomSlot} from './layout';
import {Row} from './row';
import {approach} from './tween';

/** How far the card under the pointer rises: how much larger, and how high in its own heights. */
const RISE = {
  row: {swell: 0.05, lift: 0},
  table: {swell: 0.13, lift: 0.045},
  zoom: {swell: 0, lift: 0},
};
/** Over the cards beside it, the one being turned or pointed at; over all of them, the large one and its dark. */
const OVER = {turning: 100, raised: 200, dark: 300, zoomed: 400};
const ZOOM_DARK = 0.72;
const ZOOM_MS = 340;
/** What a hit takes before the next card's turn, over its hold, in turns. */
const HIT_ROOM = 0.8;
/** How much longer a card has the middle of the row to itself before the row moves on, in ms. */
const LOOK_MS = 430;
/** The row's cards go where the row goes, with no way of their own to make, in ms. */
const AT_ONCE_MS = 1;
/** What is written under a row's card fades as the card leaves the middle: all of it there to here, in cards. */
const WRITTEN = {whole: 0.15, gone: 0.75};
/** Behind every card. */
const UNDER = -1;

export class Hand {
  /** `on(name, card)`: what a card does — `hold`, `turn`, `face`, `up`. */
  constructor(parent, app, options, look, emit, on) {
    this.app = app;
    this.o = options;
    this.look = look;
    this.emit = emit;
    this.on = on;
    this.root = new Container();
    this.root.sortableChildren = true;
    parent.addChild(this.root);
    this.labels = new Container();
    this.labels.zIndex = UNDER;
    this.dark = new Sprite(Texture.WHITE);
    this.dark.zIndex = OVER.dark;
    this.dark.alpha = 0;
    this.root.addChild(this.labels, this.dark);
    this.cards = [];
    this.row = new Row();
    this.clear();
  }

  clear() {
    for (const card of this.cards) {
      card.label.destroy();
      card.tag.destroy();
      card.mark.destroy();
      card.destroy();
    }
    this.cards = [];
    this.active = null;
    this.zoomed = null;
    this.pointer = null;
    this.queue = [];
    this.clock = 0;
    this.row.put(0);
    // `openAll()` leads the row along, to the card it last asked to open; a finger takes it back
    this.led = false;
    this.leading = null;
    this.swept = false;
    /** `row` or `table`: as `arrange()` found the stage. */
    this.mode = 'table';
    this.dark.alpha = 0;
    this.dark.visible = false;
    this.labels.visible = true;
  }

  /** `count` cards in the air, their places on the table worked out. */
  lay(count) {
    this.clear();
    this.cards = Array.from({length: count}, (_, i) => {
      const card = new FanCard(this.root, this.look, i);
      card.tag = new Container();
      this.labels.addChild(card.tag);
      card.label = new PriceLabel(card.tag, this.o.cardFan.font);
      card.badge = new Container();
      card.node.addChild(card.badge);
      card.mark = new StatusMark(card.badge, this.o.cardFan.font);
      card.node.zIndex = i;
      // Nowhere yet: shown once its flight has it
      card.node.visible = false;
      card.setEntry(null, this.o);
      if (count === 1) card.pourLight();
      return card;
    });
    this.arrange();
  }

  /** The purchase's cards, for the backs already laid. */
  take(entries) {
    this.cards.forEach((card, i) => card.setEntry(entries[i] ?? null, this.o));
  }

  /** The artwork of `entry` has come. */
  dress(entry) {
    this.cards.find(card => card.entry === entry)?.setArt(entry.texture);
  }

  /* ─── where they lie ─── */

  get inRow() {
    return this.mode === 'row';
  }

  get band() {
    return bandOf(this.app.screen, this.o.layout);
  }

  /** Every card's place, and its way there. */
  arrange() {
    const {screen} = this.app;
    const count = this.cards.length;
    if (!count) return;
    const {aspect} = this.look;
    this.mode = layFor(this.o.cardFan.lay, count, screen, this.band, aspect);
    if (!this.inRow) this.slots = tableSlots(count, screen, this.band, aspect);
    // A card's own size, whatever the row makes of it where it stands
    this.size = this.inRow ? middleOf(screen, this.band, aspect) : this.slots[0];
    this.zoomPlace = zoomSlot(screen, this.band, aspect);
    this.dark.width = screen.width * 1.1;
    this.dark.height = screen.height * 1.1;
    this.dark.position.set(-screen.width * 0.05, -screen.height * 0.05);
    this.dark.tint = toNumber(this.o.cardFan.dimColor, 0);
    this.aim();
    for (const card of this.cards) {
      card.badge.scale.set(REF / this.size.width);
      card.mark.place(this.ownBox);
      if (card.labelled) card.label.place(this.ownBox);
    }
  }

  /** The places as they are this moment: a row's move with it, the large card has one of its own. */
  aim() {
    if (this.inRow && !this.swept) {
      this.slots = rowSlots(this.cards.length, this.app.screen, this.band, this.look.aspect, this.row.at);
    }
    this.cards.forEach((card, i) => {
      card.home = i === this.zoomed ? this.zoomPlace : this.slots[i];
    });
  }

  /** A card's box round its own middle. */
  get ownBox() {
    const {width, height} = this.size;
    return {left: -width / 2, top: -height / 2, right: width / 2, bottom: height / 2, width, height};
  }

  boxAt(i) {
    const {x, y, width, height} = this.slots[i];
    return {left: x - width / 2, top: y - height / 2, right: x + width / 2, bottom: y + height / 2, width, height};
  }

  /** The box round the cards, as much of it as is on the stage. */
  get box() {
    const {top, bottom, height, ...box} = boxOf(this.slots);
    const left = Math.max(0, box.left);
    const right = Math.min(this.app.screen.width, box.right);
    return {left, top, right, bottom, width: right - left, height};
  }

  /** The tier and the price under `card`, once its face is seen. */
  writeLabel(card, atOnce = false) {
    if (card.labelled || !card.entry || !(card.open || card.past)) return;
    card.labelled = true;
    const {price, tier} = card.entry;
    card.label.place(this.ownBox);
    card.label.start(price, this.o.cardFan.price, {tier, color: card.tier.color});
    card.label.showPrice();
    if (atOnce) card.label.complete();
  }

  /** What is written under card `i` where the card now lies. */
  moveLabel(card, i) {
    const {x, y, width} = this.slots[i];
    const off = this.inRow ? Math.abs(i - this.row.at) : 0;
    // Written only once it is about to be seen: ten at a time would hold up a frame
    if (off < 1) this.writeLabel(card, true);
    card.tag.position.set(x, y);
    card.tag.scale.set(width / this.size.width);
    card.tag.alpha = clamp((WRITTEN.gone - off) / (WRITTEN.gone - WRITTEN.whole), 0, 1);
    card.tag.visible = card.tag.alpha > 0;
  }

  showMark(card, atOnce = false) {
    const kind = card.entry?.sold ? 'sold' : card.entry?.vaulted ? 'vaulted' : null;
    if (!kind || !card.open) return;
    card.mark.show(kind, this.ownBox, atOnce);
  }

  decide(indices, how) {
    for (const i of Array.isArray(indices) ? indices : []) {
      const card = this.cards[i];
      if (!card?.entry) continue;
      card.entry[how] = true;
      card.decided = true;
      this.showMark(card);
    }
  }

  /* ─── the pointer ─── */

  /** The card at (x, y) as they lie; of two, the one on top. */
  pick(x, y) {
    const {nearest} = this.row;
    if (this.inRow && covers(this.slots[nearest], x, y)) return nearest;
    for (let i = this.cards.length - 1; i >= 0; i--) if (covers(this.slots[i], x, y, 1.04)) return i;
    return null;
  }

  /** Whether (x, y) is on the raised card where it now stands. */
  onRaised(x, y) {
    if (this.active === null || this.inRow) return false;
    const {pose} = this.cards[this.active];
    const rise = RISE[this.mode];
    const height = pose.width / this.look.aspect;
    const slot = {x: pose.x, y: pose.y - height * rise.lift, width: pose.width, height, rotation: 0};
    return covers(slot, x, y, 1 + rise.swell);
  }

  point(x, y) {
    this.pointer = {x, y};
    // In a row it is the middle card that is looked at, wherever the pointer is
    if (this.zoomed !== null || this.inRow) return;
    this.raise(this.pick(x, y) ?? (this.onRaised(x, y) ? this.active : null));
  }

  /** The pointer is gone; `keep`: the card it raised stays up, as after a finger. */
  unpoint(keep) {
    this.pointer = null;
    if (!keep) this.raise(null);
  }

  /** The row under a finger that has begun to move, at `x`. */
  grab(x) {
    if (!this.inRow || this.zoomed !== null) return;
    this.led = false;
    this.row.grab(x);
  }

  drag(x) {
    this.row.drag(x, pitchOf(this.size.width), this.cards.length - 1);
  }

  drop() {
    this.row.drop(this.cards.length - 1);
  }

  raise(i) {
    if (i === this.active) return;
    this.active = i;
    if (i !== null && !this.led) this.emit(MESSAGES.CUE, {name: 'hover', index: i});
  }

  /**
   * A tap at (x, y): the large card goes back, an open one comes up large, a closed one turns. In a row a card beside
   * the middle one comes to the middle: turning on its way if it is closed, and no more than that if it is open.
   */
  tap(x, y) {
    if (this.zoomed !== null) {
      this.zoom(null);
      return;
    }
    const i = this.onRaised(x, y) ? this.active : this.pick(x, y);
    if (!this.inRow) this.raise(i);
    if (i === null) return;
    const card = this.cards[i];
    const aside = this.inRow && i !== this.row.nearest;
    if (this.inRow) {
      this.led = false;
      this.row.go(i);
    }
    if (card.ask() || !card.open || aside) return;
    this.emit(MESSAGES.CARD_TAP, {index: i});
    const {zoom, zoomWhenDone} = this.o.cardFan;
    if (zoom && (zoomWhenDone || !this.allUp)) this.zoom(i);
  }

  zoom(i) {
    const next = i !== null && this.cards[i]?.open ? i : null;
    if (next === this.zoomed) return;
    this.zoomed = next;
    if (this.inRow && next !== null) this.row.go(next);
    this.raise(null);
    this.aim();
    const {x, y, width, height} = this.zoomPlace;
    const card = {left: x - width / 2, top: y - height / 2, right: x + width / 2, bottom: y + height / 2, width, height};
    this.emit(MESSAGES.CARD_ZOOM, next === null ? {index: -1} : {index: next, card});
    this.emit(MESSAGES.CUE, {name: 'zoom', index: next ?? -1});
  }

  /* ─── opening ─── */

  get allUp() {
    return this.cards.length > 0 && this.cards.every(card => card.open);
  }

  /**
   * Every closed card given its moment, left to right: on a table the hits after the rest and the best of them last;
   * in a row as they stand, the row led along from one to the next. The first of them `after` ms from now.
   */
  openAll(after = 0) {
    const c = this.o.cardFan;
    const waiting = this.cards.filter(card => card.closed && !this.queue.some(turn => turn.card === card));
    const led = this.inRow;
    const order = led ? waiting : [...waiting].sort((a, b) => Number(a.tier.hit) - Number(b.tier.hit) || (a.tier.hit ? a.tier.rank - b.tier.rank : 0) || a.index - b.index);
    let at = this.clock + after;
    for (const card of order) {
      this.queue.push({card, at});
      at += (card.tier.hit ? c.hitHoldMs + c.flipMs * HIT_ROOM : c.openStaggerMs) + (led ? LOOK_MS : 0);
    }
    this.led = led && this.queue.length > 0;
  }

  /** The best pull: the highest tier, and in it the dearest. */
  get best() {
    const rank = card => card.tier.rank;
    const price = card => card.entry?.price ?? 0;
    return this.cards.reduce((best, card) => (rank(card) - rank(best) || price(card) - price(best)) > 0 ? card : best).index;
  }

  /** A row led to its end goes back to the best pull. True once it, or a finger's row, has come to rest. */
  restOnBest() {
    if (!this.inRow) return true;
    if (this.led) this.row.go(this.best);
    this.led = false;
    return this.row.still;
  }

  /** Every card open in its place; a row with the best of them in the middle. */
  openNow() {
    this.queue = [];
    this.zoomed = null;
    this.active = null;
    this.led = false;
    this.swept = false;
    this.row.put(this.inRow ? this.best : 0);
    this.arrange();
    this.cards.forEach((card, i) => {
      card.openNow();
      this.moveLabel(card, i);
      this.showMark(card, true);
    });
  }

  /** Off the table, up past its edge: another batch is coming. */
  sweepOff() {
    this.active = null;
    this.zoomed = null;
    this.swept = true;
    const away = this.app.screen.height;
    this.slots = this.slots.map(slot => ({...slot, y: slot.y - away}));
    this.labels.visible = false;
    this.aim();
  }

  /** The queue's next card asked to open once its time has come. */
  openNext(dt) {
    // Once the row has moved on nobody sees a card turn: it waits for that card's artwork
    if (this.led && this.leading?.state === 'wait') for (const turn of this.queue) turn.at += dt;
    while (this.queue.length && this.queue[0].at <= this.clock) {
      const {card} = this.queue.shift();
      card.ask();
      this.leading = card;
      if (this.led) this.row.go(card.index);
    }
  }

  /** The row where it is by now, and its middle card looked at while it is closed or a finger is on the row. */
  moveRow(dt, live) {
    this.row.update(dt);
    this.aim();
    const {nearest} = this.row;
    const looked = live && this.zoomed === null && (this.pointer || this.cards[nearest]?.closed);
    this.raise(looked ? Math.min(nearest, this.cards.length - 1) : null);
  }

  /** Whether any of card `i` is on the stage. */
  onStage(i) {
    const {x, width} = this.slots[i];
    const half = this.app.screen.width / 2;
    return Math.abs(x - half) < half + width;
  }

  /** `live`: the cards are the player's to touch. */
  update(dt, live, lively) {
    this.clock += dt;
    this.openNext(dt);
    const {inRow, swept} = this;
    if (inRow) this.moveRow(dt, live);

    this.cards.forEach((card, i) => {
      card.step(dt, this.o, this.on);
      const large = i === this.zoomed;
      const raise = live && i === this.active;
      const over = large || (card.wasLarge && card.pose.width > this.slots[i].width * 1.01);
      card.wasLarge = over;
      const order = inRow ? this.cards.length - Math.abs(i - this.row.at) : i;
      card.node.zIndex = order + (over ? OVER.zoomed : raise ? OVER.raised : card.turning ? OVER.turning : 0);
      if (card.state !== 'air') card.node.visible = !inRow || over || this.onStage(i);
      card.update(dt, {
        options: this.o,
        raise: raise || large,
        rise: RISE[large ? 'zoom' : this.mode],
        pointer: raise || large ? this.pointer : null,
        stage: inRow ? null : this.app.screen.width,
        glide: over ? ZOOM_MS : inRow && !swept ? AT_ONCE_MS : undefined,
        lively,
      });
      this.moveLabel(card, i);
      card.label.update(dt);
      card.mark.update(dt);
    });
    this.dark.alpha = approach(this.dark.alpha, this.zoomed === null ? 0 : ZOOM_DARK, dt, ZOOM_MS);
    this.dark.visible = this.dark.alpha > 0.005;
  }

  get still() {
    return (
      !this.queue.length &&
      this.row.still &&
      (this.dark.alpha < 0.005 || this.dark.alpha > ZOOM_DARK - 0.005) &&
      this.cards.every(card => card.still && card.label.finished)
    );
  }

  setOptions(options) {
    this.o = options;
    const free = this.look.setOptions(options);
    if (free) {
      for (const card of this.cards) card.reskin();
    }
    for (const card of this.cards) card.setEntry(card.entry, options);
    this.arrange();
    return free;
  }

  destroy() {
    this.clear();
    this.root.destroy({children: true});
  }
}
