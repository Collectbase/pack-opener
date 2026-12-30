/**
 * What every card of the table shares: the box one is drawn in, its back, and
 * the lights round it, baked once. A card is drawn at this one size and
 * scaled to where it lies, so nothing is baked again as the stage changes.
 */
import {Texture} from 'pixi.js';
import {toNumber} from '../../runtime/color';
import {cardSize} from '../climb/faces';
import {contentBoundsOf, makeBloomTexture, makeCardBackTexture, makeHaloTexture} from '../shared/textures';
import {FOCAL, withMipmaps} from './cardMesh';
import {RAYS_SPAN, makeRaysTexture} from './rays';

/** The width a card is drawn at before it is scaled, in px. */
export const REF = 240;
const HALO_SPREAD = 46;
const WHOLE = {left: 0, top: 0, right: 1, bottom: 1};

export class CardLook {
  /** `resolution`: the canvas's pixels to a css px. */
  constructor(options, resolution) {
    this.resolution = resolution;
    this.host = null;
    this.setOptions(options);
  }

  /** Baked anew for `options` when they change how a card looks: returns what frees the old look, else null. */
  setOptions(options) {
    const {theme, layout} = options;
    const key = JSON.stringify([theme.cardBack, theme.cornerRadius, layout.card.aspect]);
    if (key === this.key) return null;
    this.key = key;
    const old = [this.drawn, this.halo, this.bloom, this.pouring];
    this.aspect = layout.card.aspect;
    this.box = {width: REF, height: REF / this.aspect};
    this.radius = theme.cornerRadius;
    this.drawn = withMipmaps(makeCardBackTexture(this.box.width, this.box.height, theme));
    this.halo = makeHaloTexture(this.box.width, this.box.height, '#ffffff', HALO_SPREAD, this.radius);
    // Baked at the screen's density: its own px to one of the card's
    this.haloScale = (this.box.width + HALO_SPREAD * 2) / this.halo.width;
    this.bloom = makeBloomTexture(192, '#ffffff');
    this.pouring = makeRaysTexture(this.box, this.radius);
    this.setBack(this.host);
    return () => old.forEach(texture => texture?.destroy(true));
  }

  /** The host's back in place of the drawn one, whole and in its own shape; its clear margins are left out. */
  setBack(texture) {
    this.host = texture;
    this.back = texture ? this.faceOf(withMipmaps(texture), contentBoundsOf(texture), false) : this.blank;
    // The far side of a card alone in the air: light, as large as its back
    this.light = {...this.back, texture: Texture.WHITE, window: WHOLE, paper: false, halo: undefined};
  }

  /** A card with no artwork: the drawn back. */
  get blank() {
    return {texture: this.drawn, window: WHOLE, ...this.box, radius: this.radius, paper: false};
  }

  /** `texture` as large as the box holds it. */
  faceOf(texture, window = WHOLE, paper = true) {
    const across = (window.right - window.left) * texture.width;
    const down = (window.bottom - window.top) * texture.height;
    return {texture, window, ...cardSize(this.box, across / down), radius: this.radius, paper};
  }

  /** The light round `face`, to be turned with it: through the same lens, or it would come away from the card. */
  haloOf(face) {
    face.halo ??= {
      texture: this.halo,
      window: WHOLE,
      width: face.width * (1 + (HALO_SPREAD * 2) / this.box.width),
      height: face.height * (1 + (HALO_SPREAD * 2) / this.box.height),
      radius: 0,
      paper: false,
      focal: face.height * FOCAL,
    };
    return face.halo;
  }

  /** The light pouring out round `face`, through the same lens. */
  raysOf(face) {
    face.rays ??= {...this.haloOf(face), texture: this.pouring, width: face.width * RAYS_SPAN, height: face.height * RAYS_SPAN};
    return face.rays;
  }

  destroy() {
    for (const texture of [this.drawn, this.halo, this.bloom, this.pouring]) texture.destroy(true);
  }
}

/** A tier: its colour, how high it stands of `tierColors`, how strong its light is, and whether it runs the rainbow. */
export function tierOf(entry, options) {
  const colors = options.cardFan.tierColors;
  const top = Math.max(1, colors.length - 1);
  const color = toNumber(entry?.color, toNumber(options.theme.glow));
  const found = entry ? colors.findIndex(c => toNumber(c) === color) : 0;
  const rank = found >= 0 ? found : entry.hit ? top : 0;
  return {color, rank, share: rank / top, hit: !!entry?.hit, rainbow: colors.length > 3 && rank >= top - 1};
}
