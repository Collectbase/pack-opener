import type {VariantContext, VariantInstance, VariantModule} from '../types';
import {PRESETS} from './presets';
import {RoyalSliceScene} from './scene';

/** A pack picked off a ring, then cut open: the carousel's choosing and the slice's cut. */
export const royalSlice: VariantModule = {
  id: 'royalSlice',
  presets: PRESETS,
  defaultPreset: 'showdown',
  create({app, texture, options, emit}: VariantContext): VariantInstance {
    return new RoyalSliceScene(app, texture, options, emit);
  },
};

export default royalSlice;
