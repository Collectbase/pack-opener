/**
 * The cut's ending, for one pack or several: the back that rose out of
 * the pack is the top of a stack, a back for every card. They are dealt off
 * it one after another, from under the top one, which goes last — each flat
 * and face down on its way to its place, shrinking to it. In its place a
 * card whirls as the one card does — a colour a half-turn, but upright: a
 * row of small cards tipped back reads as leaning — each at a pace a little
 * its own, so side by side they drift out of step. They are brought round to
 * face the player together, each on its own pull's colour, and their backs
 * come apart in squares over the artwork at once: the purchase is shown
 * whole, not card by card. The cards are the mechanic's own (`RevealCard`),
 * so several look as one does. One card alone has the stage to itself: it
 * whirls tipped back, sparks going round it, near the size of its pack, and
 * grows into its place as its back comes apart. Under a card that is up
 * stands its price, where the host sent one (the grid's own `PriceLabel`).
 *
 * The purchase's cards come from the host (`setCards`, artwork after it with
 * `giveFace`); until they are here the backs go on whirling.
 */
import {Container} from 'pixi.js';
import {MESSAGES} from '../../config/protocol';
import {toNumber} from '../../runtime/color';
import {PriceLabel} from '../climb/priceLabel';
import {RevealCard} from '../shared/card';
import {clamp, easeInOut, easeOut} from '../shared/geometry';

const TURN = Math.PI * 2;
/** The most cards in a row; more go on a second row. */
const ROW_MAX = 5;
/** Up to this many stand in one row. */
const ONE_ROW = 3;
/** Between cards, as a share of a card's width; the block's share of the stage's width and of the free band's height. */
const GAP = 0.08;
const BLOCK_WIDTH = 0.92;
const BLOCK_HEIGHT = 0.9;
/** The room kept under every card for its price, in card widths, and the least of it in css px. */
const PRICE_ROOM = 0.3;
const PRICE_ROOM_MIN = 22;
/** How long a back takes from the stack to its place, and how long after the one before it leaves. */
const FLY_MS = 520;
const DEAL_GAP_MS = 90;
/** How much faster or slower than its neighbour a back whirls: what puts them out of step. */
const RATE_SPREAD = 0.16;
/** The end of the whirl, in turns at the preset's pace: every back is brought round to face the player over it. */
const LAND_TURNS = 1.5;
/** The share of that a back still covers at its own pace; the rest it is eased round in. */
const LAND_RUN = 0.6;
/** The wave that goes out from the middle of the cards as they come up, in the block's larger side. */
const WAVE_SIZE = 0.8;
/** The back's own colours, before the whirl tints it. */
const UNTINTED = 0xffffff;
/** A card sold: how much of it stays. */
const SOLD_ALPHA = 0.32;
/** A press that moves further than this, in css px, is not a tap. */
const TAP_SLOP = 10;

/** Card `i`'s pace, as a share of the preset's. */
const rateOf = i => 1 + RATE_SPREAD * ((i % 3) - 1);

/** `count` boxes in the band the host left free, the block centred in it. */
function slotsFor(count, screen, o, widest) {
  // One card whose resting place the host names lands there
  const rest = count === 1 ? o.rest?.card : null;
  if (rest) return [{...rest, right: rest.left + rest.width, bottom: rest.top + rest.height}];
  const stage = o.layout.stage;
  const top = stage?.reserveTop ?? 0;
  const bandHeight = Math.max(1, screen.height - top - (stage?.reserveBottom ?? 0));
  const columns = count <= ONE_ROW ? count : Math.min(ROW_MAX, Math.ceil(count / 2));
  const rows = Math.ceil(count / columns);
  const aspect = o.layout.card.aspect;
  const across = (screen.width * BLOCK_WIDTH) / (columns + GAP * (columns - 1));
  const down = (bandHeight * BLOCK_HEIGHT - rows * PRICE_ROOM_MIN) / ((rows + GAP * (rows - 1)) / aspect + rows * PRICE_ROOM);
  // Several stay the size they whirl at; one alone grows into the band as it lands
  const width = count > 1 ? Math.min(widest, across, down) : Math.min(across, down);
  const height = width / aspect;
  const gap = width * GAP;
  const room = Math.max(PRICE_ROOM_MIN, width * PRICE_ROOM);
  const blockHeight = rows * (height + room) + (rows - 1) * gap;
  const y0 = top + (bandHeight - blockHeight) / 2;
  return Array.from({length: count}, (_, i) => {
    const row = Math.floor(i / columns);
    // The last row may be short: centred like the rest
    const inRow = row === rows - 1 ? count - row * columns : columns;
    const rowWidth = inRow * width + (inRow - 1) * gap;
    const left = (screen.width - rowWidth) / 2 + (i - row * columns) * (width + gap);
    const boxTop = y0 + row * (height + room + gap);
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
    for (const item of this.items) {
      item.card.destroy();
      item.label.destroy();
    }
    this.items = [];
    this.phase = null;
    this.clock = 0;
    this.speed = 1;
    this.entries = null;
    this.cardsToken = null;
    this.skipWanted = false;
    this.press = null;
    this.origin = null;
    // The backs' last turn: `{at, ms}` once it has begun
    this.landing = null;
    this.mosaicSaid = false;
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
    if (this.phase && this.phase !== 'done') return 'busy';
    return this.items.every(item => item.label.finished) ? 'idle' : 'busy';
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
    // Built in their boxes, the cards would be drawn there whole in a frame drawn before the next update: posed now
    this.update(0);
  }

  /** `count` cards built in their boxes, standing at the origin. */
  lay(count) {
    for (const item of this.items) {
      item.card.destroy();
      item.label.destroy();
    }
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
      // The share of its resting size it whirls at
      const small = Math.min(1, this.widest / Math.max(1, slot.width));
      const label = new PriceLabel(this.root, this.o.deck?.font);
      return {card, label, slot, colors, small, half: -1, step: i * 2, state: 'whirl', since: 0, kick: 0, land: null, sold: false};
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
    if (list.length !== this.items.length) {
      this.lay(list.length);
      // Built again mid-deal: back where the deal has them before any frame is drawn
      this.update(0);
    }
    this.entries = list;
    this.cardsToken = {};
    list.forEach((entry, i) => {
      const item = this.items[i];
      item.colors.glow = toNumber(entry?.color ?? this.o.theme.glow);
      item.pending = !!entry?.pending;
      item.price = entry?.price;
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

  /** Card `i`'s colour, for a host that learns it after the cards are sent. */
  setGlow(i, color) {
    const item = this.items[i];
    if (item) item.colors.glow = toNumber(color);
  }

  markSold(indices) {
    for (const i of Array.isArray(indices) ? indices : []) {
      const item = this.items[i];
      if (!item) continue;
      item.sold = true;
      if (item.state === 'up') {
        item.card.setAlpha(SOLD_ALPHA);
        item.label.markSold();
      }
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
      const slot = slots[i];
      item.slot = slot;
      item.small = Math.min(1, this.widest / Math.max(1, slot.width));
      item.card.o = {...this.o, rest: {card: slot}};
      item.card.rect = slot;
      item.card.refit();
      item.label.place(slot);
      if (item.state !== 'up') {
        // Still on its way, only where it is headed moves. Placed, it would stand full size in its box for the frame
        // Pixi draws on a resize, before the flight took it back: the whole grid flashing up mid-deal
        item.card.fromY = slot.top + slot.height / 2;
        item.card.toY = item.card.restingY();
        return;
      }
      item.card.place(slot);
      item.card.node.alpha = item.sold ? SOLD_ALPHA : 1;
      // Built again, the card is its meshes once more: back to the flat face it had come to
      item.card.squareUp();
      this.faceUp(item, i, true, true);
    });
    // The cards under way drawn where the flight has them, in the very frame the resize is drawn in
    this.update(0);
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
    // Its price under it, in the host's format: grown into place, or there at once after a skip
    item.label.place(item.slot);
    item.label.start(item.price, this.o.deck?.price, {color: item.colors.glow});
    if (skipped) item.label.complete();
    else item.label.showPrice();
    if (item.sold) item.label.markSold();
    this.emit(MESSAGES.CARD_REVEALED, skipped ? {index: i, card: card.bounds(), skipped: true} : {index: i, card: card.bounds()});
  }

  /**
   * The backs' last turn begins: each is taken from where it is to facing the
   * player, over the same time — at its own pace at first, eased to a stop.
   */
  beginLanding(c) {
    const ms = LAND_TURNS * c.turnMs;
    this.landing = {at: this.clock, ms};
    this.items.forEach((item, i) => {
      const pace = (TURN / c.turnMs) * rateOf(i);
      const from = this.freeYaw(i, c);
      const to = Math.ceil((from + pace * ms * LAND_RUN) / TURN) * TURN;
      // The cubic's slope at its start, in shares of the way to go: the back's own pace, so it does not jump
      item.land = {from, to, slope: (pace * ms) / (to - from)};
    });
  }

  /** How far round card `i` is while it whirls at its own pace: from facing, once it is in its place. */
  freeYaw(i, c) {
    const placedFor = this.clock - i * DEAL_GAP_MS - FLY_MS;
    return placedFor > 0 ? (placedFor / c.turnMs) * TURN * rateOf(i) : 0;
  }

  /**
   * The cards that came up this frame — all of them, but for a skip: flakes
   * of each one's colour, and one wave out from the middle of the block
   * instead of a wave a card.
   */
  landTogether(indices) {
    const c = this.o.royalSlice;
    const shared = {...c, confetti: Math.ceil(c.confetti / indices.length)};
    for (const i of indices) {
      const item = this.items[i];
      const {x, y} = item.card.node;
      this.backdrop.impact(x, y, item.card.size.height, item.colors.glow, shared);
    }
    if (indices.length > 1) {
      const {left, top, width, height} = this.rect;
      this.backdrop.wave(left + width / 2, top + height / 2, Math.max(width, height) * WAVE_SIZE, UNTINTED);
    }
    if (this.items.length === 1) this.burstRound(this.items[0], c);
    this.emit(MESSAGES.PHASE, {name: 'land', durationMs: 0});
  }

  /** The pull's colour goes off round a card that landed alone. */
  burstRound(item, c) {
    const {x, y} = item.card.node;
    const {width, height} = item.card.size;
    for (let i = 0; i < c.landBursts; i++) {
      const angle = (i / c.landBursts) * TURN + 0.5;
      this.backdrop.burst(
        x + Math.cos(angle) * width * 0.75,
        y + Math.sin(angle) * height * 0.5,
        i % 2 ? UNTINTED : item.colors.glow,
        c,
        i * 70,
      );
    }
  }

  /** The sparks about a card that whirls alone, where it is now. */
  circleCard(item, color, level) {
    const node = item.card.node;
    this.backdrop.circle({
      x: node.x,
      y: node.y,
      radius: item.card.size.width * item.small * this.o.royalSlice.orbitRadius,
      color,
      level,
      pulse: item.kick,
    });
  }

  end(skipped = false) {
    if (this.phase === 'done') return;
    this.phase = 'done';
    this.backdrop.circle(null);
    this.emit(MESSAGES.PHASE, {name: 'done', durationMs: 0});
    const cards = this.items.map(item => item.card.bounds());
    this.emit(MESSAGES.ALL_REVEALED, skipped ? {cards, skipped: true} : {cards});
  }

  update(deltaMS) {
    for (const item of this.items) item.label.update(deltaMS * this.speed);
    if (!this.phase || this.phase === 'done') return;
    const c = this.o.royalSlice;
    const dt = deltaMS * this.speed;
    this.clock += dt;
    const dealt = this.dealMs;
    if (this.phase === 'fly' && this.clock >= dealt) {
      this.phase = 'whirl';
      this.emit(MESSAGES.PHASE, {name: 'whirl', durationMs: Math.round(c.turns) * c.turnMs});
    }
    // The backs stop once they have whirled their turns, the cards are known and their artwork is here
    const mayLand =
      !this.landing &&
      this.entries &&
      this.clock >= dealt + Math.round(c.turns) * c.turnMs * 0.5 &&
      this.items.every(item => this.artSettled(item));
    if (mayLand) this.beginLanding(c);
    const solo = this.items.length === 1;
    this.backdrop.circle(null);
    let up = 0;
    const landed = [];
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
        let yaw = this.freeYaw(i, c);
        const land = item.land;
        // How much of the last turn is still to go
        let left = 1;
        if (land) {
          const u = clamp((this.clock - this.landing.at) / this.landing.ms, 0, 1);
          left = 1 - u;
          const k = land.slope;
          yaw = land.from + (land.to - land.from) * (k * u + (3 - 2 * k) * u * u + (k - 2) * u * u * u);
          if (u >= 1) {
            item.state = 'poise';
            item.since = this.clock;
          }
        }
        const half = Math.floor(yaw / Math.PI + 0.5);
        if (placed && half !== item.half) {
          item.half = half;
          item.step += 1;
          item.kick = 1;
          if (card.refitDue) {
            card.refitDue = false;
            card.refit();
          }
        }
        // Its own colour from the last time it is edge-on but one
        const landing = !!land && half >= Math.round(land.to / Math.PI) - 1;
        const e = easeInOut(fly);
        const home = {x: item.slot.left + item.slot.width / 2, y: card.toY};
        card.node.position.set(
          this.origin.x + (home.x - this.origin.x) * e,
          this.origin.y + (home.y - this.origin.y) * e,
        );
        const from = this.origin.width / Math.max(1, card.size.width);
        card.setScale(from + (item.small - from) * e);
        const colors = c.colors;
        const turning = landing ? item.colors.glow : toNumber(colors[item.step % colors.length]);
        const tint = placed ? turning : UNTINTED;
        item.kick = Math.max(0, item.kick - dt / c.kickMs);
        // One alone is tipped back while it turns, upright again as it comes round the last time
        const tilt = solo && placed ? c.tilt * clamp((flown - FLY_MS) / c.turnMs, 0, 1) * left : 0;
        card.whirl(item.state === 'poise' ? 0 : yaw, 1 + c.kickSwell * item.kick, tint, tilt);
        if (solo && placed) this.circleCard(item, tint, 1);
        // The whirl's light is for a card in its place: on backs still on
        // their way, drawn large and over one another, it is a white blaze
        if (card.whirlGlow) card.whirlGlow.visible = placed;
        return;
      }
      const t = this.clock - item.since;
      if (item.state === 'poise') {
        const p = clamp(t / c.poiseMs, 0, 1);
        card.whirl(0, 1 + c.poiseSwell * Math.sin(Math.PI * p), item.colors.glow);
        if (solo) this.circleCard(item, item.colors.glow, 1 - p);
        if (p >= 1) {
          item.state = 'mosaic';
          item.since = this.clock;
          card.beginMosaic(c.mosaicColumns, c.mosaicRows, item.colors.glow);
          // Said once: the backs come apart together
          if (!this.mosaicSaid) {
            this.mosaicSaid = true;
            this.emit(MESSAGES.PHASE, {name: 'mosaic', durationMs: c.mosaicMs});
          }
        }
        return;
      }
      const m = clamp(t / c.mosaicMs, 0, 1);
      card.mosaic(easeOut(m), c.mosaicFlash);
      // Into its resting size as the back comes apart
      card.setScale(item.small + (1 - item.small) * easeOut(m));
      if (m >= 1) {
        this.faceUp(item, i, false);
        landed.push(i);
        up += 1;
      }
    });
    if (landed.length) this.landTogether(landed);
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
