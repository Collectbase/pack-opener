import type {VariantModule} from './types';
import {burst} from './burst';
import {carousel} from './carousel';
import {royalSlice} from './royalSlice';
import {climb} from './climb';
import {deck} from './deck';
import {cardFan} from './cardFan';
import {slice} from './slice';

/**
 * Every mechanic the package knows. A new animation style registers here;
 * the engine and the wrappers change only for a command their handle does
 * not offer yet (see `VariantInstance`).
 */
export const VARIANTS: Record<string, VariantModule> = {
  [slice.id]: slice,
  [burst.id]: burst,
  [carousel.id]: carousel,
  [royalSlice.id]: royalSlice,
  [climb.id]: climb,
  [deck.id]: deck,
  [cardFan.id]: cardFan,
};

export const DEFAULT_VARIANT = slice.id;

export const variantOf = (name?: string): VariantModule =>
  (name && VARIANTS[name]) || VARIANTS[DEFAULT_VARIANT];

export type {VariantContext, VariantInstance, VariantModule} from './types';
