/** The little motion this mechanic needs beside the shared easings. */
import {clamp} from '../shared/geometry';

/** Past its end by a little and back: what makes a turned card land rather than stop. */
export function easeOutBack(t, over = 1.3) {
  const u = t - 1;
  return 1 + (over + 1) * u * u * u + over * u * u;
}

/** `from` on its way to `to`, as far as `dt` ms take it when most of the way takes `ms`; the same at any frame rate. */
export const approach = (from, to, dt, ms) => to + (from - to) * Math.exp((-dt * 3) / ms);

/** Every number of `pose` on its way to `to`'s. */
export function follow(pose, to, dt, ms) {
  for (const key of ['x', 'y', 'width', 'rotation']) pose[key] = approach(pose[key], to[key], dt, ms);
}

export const isNear = (pose, to) =>
  Math.abs(pose.x - to.x) + Math.abs(pose.y - to.y) + Math.abs(pose.width - to.width) < 0.5 &&
  Math.abs(pose.rotation - to.rotation) < 0.002;

/** A full-strength colour round the wheel, `turn` 0..1, as Pixi's number. */
export function wheel(turn) {
  const channel = shift => {
    const k = (((turn + shift) % 1) + 1) % 1;
    return Math.round(255 * clamp(Math.abs(k * 6 - 3) - 1, 0, 1));
  };
  return (channel(0) << 16) | (channel(2 / 3) << 8) | channel(1 / 3);
}
