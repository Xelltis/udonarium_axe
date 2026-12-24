import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, fighterOf } from '@axe/domain/rules5e/battle';
import { isShutToSpell } from '@axe/domain/rules5e/closed-minds';
import { traitOf } from '@axe/domain/rules5e/conditions';
import type { ReflectedSpell, Spell } from '@axe/domain/rules5e/rules-data';
import { WHOEVER } from '@axe/domain/rules5e/rules-data';
import { castFrom, isShutOut, type MagicCast, stillerAt } from '@axe/domain/rules5e/wards';

/**
 * A spell as it bears on somebody: which it is, and the level it was cast at, its own where nothing is said of it; or
 * what is no spell, and whether that is magic for all that.
 */
export interface SpellBearing {
  name: string;
  level?: number;
  magic?: boolean;
}

/**
 * What a spell somebody cast is to what keeps magic out: cast from where it was as it was left, or from where they are
 * now.
 */
function bearingOf(battle: Battle, by: string | undefined, spell: Spell, level: number): MagicCast {
  const left = battle.standing.find((one) => one.spell === spell.id && one.from === by);
  return { spell, level, castAt: left?.castAt ?? castFrom(battle, by) };
}

/** Which of the spells some creature's hide turns aside one is, where it is any (see `CreatureTrait.reflects`). */
function sortOf(spell: Spell): ReflectedSpell | undefined {
  if (spell.kind === 'darts') return 'darts';
  if (spell.area?.shape === 'line') return 'line';
  if (spell.kind !== 'attack' || spell.blow || spell.to === 'melee') return undefined;
  return spell.to === 'ranged' || (spell.range ?? 0) > 5 ? 'ranged' : undefined;
}

/** Whether a creature's hide turns a spell aside, and may send it back at its caster. */
export function reflects(target: Fighter, spell: Spell): boolean {
  const sort = sortOf(spell);
  return sort !== undefined && traitOf(target, 'reflective')?.reflects?.includes(sort) === true;
}

/** Whether a spell has one it takes hold of be larger or smaller than it is, in any of the ways it is cast. */
function altersSize({ fail, ways = [] }: Spell): boolean {
  return [fail, ...ways.map((way) => way.fail)].some((effect) => effect?.gives?.grows !== undefined);
}

/**
 * Whether a spell does nothing at all to a creature, by whoever cast it: one kept out of where the creature is (see
 * `isShutOut`), one that alters the form of one that keeps its own by the older rules, one of theirs it is immune to
 * for having made its save against it before (see `Spell.inures`), one its hide turns aside, one its mind is closed to
 * (see `isShutToSpell`), or one of a level no spell of which affects it unless it wishes, as it has said (see
 * `askIfLetIn`), or else as it does for what a spell of its own side's helps it by. What is no spell,
 * for all it is told of as one, is kept off only where all magic is stilled, and the blow of a weapon a spell has its
 * caster strike never is.
 */
export function isUnmoved(
  battle: Battle,
  target: Fighter,
  by: string | undefined,
  { name, level, magic }: SpellBearing,
  helps = false
): boolean {
  const spell = battle.spellOf(name);
  if (!spell) return magic === true && stillerAt(battle, target) !== undefined;
  if (spell.blow) return false;
  if (target.inured?.some((one) => one.name === name && (one.by === by || one.by === WHOEVER))) return true;
  if (boonsOf(target).some(({ proofToSpells }) => proofToSpells?.includes(name))) return true;
  if (isShutOut(battle, target, bearingOf(battle, by, spell, level ?? spell.level))) return true;
  if (spell.notSpell) return false;
  if (reflects(target, spell) || isShutToSpell(battle, target, by, spell)) return true;
  if (battle.edition === '5.1' && altersSize(spell) && traitOf(target, 'immutable')) return true;
  const proof = traitOf(target, 'spellProof');
  if (!proof || (level ?? spell.level) > (proof.spellsUpTo ?? 0)) return false;
  const { lets } = target;
  if (lets?.name === name && lets.by === by) return !lets.is;
  return !helps || fighterOf(battle, by ?? '')?.side !== target.side;
}
