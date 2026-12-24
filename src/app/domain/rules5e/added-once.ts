import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { scoreOf, traitOf } from '@axe/domain/rules5e/conditions';
import {
  type Ability,
  type CreatureTrait,
  type DamageKind,
  modifierOf,
  type Spell,
  type SpellKnown,
} from '@axe/domain/rules5e/rules-data';

/** What a feature of a caster's adds to one damage roll of a spell, of all the spell makes, and whether it has. */
export interface AddedOnce {
  /** The English name of the feature. */
  readonly name: string;
  readonly plus: number;
  /** The one kind of harm it adds to, where it adds to that alone. */
  readonly kind?: DamageKind;
  isDone?: true;
}

/**
 * What the features of a caster add to one damage roll of a spell, by the kinds of harm that deals: for an evocation of
 * one who has learnt that; for a cantrip of the calling of one who has; and for a spell that deals the kind of harm one
 * is akin to. Each adds the modifier of its own ability, and one of none adds nothing.
 */
export function addedOnceBy(
  caster: Fighter,
  { spell, known }: { readonly spell: Spell; readonly known: SpellKnown },
  deals: readonly DamageKind[]
): AddedOnce[] {
  const added = (trait: CreatureTrait | undefined, ability: Ability, kind?: DamageKind): AddedOnce[] => {
    const plus = modifierOf(scoreOf(caster, ability));
    return trait && plus > 0 ? [{ name: trait.name, plus, ...(kind ? { kind } : {}) }] : [];
  };
  const isWizards = known.of === undefined || known.of === 'wizard';
  const evoker = isWizards && spell.school === 'evocation' ? traitOf(caster, 'empoweredEvocation') : undefined;
  const potent = spell.level === 0 && known.of !== undefined ? traitOf(caster, 'potentSpellcasting') : undefined;
  const akin = traitOf(caster, 'elementalAffinity');
  return [
    ...added(evoker, 'int'),
    ...added(potent?.with === known.of ? potent : undefined, 'wis'),
    ...(akin?.deals && deals.includes(akin.deals) ? added(akin, 'cha', akin.deals) : []),
  ];
}

/** Whether something is still to be added to a damage roll of a spell. */
export function isToAdd({ isDone }: AddedOnce): boolean {
  return !isDone;
}

/** How much is still to be added to a damage roll of a spell that is made once for all it is dealt to. */
export function addedToAll(adds: readonly AddedOnce[] = []): number {
  return adds.filter(isToAdd).reduce((sum, { plus }) => sum + plus, 0);
}

/** Has that be added to no other, once what came of a spell tells of a damage roll made of it. */
export function noteAdded(adds: readonly AddedOnce[] = [], spell: string, beats: readonly Beat[]): void {
  if (!beats.some((beat) => (beat.is === 'hurt' || beat.is === 'struck') && beat.name === spell)) return;
  for (const one of adds) one.isDone = true;
}

/**
 * How much is added to a damage roll of a spell about to be made at somebody, or something, of what is to be added to
 * one of them. With more of the spell to come after it, its caster settles whether that is the one; one left to itself
 * adds it to the first there is.
 */
export function addsNow(
  battle: Battle,
  caster: Fighter,
  at: string,
  spell: string,
  adds: readonly AddedOnce[] = [],
  isMoreToCome = false
): number {
  let sum = 0;
  for (const one of adds.filter(isToAdd)) {
    const about = { is: 'struck', who: caster.id, at, name: spell } as const;
    if (isMoreToCome && !decides(battle, caster, about, { id: one.name, name: one.name }, () => true)) continue;
    one.isDone = true;
    sum += one.plus;
  }
  return sum;
}
