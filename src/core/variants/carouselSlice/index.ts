import type {VariantContext, VariantInstance, VariantModule} from '../types';
import {PRESETS} from './presets';
import {CarouselSliceScene} from './scene';

/** A pack picked off a ring, then cut open: the carousel's choosing and the slice's cut. */
export const carouselSlice: VariantModule = {
  id: 'carouselSlice',
  presets: PRESETS,
  defaultPreset: 'showdown',
  create({app, texture, options, emit}: VariantContext): VariantInstance {
    return new CarouselSliceScene(app, texture, options, emit);
  },
};

export default carouselSlice;
