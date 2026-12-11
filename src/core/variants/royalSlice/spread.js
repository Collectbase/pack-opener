/**
 * The cut's ending for a purchase of several packs: the back that rose out of
 * the pack is the top of a stack, a back for every card. They are dealt off
 * it one after another, from under the top one, which goes last — each flat
 * and face down on its way to its place, shrinking to it. In its place a
 * card whirls as the one card does — a colour a half-turn, but upright: a
 * row of small cards tipped back reads as leaning — and they stop one after
 * another on their own pull's colour, each back then coming apart in squares
 * over its artwork. The cards are the mechanic's own (`RevealCard`), so
 * several look as one does.
 *
 * The purchase's cards come from the host (`setCards`, artwork after it with
 * `giveFace`); until they are here the backs go on whirling.
 */
import {Container} from 'pixi.js';
import {MESSAGES} from '../../config/protocol';
import {toNumber} from '../../runtime/color';
import {RevealCard} from '../shared/card';
import {clamp, easeInOut, easeOut} from '../shared/geometry';

const TURN = Math.PI * 2;
/** The most cards in a row; more go on a second row. */
const ROW_MAX = 5;
/** Up to this many stand in one row. */
const ONE_ROW = 3;
/** Between cards, as a share of a card's width; the block's share of the stage's width and of the free band's height. */
const GAP = 0.2;
const BLOCK_WIDTH = 0.92;
const BLOCK_HEIGHT = 0.9;
/** How long a back takes from the stack to its place, and how long after the one before it leaves. */
const FLY_MS = 520;
const DEAL_GAP_MS = 90;
/** The back's own colours, before the whirl tints it. */
const UNTINTED = 0xffffff;
/** A card sold: how much of it stays. */
const SOLD_ALPHA = 0.32;
/** A press that moves further than this, in css px, is not a tap. */
const TAP_SLOP = 10;

/** `count` boxes in the band the host left free, the block centred in it. */
function slotsFor(count, screen, o, widest) {
  const stage = o.layout.stage;
  const top = stage?.reserveTop ?? 0;
  const bandHeight = Math.max(1, screen.height - top - (stage?.reserveBottom ?? 0));
  const columns = count <= ONE_ROW ? count : Math.min(ROW_MAX, Math.ceil(count / 2));
  const rows = Math.ceil(count / columns);
  const aspect = o.layout.card.aspect;
  const across = (screen.width * BLOCK_WIDTH) / (columns + GAP * (columns - 1));
  const down = ((bandHeight * BLOCK_HEIGHT) / (rows + GAP * (rows - 1))) * aspect;
  const width = Math.min(widest, across, down);
  const height = width / aspect;
  const gap = width * GAP;
  const blockHeight = rows * height + (rows - 1) * gap;
  const y0 = top + (bandHeight - blockHeight) / 2;
  return Array.from({length: count}, (_, i) => {
    const row = Math.floor(i / columns);
    // The last row may be short: centred like the rest
    const inRow = row === rows - 1 ? count - row * columns : columns;
    const rowWidth = inRow * width + (inRow - 1) * gap;
    const left = (screen.width - rowWidth) / 2 + (i - row * columns) * (width + gap);
    const boxTop = y0 + row * (height + gap);
    return {left, top: boxTop, width, height, right: left + width, bottom: boxTop + height};
  });
}

export class RoyalSpread {
  constructor(app, options, emit, backdrop) {
    this.app = app;
    this.o = options;
    this.emit = emit;
    this.backdrop = backdrop;
    this.root = new Container();
    this.root.visible = false;
    app.stage.addChild(this.root);
    this.enabled = true;
    this.items = [];
    this.rect = {left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0};
    this.clear();
  }

  clear() {
    for (const item of this.items) item.card.destroy();
    this.items = [];
    this.phase = null;
    this.clock = 0;
    this.speed = 1;
    this.entries = null;
    this.cardsToken = null;
    this.skipWanted = false;
    this.press = null;
    this.origin = null;
    this.rect = {left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0};
  }

  get count() {
    return Math.max(1, Math.round(this.o.royalSlice.count) || 1);
  }

  /** From the first back leaving the stack to the last one in its place. */
  get dealMs() {
    return FLY_MS + Math.max(0, this.items.length - 1) * DEAL_GAP_MS;
  }

  get awaitingCards() {
    return this.phase === 'fly' || (this.phase === 'whirl' && !this.entries);
  }

  get cardHeight() {
    return this.items[0]?.card.size.height ?? 0;
  }

  get activity() {
    return this.phase && this.phase !== 'done' ? 'busy' : 'idle';
  }

  get tappable() {
    return this.enabled && this.phase === 'done';
  }

  /** `origin`: where the back that rose stands and how wide it is drawn — every card leaves from it. */
  begin(origin, widest) {
    this.clear();
    this.origin = origin;
    this.widest = widest;
    this.root.visible = true;
    this.lay(this.count);
    this.phase = 'fly';
    this.emit(MESSAGES.PHASE, {name: 'spread', durationMs: this.dealMs});
  }

  /** `count` cards built in their boxes, standing at the origin. */
  lay(count) {
    for (const item of this.items) item.card.destroy();
    const slots = slotsFor(count, this.app.screen, this.o, this.widest);
    this.items = slots.map((slot, i) => {
      const theme = this.o.theme;
      const colors = {
        glow: toNumber(theme.glow),
        beam: toNumber(theme.beam),
        spark: toNumber(theme.spark),
        seam: toNumber(theme.seam),
        rim: toNumber(theme.rim),
      };
      const card = new RevealCard(this.root, this.app.screen, {...this.o, rest: {card: slot}}, colors);
      card.useDepth(this.app.renderer);
      card.build(slot);
      card.place(slot);
      card.node.alpha = 1;
      return {card, slot, colors, half: -1, step: i * 2, state: 'whirl', since: 0, kick: 0, landHalf: null, sold: false};
    });
    const left = Math.min(...slots.map(s => s.left));
    const top = Math.min(...slots.map(s => s.top));
    const right = Math.max(...slots.map(s => s.right));
    const bottom = Math.max(...slots.map(s => s.bottom));
    this.rect = {left, top, right, bottom, width: right - left, height: bottom - top};
  }

  setCards(entries, combo) {
    void combo;
    const list = Array.isArray(entries) ? entries : [];
    if (!this.phase || !list.length) return;
    if (list.length !== this.items.length) this.lay(list.length);
    this.entries = list;
    this.cardsToken = {};
    list.forEach((entry, i) => {
      const item = this.items[i];
      item.colors.glow = toNumber(entry?.color ?? this.o.theme.glow);
      item.pending = !!entry?.pending;
      if (entry?.texture) item.card.setTexture(entry.texture, {defer: true});
      item.sold = !!entry?.sold;
    });
    this.cardsAt = this.clock;
    if (this.skipWanted) this.finishNow();
  }

  giveFace(token, i, texture) {
    const item = this.items[i];
    if (!token || token !== this.cardsToken || !item || !item.pending) return false;
    item.pending = false;
    if (!texture) return false;
    if (item.state === 'up') {
      item.card.setTexture(texture);
    } else {
      item.card.setTexture(texture, {defer: true});
    }
    return true;
  }

  markSold(indices) {
    for (const i of Array.isArray(indices) ? indices : []) {
      const item = this.items[i];
      if (!item) continue;
      item.sold = true;
      if (item.state === 'up') item.card.setAlpha(SOLD_ALPHA);
    }
  }

  markVaulted() {}

  stack() {}

  shake() {}

  setSpeed(multiplier) {
    this.speed = clamp(Number(multiplier) || 1, 1, 8);
  }

  skipToEnd() {
    this.skipWanted = true;
    if (this.entries) this.finishNow();
  }

  /** Every card up at once. */
  finishNow() {
    this.items.forEach((item, i) => {
      if (item.state !== 'up') this.faceUp(item, i, true);
    });
    this.end(true);
  }

  setEnabled(value) {
    this.enabled = !!value;
  }

  setOptions(next) {
    this.o = next;
  }

  resize() {
    if (!this.phase) return;
    const slots = slotsFor(this.items.length, this.app.screen, this.o, this.widest);
    this.items.forEach((item, i) => {
      item.slot = slots[i];
      item.card.o = {...this.o, rest: {card: slots[i]}};
      item.card.rect = slots[i];
      item.card.refit();
      item.card.place(slots[i]);
      item.card.node.alpha = item.sold && item.state === 'up' ? SOLD_ALPHA : 1;
      if (item.state === 'up') this.faceUp(item, i, true, true);
    });
  }

  onDown(x, y) {
    this.press = null;
    if (!this.tappable) return;
    const index = this.items.findIndex(({slot}) => x >= slot.left && x <= slot.right && y >= slot.top && y <= slot.bottom);
    if (index >= 0) this.press = {index, x, y};
  }

  onMove(x, y) {
    const press = this.press;
    if (press && Math.hypot(x - press.x, y - press.y) > TAP_SLOP) this.press = null;
  }

  onUp() {
    const press = this.press;
    this.press = null;
    if (press && this.tappable) this.emit(MESSAGES.CARD_TAP, {index: press.index});
  }

  onCancel() {
    this.press = null;
  }

  /** Whether card `i`'s artwork is here, or has been waited for long enough. */
  artSettled(item) {
    if (!item.pending) return true;
    return (this.clock - this.cardsAt) / this.speed >= this.o.assets.card.timeoutMs;
  }

  /** The card square, face up under its back in its colour, the squares yet to go. */
  faceUp(item, i, skipped, quiet = false) {
    const c = this.o.royalSlice;
    const card = item.card;
    card.resetWhirl();
    card.node.position.set(item.slot.left + item.slot.width / 2, card.toY);
    card.setScale(1);
    card.beginMosaic(c.mosaicColumns, c.mosaicRows, item.colors.glow);
    card.mosaic(1, c.mosaicFlash);
    card.endMosaic();
    item.state = 'up';
    card.setAlpha(item.sold ? SOLD_ALPHA : 1);
    if (quiet) return;
    if (!skipped) {
      const {x, y} = card.node;
      this.backdrop.impact(x, y, card.size.height, item.colors.glow, c);
      this.emit(MESSAGES.PHASE, {name: 'land', durationMs: 0});
    }
    this.emit(MESSAGES.CARD_REVEALED, skipped ? {index: i, card: card.bounds(), skipped: true} : {index: i, card: card.bounds()});
  }

  end(skipped = false) {
    if (this.phase === 'done') return;
    this.phase = 'done';
    this.emit(MESSAGES.PHASE, {name: 'done', durationMs: 0});
    const cards = this.items.map(item => item.card.bounds());
    this.emit(MESSAGES.ALL_REVEALED, skipped ? {cards, skipped: true} : {cards});
  }

  update(deltaMS) {
    if (!this.phase || this.phase === 'done') return;
    const c = this.o.royalSlice;
    const dt = deltaMS * this.speed;
    this.clock += dt;
    const dealt = this.dealMs;
    if (this.phase === 'fly' && this.clock >= dealt) {
      this.phase = 'whirl';
      this.emit(MESSAGES.PHASE, {name: 'whirl', durationMs: Math.round(c.turns) * c.turnMs});
    }
    // The cards may stop once they have whirled their turns and are known
    const mayLand = this.entries && this.clock >= dealt + Math.round(c.turns) * c.turnMs * 0.5;
    let up = 0;
    this.items.forEach((item, i) => {
      if (item.state === 'up') {
        up += 1;
        return;
      }
      const card = item.card;
      if (item.state === 'whirl') {
        // Dealt in grid order; the stack's top card is the last one's (drawn over the rest)
        const flown = this.clock - i * DEAL_GAP_MS;
        const fly = clamp(flown / FLY_MS, 0, 1);
        const placed = fly >= 1;
        // Under the top card the stack is not drawn until a back leaves it
        card.node.visible = flown > 0 || i === this.items.length - 1;
        // The whirl begins in its place, from facing
        const yaw = placed ? ((flown - FLY_MS) / c.turnMs) * TURN : 0;
        const half = Math.floor(yaw / Math.PI + 0.5);
        if (placed && half !== item.half) {
          item.half = half;
          item.step += 1;
          item.kick = 1;
          if (card.refitDue) {
            card.refitDue = false;
            card.refit();
          }
          // The half-turn it stops on, facing: one after another, the first soonest
          if (mayLand && item.landHalf === null) item.landHalf = Math.ceil((half + 1 + i * 2) / 2) * 2;
          if (item.landHalf !== null && half >= item.landHalf && !this.artSettled(item)) item.landHalf += 2;
        }
        const landing = item.landHalf !== null && half >= item.landHalf - 1;
        if (item.landHalf !== null && yaw >= item.landHalf * Math.PI) {
          item.state = 'poise';
          item.since = this.clock;
        }
        const e = easeInOut(fly);
        const home = {x: item.slot.left + item.slot.width / 2, y: card.toY};
        card.node.position.set(
          this.origin.x + (home.x - this.origin.x) * e,
          this.origin.y + (home.y - this.origin.y) * e,
        );
        const from = this.origin.width / Math.max(1, card.size.width);
        card.setScale(from + (1 - from) * e);
        const colors = c.colors;
        const turning = landing ? item.colors.glow : toNumber(colors[item.step % colors.length]);
        const tint = placed ? turning : UNTINTED;
        item.kick = Math.max(0, item.kick - dt / c.kickMs);
        card.whirl(item.state === 'poise' ? 0 : yaw, 1 + c.kickSwell * item.kick, tint);
        // The whirl's light is for a card in its place: on backs still on
        // their way, drawn large and over one another, it is a white blaze
        if (card.whirlGlow) card.whirlGlow.visible = placed;
        return;
      }
      const t = this.clock - item.since;
      if (item.state === 'poise') {
        const p = clamp(t / c.poiseMs, 0, 1);
        card.whirl(0, 1 + c.poiseSwell * Math.sin(Math.PI * p), item.colors.glow);
        if (p >= 1) {
          item.state = 'mosaic';
          item.since = this.clock;
          card.beginMosaic(c.mosaicColumns, c.mosaicRows, item.colors.glow);
          this.emit(MESSAGES.PHASE, {name: 'mosaic', durationMs: c.mosaicMs});
        }
        return;
      }
      const m = clamp(t / c.mosaicMs, 0, 1);
      card.mosaic(easeOut(m), c.mosaicFlash);
      if (m >= 1) this.faceUp(item, i, false);
    });
    if (up === this.items.length && this.items.length) this.end();
  }

  reset() {
    this.clear();
    this.root.visible = false;
  }

  destroy() {
    this.clear();
    this.root.destroy({children: true});
  }
}
