import type { BoonGiven, Spell } from '@axe/domain/rules5e/rules-data';

type Say = (key: string, params?: Record<string, unknown>) => string;

const GROUP = 'feature.dungeonRun.rules';

/** What the names of kinds of creature and of damage, and of things, are asked of. */
export interface PlaceNames {
  readonly kinds: (of: readonly string[]) => string;
  readonly harm: (of: string) => string;
  readonly thing: (of: string) => string;
}

/**
 * What a spell laid on a place does there besides what is told of any: whom it tells of those who come, what it lets
 * nothing of over its edge, what it makes of the ground, what it needs, and what its caster names as it is cast.
 */
export function placeWords(t: Say, spell: Spell): string[] {
  const said = (key: string, params: Record<string, unknown> = {}): string =>
    t(`${GROUP}.casting.place.${key}`, params);
  const { alarms, sanctum, smooths, needsLand, namesKinds, namesHarm, clearToSide, wearies, circle, summon } = spell;
  return [
    alarms ? said(`alarms.${alarms}`) : '',
    ...(sanctum ?? []).map((ward) => said(`sanctum.${ward}`)),
    smooths ? said('smooths') : '',
    needsLand ? said(`needsLand.${needsLand}`) : '',
    circle?.hallowed ? said('hallowed') : '',
    namesKinds ? said('namesKinds') : '',
    namesHarm ? said(`namesHarm.${namesHarm.how}`) : '',
    clearToSide ? said('clearToSide') : '',
    summon?.paid ? said('paid', { gold: summon.paid }) : '',
    wearies ? said('wearies') : '',
  ];
}

/** What a boon does for how one is spoken with and taken for, and with what a wish or a mark has left on them. */
export function linkWords(t: Say, boon: BoonGiven, names: PlaceNames): string[] {
  const said = (key: string, params: Record<string, unknown> = {}): string => t(`${GROUP}.boon.${key}`, params);
  const { tongues, linked, truthful, seems, melded, worn, forgets, recalls, vulnerableTo, stows, strays } = boon;
  return [
    typeof tongues === 'string' ? said(`tongues.${tongues}`) : '',
    Array.isArray(tongues) ? said('tongues.kinds', { kinds: names.kinds(tongues) }) : '',
    linked ? said('linked') : '',
    truthful ? said('truthful') : '',
    seems ? said('seems', { kind: names.kinds([seems]) }) : '',
    melded ? said('melded') : '',
    worn ? said('worn') : '',
    forgets?.length ? said('forgets', { spells: forgets.map(names.thing).join('、') }) : '',
    recalls ? said('recalls', { what: names.thing(recalls) }) : '',
    vulnerableTo?.length ? said('vulnerableTo', { kinds: vulnerableTo.map(names.harm).join('、') }) : '',
    boon.veils?.some(({ divination }) => divination) ? said('veiled') : '',
    stows ? said('stows', { pounds: stows }) : '',
    strays ? said('strays', { dice: strays.dice, kind: names.harm(strays.type) }) : '',
  ];
}

/** What a way of casting is called that is told by what it is of: goods, a kind of damage, or how wide it is. */
export function wayOfThing(
  t: Say,
  way: string,
  names: PlaceNames & { readonly good: (of: string) => string }
): string | null {
  const [, sort = '', of = ''] = /^(creation|wish-resist|growth)-(.+)$/.exec(way) ?? [];
  if (sort === 'wish-resist') return t('feature.dungeonRun.hand.way.resistTo', { kind: names.harm(of) });
  if (sort === 'growth') return t('feature.dungeonRun.hand.way.radius', { feet: Number(of) });
  return sort === 'creation' && of !== 'else' ? names.good(of) : null;
}
