import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { resourceSliderRange, showsResourceSlider, steppedResourceValue } from '@axe/domain/character/resource-slider';
import { DataElement, DataElementAttribute, DataElementType } from '@axe/domain/data/data-element';

function resource(attributes: Record<string, string> = {}): DataElement {
  const element = DataElement.create('HP', 20, { type: DataElementType.NUMBER_RESOURCE, ...attributes });
  element.currentValue = 12;
  return element;
}

describe('showsResourceSlider', () => {
  it('shows a slider on a resource set to have one', () => {
    expect(showsResourceSlider(resource({ [DataElementAttribute.RESOURCE_SLIDER]: 'true' }))).toBe(true);
  });

  it('shows none on a resource an older version saved, which knows nothing of the setting', () => {
    expect(showsResourceSlider(resource())).toBe(false);
  });

  it('shows none for a setting left empty', () => {
    expect(showsResourceSlider(resource({ [DataElementAttribute.RESOURCE_SLIDER]: '' }))).toBe(false);
  });

  it('shows one on a resource that says nothing of its own where the room gives every resource one', () => {
    expect(showsResourceSlider(resource(), true)).toBe(true);
    expect(showsResourceSlider(resource({ [DataElementAttribute.RESOURCE_SLIDER]: '' }), true)).toBe(true);
  });

  it('keeps a resource set to have none without one, whatever the room gives', () => {
    expect(showsResourceSlider(resource({ [DataElementAttribute.RESOURCE_SLIDER]: 'false' }), true)).toBe(false);
  });

  it('keeps a resource set to have one with it where the room gives none', () => {
    expect(showsResourceSlider(resource({ [DataElementAttribute.RESOURCE_SLIDER]: 'true' }), false)).toBe(true);
  });

  it('shows none on a field that is not a resource, whatever it is set to', () => {
    const note = DataElement.create('memo', 'text', { [DataElementAttribute.RESOURCE_SLIDER]: 'true' });

    expect(showsResourceSlider(note)).toBe(false);
    expect(showsResourceSlider(note, true)).toBe(false);
  });

  it('keeps the setting through a save and a load', () => {
    const saved = resource({ [DataElementAttribute.RESOURCE_SLIDER]: 'true' });
    const xml = ObjectSerializer.instance.toXml(saved);
    saved.destroy();
    ObjectStore.instance.clearDeleteHistory();

    const loaded = ObjectSerializer.instance.parseXml(xml) as DataElement;

    expect(showsResourceSlider(loaded)).toBe(true);
    expect(Number(loaded.currentValue)).toBe(12);
  });
});

describe('resourceSliderRange', () => {
  it('runs from 0 to the maximum where no lowest point is set', () => {
    expect(resourceSliderRange('', '20')).toEqual({ min: 0, max: 20 });
  });

  it('runs from the lowest point set, below 0 as well', () => {
    expect(resourceSliderRange('-5', '20')).toEqual({ min: -5, max: 20 });
  });

  it('has nothing to run over without a maximum', () => {
    expect(resourceSliderRange('', '')).toBeNull();
  });

  it('has nothing to run over with a maximum that is not a number', () => {
    expect(resourceSliderRange('', 'many')).toBeNull();
  });

  it('has nothing to run over with a maximum no higher than the lowest point', () => {
    expect(resourceSliderRange('10', '10')).toBeNull();
    expect(resourceSliderRange('', '0')).toBeNull();
  });
});

describe('steppedResourceValue', () => {
  const span = { min: 0, max: 20 };

  it('moves what is left one step up or down inside the span', () => {
    expect(steppedResourceValue(12, 1, span)).toBe(13);
    expect(steppedResourceValue(12, -1, span)).toBe(11);
  });

  it('stays at the top and at the bottom of the span', () => {
    expect(steppedResourceValue(20, 1, span)).toBe(20);
    expect(steppedResourceValue(0, -1, span)).toBe(0);
    expect(steppedResourceValue(-5, -1, { min: -5, max: 20 })).toBe(-5);
  });

  it('brings back toward the span what was typed outside it, and takes it no further out', () => {
    expect(steppedResourceValue(25, -1, span)).toBe(24);
    expect(steppedResourceValue(25, 1, span)).toBe(25);
    expect(steppedResourceValue(-3, 1, span)).toBe(-2);
    expect(steppedResourceValue(-3, -1, span)).toBe(-3);
  });

  it('steps freely where there is no span to keep to, and from nought where what is left is no number', () => {
    expect(steppedResourceValue(7, 1, null)).toBe(8);
    expect(steppedResourceValue(0, -1, null)).toBe(-1);
    expect(steppedResourceValue(Number.NaN, 1, span)).toBe(1);
  });
});
