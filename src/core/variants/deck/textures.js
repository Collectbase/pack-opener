/**
 * The two textures every card of the deck shares, baked once a page and
 * white for the item to tint: the field of dots behind a card and the band
 * of light across its back. Neither depends on a card's size — the sprite is
 * scaled — so sixteen cards cost two small canvases.
 */
import {Texture} from 'pixi.js';
import {makeSheenTexture} from '../shared/textures';

const RASTER_PX = 512;
/** Dots across the field, and a dot's radius as a share of its cell. */
const RASTER_DOTS = 34;
const DOT_SHARE = 0.26;

let raster = null;
let glint = null;

/** A square field of dots, brightest in a ring round its middle and gone at its edge: the card covers the middle. */
export function rasterTexture() {
  if (raster) return raster;
  const canvas = document.createElement('canvas');
  canvas.width = RASTER_PX;
  canvas.height = RASTER_PX;
  const ctx = canvas.getContext('2d');
  const cell = RASTER_PX / RASTER_DOTS;
  const half = RASTER_PX / 2;
  ctx.fillStyle = '#ffffff';
  for (let row = 0; row < RASTER_DOTS; row++) {
    for (let col = 0; col < RASTER_DOTS; col++) {
      const x = (col + 0.5) * cell;
      const y = (row + 0.5) * cell;
      // Square falloff: the field is a card's shape grown, not a disc
      const away = Math.max(Math.abs(x - half), Math.abs(y - half)) / half;
      const alpha = away >= 1 ? 0 : Math.pow(1 - away, 1.4);
      if (alpha <= 0.02) continue;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, cell * DOT_SHARE, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  raster = Texture.from(canvas);
  return raster;
}

/** The band of light, soft at both sides. */
export function glintTexture() {
  glint ??= makeSheenTexture(64, 8);
  return glint;
}
