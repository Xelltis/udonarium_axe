import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, isImprisoned } from '@axe/domain/rules5e/battle';
import type { Footing } from '@axe/domain/rules5e/battle-ground';
import { bringBack, dropEffects } from '@axe/domain/rules5e/conditions';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { spellInWay } from '@axe/domain/rules5e/rules-data';

/**
 * What holds one a spell imprisoned: the spell, the way it was cast, whose component it is kept by, and in words what
 * is to end it, where its caster said so.
 */
export interface Imprisonment {
  readonly spell: string;
  readonly way?: string;
  readonly words?: string;
}

/** An effect that imprisons the one it is on. */
type Bound = EffectOn & { bound: Imprisonment };

const PRISON_ID = /^prison:(.+)$/;

/** The name the prison of somebody goes by as a target, with the component it was made with. */
export function prisonIdOf(who: string): string {
  return `prison:${who}`;
}

/** Whom the prison a name is of holds; nothing for the name of anything else. */
export function prisonerOfId(id: string): string | undefined {
  return PRISON_ID.exec(id)?.[1];
}

/** What imprisons a creature, where anything does. */
export function imprisonmentOn({ effects }: Pick<Fighter, 'effects'>): Bound | undefined {
  return effects.find((one): one is Bound => one.bound !== undefined);
}

/** What imprisons those a spell takes hold of, where it is one that does: with the words of what is to end it. */
export function imprisonedBy(spell: Spell, way: string | undefined, words = ''): Imprisonment | undefined {
  if (!spell.endsWhen) return undefined;
  const said = words.trim();
  return { spell: spell.id, ...(way ? { way } : {}), ...(said ? { words: said } : {}) };
}

/** Tells of what is to end the spell that has just imprisoned somebody, as its caster said. */
export function tellOfEnding(battle: Battle, caster: Fighter, bound: Imprisonment | undefined): Beat[] {
  if (!bound?.words) return [];
  const { spell, words } = bound;
  return battle.fighters
    .filter(({ effects }) => effects.some((one) => one.bound === bound))
    .map((one): Beat => ({ is: 'said', who: caster.id, to: one.id, name: spell, words, ends: true }));
}

/** Frees one a spell imprisoned, back from wherever that had it. */
export function release(battle: Battle, fighter: Fighter): Beat[] {
  if (!isImprisoned(fighter)) return [];
  return [...dropEffects(fighter, ({ bound }) => bound !== undefined), ...bringBack(battle, fighter)];
}

/** Frees those a caster imprisoned with the component a way of a spell takes, as it is cast that way again. */
export function freeTheLast(battle: Battle, caster: Fighter, spell: Spell, way: string | undefined): Beat[] {
  if (!spell.freesTheLast) return [];
  return battle.fighters.flatMap((one) => {
    const on = imprisonmentOn(one);
    const isSame = on?.from === caster.id && on.bound.spell === spell.id && on.bound.way === way;
    return isSame ? release(battle, one) : [];
  });
}

/**
 * Where what imprisons a creature may be got at, for magic to be turned on: where it was shut in, unless that is
 * nowhere in the world, and the component it was made with, which is with whoever made it.
 */
export function placesOfPrison(battle: Battle, prisoner: Fighter): Footing[] {
  const on = imprisonmentOn(prisoner);
  if (!on) return [];
  const caster = fighterOf(battle, on.from);
  const kept = caster && !caster.gone ? [caster] : [];
  const spell = battle.spellOf(on.bound.spell);
  const isElsewhere = spell !== undefined && spellInWay(spell, on.bound.way).prisonElsewhere === true;
  return isElsewhere && kept.length > 0 ? kept : [prisoner, ...kept];
}

/** Ends what imprisons somebody by magic of a level turned on the prison: only by magic as high as the spell says. */
export function breakPrison(battle: Battle, level: number, id: string): Beat[] {
  const prisoner = fighterOf(battle, prisonerOfId(id) ?? '');
  const on = prisoner && imprisonmentOn(prisoner);
  if (!prisoner || !on || level < leastToBreak(battle, on.bound)) return [];
  return release(battle, prisoner);
}

/** The lowest level of magic that ends what imprisons somebody. */
export function leastToBreak(battle: Battle, { spell }: Imprisonment): number {
  return battle.spellOf(spell)?.dispelledFrom ?? 0;
}
