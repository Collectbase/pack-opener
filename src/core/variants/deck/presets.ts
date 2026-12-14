import type {ResolvedOptions} from '../../config/types';
import {FONT} from '../climb/font';
import {PRESETS as SLICE_PRESETS} from '../slice/presets';

/**
 * `neon` is the deck as designed: seven tier colours from grey to violet for
 * the backs to cycle through, a short reel, and a hold before every turn —
 * half a second for an ordinary card, a second and a half for a hit.
 *
 * The shared groups — the card, its glows, the stage — are the slice's, as
 * the climb's are: one back alone is the size of the pack `slice` shows.
 */
const base = SLICE_PRESETS.classic;

export const PRESETS: Record<
  'neon',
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
    | 'climb'
  >
> = {
  neon: {
    // A card whose artwork has not come yet (the player skipped ahead of it) is a quiet dark slab, not white paper
    theme: {
      ...base.theme,
      cardBack: {...base.theme.cardBack, top: '#2b2e35', mid: '#353942', bottom: '#24272d', sheen: 'rgba(255,255,255,0.08)', line: 'transparent', emblem: 'transparent'},
    },
    motion: base.motion,
    layout: base.layout,
    performance: base.performance,
    deck: {
      count: 1,
      // Lowest tier first: common, uncommon, rare, epic, legendary, grail, mythic
      cycleColors: ['#b4b7bc', '#97d926', '#0da7f2', '#df203c', '#f2830d', '#f2b50d', '#9573f2'],
      raster: true,
      soldColor: '#16a34a',
      priceColor: '#ffffff',
      vaultedLabel: 'Vaulted',
      vaultedColor: '#6d717e',
      fanByPrice: true,
      price: {prefix: '$', suffix: '', decimals: 2},
      font: FONT,
      introMs: 500,
      spinMs: 900,
      reelMinMs: 3000,
      reelMaxMs: 5000,
      stopStaggerMs: 120,
      flipStaggerMs: 260,
      holdMs: 550,
      hitHoldMs: 1500,
      hitCharge: true,
      hitChargeSpeed: 1,
      hitChargeCounter: false,
      hitChargeDot: true,
      hitRingSpeed: 1,
      hitFlash: true,
      hitShake: 1,
      rasterFlash: true,
      rollUpMs: 0,
    },
  },
};
