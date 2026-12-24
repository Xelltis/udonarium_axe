import { decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { traitOf } from '@axe/domain/rules5e/conditions';

/**
 * Has each of those a spell reaches, whom no spell of so low a level affects unless it wishes to be (see
 * `CreatureTrait.spellsUpTo`), say whether it does, by which the spell goes for as long as it lasts (see `isUnmoved`).
 * One left to itself says nothing: it takes what helps it from its own side, and nothing else.
 */
export function askIfLetIn(
  battle: Battle,
  caster: Fighter,
  { spell, level }: Pick<SpellCast, 'spell' | 'level'>,
  { targets, cells }: { readonly targets: readonly Fighter[]; readonly cells: readonly number[] }
): void {
  if (spell.notSpell || spell.blow) return;
  const over = new Set(cells);
  for (const one of battle.fighters) {
    const upTo = traitOf(one, 'spellProof')?.spellsUpTo;
    if (upTo === undefined || level > upTo || one === caster || one.dead || one.gone) continue;
    if (!targets.includes(one) && !footprintOf(battle.ground.grid, one).some((cell) => over.has(cell))) continue;
    const about = { is: 'lets', who: caster.id, at: one.id, name: spell.id } as const;
    const pick = decide(battle, one, about, [{ id: 'lets', name: spell.id, way: 'lets' }], () => UNSAID);
    one.lets = pick === UNSAID ? undefined : { name: spell.id, by: caster.id, is: pick !== PASS };
  }
}

/** What one left to itself answers, which is nothing. */
const UNSAID = 'unsaid';
