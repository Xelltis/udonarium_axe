import { type AskOption, decide } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf } from '@axe/domain/rules5e/battle';
import { kindsDealtBy } from '@axe/domain/rules5e/bending';
import { type EffectFrom, grant, takesAs } from '@axe/domain/rules5e/harm';
import type { Creature, DamageKind } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** The name the resistance one called up shares with whoever called it is told by. */
export const SHARED_RESISTANCES = 'Shared Resistances';

/**
 * Has whoever called a creature up have resistance to a kind of damage that one resists, of its choice, for as long as
 * the spell lasts (see `SummonAsked.sharesResistance`): by itself, the kind most of its enemies deal of those it takes
 * whole.
 */
export function shareResistance(
  battle: Battle,
  caster: Fighter,
  { resists = [] }: Pick<Creature, 'resists'>,
  from: EffectFrom,
  draw: Draw
): Beat[] {
  const kinds = resists.flatMap((one): DamageKind[] => (one === 'nonmagical' ? [] : [one]));
  if (kinds.length < 1) return [];
  const options = kinds.map((kind): AskOption => ({ id: kind, name: SHARED_RESISTANCES, against: kind }));
  const likeliest = (): string => mostFeared(battle, caster, kinds);
  const pick = decide(battle, caster, { is: 'shares', who: caster.id, name: from.name }, options, likeliest);
  const kind = kinds.find((one) => one === pick) ?? mostFeared(battle, caster, kinds);
  return grant(battle, caster, { resists: [kind], until: 'spell' }, from, draw);
}

/** Of some kinds of damage the one most of the enemies of a fighter deal, of those it takes whole where there are any. */
function mostFeared(battle: Battle, fighter: Fighter, kinds: readonly DamageKind[]): DamageKind {
  const dealt = foesOf(battle, fighter).map(({ creature }) => kindsDealtBy(creature));
  const dread = (kind: DamageKind): number =>
    dealt.filter((some) => some.includes(kind)).length * takesAs(fighter, kind, true);
  return [...kinds].sort((a, b) => dread(b) - dread(a))[0];
}
