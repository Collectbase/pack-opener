/**
 * Light pouring out from behind a card, baked once: the card's own shape, cut
 * into beams and drawn again and again, each time larger and fainter.
 */
import {Texture} from 'pixi.js';
import {jitterAt} from '../shared/geometry';

/** The picture's size against the card's, and its width in px: it is all soft, so a small one will do. */
export const RAYS_SPAN = 3.4;
const WIDE_PX = 384;
const COPIES = 56;
const STRENGTH = 0.025;
/** The gaps between the beams, and in how many steps each fades in from its sides. */
const GAPS = 58;
const FEATHER = 5;
/** How far each copy is turned from the one before, in radians: enough to take the hard sides off the beams. */
const BLUR = 0.011;
/** The light stands over the card's middle, so it falls further below than above: in card heights. */
const SOURCE = 0.14;

function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  return [canvas, canvas.getContext('2d')];
}

/** The card's shape with gaps cut in it from where the light stands: what is left lets a beam through. */
function makeShape(width, height, card, source) {
  const [canvas, ctx] = canvasOf(width, height);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect((width - card.width) / 2, (height - card.height) / 2, card.width, card.height, card.radius);
  ctx.fill();
  ctx.globalCompositeOperation = 'destination-out';
  const far = width + height;
  for (let i = 0; i < GAPS; i++) {
    const at = ((i + jitterAt(i, 0.7) * 0.8) / GAPS) * Math.PI * 2;
    const widest = (0.5 + 0.8 * (1 + jitterAt(i, 2.1))) * (Math.PI / GAPS);
    ctx.globalAlpha = (0.12 + 0.2 * (1 + jitterAt(i, 4.6))) / 1.6;
    for (let step = 1; step <= FEATHER; step++) {
      const half = (widest * step) / FEATHER;
      ctx.beginPath();
      ctx.moveTo(source.x, source.y);
      ctx.lineTo(source.x + Math.cos(at - half) * far, source.y + Math.sin(at - half) * far);
      ctx.lineTo(source.x + Math.cos(at + half) * far, source.y + Math.sin(at + half) * far);
      ctx.fill();
    }
  }
  return canvas;
}

/** For a card `box` large with corners of `radius`, white for the caller to tint. */
export function makeRaysTexture(box, radius) {
  const width = WIDE_PX;
  const height = (WIDE_PX * box.height) / box.width;
  const scale = width / RAYS_SPAN / box.width;
  const card = {width: box.width * scale, height: box.height * scale, radius: radius * scale};
  const source = {x: width / 2, y: height / 2 - card.height * SOURCE};
  const shape = makeShape(width, height, card, source);
  const [canvas, ctx] = canvasOf(width, height);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < COPIES; i++) {
    const along = i / COPIES;
    const larger = 1 + (RAYS_SPAN - 1) * along;
    ctx.globalAlpha = STRENGTH * (1 - along) ** 1.6;
    ctx.setTransform(1, 0, 0, 1, source.x, source.y);
    ctx.rotate(((i % 5) - 2) * BLUR);
    ctx.scale(larger, larger);
    ctx.drawImage(shape, -source.x, -source.y);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // Gone before the picture's own edge, whatever its beams reach
  ctx.globalCompositeOperation = 'destination-in';
  ctx.globalAlpha = 1;
  ctx.translate(width / 2, height / 2);
  ctx.scale(1, height / width);
  const fade = ctx.createRadialGradient(0, 0, width * 0.2, 0, 0, width / 2);
  fade.addColorStop(0, '#ffffff');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(-width / 2, -width / 2, width, width);
  return Texture.from(canvas);
}
