import type {ResolvedOptions} from '../../config/types';
import {PRESETS as CAROUSEL_PRESETS} from '../carousel/presets';
import {PRESETS as DECK_PRESETS} from '../deck/presets';
import {PRESETS as SLICE_PRESETS} from '../slice/presets';

/**
 * `showdown` is the carousel's choosing put in front of the slice's cut, timed
 * off the reference it was built from: the ring, a pack picked and carried to
 * the lower third of a starry stage, the seal cut under a beam that crosses
 * the whole stage, and a back for every card that rises face down, whirls
 * through the tiers' colours until it stops in its own pull's, and is turned
 * over to its face — one card as several.
 *
 * The shared groups are the slice's — this mechanic ends the way the slice
 * does, on the same card with the same landing — and the ring is the
 * carousel's, its two taps made one.
 */
const slice = SLICE_PRESETS.classic;
const ring = CAROUSEL_PRESETS.showcase.carousel;
if (!ring) {
  throw new Error('royalSlice: the carousel preset has no ring to build on');
}
// The tiers' colours, common to mythic, as the deck's backs run through them: the cards are dealt on the deck's grid
const deckTiers = DECK_PRESETS.neon.deck?.cycleColors;
if (!deckTiers) {
  throw new Error('royalSlice: the deck preset has no tier colours to whirl through');
}
// Common is white, not the deck's grey: a back stops in its card's own light, and that light reads white round a face
const COMMON = '#ffffff';
const tiers = [COMMON, ...deckTiers.slice(1)];

export const PRESETS: Record<
  'showdown',
  Omit<ResolvedOptions, 'variant' | 'preset' | 'assets' | 'sound' | 'charge' | 'burst'>
> = {
  showdown: {
    theme: {
      ...slice.theme,
      // A plain back in bright metal, a stand-in for an operator's own: the
      // whirl tints it, so it is kept neutral — a mid grey the tint turns
      // into a deep colour — and bare, no print or emblem on it
      cardBack: {
        top: '#e9eef7',
        mid: '#a9b4c7',
        bottom: '#727d94',
        sheen: 'rgba(255,255,255,0.6)',
        line: 'transparent',
        emblem: 'transparent',
      },
      cornerRadius: 12,
    },
    motion: {
      ...slice.motion,
      open: {
        ...slice.motion.open,
        // The card has further to go, and grows on the way
        ms: 1100,
      },
    },
    layout: {
      ...slice.layout,
      // No stand under this card: nothing hangs below it, so it is centred alone
      pedestal: {widthRatio: 0, aspect: 0, gapRatio: 0, clearanceRatio: 0},
      // The pack that is cut: small, in the lower third, the stage above it
      // left for the card
      pack: {
        widthRatio: 0.4,
        heightRatio: 0.42,
        offsetY: 0.24,
        anchor: 'stage',
      },
      card: {
        ...slice.layout.card,
        // Sized off that small pack, and half as big again as it
        heightRatio: 1.45,
        packWidthRatio: 1.3,
      },
    },
    interaction: slice.interaction,
    hint: slice.hint,
    slice: slice.slice,
    performance: slice.performance,
    carousel: {
      ...ring,
      copies: 7,
      // Stood apart, as packs on a shelf, nothing gathered — and near enough
      // that the two beside the front one are whole on a phone
      radius: 1.45,
      gather: 0,
      // Facing the eye more than the ring: each one can be read
      turn: 0.3,
      dropMs: 180,
      // The carry down the stage, not a lift to centre
      riseMs: 420,
    },
    royalSlice: {
      // The ring's own pack box: the front copy, mid-stage
      ringPack: {
        // Three across on a phone, and not far off the size it is cut at
        widthRatio: 0.3,
        heightRatio: 0.4,
        offsetY: -0.04,
        anchor: 'stage',
      },
      // The card leaves the pack this share of its size
      cutFloor: 0.1,
      // A button, its margin and air over it
      cutFloorMin: 84,
      count: 1,
      // The whirling card, a little wider than the pack it left
      whirlWidth: 1.25,
      riseFrom: 0.55,
      // Seven turns at half a second: fast enough that the colours run
      turns: 7,
      turnMs: 480,
      // Every tier's colour in turn, as the deck's backs run through them; it
      // comes to rest in the pull's own, so the tier is told a beat before the
      // face, as a deck's hit is. `restColor` is the stop without it
      colors: [...tiers],
      restColor: '#dfe6f2',
      restInPull: true,
      // Stopped in the rest colour, held a beat before the face shows
      poiseMs: 480,
      poiseSwell: 0.04,
      mosaicMs: 420,
      beamColor: '#7fe9ff',
      beamWidth: 46,
      beamMs: 900,
      // The light it throws up and down the stage, in stage heights
      beamWash: 0.9,
      // Fireworks over the cut
      fireworks: 5,
      fireworkSparks: 40,
      fireworkMs: 1300,
      fireworkGapMs: 420,
      fireworkReach: 0.22,
      // The pack waiting for its cut: the sky alone behind it, as the
      // reference has it; no rays, and no fireworks yet, they are the cut's
      sealRays: 0,
      sealRayReach: 5.5,
      sealRayAlpha: 0.1,
      sealBeatMs: 2200,
      sealFireworkMs: 0,
      // Lights rising through the stage after the cut: how many a second at
      // first, thinning out over this long
      streaks: 26,
      streakMs: 3200,
      // One turn of the waiting pack's rays, where there are any
      rayMs: 9000,
      kickMs: 260,
      kickSwell: 0.03,
      // Light on the metal from the cut to the faces, sweeping it as it turns
      glare: 0.45,
      // The landing: dust about each card and two lights running round its
      // edge, as the reference has it, and flakes of the pull's colour coming
      // down
      dust: 80,
      dustMs: 2200,
      glints: 2,
      confetti: 90,
      confettiMs: 3200,
      stars: 60,
      starColor: '#ffffff',
      starAlpha: 1,
      starSize: 1.5,
      starMs: 2600,
      starFadeMs: 420,
    },
  },
};
