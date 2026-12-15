/**
 * What a card on Royal Slice's grid has become, written on the card once the
 * host says so: `SOLD`, or `VAULTED` for a card the player keeps. On the card
 * rather than over its price, so the price stays alone on its line and a sale
 * moves nothing on the grid. The word alone, with no plate behind it: heavy,
 * spaced, in a dark rim and a dark halo, so it stands out on a dimmed card
 * whatever the artwork under it — light slabs included.
 */
import {Text, TextStyle} from 'pixi.js';
import {FONT} from '../climb/font';
import {clamp, easeOut} from '../shared/geometry';

const WORDS = {sold: 'SOLD', vaulted: 'VAULTED'};
const INK = {sold: 0xffffff, vaulted: 0xffcc33};
/** The word's height against the card's width, and the least and most it may be, in css px; its spacing, in heights. */
const SIZE = 0.11;
const MIN_PX = 10;
const MAX_PX = 19;
const SPACING = 0.2;
/** The dark round the word: its rim and its halo, against the word's height. */
const DARK = 0x05081c;
const RIM = {alpha: 0.7, width: 0.22};
const HALO = {alpha: 0.95, blur: 1.1};
/** How it comes in: from a touch larger, faded up, in ms. */
const IN_MS = 220;
const IN_FROM = 1.1;

export class StatusMark {
  constructor(parent, font = FONT) {
    this.style = new TextStyle({fontFamily: font || FONT, fontWeight: '900', fontSize: MIN_PX, fill: INK.sold});
    this.text = new Text({text: '', style: this.style});
    this.text.anchor.set(0.5);
    this.text.visible = false;
    parent.addChild(this.text);
    this.kind = null;
    // The word's size it was last styled at; none yet
    this.size = 0;
    // ms since it started to come in; Infinity once it stands
    this.clock = Infinity;
  }

  /** `kind` (`sold` or `vaulted`) on the card whose box on the stage is `box`: coming in, or, `atOnce`, there. */
  show(kind, box, atOnce = false) {
    if (kind === this.kind && this.text.visible) return;
    this.kind = kind;
    this.text.text = WORDS[kind];
    this.style.fill = INK[kind];
    this.text.visible = true;
    this.clock = atOnce ? Infinity : 0;
    this.place(box);
  }

  /** In the middle of the card again, where it now stands and at its size. */
  place(box) {
    if (!this.kind || !box) return;
    const size = clamp(box.width * SIZE, MIN_PX, MAX_PX);
    if (Math.abs(size - this.size) > 0.25) {
      this.size = size;
      this.style.fontSize = size;
      this.style.letterSpacing = size * SPACING;
      this.style.stroke = {color: DARK, alpha: RIM.alpha, width: size * RIM.width, join: 'round'};
      this.style.dropShadow = {color: DARK, alpha: HALO.alpha, blur: size * HALO.blur, distance: 0, angle: Math.PI / 2};
      this.style.padding = Math.ceil(size * HALO.blur);
    }
    this.text.position.set(box.left + box.width / 2, box.top + box.height / 2);
    this.draw();
  }

  update(deltaMS) {
    if (!this.text.visible || this.clock === Infinity) return;
    this.clock += deltaMS;
    if (this.clock >= IN_MS) this.clock = Infinity;
    this.draw();
  }

  /** As far in as its clock has it. */
  draw() {
    const t = easeOut(clamp(this.clock / IN_MS, 0, 1));
    this.text.scale.set(IN_FROM + (1 - IN_FROM) * t);
    this.text.alpha = t;
  }

  destroy() {
    this.text.destroy();
  }
}
