import { type AskOption, decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, takeReaction } from '@axe/domain/rules5e/battle';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { canSee } from '@axe/domain/rules5e/conditions';
import { isAtHand } from '@axe/domain/rules5e/grips';
import { rollForLast } from '@axe/domain/rules5e/item-charges';
import { storeNamed } from '@axe/domain/rules5e/magic-items';
import type { CreatureTrait } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { breakStaff, chargesLeft } from '@axe/domain/rules5e/staff-breaking';

/** What somebody may take a spell in by with their reaction, as it is cast (see `CreatureTrait.absorbsSpells`). */
interface Absorber {
  readonly fighter: Fighter;
  readonly name: string;
  /** What it is counted under: the charges of a staff, or the levels a stone may take in yet. */
  readonly pool: string;
  readonly how: NonNullable<CreatureTrait['absorbsSpells']>;
}

/** Everybody who may take a spell in as it is cast at some, by what they may do so. */
function absorbersOf(
  battle: Battle,
  caster: Fighter,
  { spell, level }: SpellCast,
  targets: readonly Fighter[]
): Absorber[] {
  return battle.fighters.flatMap((fighter): Absorber[] => {
    const trait = fighter === caster ? undefined : fighter.creature.traits?.find(({ absorbsSpells }) => absorbsSpells);
    const how = trait?.absorbsSpells;
    const { name = '', pool = name } = trait ?? {};
    if (!trait || !how || !canReact(fighter) || !isAtHand(fighter, trait)) return [];
    if (how.most !== undefined && spell.level > how.most) return [];
    if (how.aimed && !(targets.length === 1 && targets[0] === fighter)) return [];
    if (!how.bursts && (chargesLeft(battle, fighter, pool) < level || !canSee(battle, fighter, caster))) return [];
    return [{ fighter, name, pool, how }];
  });
}

/**
 * Has one of those who may take a spell in as it is cast do so with their reaction, which cancels it: a staff has as
 * many charges more for it as the level it was cast at, and bursts where those are more than it holds; and a stone has so
 * many levels less it can take in. One left to itself takes in any spell of a foe's, where that does not break its
 * staff.
 */
export function absorbedBy(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  targets: readonly Fighter[],
  draw: Draw
): { readonly isAbsorbed: boolean; readonly beats: Beat[] } {
  const { spell, level } = cast;
  for (const { fighter, name, pool, how } of spell.notSpell ? [] : absorbersOf(battle, caster, cast, targets)) {
    const most = storeNamed(pool, battle.edition)?.most ?? 0;
    const isTooMuch = how.bursts !== undefined && chargesLeft(battle, fighter, pool) + level > most;
    const about = { is: 'casts', who: caster.id, at: targets[0]?.id ?? fighter.id, name: spell.id, level } as const;
    const option: AskOption = { id: name, name, reaction: true, left: chargesLeft(battle, fighter, pool) };
    if (!decides(battle, fighter, about, option, () => caster.side !== fighter.side && !isTooMuch)) continue;
    takeReaction(fighter);
    const beats: Beat[] = [{ is: 'absorbsSpell', who: fighter.id, name, spell: spell.id, level }];
    if (!how.bursts) {
      fighter.used[pool] = (fighter.used[pool] ?? 0) + level;
      return { isAbsorbed: true, beats: [...beats, ...rollForLast(battle, fighter, pool, draw)] };
    }
    if (isTooMuch)
      return { isAbsorbed: true, beats: [...beats, ...breakStaff(battle, fighter, name, how.bursts, draw)] };
    fighter.used[pool] = Math.max(0, (fighter.used[pool] ?? 0) - level);
    return { isAbsorbed: true, beats };
  }
  return { isAbsorbed: false, beats: [] };
}
