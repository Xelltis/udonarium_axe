import { layDown } from '@axe/domain/rules5e/animating';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { dropStanding, fighterOf } from '@axe/domain/rules5e/battle';
import {
  feetBetween,
  type Footing,
  footprintOf,
  GROUND,
  groundIs,
  hasLine,
  type StandingTree,
} from '@axe/domain/rules5e/battle-ground';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { hasElement } from '@axe/domain/rules5e/elements';
import { countLeft, gripNameOf, isHeldThing } from '@axe/domain/rules5e/grips';
import { sunOn } from '@axe/domain/rules5e/light-sources';
import { heldBy } from '@axe/domain/rules5e/reasserting';
import { type Remains, remainsAbout, riseFrom } from '@axe/domain/rules5e/remains';
import type { CreatureAction, Spell, SummonAsked } from '@axe/domain/rules5e/rules-data';

/** The rounds of a minute, for how long a body has lain dead at the most. */
const MINUTE = 10;

/** What one called up rises out of: a tree, or what is left of somebody dead. */
export type Rising = StandingTree & Partial<Pick<Remains, 'id' | 'of' | 'tongues'>>;

/** What of what is left of the dead each of these has somebody rise out of (see `SummonAsked.outOf`). */
const RISES_OUT: Record<'bodies' | 'remains' | 'corpses', (battle: Battle, one: Remains) => boolean> = {
  bodies: (battle, one) => one.of === 'corpse' && !one.hadRisen && !one.spiritless && isFresh(battle, one),
  remains: (_, { of }) => of !== 'itself',
  corpses: (_, { of }) => of === 'corpse',
};

/** Whether somebody died no more than a minute ago. */
function isFresh({ round }: Battle, { diedOn }: Remains): boolean {
  return diedOn !== undefined && round >= diedOn && round - diedOn <= MINUTE;
}

/** Whether a fighter sees something as large as it is that nobody sees through: some of the open ground beside it. */
function seesBeside({ ground }: Battle, fighter: Fighter, { at, span }: Footing): boolean {
  const { cols, rows } = ground.grid;
  const [col, row] = [at % cols, Math.floor(at / cols)];
  for (let y = Math.max(0, row - 1); y <= Math.min(rows - 1, row + span); y++) {
    for (let x = Math.max(0, col - 1); x <= Math.min(cols - 1, col + span); x++) {
      const cell = y * cols + x;
      if (!groundIs(ground, cell, GROUND.solid) && hasLine(ground, fighter, { at: cell, span: 1 })) return true;
    }
  }
  return false;
}

/**
 * What those a caster calls up by a spell rise out of, the nearest first, where it has them rise out of anything (see
 * `SummonAsked.outOf`): as near as the spell reaches, and in its sight.
 */
export function risingFrom(battle: Battle, caster: Fighter, spell: Spell): Rising[] | undefined {
  const { outOf } = spell.summon ?? {};
  if (!outOf) return undefined;
  const { ground } = battle;
  const feet = (one: Footing): number => feetBetween(ground.grid, caster, { at: one.at, span: one.span });
  const all: Rising[] =
    outOf === 'trees'
      ? (ground.trees ?? []).filter((one) => seesBeside(battle, caster, one))
      : remainsAbout(battle).filter((one) => RISES_OUT[outOf](battle, one) && hasLine(ground, caster, one));
  return all.filter((one) => feet(one) <= (spell.range ?? 0)).sort((a, b) => feet(a) - feet(b));
}

/**
 * What those a caster calls up by a spell rise out of at some cells it chose, in that order; the nearest of them all where
 * nothing of the kind lies at any of these.
 */
export function risingAt(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  points: readonly number[]
): Rising[] | undefined {
  const all = risingFrom(battle, caster, spell);
  const { grid } = battle.ground;
  const under = points.flatMap((at) => all?.find((one) => footprintOf(grid, one).includes(at)) ?? []);
  return under.length > 0 ? [...new Set(under)] : all;
}

/**
 * Has something have risen out of what was left of somebody, for one a spell calls up out of that: the body itself, or no
 * more than its spirit, for what rises out of bodies still warm. Nothing where it comes out of anything else.
 */
export function riseOut(
  battle: Battle,
  from: Rising | undefined,
  { outOf }: SummonAsked
): Extract<Beat, { is: 'summon' }>['rises'] {
  if (from?.id === undefined || outOf === 'trees') return undefined;
  const as = outOf === 'bodies' ? 'spirit' : 'body';
  riseFrom(battle, from.id, as);
  return { from: from.id, as };
}

/** Those a fighter has called up by a spell that still stand, but for those that only fade yet as it is over. */
export function calledStill({ fighters, about = [] }: Battle, caster: Fighter, spell: string): Fighter[] {
  return [...fighters, ...about].filter(
    (one) =>
      !one.dead &&
      one.calledBy === caster.id &&
      one.effects.some((effect) => effect.binds && !effect.isFading && effect.name === spell)
  );
}

/** Whether a fighter has anybody to call up by a spell as things stand, which is so of most (see `SummonAsked`). */
export function mayCall(battle: Battle, caster: Fighter, spell: Spell): boolean {
  const { summon: asked, releases } = spell;
  if (releases) return holds(battle, caster, releases);
  if (!asked) return true;
  if (asked.notInSun && (battle.isNight === false || sunOn(battle, caster) !== undefined)) return false;
  if (asked.atNight && battle.isNight === false) return false;
  if (asked.renews) return heldBy(battle, caster, spell).length > 0;
  if (asked.element && !hasElement(battle, caster, asked.element, spell.range ?? 0)) return false;
  if (asked.mostAtOnce !== undefined && calledStill(battle, caster, spell.id).length >= asked.mostAtOnce) return false;
  return risingFrom(battle, caster, spell)?.length !== 0;
}

/** Whether a weapon is in the hands of a fighter: neither pulled out of them nor let go of. */
function holds(battle: Battle, fighter: Fighter, name: string): boolean {
  return countLeft(battle, fighter, name) > 0;
}

/**
 * Whether one called up is tied to a caller no more: dead, where it goes with that one, or too far off, or hurt, where
 * that has it go (see `SummonTie`).
 */
function isUntied(battle: Battle, one: Fighter, tied: SummonAsked['tied'], from: string): boolean {
  const caller = fighterOf(battle, from);
  if (!tied || !caller) return false;
  if ((tied.alive || tied.up) && caller.dead) return true;
  if (tied.unhurt && one.hp < one.maxHp) return true;
  return tied.within !== undefined && feetBetween(battle.ground.grid, one, caller) > tied.within;
}

/**
 * Has those called up go that are tied to who called them no more (see `SummonAsked.tied`), and what hovers by the will
 * of one alone fall as that one dies (see `Spell.releases`). Things that life has gone out of stand there as such again (see
 * `layDown`).
 */
export function untieCalled(battle: Battle): Beat[] {
  layDown(battle);
  const beats = battle.fighters.flatMap((one) =>
    dropEffects(one, ({ binds, tied, from }) => binds === true && isUntied(battle, one, tied, from))
  );
  const falls = battle.standing.filter(
    ({ spell, from }) => battle.spellOf(spell)?.releases !== undefined && fighterOf(battle, from)?.dead === true
  );
  return falls.length < 1 ? beats : [...beats, ...dropStanding(battle, (one) => !falls.includes(one))];
}

/**
 * Sends away those a fighter has called up by a spell, or one of them, or has what it let go of by it come back to its
 * hands. What such a one was before, a staff thrown down, lies where that stood.
 */
export function sendAway(battle: Battle, caster: Fighter, spell: string, only?: string): Beat[] {
  const called = calledStill(battle, caster, spell).filter(({ id }) => only === undefined || id === only);
  const gone = called.flatMap((one) =>
    dropEffects(one, ({ binds, name, from }) => binds === true && name === spell && from === caster.id)
  );
  if (isHeldThing(caster, spell)) {
    const name = gripNameOf(caster, spell);
    battle.dropped = [...(battle.dropped ?? []), ...called.map(({ at }) => ({ who: caster.id, name, at }))];
  }
  return [...gone, ...dropStanding(battle, (one) => one.spell !== spell || one.from !== caster.id)];
}

/** Whether a fighter has anything to send away by a spell (see `sendAway`). */
export function maySendAway(battle: Battle, caster: Fighter, spell: string): boolean {
  return (
    calledStill(battle, caster, spell).length > 0 ||
    battle.standing.some((one) => one.spell === spell && one.from === caster.id)
  );
}

/** Whether one that a fighter has called up goes as that sends it away: it heeds them, and is touched where it has to be. */
export function maySend(
  battle: Battle,
  fighter: Fighter,
  one: Fighter,
  { beside }: NonNullable<SummonAsked['dismissed']>
): boolean {
  const heeds = !one.effects.some(({ boon }) => boon?.unruly);
  return heeds && (!beside || feetBetween(battle.ground.grid, fighter, one) <= 5);
}

/** The name an action is told by that sends away one of those a spell called up (see `SummonAsked.dismissed`). */
export const SEND_AWAY = 'Dismiss the Effect';

/**
 * The actions, or the bonus actions, by which a fighter may send away one of those it has called up before their time, a
 * spell each: one it touches, where that is asked, and none that heeds nobody.
 */
export function sendingsOf(battle: Battle, fighter: Fighter, takes: 'action' | 'bonus' = 'action'): CreatureAction[] {
  const spells = battle.fighters.flatMap(({ calledBy, effects }) =>
    calledBy === fighter.id ? effects.flatMap(({ binds, isFading, name }) => (binds && !isFading ? [name] : [])) : []
  );
  return [...new Set(spells)].flatMap((call): CreatureAction[] => {
    const spell = battle.spellOf(call);
    const dismissed = spell?.summon?.dismissed;
    if (
      dismissed?.takes !== takes ||
      !calledStill(battle, fighter, call).some((one) => maySend(battle, fighter, one, dismissed))
    )
      return [];
    return [{ kind: 'ends', name: SEND_AWAY, text: spell?.text ?? '', sendsAway: { call, one: true } }];
  });
}

/**
 * The cell beside a fighter that something it lets go of hovers in, open and with nobody there, the nearest there is to an
 * enemy of its; nothing where all are taken.
 */
export function hoverBeside(battle: Battle, fighter: Fighter): number | undefined {
  const { ground, fighters } = battle;
  const up = fighters.filter((one) => !one.dead && !one.gone);
  const taken = new Set(up.flatMap((one) => footprintOf(ground.grid, one)));
  const foes = up.filter(({ side }) => side !== fighter.side);
  const off = (at: number): number =>
    Math.min(Infinity, ...foes.map((foe) => feetBetween(ground.grid, { at, span: 1 }, foe)));
  const [nearest] = [...ground.cells.keys()]
    .filter((at) => !taken.has(at) && !groundIs(ground, at, GROUND.solid))
    .filter((at) => feetBetween(ground.grid, fighter, { at, span: 1 }) <= 5)
    .filter((at) => hasLine(ground, fighter, { at, span: 1 }))
    .sort((a, b) => off(a) - off(b));
  return nearest;
}
