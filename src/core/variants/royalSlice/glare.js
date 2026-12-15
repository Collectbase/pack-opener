import {Graphics} from 'pixi.js';

/** The band's lean off upright, in radians, and its width, in card widths. */
const LEAN = 0.38;
const WIDTH = 0.46;
/** Soft edges: the band is laid over itself narrower and narrower, each layer adding its share of the light. */
const LAYERS = [1, 0.86, 0.72, 0.58, 0.45, 0.33, 0.21, 0.1];
/** How far short of the middle the band stands on a back that faces the screen: lit from the top left. */
const FACING_SHIFT = 0.1;

const ACROSS_X = Math.cos(LEAN);
const ACROSS_Y = Math.sin(LEAN);

const across = p => p.x * ACROSS_X + p.y * ACROSS_Y;

/** What of the convex `points` lies on the `side` (1 or -1) of the line where `across` is `limit`. */
function clipTo(points, limit, side) {
  const out = [];
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const da = (across(a) - limit) * side;
    const db = (across(b) - limit) * side;
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      out.push({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t});
    }
  });
  return out;
}

/** The glare's layer on `card`, made again when the card was rebuilt under it (`refit`). */
function layerOn(card, current) {
  if (current && current.parent === card.turn) return current;
  const layer = new Graphics();
  layer.blendMode = 'add';
  card.turn.addChild(layer);
  return layer;
}

/**
 * Light off a back, as off polished metal: a soft band of white across the
 * card, standing a little left of its middle while it faces the screen and
 * sweeping over it once a half-turn while it turns, the same way on the screen
 * whichever side is towards it, brightest face on. `level` 0..1 (0 puts it out).
 * Draws on its own layer of the card, on top of the back; returns that layer,
 * to be handed back on the next frame.
 */
export function drawGlare(card, layer, yaw, level) {
  if (!(level > 0) && !layer) return layer;
  const g = layerOn(card, layer).clear();
  const cos = Math.cos(yaw);
  const light = level * Math.abs(cos);
  if (!(light > 0)) return g;
  const outline = card.beamPath.points;
  const spans = outline.map(across);
  const half = (card.size.width * WIDTH) / 2;
  const from = Math.min(...spans) - half;
  const to = Math.max(...spans) + half;
  // Edge-on to edge-on is one sweep; seen from behind the card is mirrored, so it runs back the other way
  const phase = (((yaw / Math.PI + 0.5 - FACING_SHIFT) % 1) + 1) % 1;
  const sweep = cos < 0 ? 1 - phase : phase;
  const middle = from + (to - from) * sweep;
  for (const share of LAYERS) {
    const band = clipTo(clipTo(outline, middle - half * share, 1), middle + half * share, -1);
    if (band.length < 3) continue;
    const points = band.flatMap(p => {
      const seen = card.viewPoint(p.x, p.y);
      return [seen.x, seen.y];
    });
    g.poly(points).fill({color: 0xffffff, alpha: light / LAYERS.length});
  }
  return g;
}
