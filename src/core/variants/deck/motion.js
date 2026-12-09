/**
 * The deck's own moments as numbers: the frame that comes up round a card
 * about to turn, the band of light across its back, a hit's sway, and the
 * rings and the punch as its face comes up. Pure maths; times in ms of the
 * wall clock.
 */
import {clamp, easeInOut, easeOut} from '../shared/geometry';

/** The frame: how long it takes to come up, how bright it holds, and its shape in card widths. */
export const FRAME = {inMs: 380, alpha: 0.7, alphaHit: 1, pad: 0.07, line: 0.022, radius: 0.1};
/** The dots behind a card: how bright they hold and flare, how often they breathe, and how far they reach in card sizes. */
export const RASTER = {alpha: 0.22, alphaHit: 0.5, alphaStruck: 0.75, pulseMs: 900, reach: 2.3};
/** The band of light across the back: how long, how bright, and how wide in card widths. */
export const GLINT = {ms: 190, alpha: 0.85, width: 0.42};
/** A hit's sway before it turns: once each way, this far, in radians. */
export const SWAY = {ms: 320, angle: (4 * Math.PI) / 180};
/**
 * Face up: how long the rings and the punch last, how many rings a plain
 * card and a hit leave, the gap between one ring and the next, how far the
 * last widens, and how far the card punches towards the eye.
 */
export const IMPACT = {ms: 520, rings: {plain: 2, hit: 3}, gapMs: 70, reach: 0.42, punch: 0.06, punchMs: 260};

/** How far up the frame is, `elapsed` ms after it began: 0..1. */
export const frameLevel = elapsed => easeOut(clamp(elapsed / FRAME.inMs, 0, 1));

/** Ring `k` of an impact `elapsed` ms old: its scale and how much of it is left, or null before it starts and once it is gone. */
export function ringAt(elapsed, k) {
  const life = IMPACT.ms - IMPACT.gapMs * (IMPACT.rings.hit - 1);
  const t = (elapsed - k * IMPACT.gapMs) / life;
  if (t < 0 || t >= 1) return null;
  const out = easeOut(t);
  return {scale: 1 + IMPACT.reach * ((k + 1) / IMPACT.rings.hit) * out, alpha: (1 - t) * (1 - t)};
}

/** The card's scale `elapsed` ms after its face came up: up to `1 + punch` and back. */
export function punchAt(elapsed) {
  const t = clamp(elapsed / IMPACT.punchMs, 0, 1);
  return 1 + IMPACT.punch * Math.sin(Math.PI * easeInOut(t));
}

/** The sway at `t` (0..1) of its length: one way, the other, and upright again. */
export const swayAt = t => SWAY.angle * Math.sin(2 * Math.PI * clamp(t, 0, 1)) * (1 - 0.35 * t);

/**
 * The fan the cards gather into once all are decided: a card's width as a
 * share of the stage's, and its height at most this share of the stage's;
 * the room kept under it for what the host writes there, in css px (the fan
 * and that stand together in the middle of the band the host left free); the step from one card to the next
 * in card widths — and the most the whole fan may spread, so a large
 * purchase stays on the stage; the tilt of the bottom card and of the top
 * one, in radians, clockwise; the shadow a card casts on the one under it
 * — how far it falls and spreads in card widths, and how dark; how long one card flies, and the gap between two leaving.
 */
export const FAN = {
  width: 0.415,
  height: 0.34,
  under: 96,
  stepX: 0.072,
  stepY: -0.036,
  spread: 0.58,
  tiltFrom: (-12 * Math.PI) / 180,
  tiltTo: (7.12 * Math.PI) / 180,
  shadow: {drop: 0.05, spread: 0.11, layers: 5, alpha: 0.5},
  flyMs: 420,
  gapMs: 55,
};

/** Where card `k` of `n` lies in the fan, bottom first: its offset from the fan's centre in card widths, and its tilt. */
export function fanPose(k, n) {
  const mid = (n - 1) / 2;
  const squeeze = n > 1 ? Math.min(1, FAN.spread / (FAN.stepX * (n - 1))) : 1;
  const t = n > 1 ? k / (n - 1) : 0.5;
  return {
    x: (k - mid) * FAN.stepX * squeeze,
    y: (k - mid) * FAN.stepY * squeeze,
    tilt: n > 1 ? FAN.tiltFrom + (FAN.tiltTo - FAN.tiltFrom) * t : 0,
  };
}

/** How long a fan of `n` cards takes to gather, in ms. */
export const fanMs = n => FAN.flyMs + FAN.gapMs * Math.max(0, n - 1);
