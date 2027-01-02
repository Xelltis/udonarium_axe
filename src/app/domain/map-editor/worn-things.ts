import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf, bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import type { FurnishingId } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { AGED_MODELS } from '@axe/domain/tabletop/dungeon/dungeon-models';
import { FURNISHING_MODELS } from '@axe/domain/tabletop/dungeon/furnishing-models';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';

/** The furniture that comes both new and as it is after long years, by the models of either. */
const NEW_AND_AGED = (Object.entries(AGED_MODELS) as [FurnishingId, string][]).flatMap(([piece, aged]) => {
  const fresh = FURNISHING_MODELS[piece];
  return fresh ? [{ fresh: fresh as string, aged }] : [];
});

/**
 * A piece of furniture as it is after long years, what burned on it out, or as it was new and lit; the same one where
 * it comes in one alone.
 */
export function wornAs(thing: SceneThing, isAged: boolean): SceneThing {
  const name = bundledNameOf(thing.look.model);
  const pair = NEW_AND_AGED.find(({ fresh, aged }) => name === (isAged ? fresh : aged));
  const model = placeableModelOf(pair?.fresh ?? name);
  if (!model) return thing;
  const { light } = bundledThing(model, thing.look.name).look;
  if (!pair && !light.enabled) return thing;
  // A light is put out and lit again as it was given: one a hand changed keeps its colour and how far it goes.
  const own = thing.look.light.dimRadius > 0 ? thing.look.light : light;
  return {
    ...thing,
    look: {
      ...thing.look,
      ...(pair ? { model: isAged ? pair.aged : pair.fresh } : {}),
      light: light.enabled ? { ...own, enabled: !isAged } : thing.look.light,
    },
  };
}
