/**
 * The cut's ending, for one pack or several, the same for both: the back
 * that rose out of the pack is the top of a stack, a back for every card.
 * They are dealt off it one after another, from under the top one, which
 * goes last — each flat and face down on its way to its place. In its place
 * a card whirls upright, a colour a half-turn, all of them at one pace a
 * deal apart, as the reference's backs do. They come to rest together and
 * are turned over to their faces at once, dust and glints coming off each:
 * the purchase is shown whole, not card by card. The cards are the
 * mechanic's own (`RevealCard`). Under a card that is up stands its price,
 * where the host sent one (the grid's own `PriceLabel`).
 *
 * The purchase's cards come from the host (`setCards`, artwork after it with
 * `giveFace`); until they are here the backs go on whirling.
 */
import {Container} from 'pixi.js';
import {MESSAGES} from '../../config/protocol';
import {toNumber} from '../../runtime/color';
import {PriceLabel} from '../climb/priceLabel';
import {RevealCard} from '../shared/card';
import {drawGlare} from './glare';
import {StatusMark} from './statusMark';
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
/**
 * How long a back takes from the stack to its place, and how long after the one before it leaves: it whirls that much
 * behind it, at the same pace, as the reference's backs do.
 */
const FLY_MS = 520;
const DEAL_GAP_MS = 90;
/** The end of the whirl, in turns at the preset's pace: every back is brought round to face the player over it. */
const LAND_TURNS = 1.5;
/** The share of that a back still covers at its own pace; the rest it is eased round in. */
const LAND_RUN = 0.6;
/** A last turn that begins this much behind its time is late — the cards or their artwork are — not a frame's step. */
const LATE_SLACK_MS = 100;
/** How far a card turned over to its face comes up towards the eye, at the edge. */
const TURN_OVER_LIFT = 0.1;
/**
 * The price under a card, plain, in card widths and css px; started below the card's glow, which would wash it out,
 * in figure heights.
 */
const PRICE_FIGURE = {size: 0.14, minPx: 11, maxPx: 24, weight: '500', below: 0.75};
/** The back's own colours, before the whirl tints it. */
const UNTINTED = 0xffffff;
/** A card decided — sold or vaulted: how much of it stays, and how long it takes to fade to that — eased in and out,
 * so a grid sold at once is seen to go pale rather than drop. Only a card still to decide stands out. */
const DECIDED_ALPHA = 0.32;
const DECIDED_FADE_MS = 650;
/** A press that moves further than this, in css px, is not a tap. */
const TAP_SLOP = 10;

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
      item.mark.destroy();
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
    // What the score has been told of the whirl's end: the turns it was kept waiting, and the backs at rest
    this.waitsSaid = 0;
    this.poiseSaid = false;
    this.revealSaid = false;
    this.rect = {left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0};
  }

  get count() {
    return Math.max(1, Math.round(this.o.royalSlice.count) || 1);
  }

  /** How wide the cards will be on the grid, none of them wider than `widest`: known before the pack is cut. */
  cardWidth(widest) {
    return slotsFor(this.count, this.app.screen, this.o, widest)[0]?.width ?? widest;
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
    return this.items.every(item => item.label.finished && item.dimmed == null) ? 'idle' : 'busy';
  }

  /** Every card is face up. */
  get revealed() {
    return this.phase === 'done';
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
      item.mark.destroy();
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
      const label = new PriceLabel(this.root, this.o.deck?.font, PRICE_FIGURE);
      return {card, label, slot, colors, small, half: -1, step: i * 2, state: 'whirl', since: 0, kick: 0, land: null, sold: false, vaulted: false, dimmed: null, glare: null};
    });
    // Made after every card, so each mark stands over its card and not under the next one
    for (const item of this.items) item.mark = new StatusMark(this.root, this.o.deck?.font);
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
      if (item) this.decide(item, 'sold');
    }
  }

  markVaulted(indices) {
    for (const i of Array.isArray(indices) ? indices : []) {
      const item = this.items[i];
      if (item) this.decide(item, 'vaulted');
    }
  }

  /** Card `item` sold or vaulted: faded down if it was still to decide, its status shown on it. */
  decide(item, how) {
    const decided = this.isDecided(item);
    item[how] = true;
    if (item.state !== 'up') return;
    // Faded down, not dropped: a grid sold at once going pale in a frame reads as a glitch
    if (!decided) item.dimmed = 0;
    this.showMark(item);
  }

  isDecided(item) {
    return item.sold || item.vaulted;
  }

  /** Card `item`'s status written across it, if it has one: coming in, or, `atOnce`, there already. */
  showMark(item, atOnce = false) {
    const kind = item.sold ? 'sold' : item.vaulted ? 'vaulted' : null;
    if (kind) item.mark.show(kind, item.card.bounds(), atOnce);
  }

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
      item.card.node.alpha = this.alphaOf(item);
      // Built again, the card is its meshes once more: back to the flat face it had come to
      item.card.squareUp();
      this.faceUp(item, i, true, true);
      item.mark.place(item.card.bounds());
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
    const card = item.card;
    card.resetWhirl();
    card.node.position.set(item.slot.left + item.slot.width / 2, card.toY);
    card.setScale(1);
    card.showFace();
    item.state = 'up';
    card.setAlpha(this.alphaOf(item));
    if (quiet) return;
    // Its price under it, in the host's format: grown into place, or there at once after a skip
    item.label.place(item.slot);
    item.label.start(item.price, this.o.deck?.price, {color: item.colors.glow});
    if (skipped) item.label.complete();
    else item.label.showPrice();
    // A card already decided when it comes up (a grid built again) shows it at once
    this.showMark(item, true);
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
      const pace = TURN / c.turnMs;
      const from = this.freeYaw(i, c);
      const to = Math.ceil((from + pace * ms * LAND_RUN) / TURN) * TURN;
      // The cubic's slope at its start, in shares of the way to go: the back's own pace, so it does not jump
      item.land = {from, to, slope: (pace * ms) / (to - from)};
    });
  }

  /** How long the backs whirl before they may be brought round: half their turns. */
  freeWhirlMs(c) {
    return Math.round(c.turns) * c.turnMs * 0.5;
  }

  /** From the whirl's start to the backs at rest, when nothing keeps them turning. */
  whirlMs(c) {
    return this.freeWhirlMs(c) + LAND_TURNS * c.turnMs;
  }

  /** How far round card `i` is while it whirls: from facing, once it is in its place. */
  freeYaw(i, c) {
    const placedFor = this.clock - i * DEAL_GAP_MS - FLY_MS;
    return placedFor > 0 ? (placedFor / c.turnMs) * TURN : 0;
  }

  /**
   * The cards that came up this frame — all of them, but for a skip: dust
   * about each one in its colour, and flakes of the colours shared out among
   * them.
   */
  landTogether(indices) {
    const c = this.o.royalSlice;
    const shared = {...c, confetti: Math.ceil(c.confetti / indices.length)};
    for (const i of indices) {
      const item = this.items[i];
      this.backdrop.dust(item.card.bounds(), item.colors.glow);
      this.backdrop.flakesOf(item.colors.glow, shared);
    }
    this.emit(MESSAGES.PHASE, {name: 'land', durationMs: 0});
  }

  end(skipped = false) {
    if (this.phase === 'done') return;
    this.phase = 'done';
    this.emit(MESSAGES.PHASE, {name: 'done', durationMs: 0});
    const cards = this.items.map(item => item.card.bounds());
    this.emit(MESSAGES.ALL_REVEALED, skipped ? {cards, skipped: true} : {cards});
  }

  /** How much of a card shows: all of it, `DECIDED_ALPHA` once decided, or on its way there — a grid built again
   *  mid-fade goes on from where the fade was, instead of dropping to its end. */
  alphaOf(item) {
    if (!this.isDecided(item)) return 1;
    if (item.dimmed == null) return DECIDED_ALPHA;
    return 1 + (DECIDED_ALPHA - 1) * easeInOut(clamp(item.dimmed / DECIDED_FADE_MS, 0, 1));
  }

  /** A card decided since it came up: on its way down to `DECIDED_ALPHA`. */
  dim(item, deltaMS) {
    if (item.dimmed == null) return;
    item.dimmed = Math.min(DECIDED_FADE_MS, item.dimmed + deltaMS);
    item.card.setAlpha(this.alphaOf(item));
    if (item.dimmed >= DECIDED_FADE_MS) item.dimmed = null;
  }

  /** The colour a back comes to rest in, for a card: `restColor`, or the pull's own (`restInPull`, `restColor: 'pull'`). */
  restTint(c) {
    const fixed = c.restInPull || c.restColor === 'pull' ? null : toNumber(c.restColor);
    return item => fixed ?? item.colors.glow;
  }

  update(deltaMS) {
    for (const item of this.items) {
      item.label.update(deltaMS * this.speed);
      item.mark.update(deltaMS);
      this.dim(item, deltaMS);
    }
    if (!this.phase || this.phase === 'done') return;
    const c = this.o.royalSlice;
    const dt = deltaMS * this.speed;
    this.clock += dt;
    const dealt = this.dealMs;
    if (this.phase === 'fly' && this.clock >= dealt) {
      this.phase = 'whirl';
      // The score sounds the whirl to the backs at rest and lands the card on the face's time after it
      this.emit(MESSAGES.PHASE, {name: 'whirl', durationMs: this.whirlMs(c)});
    }
    // The backs stop once they have whirled their turns, the cards are known and their artwork is here
    const mayLand =
      !this.landing &&
      this.entries &&
      this.clock >= dealt + this.freeWhirlMs(c) &&
      this.items.every(item => this.artSettled(item));
    if (mayLand) this.beginLanding(c);
    // The last turn not begun on time — the cards or their artwork are late: the score is given a turn more at a time
    if (this.phase === 'whirl' && !this.landing && this.clock >= dealt + this.freeWhirlMs(c) + LATE_SLACK_MS + this.waitsSaid * c.turnMs) {
      this.waitsSaid += 1;
      this.emit(MESSAGES.PHASE, {name: 'whirlWait', durationMs: c.turnMs});
    }
    const rest = this.restTint(c);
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
        if (land) {
          const u = clamp((this.clock - this.landing.at) / this.landing.ms, 0, 1);
          const k = land.slope;
          yaw = land.from + (land.to - land.from) * (k * u + (3 - 2 * k) * u * u + (k - 2) * u * u * u);
          if (u >= 1) {
            item.state = 'poise';
            item.since = this.clock;
            // Said once: the backs come to rest together, and their whirl's sound stops with them
            if (!this.poiseSaid) {
              this.poiseSaid = true;
              this.emit(MESSAGES.PHASE, {name: 'poise', durationMs: c.poiseMs});
            }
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
        // The rest colour from the last time it is edge-on but one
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
        const turning = landing ? rest(item) : toNumber(colors[item.step % colors.length]);
        const tint = placed ? turning : UNTINTED;
        item.kick = Math.max(0, item.kick - dt / c.kickMs);
        card.whirl(item.state === 'poise' ? 0 : yaw, 1 + c.kickSwell * item.kick, tint);
        item.glare = drawGlare(card, item.glare, item.state === 'poise' ? 0 : yaw, c.glare);
        // The whirl's light is for a card in its place: on backs still on
        // their way, drawn large and over one another, it is a white blaze
        if (card.whirlGlow) card.whirlGlow.visible = placed;
        return;
      }
      const t = this.clock - item.since;
      if (item.state === 'poise') {
        const p = clamp(t / c.poiseMs, 0, 1);
        card.whirl(0, 1 + c.poiseSwell * Math.sin(Math.PI * p), rest(item));
        item.glare = drawGlare(card, item.glare, 0, c.glare);
        if (p >= 1) {
          // Turned over to its face, as the reference shows them
          item.state = 'turnOver';
          item.since = this.clock;
          // Said once: the backs show their faces together
          if (!this.revealSaid) {
            this.revealSaid = true;
            this.emit(MESSAGES.PHASE, {name: item.state, durationMs: c.mosaicMs});
          }
        }
        return;
      }
      if (item.state === 'turnOver') {
        const f = clamp(t / c.mosaicMs, 0, 1);
        const yaw = Math.PI * easeInOut(f);
        // Built to its artwork's shape edge-on, where the change does not show
        if (Math.cos(yaw) <= 0 && card.refitDue) {
          card.refitDue = false;
          card.refit();
        }
        card.turnOver(yaw, 1 + TURN_OVER_LIFT * Math.sin(Math.PI * f), rest(item));
        // The metal's light, not the face's: out as the face comes round
        item.glare = drawGlare(card, item.glare, yaw, Math.cos(yaw) > 0 ? c.glare : 0);
        // Into its resting size as it turns
        card.setScale(item.small + (1 - item.small) * easeOut(f));
        if (f >= 1) {
          this.faceUp(item, i, false);
          landed.push(i);
          up += 1;
        }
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
