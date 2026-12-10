/**
 * Pixi scene for the `deck` mechanic: the whole purchase on one stage as a
 * grid of card backs, one for every pack bought. It is the climb's ceremony
 * (`ClimbScene`, which it is built on) — one back flies in and splits into
 * the grid, the backs spin and change colour edge-on, stop one by one on
 * their tier's colour and turn into their cards — played as cards rather
 * than packs: a flat back the tier's colour is multiplied into, a neon frame
 * and a hold before each turn, rings as the face comes up, and nothing
 * bursting, flashing or shaking. Under each card its tier stands on a chip
 * with its price; a sold card shows what it brought, a kept one that it was
 * kept (`markSold`, `markVaulted`).
 *
 * The climb reads its numbers from `options.climb`; the deck's own group
 * carries the same names, so the scene is handed its options with `deck`
 * standing in for `climb` (`asClimb`) and the climb's own effects switched
 * off.
 */
import {MESSAGES} from '../../config/protocol';
import {easeInOut} from '../shared/geometry';
import {ClimbScene} from '../climb/scene';
import {DeckItem} from './item';
import {DeckLabel, LABEL_MIN_PX, LABEL_ROOM} from './label';
import {FAN, fanMs, fanPose} from './motion';
import {DeckSequence} from './sequence';

/** The climb's effects the deck never plays, whatever a host sends. */
const NO_CLIMB_EFFECTS = {tint: 1, flood: 0, flash: false, shake: 0, sparkle: false, reveal: 'flare', dust: false, gatherY: -1};

/** The deck's options as the climb's scene reads them. */
export const asClimb = options => ({...options, climb: {...options.deck, ...NO_CLIMB_EFFECTS}});

export class DeckScene extends ClimbScene {
  constructor(app, texture, options, emit) {
    super(app, texture, asClimb(options), emit);
    this.itemLayer.sortableChildren = true;
    // The cards gathered into a fan (`stack`): the order they lie in, bottom first, and how long it has been gathering
    this.fan = null;
  }

  makeItem() {
    return new DeckItem(this.itemLayer, this.texture, this.glow, this.o);
  }

  makeLabel() {
    return new DeckLabel(this.labelLayer, this.o.climb.font, this.words());
  }

  makeSequence() {
    return new DeckSequence(this);
  }

  labelRoom() {
    return {label: LABEL_ROOM, labelMin: LABEL_MIN_PX};
  }

  /** No combo is written under a deck: the grid has the room. */
  comboRoom() {
    return 0;
  }

  /** The longest tier word of the batch on show: every chip is sized as that one is. */
  widestTier() {
    return this.cards.reduce((widest, {tier}) => (tier && tier.length > widest.length ? tier : widest), '');
  }

  /** What the labels say in the host's words. */
  words() {
    return {soldColor: this.o.climb.soldColor, priceColor: this.o.climb.priceColor, vaultedLabel: this.o.climb.vaultedLabel};
  }

  setOptions(next) {
    const live = super.setOptions(asClimb(next));
    for (const label of this.labels) label.setWords(this.words());
    return live;
  }

  /** A card of the deck stands in its own light alone: no rays, no haze over the stage. */
  glowFor() {}

  /**
   * Card `i` is face up: its tier and its price are written under it, the
   * frame leaves as rings while a band of light crosses its face, and the
   * host is told where it is. One sold or kept already says so at once.
   */
  announceRevealed(i, skipped) {
    const item = this.items[i];
    const card = item.bounds();
    const label = this.labels[i];
    const {price, tier, color, sold, vaulted, hit} = this.cards[i];
    label.place(card);
    label.start(price, this.o.climb.price, {tier, color, widest: this.widestTier()});
    if (skipped) label.complete();
    if (sold) label.markSold();
    else if (vaulted) label.markVaulted();
    if (hit) item.setHit(!!skipped);
    if (!skipped) {
      item.strike(hit);
      this.fx.sheen(card, 0);
      // Its face landing, told for sound with where its colour stands in the palette: a hit's is a blow of its own
      this.emit(MESSAGES.CUE, {name: hit ? 'hit' : 'land', index: i, value: this.colorIndexOf(color)});
    }
    this.emit(MESSAGES.CARD_REVEALED, skipped ? {index: i, card, skipped: true} : {index: i, card});
  }

  /**
   * Cards `indices` of the ceremony on show kept since they came: each says
   * so under it — at once when it is up, as it comes up otherwise. Indices
   * outside the grid, and cards sold or kept already, are passed over.
   */
  markVaulted(indices) {
    if (!this.cards) return;
    let set = false;
    for (const raw of Array.isArray(indices) ? indices : []) {
      const i = Math.floor(Number(raw));
      const card = this.cards[i];
      if (!card || card.sold || card.vaulted) continue;
      card.vaulted = true;
      if (!this.items[i]?.revealed) continue;
      this.labels[i].markVaulted();
      set = true;
    }
    // One card set down for all of them, as a sale's stamp is
    if (set) this.emit(MESSAGES.CUE, {name: 'stamp', index: -1});
  }

  /**
   * Every card decided: the cards leave the grid one after another and
   * gather into a fan in the middle of the stage, the dearest on top — or in
   * the grid's order, the last on top, with `deck.fanByPrice` off —
   * what was written under them gone — the host's summary stands under it.
   * `stacked` tells where the fan lies. Only once every card is up; a second
   * call, and one before that, do nothing. `reset()` and `start()` undo it.
   */
  stack() {
    if (this.phase !== 'done' || this.fan || !this.cards || !this.items.length) return;
    const grid = this.items.map((_, i) => i);
    // By price, the dearest on top — or as they stand on the grid, the last on top (`deck.fanByPrice`)
    const order =
      this.o.climb.fanByPrice === false
        ? grid
        : grid.sort((a, b) => (this.cards[a]?.price ?? 0) - (this.cards[b]?.price ?? 0) || a - b);
    this.fan = {order, clock: 0, told: false};
    // Woken from its sleep, the first frame's whole nap would lay the fan in one step
    this.fresh = true;
    this.press = null;
    for (const label of this.labels) label.hide();
    this.announce('stack', 0, fanMs(order.length));
    this.emit(MESSAGES.CUE, {name: 'fan', index: -1, value: fanMs(order.length)});
    if (this.fan) this.layFan();
  }

  /** Where the fan lies on the stage as it is now: its centre, a card's scale in it, and the box round all of it. */
  fanBox() {
    const {width, height} = this.app.screen;
    const card = this.items[this.fan.order[0]].bounds();
    const scale = Math.min((width * FAN.width) / card.width, (height * FAN.height) / card.height);
    const w = card.width * scale;
    const h = card.height * scale;
    const n = this.fan.order.length;
    const first = fanPose(0, n);
    const last = fanPose(n - 1, n);
    const x = width / 2;
    // The fan and what the host writes under it stand together in the middle of the band the host left free
    const stage = this.o.layout.stage;
    const y = (stage.reserveTop + height - stage.reserveBottom - FAN.under) / 2;
    const left = x + Math.min(first.x, last.x) * w - w / 2;
    const right = x + Math.max(first.x, last.x) * w + w / 2;
    const top = y + Math.min(first.y, last.y) * w - h / 2;
    const bottom = y + Math.max(first.y, last.y) * w + h / 2;
    return {x, y, scale, w, rect: {left, top, right, bottom, width: right - left, height: bottom - top}};
  }

  /** Every card where the fan has it by now: on its way from its box, or lying in its place. */
  layFan() {
    const fan = this.fan;
    const {x, y, scale, w} = this.fanBox();
    const n = fan.order.length;
    fan.order.forEach((i, k) => {
      const item = this.items[i];
      const t = easeInOut(Math.min(1, Math.max(0, (fan.clock - k * FAN.gapMs) / FAN.flyMs)));
      const to = fanPose(k, n);
      const from = item.home;
      item.lay(from.x + (x + to.x * w - from.x) * t, from.y + (y + to.y * w - from.y) * t, 1 + (scale - 1) * t, to.tilt * t, t > 0 ? k + 1 : 0, t);
    });
  }

  updateFan(wallMS) {
    const fan = this.fan;
    if (!fan || fan.told) return;
    fan.clock += wallMS;
    this.layFan();
    if (fan.clock < fanMs(fan.order.length)) return;
    fan.told = true;
    this.emit(MESSAGES.STACKED, {rect: this.fanBox().rect});
  }

  get activity() {
    return this.fan && !this.fan.told ? 'busy' : super.activity;
  }

  /** A fan is looked at, not tapped. */
  get tappable() {
    return !this.fan && super.tappable;
  }

  layout() {
    super.layout();
    if (this.fan) this.layFan();
  }

  clear(count) {
    if (this.fan) for (const item of this.items) item.unlay();
    this.fan = null;
    super.clear(count);
  }

  update(deltaMS) {
    super.update(deltaMS);
    if (this.phase) this.updateFan(this.wall);
  }
}
