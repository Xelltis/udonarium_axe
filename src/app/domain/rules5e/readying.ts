import type { Battle, Fighter, Readied } from '@axe/domain/rules5e/battle';
import type { Creature, SpellKnown, SpellsAction } from '@axe/domain/rules5e/rules-data';

/** What somebody casts the spells it prepares by, where it may change them as it finishes a long rest. */
function castingOf({ actions = [] }: Creature): (SpellsAction & Required<Pick<SpellsAction, 'readies'>>) | undefined {
  return actions.find(
    (one): one is ReturnType<typeof castingOf> & SpellsAction => one.kind === 'spells' && !!one.readies
  );
}

/** One of the spells of a creature with another in its place, which is cast as the first was: by its slots, or without. */
function takingPlace({ as: _, slot, ...one }: SpellKnown, { slot: at, ...come }: SpellKnown): SpellKnown {
  return { ...one, ...come, ...(slot === undefined ? {} : { slot: at ?? slot }) };
}

/** The same creature with a spell it has ready given up for another, or as it is where it has not the one or has the other. */
function exchanged(creature: Creature, gone: string, come: SpellKnown): Creature {
  const isIn = (one: SpellsAction): boolean => one.spells.some(({ spell }) => spell === gone);
  const all = (creature.actions ?? []).filter((one): one is SpellsAction => one.kind === 'spells');
  const casting = [castingOf(creature), ...all].find((one) => one && isIn(one));
  if (!casting || casting.spells.some(({ spell }) => spell === come.spell)) return creature;
  const spells = casting.spells.map((one) => (one.spell === gone ? takingPlace(one, come) : one));
  return { ...creature, actions: creature.actions?.map((one) => (one === casting ? { ...casting, spells } : one)) };
}

/**
 * A creature with the spells somebody has ready in place of others of its own among those it casts, each as soon as
 * whatever has it still gives it up.
 */
export function withReadied(creature: Creature, readied: readonly Readied[] = []): Creature {
  const left = [...readied];
  for (;;) {
    const at = left.findIndex(({ spell, instead }) => exchanged(creature, instead.spell, spell) !== creature);
    if (at < 0) return creature;
    const [{ spell, instead }] = left.splice(at, 1);
    creature = exchanged(creature, instead.spell, spell);
  }
}

/** Has somebody have a spell ready in place of another of its own till its next long rest. */
export function readyInstead(fighter: Fighter, change: Readied): void {
  fighter.creature = exchanged(fighter.creature, change.instead.spell, change.spell);
  fighter.readied = [...(fighter.readied ?? []), change];
}

/**
 * Has somebody have a spell ready in place of one it has ready now, till it changes that again: what it gave up for
 * that one before stays what it has given up.
 */
export function readyForGood(fighter: Fighter, gone: string, come: SpellKnown): void {
  const readied = [...(fighter.readied ?? [])];
  const at = readied.findIndex(({ spell }) => spell.spell === gone);
  const instead = at < 0 ? { spell: gone } : readied[at].instead;
  const isBack = instead.spell === come.spell;
  readied.splice(at < 0 ? readied.length : at, 1, ...(isBack ? [] : [{ spell: come, instead, stays: true as const }]));
  fighter.creature = exchanged(fighter.creature, gone, come);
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
  for (const { spell, instead } of undone.reverse()) fighter[own] = exchanged(fighter[own]!, spell.spell, instead);
  const left = readied.filter((one) => !undone.includes(one));
  fighter.readied = left.length > 0 ? left : undefined;
}

/**
 * What somebody may ready that cures others as it finishes a long rest, each in place of the spell it can best do
 * without, as long as it may change any more of those it has.
 */
export function cureChangesOf({ spellOf }: Pick<Battle, 'spellOf'>, { creature, readied = [] }: Fighter): Readied[] {
  const casting = castingOf(creature);
  const { cures = [], spares = [], most = Infinity } = casting?.readies ?? {};
  const given = spares.find((id) => !readied.some(({ instead }) => instead.spell === id));
  const instead = casting?.spells.find(({ spell }) => spell === given);
  if (!instead || readied.filter(({ stays }) => !stays).length >= most) return [];
  return cures.flatMap((id) => {
    const level = spellOf(id)?.level;
    return level === undefined || readied.some(({ spell }) => spell.spell === id)
      ? []
      : [{ spell: { spell: id, slot: level }, instead }];
  });
}
