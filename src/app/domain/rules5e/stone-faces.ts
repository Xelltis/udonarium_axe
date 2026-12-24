import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { homeOf, isUp } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, footprintOf, wayTo } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { wayNear } from '@axe/domain/rules5e/commands';
import { canSeeAt, dropEffects, feetLeft } from '@axe/domain/rules5e/conditions';
import { isNoLarger } from '@axe/domain/rules5e/fit-for';
import { ROUNDS_A_DAY, ROUNDS_A_MINUTE } from '@axe/domain/rules5e/rounds';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { isSet, type Snare, spring } from '@axe/domain/rules5e/snares';
import { reachFor, walk } from '@axe/domain/rules5e/walking';

/** What the pull of a face of stone goes by, on whoever feels it: as the trap does (see `calledSnare`). */
export const FACE = 'snare-maw';

/** How hard that pull is to withstand, and how near to it that is felt with the face out of sight, in feet. */
const PULL_DC = 18;
const PULL_FEET = 60;
/** What crawling into the mouth takes of how far one goes, in feet. */
const CRAWL_FEET = 2 * FEET_A_CELL;

/** The faces of stone about with a spell on them that has whoever comes before them crawl into their mouth. */
function facesPulling({ edition, snares = [] }: Battle): Snare[] {
  return snares.filter((snare) => snare.kind === 'maw' && snare.draws === true && isSet(edition, snare));
}

/** Whether a face of stone has a creature in its pull. */
export function isPulled({ effects }: Pick<Fighter, 'effects'>): boolean {
  return effects.some(({ pulled }) => pulled !== undefined);
}

/** Where the mouth of a face is come to. */
function mouthOf({ cells: [at] }: Snare): { at: number; span: number } {
  return { at, span: 1 };
}

function isFelt(battle: Battle, who: Fighter, face: Snare): boolean {
  const mouth = mouthOf(face);
  return feetBetween(battle.ground.grid, who, mouth) <= PULL_FEET || canSeeAt(battle, who, mouth);
}

function withstand(battle: Battle, who: Fighter, draw: Draw): { beat: Beat; made: boolean } {
  return rollSave(battle, who, 'wis', PULL_DC, { name: FACE, by: undefined, grave: true }, draw);
}

/** Has somebody who withstood the pull of a face, or got over it, feel nothing of it for a minute. */
function harden(battle: Battle, who: Fighter, { id }: Snare): void {
  const turns = { turns: ROUNDS_A_MINUTE, fresh: battle.turn === who.id };
  who.effects.push({ name: FACE, from: who.id, until: 'minute', ...turns, unpulled: id });
}

/**
 * Has those of the party who come within sight or sixty feet of a face of stone that draws them save against its pull,
 * as many as are people, which is what it was set to draw: whoever does not is in it till the face is out of its sight
 * and mind (see {@link comeOutOfPull}), the spell on that is no more, or a save it has each day has it over it.
 */
export function comeBeforeFaces(battle: Battle, draw: Draw): Beat[] {
  return facesPulling(battle).flatMap((face) =>
    battle.fighters.flatMap((who): Beat[] => {
      const isProof = who.effects.some(({ pulled, unpulled }) => pulled !== undefined || unpulled === face.id);
      if (homeOf(who) !== 'party' || who.creature.type !== 'humanoid' || !isUp(who) || who.gone || isProof) return [];
      if (!isFelt(battle, who, face)) return [];
      const { beat, made } = withstand(battle, who, draw);
      if (made) {
        harden(battle, who, face);
        return [beat];
      }
      const onAfar = { ability: 'wis', dc: PULL_DC, left: ROUNDS_A_DAY, anywhere: true } as const;
      who.effects.push({ name: FACE, from: who.id, until: 'cured', pulled: face.id, onAfar });
      return [beat, { is: 'lured', who: who.id, name: FACE, on: true }];
    })
  );
}

/**
 * Has somebody in the pull of a face go to it as its turn begins, as far as its feet take it and whatever blows that
 * draws, and crawl into the mouth, where nothing is left of it, once it has come to that with enough of its way to go.
 * All it had left to go is spent on it, as it goes nowhere else of its own will.
 */
export function goToFace(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  const on = who.effects.find(({ pulled }) => pulled !== undefined);
  if (!on) return [];
  const face = facesPulling(battle).find(({ id }) => id === on.pulled);
  if (!face) return letGo(who, () => true);
  if (feetLeft(battle, who) < FEET_A_CELL) return [];
  const isThere = (): boolean => footprintOf(battle.ground.grid, who).includes(face.cells[0]);
  const beats = isThere() ? [] : goUp(battle, who, face, draw);
  if (isUp(who) && isThere() && isNoLarger(who, 'medium') && feetLeft(battle, who) >= CRAWL_FEET) {
    return [...beats, ...spring(battle, face, who, draw)];
  }
  who.spent.feet += feetLeft(battle, who);
  return beats;
}

/** Goes to the mouth of a face, or as near that as one comes where somebody is in the way. */
function goUp(battle: Battle, who: Fighter, face: Snare, draw: Draw): Beat[] {
  const aim = 0;
  const reach = reachFor(battle, who, Infinity, 0, false, { aim });
  const [mouth] = face.cells;
  const isFree = reach.feet[mouth] < Infinity && reach.stops(mouth);
  const way = isFree ? wayTo(reach, mouth) : wayNear(battle, who, mouthOf(face), aim);
  if (!way) return [];
  const goes: Beat = { is: 'lured', who: who.id, name: FACE, on: true, goes: true };
  return [goes, ...walk(battle, who, way, feetLeft(battle, who), draw, { aim })];
}

/** Has somebody in the pull of a face save to be out of it as its turn ends, where it neither sees nor feels that. */
export function comeOutOfPull(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  const face = facesPulling(battle).find(({ id }) => who.effects.some(({ pulled }) => pulled === id));
  if (!face || !isUp(who) || isFelt(battle, who, face)) return [];
  const { beat, made } = withstand(battle, who, draw);
  if (!made) return [beat];
  const beats = letGo(who, () => true);
  harden(battle, who, face);
  return [beat, ...beats];
}

/** Has nobody be in the pull of a face any more that has no spell on it now. */
export function endPull(battle: Battle, id: string): Beat[] {
  return battle.fighters.flatMap((who) => letGo(who, (pulled) => pulled === id));
}

function letGo(who: Fighter, isOver: (pulled: string) => boolean): Beat[] {
  if (!who.effects.some(({ pulled }) => pulled !== undefined && isOver(pulled))) return [];
  return [
    ...dropEffects(who, ({ pulled }) => pulled !== undefined && isOver(pulled)),
    { is: 'lured', who: who.id, name: FACE, on: false },
  ];
}
