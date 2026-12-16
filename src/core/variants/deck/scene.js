/**
 * Pixi scene for the `deck` mechanic: the whole purchase on one stage as a
 * grid of card backs, one for every pack bought. It is the climb's ceremony
 * (`ClimbScene`, which it is built on) — one back flies in and splits into
 * the grid, the backs spin and change colour edge-on, stop one by one on
 * their tier's colour and turn into their cards — played as cards rather
 * than packs: a flat back the tier's colour is multiplied into, a neon frame
 * and a hold before each turn, rings as the face comes up, and nothing
 * bursting. A hit charges in its frame, and the stage flashes and is struck
 * as it comes up (`blow`) — the one moment it does. Under each card its tier stands on a chip
 * with its price; a sold card shows what it brought, a kept one that it was
 * kept (`markSold`, `markVaulted`).
 *
 * The climb reads its numbers from `options.climb`; the deck's own group
 * carries the same names, so the scene is handed its options with `deck`
 * standing in for `climb` (`asClimb`) and the climb's own effects switched
 * off.
 */
import {MESSAGES} from '../../config/protocol';
import {mixNumbers, toNumber} from '../../runtime/color';
import {easeInOut} from '../shared/geometry';
import {labelRoomOf} from '../climb/grid';
import {ClimbScene} from '../climb/scene';
import {DeckItem} from './item';
import {DeckLabel, LABEL_MIN_PX, LABEL_ROOM} from './label';
import {FAN, HIT_FLASH, fanMs, fanPose} from './motion';
import {DeckSequence} from './sequence';

/** The climb's effects the deck never plays, whatever a host sends. */
const NO_CLIMB_EFFECTS = {tint: 1, flood: 0, flash: false, shake: 0, sparkle: false, reveal: 'flare', dust: false, gatherY: -1};

/**
 * The deck's grid as it was designed on a 402 x 874 phone, by how many cards
 * there are: how many columns, a card's width, the step from one column to
 * the next and the gap between rows — each of the last three a share of that
 * phone's width. A card is half-way between the mock-up's face and its back
 * (its face takes the same box) and steps as far from the next column as
 * the mock-up's. Laid out at the faces' size, the grid read smaller and
 * sparser than drawn (Betr, 2026-12-15); at the backs', too large once open.
 * Rows stand the room of a price apart, then a row gap. The columns are the
 * design's whatever the band's shape: the climb would lay seven or eight out
 * four across in a band cut short by a phone's safe areas. More than nine
 * keep the climb's own grid, as large as the stage lets it be.
 */
const DESIGN = [
  // A card alone has no mock-up of Betr's: as wide as reads well on a phone, and no larger than its band
  {upTo: 1, cols: 1, width: 0.56, pitch: 0.56, rowGap: 0},
  {upTo: 2, cols: 2, width: 0.3789, pitch: 0.483, rowGap: 0.04},
  {upTo: 4, cols: 2, width: 0.2766, pitch: 0.413, rowGap: 0.04},
  {upTo: 6, cols: 3, width: 0.2402, pitch: 0.313, rowGap: 0.04},
  {upTo: 9, cols: 3, width: 0.1828, pitch: 0.2985, rowGap: 0.04},
];
/** The gap kept between two cards' prices, in card widths, and the room a price has where no card stands beside its own. */
const PRICE_GAP = 0.12;
const LONE_PRICE_ROOM = 1.4;
/** The finest a face is baked for the fan, in times its size in the grid. */
const FACE_DENSITY_MAX = 4;
/** Halvings in the search for a grid that fits: a thousandth of the designed size. */
const FIT_STEPS = 10;
/**
 * The widest a stage may be for its height and still be laid out as that phone: past it — a tablet, a desktop, a
 * phone's stage cut very short — the climb's grid fills the room, more cards to a row and each larger than the
 * design's columns would leave them.
 */
const PHONE_ASPECT = 0.62;

/** The deck's options as the climb's scene reads them. */
/**
 * The largest scale up to `most` the block fits at. Row gaps and the labels' least height do not shrink with the cards,
 * so the fit is searched for, not divided out.
 */
function fitScale(most, fits) {
  if (fits(most)) return most;
  let low = 0;
  let high = most;
  for (let step = 0; step < FIT_STEPS; step++) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  return low;
}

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

  /**
   * The climb's grid, drawn in to the design (`DESIGN`): cards the share of
   * the stage's width they were drawn at, their columns stepped apart and
   * their rows a designed gap from each other, the whole block centred where
   * the climb's stood. A stage too short for that has its cards and row gaps
   * as much smaller as fits, its columns still the design's step apart, and
   * one wider than a phone (`PHONE_ASPECT`) the climb's whole grid: the
   * design is a phone's.
   */
  gridFor(count) {
    const rects = super.gridFor(count);
    const design = count > 0 ? DESIGN.find(d => count <= d.upTo) : null;
    const {width, height} = this.app.screen;
    if (!design || !rects.length || width > height * PHONE_ASPECT) return rects;
    const first = rects[0];
    const {label, labelMin} = this.labelRoom();
    const cols = design.cols;
    const rows = Math.ceil(count / cols);
    const placeOf = i => ({row: Math.floor(i / cols), col: i % cols});
    // The design's shares of the stage's width, whatever the climb made of the band — its gaps are wider than the
    // design's — and however short a host's bars leave the stage: a phone in an app is as wide as the one drawn.
    // A block taller than the band has smaller cards and row gaps, but its columns keep the design's step: a price
    // has the way to the next card as its room, and columns drawn in with the cards shrank the prices past reading
    // on a short phone (360 x 640, seven cards and more)
    const designed = (width * design.width) / first.width;
    const rowGapAt = k => (width * design.rowGap * k) / designed;
    const blockAt = k => rows * (first.height * k + labelRoomOf(first.width * k, label, labelMin)) + (rows - 1) * rowGapAt(k);
    // Inside the band's margin: a block that filled the band stood against the host's total and its hint
    const {band} = this.bandOf();
    const scale = fitScale(designed, k => blockAt(k) <= band.height);
    const w = first.width * scale;
    const h = first.height * scale;
    const room = labelRoomOf(w, label, labelMin);
    const rowGap = rowGapAt(scale);
    const stepX = Math.max(w, Math.min(width * design.pitch, width / cols));
    const stepY = h + room + rowGap;
    // Centred on the block the climb laid out: its cards and the labels under them
    const was = labelRoomOf(first.width, label, labelMin);
    const middle = (first.top + rects[rects.length - 1].bottom + was) / 2;
    const top = middle - (rows * stepY - rowGap) / 2;
    const inRow = row => Math.min(cols, count - row * cols);
    return rects.map((r, i) => {
      const {row, col} = placeOf(i);
      const left = width / 2 + (col - (inRow(row) - 1) / 2) * stepX - w / 2;
      const y = top + row * stepY;
      const image = {
        left: left - (r.left - r.image.left) * scale,
        top: y - (r.top - r.image.top) * scale,
        width: r.image.width * scale,
        height: r.image.height * scale,
      };
      return {...r, row, col, left, top: y, right: left + w, bottom: y + h, width: w, height: h, image};
    });
  }

  /**
   * Under the card's place in the grid, not under its artwork: faces of
   * other proportions fit inside that place, and a chip that followed each
   * face would stand at a height of its own in one row.
   */
  labelBox(i) {
    const rect = this.rects[i];
    if (!rect) return this.items[i].bounds();
    // A price may be wider than its card: it has the way to the next card, less a gap, as its room
    const beside = this.rects.find(r => r.row === rect.row && r.col === rect.col + 1) ?? this.rects.find(r => r.row === rect.row && r.col === rect.col - 1);
    const step = beside ? Math.abs(beside.left - rect.left) : rect.width * LONE_PRICE_ROOM;
    return {...rect, room: Math.max(rect.width, step - rect.width * PRICE_GAP)};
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
    const {soldColor, priceColor, vaultedColor, vaultedLabel} = this.o.climb;
    return {soldColor, priceColor, vaultedColor, vaultedLabel};
  }

  setOptions(next) {
    const live = super.setOptions(asClimb(next));
    for (const label of this.labels) label.setWords(this.words());
    return live;
  }

  /**
   * A hit is face up: the stage flashes in its colour (`deck.hitFlash`) and
   * is struck (`deck.hitShake`, 0..1 as hard) — the two of the climb's
   * effects the deck plays, and at this moment alone.
   */
  blow(color) {
    const {hitFlash, hitShake} = this.o.climb;
    if (hitFlash !== false) {
      this.flashColor = mixNumbers(toNumber(color, 0xffffff), 0xffffff, HIT_FLASH.lift);
      this.flashClock = 0;
    }
    this.strikeHit(hitShake ?? 1);
  }

  updateFlash(deltaMS) {
    if (this.flashClock === Infinity) return;
    this.flashClock += deltaMS;
    this.flash.play(this.flashClock, HIT_FLASH.ms, HIT_FLASH.alpha, {rim: this.flashColor ?? 0xffffff}, HIT_FLASH.hold);
    if (this.flashClock >= HIT_FLASH.ms) this.flashClock = Infinity;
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
    label.place(this.labelBox(i));
    label.start(price, this.o.climb.price, {tier, color, widest: this.widestTier()});
    if (skipped) label.complete();
    if (sold) label.markSold();
    else if (vaulted) label.markVaulted();
    if (hit) item.setHit(!!skipped);
    if (!skipped) {
      item.strike(hit);
      if (hit) this.blow(color);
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
    // A card lies in the fan larger than it stands in the grid: its face is baked for that size, not stretched to it
    this.cardFaces.density = this.fanGrowth();
    super.layout();
    if (this.fan) this.layFan();
  }

  /** How many times its place in the grid a card grows in the fan: never under 1, and no finer than `FACE_DENSITY_MAX` is worth its memory. */
  fanGrowth() {
    const {width, height} = this.app.screen;
    const rect = this.gridFor(this.items.length)[0];
    if (!rect) return 1;
    const scale = Math.min((width * FAN.width) / rect.width, (height * FAN.height) / rect.height);
    return Math.min(FACE_DENSITY_MAX, Math.max(1, scale));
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
