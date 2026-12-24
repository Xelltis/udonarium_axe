import { warnedBy } from '@axe/domain/rules5e/alarms';
import { decide } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, fighterOf, traitBoonsOf } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { dropEffects, findsOut, hasCondition, isSurprised, LOSES_TURN } from '@axe/domain/rules5e/conditions';
import { isNoLarger } from '@axe/domain/rules5e/fit-for';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { perform, usesOf } from '@axe/domain/rules5e/uses';

/**
 * Those of a side taken by surprise as some come at them: whoever has noticed none of those, all of them hiding or
 * passing for nothing or for things (see `findsOut`), or lies unconscious, as the sleeping do, unaware of anything;
 * nobody where what a spell of theirs left barks at any of those, nor whom an alarm of theirs has told (see `warnedBy`).
 */
export function takenBySurprise(battle: Battle, side: readonly Fighter[], comers: readonly Fighter[]): Fighter[] {
  if (comers.length < 1 || comers.some((comer) => isBarkedAt(battle, comer))) return [];
  const warned = warnedBy(battle, side, comers);
  const isUnaware = (one: Fighter): boolean =>
    hasCondition(one, 'unconscious') || comers.every((comer) => !findsOut(battle, one, comer));
  return side.filter((one) => !warned.includes(one) && mayBeSurprised(one) && isUnaware(one));
}

/** Whether what a spell of the other side's left barks at a creature: at any that is near it but a tiny one. */
export function isBarkedAt(battle: Battle, comer: Fighter): boolean {
  if (isNoLarger(comer, 'tiny')) return false;
  return battle.standing.some(({ spell, from, centre }) => {
    const { barks } = battle.spellOf(spell) ?? {};
    if (barks === undefined || centre === undefined || fighterOf(battle, from)?.side === comer.side) return false;
    return feetBetween(battle.ground.grid, { at: centre, span: 1 }, comer) <= barks;
  });
}

/** Whether a fighter may be taken by surprise at all (see `BoonGiven.unsurprised`). */
export function mayBeSurprised(fighter: Fighter): boolean {
  return !boonsOf(fighter).some(({ unsurprised }) => unsurprised);
}

/**
 * Has a fighter taken by surprise go into its rage before all else on its first turn, where it may and will, by which of
 * the ways it has it picks, and act on that turn as on any other for it (see `BoonGiven.ragesFirst`).
 */
export function rageThroughSurprise(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  if (!isSurprised(fighter) || !traitBoonsOf(fighter.creature).some(({ boon }) => boon.ragesFirst)) return [];
  const rages = usesOf(battle, fighter, 'bonus').filter(({ action }) => action.kind === 'gives' && action.gives?.rage);
  const options = rages.map(({ action: { name } }) => ({ id: name, name }));
  const [first] = options;
  if (!first) return [];
  const about = { is: 'surprised', who: fighter.id, name: first.name } as const;
  const pick = decide(battle, fighter, about, options, () => first.id);
  const rage = rages.find(({ action }) => action.name === pick);
  if (!rage) return [];
  fighter.reacted = undefined;
  const isCaught = dropEffects(fighter, (one) => one.name === LOSES_TURN && one.from === fighter.id);
  return [...isCaught, ...perform(battle, fighter, rage, {}, draw)];
}
