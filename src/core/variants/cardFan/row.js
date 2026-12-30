/**
 * Where a row of cards has been scrolled to, counted in cards: 0 has the first
 * in the middle, 1.5 stands between the second and the third. A finger drags
 * it, a flick carries it on, and let go it comes to rest on a card.
 */
import {clamp} from '../shared/geometry';
import {approach} from './tween';

const GLIDE_MS = 330;
/** Over how long a finger's speed is read, and how far that speed carries the row on, in ms of it. */
const FEEL_MS = 70;
const CARRY_MS = 170;
/** A flick at least this fast, in cards a ms, takes the next card even when it was a short one. */
const FLICK = 0.0011;
/** How far past its ends the row gives to a finger, of the way the finger went. */
const GIVE = 0.3;
const NEAR = 0.0015;

export class Row {
  constructor() {
    this.put(0);
  }

  /** At card `i`, now. */
  put(i) {
    this.at = i;
    this.target = i;
    this.held = null;
    this.speed = 0;
  }

  /** On its way to card `i`. */
  go(i) {
    this.held = null;
    this.target = i;
  }

  get nearest() {
    return Math.max(0, Math.round(this.at));
  }

  get still() {
    return !this.held && this.at === this.target;
  }

  grab(x) {
    this.held = {x, at: this.at, before: this.at};
    this.speed = 0;
  }

  /** The finger at `x`; `pitch`: from the middle card to the next, in px; `last`: the last card. */
  drag(x, pitch, last) {
    if (!this.held) return;
    const at = this.held.at - (x - this.held.x) / pitch;
    const kept = clamp(at, 0, last);
    this.at = kept + (at - kept) * GIVE;
  }

  drop(last) {
    if (!this.held) return;
    const from = Math.round(this.held.at);
    let to = Math.round(this.at + this.speed * CARRY_MS);
    if (to === from && Math.abs(this.speed) > FLICK) to += Math.sign(this.speed);
    this.go(clamp(to, 0, last));
  }

  update(dt) {
    if (this.held) {
      if (dt > 0) this.speed = approach(this.speed, (this.at - this.held.before) / dt, dt, FEEL_MS);
      this.held.before = this.at;
      return;
    }
    this.at = approach(this.at, this.target, dt, GLIDE_MS);
    if (Math.abs(this.at - this.target) < NEAR) this.at = this.target;
  }
}
