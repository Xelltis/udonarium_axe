import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { noteCast } from '@axe/domain/rules5e/casts-a-turn';
import { stopHolding } from '@axe/domain/rules5e/conditions';
import { ACTION_S, secondsToCast } from '@axe/domain/rules5e/leisurely';

/** Whether a casting is the one its caster is in the midst of (see `Fighter.chant`). */
export function isMidway({ chant }: Fighter, { spell, slot, way, scroll }: CastBegun): boolean {
  const { spell: id, slot: from, way: by, scroll: off } = chant ?? {};
  return id === spell.id && from === slot && by === way && off === scroll;
}

/** What tells a casting that takes several turns from any other: the spell, how it is cast, and out of what. */
type CastBegun = Pick<SpellCast, 'spell' | 'slot' | 'way' | 'scroll'>;

/**
 * How many turns casting a spell takes from here on, this one among them: just the one, but for a spell that takes a
 * minute or longer in a fight, whose caster has to spend the action of each of its turns on it till the time is up.
 */
export function turnsToCast({ leisure }: Battle, caster: Fighter, cast: CastBegun): number {
  if (leisure || cast.spell.cast !== 'long') return 1;
  return isMidway(caster, cast) ? caster.chant!.left : Math.ceil(secondsToCast(cast.spell) / ACTION_S);
}

/**
 * Has a fighter go on casting a spell that takes more turns than this one, or begin to, concentrating on it whatever
 * else it concentrated on till then. No slot is spent on it before it is cast (see `endCasting`), nor is a scroll
 * it is read off gone.
 */
export function goOnCasting(battle: Battle, caster: Fighter, cast: SpellCast, turns: number): Beat[] {
  const { spell, slot, way, scroll } = cast;
  const over = isMidway(caster, cast) ? [] : stopHolding(battle, caster);
  caster.chant = { spell: spell.id, slot, way, ...(scroll ? { scroll } : {}), left: turns - 1 };
  caster.holding = spell.id;
  caster.spent.chanted = true;
  noteCast(battle, caster, { level: spell.level, as: 'action' });
  return [...over, { is: 'chant', who: caster.id, spell: spell.id, left: turns - 1 }];
}

/** Has a fighter be done with the casting it was in the midst of, as the spell of it takes effect. */
export function endCasting(caster: Fighter, cast: SpellCast): void {
  if (!isMidway(caster, cast)) return;
  caster.chant = undefined;
  caster.holding = undefined;
}

/** Has the spell a fighter was in the midst of casting fail as its turn ends without its having gone on with it. */
export function breakOffCasting(battle: Battle, caster: Fighter): Beat[] {
  return caster.chant && !caster.spent.chanted ? stopHolding(battle, caster) : [];
}
