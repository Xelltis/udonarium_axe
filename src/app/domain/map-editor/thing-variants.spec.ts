import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { asVariant, variantsOf } from '@axe/domain/map-editor/thing-variants';
import { type PlaceableModel, placeableModelOf } from '@axe/domain/tabletop/placeable-models';

const nameOf = ({ id }: PlaceableModel) => `the ${id}`;
const model = (id: string) => placeableModelOf(id)!;
const thing = (id: string): SceneThing => ({ ...bundledThing(model(id), nameOf(model(id))), id, x: 3, y: 4, lift: 1 });

describe('the variants a thing comes in', () => {
  it('are the other colours of an awning and the other states of a mast, itself among them', () => {
    expect(variantsOf([thing('prop_awningGreen')]).map(({ id }) => id)).toEqual([
      'prop_awningGreen',
      'prop_awningStripe',
      'prop_awningNavy',
    ]);
    expect(variantsOf([thing('prop_mastSails'), thing('prop_mast')])).toHaveLength(3);
  });

  it('are none for what comes in one alone, for things of different kinds, and for no thing', () => {
    expect(variantsOf([thing('prop_bed')])).toEqual([]);
    expect(variantsOf([thing('prop_awningGreen'), thing('prop_mast')])).toEqual([]);
    expect(variantsOf([])).toEqual([]);
  });

  it('stand where it stood, as much larger as it was made, by their own name unless it was given one', () => {
    const was = { ...thing('prop_awningGreen'), width: 1.1, turn: 90 };
    const now = asVariant(was, model('prop_awningNavy'), nameOf);
    expect(now).toMatchObject({ id: was.id, x: 3, y: 4, lift: 1, turn: 90, width: 1.1 });
    expect([now.look.model, now.look.name]).toEqual(['prop_awningNavy', 'the prop_awningNavy']);
    const named = { ...was, look: { ...was.look, name: 'Hers' } };
    expect(asVariant(named, model('prop_awningStripe'), nameOf).look.name).toBe('Hers');
    const mast = asVariant(thing('prop_mastFurled'), model('prop_mast'), nameOf);
    expect(mast.width).toBeCloseTo(bundledThing(model('prop_mast'), '').width, 5);
  });
});
