import type { Battle, Fighter, Readied } from '@axe/domain/rules5e/battle';
import type { Creature, CreatureAction, SpellKnown, SpellsAction } from '@axe/domain/rules5e/rules-data';

/** What somebody casts the spells it prepares by. */
type Preparing = SpellsAction & Required<Pick<SpellsAction, 'readies'>>;

/** What somebody casts the spells it prepares by, by each of its callings that lets it change them after a long rest. */
function castingsOf({ actions = [] }: Creature): Preparing[] {
  return actions.filter((one): one is Preparing => one.kind === 'spells' && !!one.readies);
}

/** One of the spells of a creature with another in its place, which is cast as the first was: by its slots, or without. */
function takingPlace({ as: _, slot, ...one }: SpellKnown, { slot: at, ...come }: SpellKnown): SpellKnown {
  return { ...one, ...come, ...(slot === undefined ? {} : { slot: at ?? slot }) };
}

/**
 * The same creature with a spell it has ready by a calling given up for another, or as it is where it has not the one or
 * has the other: out of whatever slots it casts the spells of that calling, it has the other among them.
 */
function exchanged(creature: Creature, gone: string, come: SpellKnown, calling?: string): Creature {
  const isIn = (one: SpellsAction, id: string): boolean => one.spells.some(({ spell }) => spell === id);
  const all = (creature.actions ?? []).filter((one): one is SpellsAction => {
    return one.kind === 'spells' && (calling === undefined || one.calling === calling);
  });
  const having = [...castingsOf(creature).filter((one) => all.includes(one)), ...all].filter((one) => isIn(one, gone));
  const changing = new Set<CreatureAction>(calling === undefined ? having.slice(0, 1) : having);
  if (changing.size < 1 || having.slice(0, 1).some((one) => isIn(one, come.spell))) return creature;
  const change = (one: SpellsAction): SpellsAction => ({
    ...one,
    spells: one.spells.map((each) => (each.spell === gone ? takingPlace(each, come) : each)),
  });
  return {
    ...creature,
    actions: creature.actions?.map((one) => (one.kind === 'spells' && changing.has(one) ? change(one) : one)),
  };
}

/**
 * A creature with the spells somebody has ready in place of others of its own among those it casts, each as soon as
 * whatever has it still gives it up.
 */
export function withReadied(creature: Creature, readied: readonly Readied[] = []): Creature {
  const left = [...readied];
  for (;;) {
    const changedBy = ({ spell, instead, calling }: Readied): Creature => {
      return exchanged(creature, instead.spell, spell, calling);
    };
    const at = left.findIndex((one) => changedBy(one) !== creature);
    if (at < 0) return creature;
    const [one] = left.splice(at, 1);
    creature = changedBy(one);
  }
}

/** Has somebody have a spell ready in place of another of its own till its next long rest. */
export function readyInstead(fighter: Fighter, change: Readied): void {
  fighter.creature = exchanged(fighter.creature, change.instead.spell, change.spell, change.calling);
  fighter.readied = [...(fighter.readied ?? []), change];
}

/**
 * Has somebody have a spell ready in place of one it has ready now, till it changes that again: what it gave up for
 * that one before stays what it has given up.
 */
export function readyForGood(fighter: Fighter, gone: string, come: SpellKnown, calling?: string): void {
  const readied = [...(fighter.readied ?? [])];
  const at = readied.findIndex((one) => one.spell.spell === gone && one.calling === calling);
  const instead = at < 0 ? { spell: gone } : readied[at].instead;
  const isBack = instead.spell === come.spell;
  const now: Readied = { spell: come, instead, stays: true, ...(calling === undefined ? {} : { calling }) };
  readied.splice(at < 0 ? readied.length : at, 1, ...(isBack ? [] : [now]));
  fighter.creature = exchanged(fighter.creature, gone, come, calling);
  fighter.readied = readied.length > 0 ? readied : undefined;
}

/**
 * Has somebody have ready again what it gave up for so many of the last spells it readied till its next long rest, or
 * for all of them; what it changed for good stays as it is.
 */
export function readyAsBefore(fighter: Fighter, count = Infinity): void {
  const readied = [...(fighter.readied ?? [])];
  const own = fighter.unshaped ? 'unshaped' : 'creature';
  const undone = readied.filter(({ stays }) => !stays).slice(-Math.min(count, readied.length));
  for (const { spell, instead, calling } of undone.reverse())
    fighter[own] = exchanged(fighter[own]!, spell.spell, instead, calling);
  const left = readied.filter((one) => !undone.includes(one));
  fighter.readied = left.length > 0 ? left : undefined;
}

/**
 * What somebody may ready that cures others as it finishes a long rest, each in place of the spell it can best do
 * without, as long as it may change any more of those it has.
 */
export function cureChangesOf({ spellOf }: Pick<Battle, 'spellOf'>, { creature, readied = [] }: Fighter): Readied[] {
  return castingsOf(creature).flatMap(({ calling, spells, readies: { cures, spares, most = Infinity } }) => {
    const own = readied.filter((one) => one.calling === calling);
    const given = spares.find((id) => !own.some(({ instead }) => instead.spell === id));
    const instead = spells.find(({ spell }) => spell === given);
    if (!instead || own.filter(({ stays }) => !stays).length >= most) return [];
    return cures.flatMap((id): Readied[] => {
      const level = spellOf(id)?.level;
      if (level === undefined || own.some(({ spell }) => spell.spell === id)) return [];
      return [{ spell: { spell: id, slot: level }, instead, ...(calling === undefined ? {} : { calling }) }];
    });
  });
}
