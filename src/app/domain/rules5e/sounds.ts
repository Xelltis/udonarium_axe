import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { hears, isHushedAt } from '@axe/domain/rules5e/hushed';
import type { Spell } from '@axe/domain/rules5e/rules-data';

/** Something so loud that the books tell how far off it is heard: where it comes from, and how far that is in feet. */
export interface Sound {
  readonly at: number;
  readonly feet: number;
}

/**
 * What a spell sounds like as it is cast at a place, or by its caster where it goes out from that one, for one that is
 * heard so far off (see `Spell.heard`): nothing where no sound is made.
 */
export function soundOf(
  battle: Battle,
  caster: Fighter,
  { id, heard, range }: Pick<Spell, 'id' | 'heard' | 'range'>,
  aim: number
): Beat[] {
  if (heard === undefined) return [];
  const at = (range ?? 0) > 0 ? aim : caster.at;
  return isHushedAt(battle, { at, span: 1 }) ? [] : [{ is: 'booms', who: caster.id, name: id, at, feet: heard }];
}

/** Everything that was so loud among what came of something. */
export function soundsIn(beats: readonly Beat[]): Sound[] {
  return beats.flatMap((beat) => (beat.is === 'booms' ? [{ at: beat.at, feet: beat.feet }] : []));
}

/** Whether somebody hears something from where it is, whatever walls are between: near enough for it, and with ears. */
export function hearsSound(battle: Battle, fighter: Fighter, { at, feet }: Sound): boolean {
  const from = { at, span: 1 };
  return feetBetween(battle.ground.grid, fighter, from) <= feet && hears(battle, fighter, from);
}
