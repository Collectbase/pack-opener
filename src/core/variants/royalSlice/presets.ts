import type {ResolvedOptions} from '../../config/types';
import {PRESETS as CAROUSEL_PRESETS} from '../carousel/presets';
import {PRESETS as SLICE_PRESETS} from '../slice/presets';

/**
 * `showdown` is the carousel's choosing put in front of the slice's cut, timed
 * off the reference it was built from: the ring, a pack picked and carried to
 * the lower third of a starry stage, the seal cut under a beam that crosses
 * the whole stage, and a card that rises face down, whirls through a run of
 * colours until it stops on the pull's, and comes apart in squares over its
 * artwork.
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

export const PRESETS: Record<
  'showdown',
  Omit<ResolvedOptions, 'variant' | 'preset' | 'assets' | 'sound' | 'charge' | 'burst'>
> = {
  showdown: {
    theme: {
      ...slice.theme,
      // A printed back in bright metal: the whirl tints it, so it is kept
      // neutral — a mid grey the tint turns into a deep colour, under a print
      // left white to stay bright on it
      cardBack: {
        top: '#e9eef7',
        mid: '#a9b4c7',
        bottom: '#727d94',
        sheen: 'rgba(255,255,255,0.6)',
        line: 'rgba(255,255,255,0.75)',
        emblem: 'rgba(255,255,255,0.95)',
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
      // No saturated red among them: it is the colour a flash is least safe in
      colors: ['#dfe6f2', '#a13dff', '#1fe07a', '#12b4ff', '#ffb01f', '#ff7ac8'],
      // The top tipped away while it turns, radians
      tilt: 0.22,
      // Stopped on the pull's colour, held a beat before it comes apart
      poiseMs: 480,
      poiseSwell: 0.04,
      mosaicColumns: 12,
      mosaicRows: 16,
      mosaicMs: 420,
      mosaicFlash: 0.22,
      beamColor: '#7fe9ff',
      beamWidth: 46,
      beamMs: 900,
      // The light it throws up and down the stage, in stage heights
      beamWash: 0.9,
      // Fireworks over the cut, and the pull's own round the card as it lands
      fireworks: 5,
      fireworkSparks: 40,
      fireworkMs: 1300,
      fireworkGapMs: 420,
      fireworkReach: 0.22,
      landBursts: 6,
      // The pack waiting for its cut: rays breathing out from behind it, a
      // firework over it now and then
      sealRays: 14,
      sealRayReach: 5.5,
      sealRayAlpha: 0.1,
      sealBeatMs: 2200,
      sealFireworkMs: 2600,
      // Lights rising through the stage after the cut: how many a second at
      // first, thinning out over this long
      streaks: 26,
      streakMs: 3200,
      // The sparks about the whirling card: how many, how far out in card
      // widths, and one lap of them
      orbitSparks: 42,
      orbitRadius: 0.95,
      orbitMs: 2400,
      // The card's light stays on the card: a glow that only just clears its
      // edges, easing between colours over `roomFadeMs`, and no rays — the
      // stage itself never changes colour
      auraSize: 2.3,
      auraAlpha: 0.5,
      roomFadeMs: 260,
      rays: 0,
      rayReach: 2.2,
      rayAlpha: 0.05,
      rayMs: 9000,
      kickMs: 260,
      kickSwell: 0.03,
      // The landing: a wave out from the card and flakes of the pull's
      // colour coming down
      shockMs: 700,
      shockReach: 2.6,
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
