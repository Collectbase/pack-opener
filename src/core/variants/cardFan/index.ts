import type {VariantContext, VariantInstance, VariantModule} from '../types';
import {PRESETS} from './presets';
import {CardFanScene} from './scene';

/** One pack blown apart into card backs, which come back onto the table to be turned over by hand. */
export const cardFan: VariantModule = {
  id: 'cardFan',
  presets: PRESETS,
  defaultPreset: 'hand',
  create({app, texture, options, emit}: VariantContext): VariantInstance {
    return new CardFanScene(app, texture, options, emit);
  },
};

export default cardFan;
