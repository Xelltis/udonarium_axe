import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledModelOf, bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { type PlaceableModel, placeableModelOf } from '@axe/domain/tabletop/placeable-models';

/**
 * The models that are one thing in another colour or state, each list of them one thing: awnings by their cloth, a mast
 * by its sails, a flag by what is on it.
 */
const SAME_THING: readonly (readonly string[])[] = [
  ['prop_awningGreen', 'prop_awningStripe', 'prop_awningNavy'],
  ['prop_mastFurled', 'prop_mastSails', 'prop_mast'],
  ['prop_flagSkull', 'prop_flagPlain'],
];

/**
 * The models all of several things may be had as in place of what they are, the ones they are among them; none where
 * they are of different things.
 */
export function variantsOf(things: readonly SceneThing[]): readonly PlaceableModel[] {
  const ids = things.map(({ look }) => bundledModelOf(look.model)?.id ?? '');
  const same = SAME_THING.find((models) => models.includes(ids[0]));
  return same && ids.every((id) => same.includes(id)) ? same.map((id) => placeableModelOf(id)!) : [];
}

/**
 * A thing had as another of its variants: where it stands, as much larger or smaller than it is made as it was, and
 * called by the name of that one unless it was given one of its own.
 */
export function asVariant(
  thing: SceneThing,
  as: PlaceableModel,
  nameOf: (model: PlaceableModel) => string
): SceneThing {
  const was = bundledModelOf(thing.look.model);
  if (!was || was.id === as.id) return thing;
  const [from, to] = [bundledThing(was, nameOf(was)), bundledThing(as, nameOf(as))];
  const isOwnName = thing.look.name !== from.look.name;
  return {
    ...thing,
    width: (to.width * thing.width) / from.width,
    depth: (to.depth * thing.depth) / from.depth,
    look: {
      ...thing.look,
      model: to.look.model,
      height: (to.look.height * thing.look.height) / from.look.height,
      name: isOwnName ? thing.look.name : to.look.name,
    },
  };
}
