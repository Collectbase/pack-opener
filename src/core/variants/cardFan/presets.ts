import type {ResolvedOptions} from '../../config/types';
import {FONT} from '../climb/font';
import {PRESETS as DECK_PRESETS} from '../deck/presets';
import {PRESETS as SLICE_PRESETS} from '../slice/presets';

/**
 * `hand`: a purchase dealt out of one pack and turned over by the player.
 * The shared groups are the slice's; the tiers' colours are the deck's, so a
 * rarity is lit the same in both.
 */
const base = SLICE_PRESETS.classic;
const deckTiers = DECK_PRESETS.neon.deck?.cycleColors;
if (!deckTiers) {
  throw new Error('cardFan: the deck preset has no tier colours to light the cards in');
}

export const PRESETS: Record<
  'hand',
  Omit<
    ResolvedOptions,
    | 'variant'
    | 'preset'
    | 'assets'
    | 'sound'
    | 'interaction'
    | 'hint'
    | 'slice'
    | 'charge'
    | 'burst'
    | 'carousel'
    | 'royalSlice'
    | 'climb'
    | 'deck'
  >
> = {
  hand: {
    theme: {
      ...base.theme,
      // The back of a host that sends none
      cardBack: {
        top: '#33407a',
        mid: '#1d2550',
        bottom: '#11163a',
        sheen: 'rgba(255,255,255,0.14)',
        line: 'rgba(255,255,255,0.3)',
        emblem: 'rgba(255,255,255,0.75)',
      },
      cornerRadius: 10,
    },
    motion: base.motion,
    layout: {
      ...base.layout,
      pack: {widthRatio: 0.6, heightRatio: 0.56, offsetY: 0, anchor: 'stage'},
      card: {...base.layout.card, aspect: 0.7},
    },
    performance: base.performance,
    cardFan: {
      count: 5,
      price: {prefix: '$', suffix: '', decimals: 2},
      font: FONT,
      tierColors: [...deckTiers],
      lay: 'auto',
      chargeMs: 620,
      burstMs: 460,
      hushMs: 220,
      returnMs: 640,
      returnStaggerMs: 95,
      flipMs: 560,
      hitHoldMs: 420,
      openStaggerMs: 190,
      dimColor: '#05060f',
      sealDim: 0.5,
      burstDim: 0.86,
      tableDim: 0.5,
      sparks: 1,
      shake: 1,
      flash: 0.9,
      holo: 0.8,
      zoom: true,
      zoomWhenDone: true,
    },
  },
};
