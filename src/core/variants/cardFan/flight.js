/**
 * The backs' way out of the pack and back onto the table, as poses at a share
 * `t` 0..1 of it: `{x, y, width, rotation, yaw, pitch, height}`, `height` how
 * far over the table. Pure maths: a pose asked for twice is the same twice.
 */
import {clamp, easeInOut, easeOut, jitterAt} from '../shared/geometry';

/** How near the viewer a back passes: its depth at the end of the blast, of 1 at its start. */
const NEAREST = 0.3;
/** A back's width as it leaves the pack, in widths of its place on the table. */
const LEAVES_AT = 0.62;
/** How much of the stage a back alone takes as it comes up. */
const LOOMS = 0.88;
/** How much of its speed a back alone loses halfway through its turn, 0..1. */
const LINGER = 0.86;
/** From here on a coming back stops gliding and drops onto the table. */
const DROP_FROM = 0.68;

/** A direction for each back: to the side its place is on, or, for a row, all round. */
function headings(slots, screen, lay) {
  const n = slots.length;
  if (lay === 'row') return slots.map((_, i) => -Math.PI / 2 + (Math.PI * 2 * (i + 0.5)) / n + jitterAt(i, 1.3) * 0.2);
  return slots.map((slot, i) => {
    const dx = slot.x - screen.width / 2;
    const dy = slot.y - screen.height / 2;
    const level = Math.abs(dx) < slot.width * 0.3;
    const angle = level ? (i % 2 ? -1 : 1) * Math.sign(dy || 1) * (Math.PI / 2) : Math.atan2(dy * 1.4, dx);
    return angle + jitterAt(i, 0.4) * 0.14;
  });
}

/**
 * How back `i` tumbles over its way out, in radians: on the stage, about its upright axis and its crosswise one —
 * about those never as far as a quarter turn, so none shows a far side it does not have.
 */
function tumbleOf(i, side) {
  const [a, b, c] = [0.9, 2.2, 3.7].map(phase => jitterAt(i, phase));
  return {spin: side * (1.4 + Math.abs(a) * 1.2), yawBy: (i % 2 ? -1 : 1) * (0.7 + (b + 1) * 0.32), pitchBy: c * 0.9};
}

/** Each back's way, `size` its own: `{out}` the point past the edge it leaves by, and comes back from. */
export function flightsOf(slots, size, screen, lay) {
  const cx = screen.width / 2;
  const cy = screen.height / 2;
  return headings(slots, screen, lay).map((angle, i) => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const wide = (size.width * LEAVES_AT) / NEAREST;
    const clear = Math.hypot(wide, (wide * size.height) / size.width) / 2;
    const far = Math.min((cx + clear) / Math.max(Math.abs(cos), 1e-3), (cy + clear) / Math.max(Math.abs(sin), 1e-3));
    const out = {x: cx + cos * far, y: cy + sin * far};
    return {out, centre: {x: cx, y: cy}, size, ...tumbleOf(i, cos < 0 ? -1 : 1)};
  });
}

/** Out of the pack at the viewer and past them. */
export function outPose({out, centre, spin, yawBy, pitchBy, size}, t) {
  const near = 1 / (1 - (1 - NEAREST) * t);
  const way = t * near * NEAREST;
  return {
    x: centre.x + (out.x - centre.x) * way,
    y: centre.y + (out.y - centre.y) * way,
    width: size.width * LEAVES_AT * near,
    rotation: spin * t,
    yaw: yawBy * t,
    pitch: pitchBy * t,
    height: 1,
  };
}

/** Back in from past the edge, over its place, and down. */
export function backPose({out, spin}, slot, t) {
  const glide = easeOut(clamp(t / DROP_FROM, 0, 1));
  const drop = Math.pow(clamp((t - DROP_FROM) / (1 - DROP_FROM), 0, 1), 2);
  const height = 1 - drop;
  return {
    x: out.x + (slot.x - out.x) * glide,
    y: out.y + (slot.y - out.y) * glide - height * slot.height * 0.06,
    width: slot.width * (1 + 0.7 * (1 - glide) + 0.16 * height),
    rotation: slot.rotation - spin * 0.55 * (1 - glide),
    yaw: -spin * 0.5 * (1 - glide),
    pitch: 0.34 * height * glide,
    height,
  };
}

/**
 * One back alone does not leave: it comes up until it all but fills the stage, turning once — slowest halfway, when
 * its far side, the light, faces the viewer.
 */
export function loomPose(slot, screen, t) {
  const large = Math.min(screen.width, (screen.height * slot.width) / slot.height) * LOOMS;
  const up = Math.pow(t, 1.2);
  return {
    x: screen.width / 2,
    y: screen.height / 2,
    width: slot.width * 0.4 + (large - slot.width * 0.4) * up,
    rotation: 0.2 * Math.sin(Math.PI * 2 * t),
    yaw: Math.PI * 2 * t - LINGER * 0.5 * Math.sin(Math.PI * 4 * t),
    pitch: 0.4 * (1 - up),
    height: 1,
  };
}

/** And from there down into its place. */
export function settlePose(slot, screen, t) {
  const start = loomPose(slot, screen, 1);
  const down = easeInOut(t);
  const mix = (from, to) => from + (to - from) * down;
  return {
    x: mix(start.x, slot.x),
    y: mix(start.y, slot.y),
    width: mix(start.width, slot.width),
    rotation: slot.rotation * down,
    yaw: 0,
    pitch: 0.3 * Math.sin(Math.PI * t),
    height: 1 - down,
  };
}
