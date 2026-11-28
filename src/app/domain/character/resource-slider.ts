import { DataElement, DataElementAttribute } from '@axe/domain/data/data-element';

/** The span a resource's slider runs over, from its lowest to its highest. */
export interface ResourceSliderRange {
  min: number;
  max: number;
}

/**
 * Whether a resource is moved with a slider, in its sheet and in the popup over its piece, as well
 * as typed.
 *
 * A resource that says `true` or `false` of its own has its way. One that says nothing, as every
 * field an older version saved, follows the room, which shows none unless it chose otherwise.
 */
export function showsResourceSlider(element: DataElement, roomDefault = false): boolean {
  if (!element.isNumberResource) return false;
  const own = element.getAttribute(DataElementAttribute.RESOURCE_SLIDER);
  if (own === 'true') return true;
  if (own === 'false') return false;
  return roomDefault;
}

/**
 * The span a slider over what is left of a resource runs: from the lowest it may fall to, 0 where
 * none is set, up to its maximum.
 *
 * There is nothing to slide over while the maximum is not a number above that lowest point, and
 * then there is no slider.
 */
export function resourceSliderRange(lowest: string, highest: string): ResourceSliderRange | null {
  if (highest.trim() === '') return null;
  const max = Number(highest);
  const min = lowest.trim() === '' ? 0 : Number(lowest);
  if (!Number.isFinite(max) || !Number.isFinite(min) || max <= min) return null;
  return { min, max };
}

/**
 * What is left of a resource after one step up or down from a button beside it.
 *
 * A step never carries it past the span its slider runs over: at the top it stays, and at the
 * bottom. What already stands outside the span, typed there on purpose, is stepped as it is and
 * comes back toward the span, never further out. With no span to keep to, it is stepped freely.
 */
export function steppedResourceValue(current: number, by: 1 | -1, span: ResourceSliderRange | null): number {
  const held = Number.isFinite(current) ? current : 0;
  if (!span) return held + by;
  if (by > 0 && held >= span.max) return held;
  if (by < 0 && held <= span.min) return held;
  return held + by;
}
