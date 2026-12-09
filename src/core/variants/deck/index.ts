import type {VariantContext, VariantInstance, VariantModule} from '../types';
import {PRESETS} from './presets';
import {DeckScene} from './scene';

/**
 * The `deck` mechanic: the whole purchase opens on one stage as a grid of
 * card backs that spin in changing colours, stop on their tier's and turn
 * over into their cards, each in a moment of its own. `DeckScene` does the
 * drawing; this file is only the declaration that makes it a variant.
 */
export const deck: VariantModule = {
  id: 'deck',
  presets: PRESETS,
  defaultPreset: 'neon',
  create({app, texture, options, emit}: VariantContext): VariantInstance {
    return new DeckScene(app, texture, options, emit);
  },
};

export default deck;
