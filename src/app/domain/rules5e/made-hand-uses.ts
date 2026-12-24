import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { attackOfSpell, contestOf, type Use } from '@axe/domain/rules5e/blows';
import { outlookOf } from '@axe/domain/rules5e/choose';
import type { HandAsks, Outlook, Taken } from '@axe/domain/rules5e/hand';
import { handSpotFor, haulOf, mayHaulTo } from '@axe/domain/rules5e/hand-deeds';
import { handReachOf, spaceOfHand } from '@axe/domain/rules5e/made-hands';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import type { StruckThing } from '@axe/domain/rules5e/struck-things';

/**
 * What the hand a spell makes is pointed at, by what it does: a foe it strikes, takes hold of or goes before; anybody
 * it pushes; the place it is put at to be in the way, or drags whom it holds off to; and nothing to crush that one.
 */
export function askedOfHand({ kind, guards, fail }: Spell): HandAsks {
  if (kind === 'crush') return 'nothing';
  if (kind === 'haul' || (kind === 'guard' && guards === 'space')) return 'place';
  return fail?.thrust ? 'anyone' : 'foe';
}

/** Where the hand of a use would be as it is turned on somebody or something: nothing where it does not get there. */
export function handFor(battle: Battle, fighter: Fighter, use: Use, one: Fighter | StruckThing): Footing | undefined {
  const { cast, standing } = use;
  const spot = cast && handSpotFor(battle, fighter, cast.spell, { one }, standing);
  return spot && spaceOfHand(spot.at, spot.up, standing ? standing.within : fighter.within);
}

/**
 * The cells a hand may be put at, or may drag whom it holds off to, by whether each is one of them; null for one that
 * is turned on nothing of the kind.
 */
export function placesOfHand(
  battle: Battle,
  fighter: Fighter,
  { cast, standing }: Use
): ((at: number) => boolean) | null {
  const spell = cast?.spell;
  if (!spell?.hand || askedOfHand(spell) !== 'place') return null;
  if (spell.kind === 'haul') {
    const haul = haulOf(battle, spell, fighter.id);
    return (at) => haul !== undefined && mayHaulTo(haul, at);
  }
  const over = handReachOf(battle, fighter, spell, standing).over();
  return (at) => over.has(at);
}

/**
 * What a hand put at a cell takes in, or one that drags somebody off to it: the space it is over, or that one's there.
 */
export function takenByHand(battle: Battle, fighter: Fighter, use: Use, at: number): Taken | null {
  if (!placesOfHand(battle, fighter, use)?.(at)) return null;
  const { grid } = battle.ground;
  const held = use.cast?.spell.kind === 'haul' ? haulOf(battle, use.cast.spell, fighter.id)?.held : undefined;
  return { cells: footprintOf(grid, held ? { at, span: held.span } : spaceOfHand(at, 0, undefined)), caught: [] };
}

/**
 * What a hand a spell makes comes to against somebody, from where it would go to them: how likely it is to hit and for
 * how much; nothing for what asks no attack.
 */
export function outlookOfHand(battle: Battle, fighter: Fighter, use: Use, target: Fighter): Outlook | undefined {
  const { cast } = use;
  if (cast?.spell.kind !== 'attack') return undefined;
  const origin = handFor(battle, fighter, use, target);
  if (!origin) return { is: 'hit', chance: 0, amount: 0, times: 1 };
  const plus = cast.spell.plusAbility ? cast.plus : 0;
  const more = { magical: true, plus, spell: true, origin };
  const { chance, harm } = outlookOf(battle, fighter, attackOfSpell(fighter, cast), target, more);
  return { is: 'hit', chance, amount: harm, times: 1 };
}

/** What a save or a contest a hand asks of somebody is asked by, from where it would go to them. */
export function askedByHand(battle: Battle, fighter: Fighter, use: Use, target: Fighter): { origin?: Footing } {
  const { cast } = use;
  const origin = cast?.spell.hand && handFor(battle, fighter, use, target);
  return { ...(cast ? contestOf(cast) : {}), ...(origin ? { origin } : {}) };
}
