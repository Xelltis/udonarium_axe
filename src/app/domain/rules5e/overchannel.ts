import { throwFor } from '@axe/domain/rules5e/inspired-dice';
import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf } from '@axe/domain/rules5e/battle';
import { kindsDealtBy } from '@axe/domain/rules5e/bending';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { type DamageThrown, hurt, tellOf } from '@axe/domain/rules5e/harm';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { averageOf, type Draw, highestOf } from '@axe/domain/rules5e/rules-dice';
import { aboutCast } from '@axe/domain/rules5e/spell-bent';

/** What a caster of many years calls having a spell deal all it can. */
export const OVERCHANNEL = 'Overchannel';

/** The highest level of a spell, or of the slot of one, that may be had to deal the most it can. */
const HIGHEST = 5;
/** How much of what hit points it has left one left to itself wears itself out for. */
const WORTH_WEARING = 0.3;

/**
 * The level a spell is cast at that somebody may have it deal the most it can at, or nought where they may not: that of
 * the slot by the newer rules, which it has to take, and by the older ones that of the spell, slot or none.
 */
function levelOf({ creature: { traits = [] } }: Fighter, { spell, slot, level, known }: SpellCast): number {
  const by = traits.find(({ overchannels }) => overchannels)?.overchannels;
  if (!by || spell.notSpell || (known.of !== undefined && known.of !== 'wizard')) return 0;
  if (by === 'slot') return slot !== undefined && slot <= HIGHEST ? slot : 0;
  return spell.level >= 1 && spell.level <= HIGHEST && level <= HIGHEST ? level : 0;
}

/**
 * The dice doing it wears whoever does it out by, for each level of the spell: none the first time since a long rest.
 */
function wearOf({ used }: Fighter, level: number): string | null {
  const times = used[OVERCHANNEL] ?? 0;
  return times < 1 ? null : `${(times + 1) * level}d12`;
}

/**
 * Whether a caster has a spell that deals damage deal the most its dice can come to. One left to itself does so with a
 * spell that takes in several of its foes, and once that wears it out only where it does so little.
 */
export function overchannels(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  { deals, taken }: { readonly deals: boolean; readonly taken: readonly Fighter[] }
): boolean {
  const level = deals ? levelOf(caster, cast) : 0;
  if (level < 1) return false;
  const dice = wearOf(caster, level);
  const foes = foesOf(battle, caster).filter((one) => taken.includes(one)).length;
  const isWorth = (): boolean =>
    foes >= Math.min(2, foesOf(battle, caster).length) &&
    foes > 0 &&
    (dice === null || averageOf(dice) <= caster.hp * WORTH_WEARING);
  const option = { id: OVERCHANNEL, name: OVERCHANNEL, ...(dice ? { dice: `-${dice}` } : {}) };
  return decides(battle, caster, aboutCast(caster, cast), option, isWorth);
}

/**
 * Whether a caster has a spell it casts to hold back deal the most it can once it lets it go: by the older rules alone,
 * as by the newer a spell does so on the turn it is cast and on no other.
 */
export function overchannelsHeld(battle: Battle, caster: Fighter, cast: SpellCast): boolean {
  return battle.edition === '5.1' && overchannels(battle, caster, cast, { deals: dealsDamage(cast.spell), taken: [] });
}

/** Wears a caster out by having had a spell deal the most it can, which nothing it has makes less of. */
export function wearOut(battle: Battle, caster: Fighter, cast: SpellCast, draw: Draw): Beat[] {
  const dice = wearOf(caster, levelOf(caster, cast));
  caster.used[OVERCHANNEL] = (caster.used[OVERCHANNEL] ?? 0) + 1;
  if (!dice) return [];
  const beats: Beat[] = [];
  const { total, sides, faces, plus } = throwFor(battle, caster, dice, OVERCHANNEL, draw, tellOf(beats), true);
  const thrown = { sides, faces, plus };
  const parts = [{ type: 'necrotic' as const, amount: total, thrown }];
  return [...beats, ...hurt(battle, caster, parts, { by: caster.id, name: OVERCHANNEL, unresisted: true }, draw)];
}

/** Whether a spell deals any damage as it is cast, or as it goes on, itself. */
export function dealsDamage({ hit, fail, damage, burst, rayTable, burns, hold, wall }: Spell): boolean {
  return kindsDealtBy([hit, fail, damage, burst, rayTable, burns, hold, wall]).length > 0;
}

/** What is dealt later by a spell that deals the most it can, its dice put as what they come to then. */
export function mostDealt<T>(one: T): T {
  if (Array.isArray(one)) return one.map((each) => mostDealt(each)) as T;
  if (typeof one !== 'object' || one === null) return one;
  const isRoll = 'dice' in one && 'type' in one && typeof one.dice === 'string';
  const parts = Object.entries(one).map(([key, value]) => [key, mostDealt(value)]);
  return { ...Object.fromEntries(parts), ...(isRoll ? { dice: `${highestOf(one.dice as string).total}` } : {}) } as T;
}

/** Some dice as though each of them had come up the most it can. */
export function mostThrown(throws: readonly DamageThrown[]): DamageThrown[] {
  return throws.map((thrown) => {
    const faces = thrown.faces.map(() => thrown.sides);
    return { ...thrown, faces, total: faces.length * thrown.sides + thrown.plus };
  });
}
