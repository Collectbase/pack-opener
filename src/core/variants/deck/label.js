/**
 * What is written under a card of the deck once it is face up: its tier on a
 * chip of the tier's colour, and under that its price in the host's own
 * format, in `deck.priceColor`. A sold card's price turns into what it brought — `+$1.02`, in
 * `deck.soldColor` (a card with no price says `Sold`); a card kept shows
 * `deck.vaultedLabel`, greyed. The chips of one batch are of one size: each
 * is narrowed as the longest tier word of the batch needs. Set in the host's
 * family (`deck.font`), and it stands still when the card moves.
 *
 * It answers to the climb's `PriceLabel`, which the scene it stands on speaks
 * to, and adds `markVaulted`.
 */
import {CanvasTextMetrics, Container, FillGradient, Graphics, Text, TextStyle} from 'pixi.js';
import {mixNumbers, toNumber} from '../../runtime/color';
import {clamp, easeOut} from '../shared/geometry';
import {FONT} from '../climb/font';
import {formatPrice} from '../climb/priceLabel';

/**
 * The room the grid keeps under a card, in card widths, and the least of it in css px: the chip and the figure, a few
 * px to spare. The space between a price and the next row is the grid's row gap: room kept round the label stood empty
 * under every card while the cards spun, and the grid read sparser than its design (Betr, 2026-12-15).
 */
export const LABEL_ROOM = 0.4;
export const LABEL_MIN_PX = 46;
/** The figure's height against its card's width, and the least and most it may be, in css px: 13 under nine cards on a phone, 16 under two, and on up with the large cards of a wide stage. */
const SIZE = 0.117;
const MIN_PX = 13;
const MAX_PX = 26;
/** The tier's word against the figure, and the least it may be, in css px: it is the same small word under any card. */
const WORD = {ratio: 0.625, minPx: 10};
/** The chip, in heights of its word: how tall, its padding at the sides, its corners; and the space under it, in heights of the figure. */
const CHIP = {height: 1.45, padX: 0.4, radius: 0.5, below: 0.3};
/** The space between a card and its chip: so much in css px, and so much of the card's width more. */
const ABOVE = {px: 3, width: 0.065};
/** How much of the tier's colour the chip is filled with. */
const CHIP_FILL = 0.2;
/** The chip's rim, a pane of glass lit from above: the tier's colour this far to white, bright at the top edge, faint at the sides, lit again at the foot. */
const RIM = {white: 0.55, top: 0.6, side: 0.12, foot: 0.3};
/** The most of its card's width a line takes: a long one gets smaller instead. */
const WIDE = 1;
const VAULTED_COLOR = 0x6d717e;
/** The figure's colours where the host names none: a price, and what a sold card brought. */
const PRICE_COLOR = 0xffffff;
const SOLD_COLOR = 0x16a34a;
/** What a sold card says when the host shows no prices: there is no figure to turn into what it brought. */
const SOLD_WORD = 'Sold';
/** How long a line takes to grow into place, in ms, and how small it starts. */
const IN_MS = 160;
const IN_FROM = 0.6;

/** The chip's rim in the tier's `color`: one thin line, lit down the chip as `RIM` says; a plain faint line where this Pixi has no such stroke. */
function rimOf(color) {
  const lit = mixNumbers(color, 0xffffff, RIM.white);
  const at = alpha => `rgba(${(lit >> 16) & 255}, ${(lit >> 8) & 255}, ${lit & 255}, ${alpha})`;
  try {
    const fill = new FillGradient({
      type: 'linear',
      start: {x: 0, y: 0},
      end: {x: 0, y: 1},
      colorStops: [
        {offset: 0, color: at(RIM.top)},
        {offset: 0.45, color: at(RIM.side)},
        {offset: 1, color: at(RIM.foot)},
      ],
      textureSpace: 'local',
    });
    return {width: 1, fill, alignment: 1};
  } catch {
    return {width: 1, color: lit, alpha: RIM.foot, alignment: 1};
  }
}

const styleOf = (font, weight) => new TextStyle({fontFamily: font, fontSize: 13, fontWeight: weight, fill: 0xffffff, padding: 4});

export class DeckLabel {
  /** `words` are the host's: the colours of a price and of a sold card's figure, and what a kept card says. */
  constructor(parent, font = FONT, words = {}) {
    this.node = new Container();
    this.node.visible = false;
    parent.addChild(this.node);
    this.font = font || FONT;
    this.words = words;
    this.chip = new Graphics();
    this.tierStyle = styleOf(this.font, '600');
    this.tierText = new Text({text: '', style: this.tierStyle});
    this.tierText.anchor.set(0.5);
    this.style = styleOf(this.font, '500');
    this.text = new Text({text: '', style: this.style});
    this.text.anchor.set(0.5, 0);
    this.node.addChild(this.chip, this.tierText, this.text);
    this.price = null;
    this.format = null;
    this.tier = null;
    this.widest = null;
    this.color = 0xffffff;
    this.sold = false;
    this.vaulted = false;
    this.elapsed = 0;
    this.size = 13;
    this.room = Infinity;
  }

  get finished() {
    return !this.node.visible || this.elapsed >= IN_MS;
  }

  setFont(font) {
    const family = font || FONT;
    if (family === this.font) return;
    this.font = family;
    this.style.fontFamily = family;
    this.tierStyle.fontFamily = family;
    this.write();
  }

  setWords(words) {
    this.words = words ?? {};
    if (this.node.visible) this.write();
  }

  /**
   * The card's `tier` on a chip of its `color`, and its `price` under it, grow into place. `widest` is the longest
   * tier word of the batch: a chip narrowed to its card is narrowed as that one would be, so a grid's chips are of
   * one size.
   */
  start(price, format, {tier = null, color, widest = null} = {}) {
    this.price = typeof price === 'number' && Number.isFinite(price) ? price : null;
    this.format = format;
    this.tier = tier;
    this.widest = widest;
    this.color = toNumber(color, 0xffffff);
    this.sold = false;
    this.vaulted = false;
    this.elapsed = 0;
    if (this.price === null && !this.tier) {
      this.hide();
      return;
    }
    this.node.visible = true;
    this.write();
  }

  /** The figure is there from the start: the deck has no large price to wait for. */
  showPrice() {}

  /** Sold: the figure becomes what the card brought. */
  markSold() {
    if (this.sold) return;
    this.sold = true;
    this.vaulted = false;
    if (this.node.visible) this.write();
  }

  /** Kept: the figure gives way to the host's word for it. */
  markVaulted() {
    if (this.vaulted || this.sold) return;
    this.vaulted = true;
    if (this.node.visible) this.write();
  }

  /** Under the card whose box on the stage is `card`, sized to it. */
  place(card) {
    this.size = clamp(card.width * SIZE, MIN_PX, MAX_PX);
    this.room = card.width * WIDE;
    // The figure's own room, where the scene knows one: a price may be wider than its card
    this.figureRoom = card.room ?? this.room;
    this.node.position.set(card.left + card.width / 2, card.bottom);
    if (this.node.visible) this.write();
  }

  /** Both lines as they stand now: the chip drawn round its word, the figure in the colour of its state. */
  write() {
    const size = this.size;
    const wordSize = Math.max(WORD.minPx, size * WORD.ratio);
    this.tierStyle.fontSize = wordSize;
    this.style.fontSize = size;
    const word = this.tier ?? '';
    this.tierText.text = word;
    const chipHeight = wordSize * CHIP.height;
    const chipTop = ABOVE.px + (Number.isFinite(this.room) ? this.room * ABOVE.width : 0);
    const has = word !== '';
    this.chip.visible = has;
    this.tierText.visible = has;
    let chipFit = 1;
    if (has) {
      const pad = wordSize * CHIP.padX * 2;
      const full = CanvasTextMetrics.measureText(word, this.tierStyle).width + pad;
      const widest = this.widest ? CanvasTextMetrics.measureText(this.widest, this.tierStyle).width + pad : full;
      const fitted = Math.max(full, widest);
      chipFit = fitted > this.room ? this.room / fitted : 1;
      this.chip.clear();
      this.chip
        .roundRect(-full / 2, 0, full, chipHeight, wordSize * CHIP.radius)
        .fill({color: this.color, alpha: CHIP_FILL})
        .stroke(rimOf(this.color));
      this.chip.position.set(0, chipTop);
    }
    this.chipFit = chipFit;
    this.chipTop = chipTop;
    this.chipHeight = chipHeight;
    const figure = this.vaulted
      ? (this.words.vaultedLabel ?? 'Vaulted')
      : this.price === null
        ? this.sold
          ? SOLD_WORD
          : ''
        : `${this.sold ? '+' : ''}${formatPrice(this.price, this.format)}`;
    this.text.text = figure;
    this.text.visible = figure !== '';
    this.style.fill = this.vaulted
      ? toNumber(this.words.vaultedColor, VAULTED_COLOR)
      : this.sold
        ? toNumber(this.words.soldColor, SOLD_COLOR)
        : toNumber(this.words.priceColor, PRICE_COLOR);
    this.text.position.set(0, (has ? chipTop + chipHeight * chipFit : 0) + size * CHIP.below);
    const width = figure ? CanvasTextMetrics.measureText(figure, this.style).width : 0;
    const figureRoom = this.figureRoom ?? this.room;
    this.fit = width > figureRoom ? figureRoom / width : 1;
    this.draw();
  }

  update(deltaMS) {
    if (!this.node.visible || this.finished) return;
    this.elapsed += deltaMS;
    this.draw();
  }

  complete() {
    if (!this.node.visible) return;
    this.elapsed = IN_MS;
    this.draw();
  }

  draw() {
    const t = easeOut(clamp(this.elapsed / IN_MS, 0, 1));
    const grown = IN_FROM + (1 - IN_FROM) * t;
    this.node.alpha = t;
    const chipScale = (this.chipFit ?? 1) * grown;
    this.chip.scale.set(chipScale);
    this.tierText.scale.set(chipScale);
    // The chip grows from its top edge: its word stays in the middle of it at any scale
    this.tierText.position.set(0, this.chipTop + (this.chipHeight * chipScale) / 2);
    this.text.scale.set((this.fit ?? 1) * grown);
  }

  hide() {
    this.price = null;
    this.tier = null;
    this.widest = null;
    this.sold = false;
    this.vaulted = false;
    this.elapsed = 0;
    this.node.visible = false;
  }

  destroy() {
    this.node.destroy({children: true});
  }
}
