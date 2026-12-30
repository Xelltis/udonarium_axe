import { BUNDLED_LIGHT_MODELS, bundledMapModelName } from '@axe/core/storage/bundled-models';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledModelOf, isWall } from '@axe/domain/map-editor/thing-catalogue';
import { isKitWall } from '@axe/domain/map-editor/thing-look';
import type { PlaceableModelGroup } from '@axe/domain/tabletop/placeable-models';
import { DoorStyle } from '@axe/domain/tabletop/terrain';

/** The kinds the things of a map are listed by, in the order they are listed in. */
export const THING_KINDS = [
  'wall',
  'door',
  'furnishing',
  'nature',
  'settlement',
  'town',
  'battlefield',
  'light',
  'other',
] as const;

export type ThingKind = (typeof THING_KINDS)[number];

const OF_GROUP: Readonly<Partial<Record<PlaceableModelGroup, ThingKind>>> = {
  furnishing: 'furnishing',
  nature: 'nature',
  settlement: 'settlement',
  town: 'town',
  battlefield: 'battlefield',
};

/** The kind a thing is listed under: what it is drawn as, and where that says nothing, what it does. */
export function kindOfThing(thing: SceneThing): ThingKind {
  if (thing.look.doorStyle !== DoorStyle.NONE) return 'door';
  if (isKitWall(thing) || isWall(thing)) return 'wall';
  const bundled = bundledModelOf(thing.look.model);
  if (bundled) return OF_GROUP[bundled.group] ?? 'other';
  const model = bundledMapModelName(thing.look.model) ?? thing.look.model;
  if (model in BUNDLED_LIGHT_MODELS) return 'light';
  if (/^aged_/.test(model)) return 'furnishing';
  return thing.look.light.enabled ? 'light' : 'other';
}

/** The things of one name among those of a kind. */
export interface NamedThings {
  readonly name: string;
  readonly things: readonly SceneThing[];
}

/** The things of a map of one kind, by their names. */
export interface ThingsOfKind {
  readonly kind: ThingKind;
  readonly count: number;
  readonly names: readonly NamedThings[];
}

/** The things of a map gathered by kind and by name, the kinds in their own order and the names in the reader's. */
export function thingsByKind(things: readonly SceneThing[], compare: (a: string, b: string) => number): ThingsOfKind[] {
  const gathered = new Map<ThingKind, Map<string, SceneThing[]>>();
  for (const thing of things) {
    const kind = kindOfThing(thing);
    const names = gathered.get(kind) ?? new Map<string, SceneThing[]>();
    gathered.set(kind, names);
    const { name } = thing.look;
    const alike = names.get(name);
    if (alike) alike.push(thing);
    else names.set(name, [thing]);
  }
  return THING_KINDS.flatMap((kind) => {
    const names = gathered.get(kind);
    if (!names) return [];
    const listed = [...names]
      .map(([name, held]): NamedThings => ({ name, things: held }))
      .sort((a, b) => compare(a.name, b.name));
    return [{ kind, count: listed.reduce((sum, { things: held }) => sum + held.length, 0), names: listed }];
  });
}
