import type { Battle, Beat, EffectOn, Fighter, ThingLeft, ThingTaken } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { breakItem } from '@axe/domain/rules5e/item-charges';
import type { ConditionGiven, ThingHad } from '@axe/domain/rules5e/rules-data';

const DAY_S = 24 * 60 * 60;

/** What a creature has of a name that may be struck and broken apart from it, where it has any. */
export function thingOf({ creature: { things = [] } }: Pick<Fighter, 'creature'>, name: string): ThingHad | undefined {
  return things.find((one) => one.name === name);
}

/** The hit points left to each of what a creature has of a name, one after another; those broken at nothing. */
export function thingsLeft(fighter: Fighter, name: string): readonly number[] {
  const had = thingOf(fighter, name);
  if (!had) return [];
  if (typeof had.back === 'object' && 'store' in had.back) return [had.hp - (fighter.used[had.back.store] ?? 0)];
  return fighter.things?.[name] ?? Array.from({ length: had.count ?? 1 }, () => had.hp);
}

/** Whether a creature has one of a name left that is not broken, for what it does with that. */
export function hasThing(fighter: Fighter, name: string): boolean {
  return thingsLeft(fighter, name).some((hp) => hp > 0);
}

/** Which of the things of a creature an effect is laid by, where it is one. */
export function thingTaken({ thing }: EffectOn): ThingTaken | undefined {
  return thing && 'of' in thing ? thing : undefined;
}

/** Those a creature has under what an action of its of a name laid on them. */
export function laidOn({ fighters }: Battle, { id }: Fighter, name: string): Fighter[] {
  return fighters.filter(({ effects }) => effects.some((one) => one.from === id && one.name === name));
}

/** Whether a creature has anybody under what an action of its of a name laid on that one. */
export function hasLaid(battle: Battle, fighter: Fighter, name: string): boolean {
  return laidOn(battle, fighter, name).length > 0;
}

/**
 * Puts an end to all an action of a creature of a name laid on anybody, or on one alone, the creature letting go of them
 * by it.
 */
export function letGoOf({ fighters }: Battle, { id }: Fighter, name: string, only?: string): Beat[] {
  const those = only === undefined ? fighters : fighters.filter((one) => one.id === only);
  return those.flatMap((one) => dropEffects(one, (effect) => effect.from === id && effect.name === name));
}

/** Whom one of the things of a creature holds, with what it lays on that one, where it holds anybody. */
export function heldByThing(
  battle: Battle,
  owner: Fighter,
  name: string,
  nth: number
): { who: Fighter; on: EffectOn } | undefined {
  for (const who of battle.fighters) {
    const on = who.effects.find((one) => {
      const taken = one.from === owner.id ? thingTaken(one) : undefined;
      return taken?.of === name && taken.nth === nth;
    });
    if (on) return { who, on };
  }
  return undefined;
}

/**
 * Which of the things of a name a creature has it takes hold of somebody with: the one it holds that one with already,
 * or else, of those that are not broken and hold nobody, the one with the most hit points left; nothing where there is
 * none.
 */
export function thingToHoldWith(battle: Battle, owner: Fighter, target: Fighter, name: string): number | undefined {
  const all = thingsLeft(owner, name).map((hp, nth) => ({ hp, nth, held: heldByThing(battle, owner, name, nth)?.who }));
  const had = all.find(({ held }) => held === target);
  if (had) return had.nth;
  const free = all.filter(({ hp, held }) => hp > 0 && !held);
  return free.sort((a, b) => b.hp - a.hp || a.nth - b.nth)[0]?.nth;
}

/**
 * What of a thing a condition one creature brings another is laid by (see `ConditionGiven.thing`): one of its own,
 * whole, or one of those the first has; nothing where it is laid by none, and null where the first has none free to lay
 * it by.
 */
export function thingToLayBy(
  battle: Battle,
  owner: Fighter | undefined,
  target: Fighter,
  { thing }: Pick<ConditionGiven, 'thing'>
): ThingLeft | ThingTaken | undefined | null {
  if (typeof thing !== 'string') return thing && { ...thing };
  const nth = owner && thingToHoldWith(battle, owner, target, thing);
  return nth === undefined ? null : { of: thing, nth };
}

/**
 * Has one of the things a creature has be left with so many hit points: one left with none holds nobody any more, and a
 * magic one that had as many left as its store told is gone for good.
 */
export function wearThing(battle: Battle, owner: Fighter, name: string, nth: number, hp: number): Beat[] {
  const had = thingOf(owner, name);
  if (had && typeof had.back === 'object' && 'store' in had.back) {
    owner.used[had.back.store] = had.hp - Math.max(0, hp);
    if (hp > 0) return [];
    const holds = heldByThing(battle, owner, name, nth);
    const freed = holds ? dropEffects(holds.who, (one) => one === holds.on) : [];
    return [...freed, ...breakItem(battle, owner, had.back.store, 'gone')];
  }
  owner.things = { ...owner.things, [name]: thingsLeft(owner, name).map((one, at) => (at === nth ? hp : one)) };
  if (hp > 0) return [];
  const held = heldByThing(battle, owner, name, nth);
  const back = thingOf(owner, name)?.back;
  if (typeof back === 'object' && 'days' in back)
    owner.awaits = { ...owner.awaits, [name]: { seconds: back.days * DAY_S } };
  return held ? dropEffects(held.who, (one) => one === held.on) : [];
}

/**
 * Has what of its own a creature had broken be whole again, as it comes back so: as its turn begins, of what is broken
 * alone; or as it finishes a rest, of what is damaged too.
 */
export function restoreThings(fighter: Fighter, when: 'turn' | 'rest'): Beat[] {
  const beats: Beat[] = [];
  for (const [name, left] of Object.entries(fighter.things ?? {})) {
    const had = thingOf(fighter, name);
    if (had?.back !== when) continue;
    const whole = left.map((hp) => (when === 'rest' || hp <= 0 ? had.hp : hp));
    const count = left.filter((hp, nth) => hp !== whole[nth]).length;
    if (count < 1) continue;
    keepLeft(fighter, name, whole);
    beats.push({ is: 'thingBack', who: fighter.id, name, count });
  }
  return beats;
}

/**
 * Has what a creature takes days to make anew be whole again once it has nothing left to wait for (see
 * `Fighter.awaits`).
 */
export function remakeThings(fighter: Fighter): Beat[] {
  const made = Object.keys(fighter.things ?? {}).filter(
    (name) => typeof thingOf(fighter, name)?.back === 'object' && !hasThing(fighter, name) && !fighter.awaits?.[name]
  );
  return made.map((name): Beat => {
    const count = thingsLeft(fighter, name).length;
    keepLeft(fighter, name, undefined);
    return { is: 'thingBack', who: fighter.id, name, count };
  });
}

/** Keeps how much is left of each of the things of a name a creature has, or nothing where all of them are whole. */
function keepLeft(fighter: Fighter, name: string, left: readonly number[] | undefined): void {
  const others = Object.entries(fighter.things ?? {}).filter(([one]) => one !== name);
  const whole = thingOf(fighter, name)?.hp;
  const kept = left?.some((hp) => hp !== whole) ? [...others, [name, left] as const] : others;
  fighter.things = kept.length > 0 ? Object.fromEntries(kept) : undefined;
}
