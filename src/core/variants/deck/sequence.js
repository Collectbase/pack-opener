/**
 * The deck's reveal from the stops on. The stops are the climb's: one card
 * after another in grid order, each taking its tier's colour as it comes to
 * rest. Then every card turns in a moment of its own — a frame of its colour
 * comes up round it and holds, and it turns over: the ordinary cards in grid
 * order, `flipStaggerMs` apart, each held `holdMs`; then the hits, the lowest
 * tier first and one at a time, each held `hitHoldMs` and swaying once before
 * it comes round — so the best card of the purchase is the last thing seen.
 *
 * Built on the climb's sequence: what is told to the host, and in what order,
 * is its own, as is the end.
 */
import {MESSAGES} from '../../config/protocol';
import {RevealSequence} from '../climb/sequence';
import {SWAY} from './motion';

/** How far a card comes up towards the eye as it turns over, as a share of its size; a hit, further. */
const TURN_LIFT = 0.05;
const HIT_LIFT = 0.1;
/** How long a hit, framed and held, waits for its own artwork before it turns blank: the turn is the purchase's moment. */
const HIT_FACE_WAIT_MS = 4000;

export class DeckSequence extends RevealSequence {
  constructor(scene) {
    super(scene);
    // The lowest tier first; of two as high, the one earlier on the grid
    const rank = i => scene.colorIndexOf(scene.cards[i]?.color);
    this.hits = [...this.hits].sort((a, b) => rank(a) - rank(b) || a - b);
    // The hit whose moment it is, and how long it has held
    this.hitAt = 0;
    this.hitClock = 0;
    this.hitFaceWait = HIT_FACE_WAIT_MS;
  }

  /** The ordinary cards: each framed when its moment comes, and turned `holdMs` after. */
  updateTurns(deltaMS) {
    const scene = this.scene;
    const turns = this.turns;
    const {flipStaggerMs, holdMs} = scene.o.climb;
    turns.armed ??= 0;
    turns.clock += deltaMS;
    while (turns.armed < this.plain.length && turns.clock >= turns.armed * flipStaggerMs) {
      scene.items[this.plain[turns.armed++]].arm(false);
    }
    while (turns.turned < this.plain.length && turns.clock >= turns.turned * flipStaggerMs + holdMs) {
      // A card whose artwork is still on its way holds the turns after it a while, which then keep their gaps
      if (!this.mayTurn([this.plain[turns.turned]], deltaMS)) {
        turns.clock = turns.turned * flipStaggerMs + holdMs;
        break;
      }
      scene.turnItem(this.plain[turns.turned++], TURN_LIFT);
    }
    if (this.told.plain === this.plain.length) this.beginHits();
  }

  beginHits() {
    const scene = this.scene;
    if (!this.hits.length) {
      this.beginFinale();
      return;
    }
    scene.phase = 'hits';
    this.hold = {turned: false};
    this.hitAt = 0;
    this.hitClock = 0;
    const {hitHoldMs} = scene.o.climb;
    scene.announce('hits', this.hits.length * (hitHoldMs + scene.turnMs));
    if (!this.live) return;
    this.frame(0);
  }

  /** Hit `at`'s moment begins: its frame comes up, the brighter one, and a sound may mark it. */
  frame(at) {
    const i = this.hits[at];
    this.scene.items[i].arm(true, this.scene.o.climb.hitHoldMs);
    this.scene.emit(MESSAGES.CUE, {name: 'frame', index: i});
  }

  /** The hits, one at a time: framed, held, swayed, turned — the next once the one before stands face up. */
  updateHits(deltaMS) {
    const scene = this.scene;
    if (this.told.hits === this.hits.length) {
      this.beginFinale();
      return;
    }
    const i = this.hits[this.hitAt];
    if (i === undefined) return;
    const item = scene.items[i];
    if (item.turning || item.revealed) {
      // Told face up already: the next hit's moment begins
      if (this.told.hits > this.hitAt && this.hitAt + 1 < this.hits.length) {
        this.hitAt++;
        this.hitClock = 0;
        this.hitFaceWait = HIT_FACE_WAIT_MS;
        this.frame(this.hitAt);
      }
      return;
    }
    const {hitHoldMs} = scene.o.climb;
    const before = this.hitClock;
    const swayAt = Math.max(0, hitHoldMs - SWAY.ms);
    // The ceremony's own wait may be spent by the cards before: a hit has one of its own, spent framed and still
    // before the sway — the sway and its sound then run straight into the turn
    if (before <= swayAt && before + deltaMS > swayAt && !scene.faceReady(i) && this.hitFaceWait > 0) {
      this.hitFaceWait -= deltaMS;
      this.hitClock = swayAt;
      return;
    }
    this.hitClock += deltaMS;
    if (before <= swayAt && this.hitClock > swayAt) {
      item.rattle(SWAY.ms);
      scene.emit(MESSAGES.CUE, {name: 'rattle', index: i});
      if (!this.live) return;
    }
    if (this.hitClock < hitHoldMs) return;
    this.hold.turned = true;
    scene.turnItem(i, HIT_LIFT);
  }
}
