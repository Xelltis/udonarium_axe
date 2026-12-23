import { tellOf } from '@axe/domain/rules5e/harm';
import { throwFor } from '@axe/domain/rules5e/inspired-dice';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { canSee, canSeeAt, dropEffects, hasCondition, scoreOf } from '@axe/domain/rules5e/conditions';
import { modifierOf } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import { sensesOf } from '@axe/domain/rules5e/sensing';

/** What a twenty-sided die comes to at the least to turn an attack to one of so many duplicates, by the older rules. */
const TURNED_FROM: readonly number[] = [Infinity, 11, 8, 6];

/** The spell that gives them, as what a die is thrown for. */
const MIRROR_IMAGE = 'mirror-image';

/** What a six-sided die thrown for a duplicate comes to at the least for one to be hit instead, by the newer rules. */
const HIT_FROM = 3;

/** How many duplicates of itself a creature has about it for attacks to go at (see `BoonGiven.images`). */
export function imagesOf({ effects }: Pick<Fighter, 'effects'>): number {
  return Math.max(0, ...effects.map(({ boon }) => boon?.images ?? 0));
}

/**
 * Whether the duplicates of a creature are anything to one attacking it: not to one that cannot see it, or makes it out
 * by blindsight or truesight from where it is; and by the newer rules not to one that has either of those at all, nor
 * to one that is blinded, as anybody is to what darkness or fog hides.
 */
export function isMirroredTo(battle: Battle, attacker: Fighter, target: Fighter): boolean {
  if (imagesOf(target) < 1) return false;
  const { blindsight = 0, truesight = 0 } = sensesOf(attacker);
  const keen = Math.max(blindsight, truesight);
  if (battle.edition === '5.2.1')
    return keen < 1 && !hasCondition(attacker, 'blinded') && canSeeAt(battle, attacker, target);
  return feetBetween(battle.ground.grid, attacker, target) > keen && canSee(battle, attacker, target);
}

/**
 * What the dice thrown for the duplicates of a creature came to: whether an attack goes at one, and the telling of it.
 */
export interface Mirrored {
  readonly isImage: boolean;
  readonly beat: Beat;
  /** What is told before that, of the dice thrown for it. */
  readonly told?: readonly Beat[];
}

/**
 * Whether an attack goes at a duplicate of its target instead by the older rules, which is told by a twenty-sided die
 * before the attack is rolled; nothing where there is none to throw for.
 */
export function drawnToImage(battle: Battle, attacker: Fighter, target: Fighter, draw: Draw): Mirrored | undefined {
  if (battle.edition !== '5.1' || !isMirroredTo(battle, attacker, target)) return undefined;
  return mirroredBy([rollDie(20, draw)], 20, TURNED_FROM[Math.min(3, imagesOf(target))], target);
}

/**
 * Whether an attack roll that has hit a creature hit a duplicate of it instead by the newer rules: with a six-sided die
 * for each there is, any of which may tell; nothing where there is none to throw for.
 */
export function hitsImage(battle: Battle, attacker: Fighter, target: Fighter, draw: Draw): Mirrored | undefined {
  if (battle.edition !== '5.2.1' || !isMirroredTo(battle, attacker, target)) return undefined;
  const told: Beat[] = [];
  const thrown = throwFor(battle, target, `${imagesOf(target)}d6`, MIRROR_IMAGE, draw, tellOf(told));
  return { ...mirroredBy([...thrown.faces], 6, HIT_FROM, target), told };
}

function mirroredBy(faces: number[], sides: 6 | 20, least: number, { id }: Fighter): Mirrored {
  const isImage = faces.some((face) => face >= least);
  return { isImage, beat: { is: 'mirrored', who: id, faces, sides, least, isImage } };
}

/** How hard a duplicate of a creature is to hit by the older rules, whatever that one wears or holds. */
export function armourOfImage(target: Fighter): number {
  return 10 + modifierOf(scoreOf(target, 'dex'));
}

/** Has one of the duplicates of a creature be destroyed, and the spell that made them be over with the last of them. */
export function breakImage(target: Fighter): Beat[] {
  const left = Math.max(0, imagesOf(target) - 1);
  for (const one of target.effects) if (one.boon?.images) one.boon = { ...one.boon, images: left };
  const told: Beat = { is: 'imageLost', who: target.id, left };
  return [told, ...(left > 0 ? [] : dropEffects(target, ({ boon }) => boon?.images !== undefined))];
}

/** How likely an attack is to come to its target itself, for the duplicates that one has about it. */
export function chancePastImages(battle: Battle, attacker: Fighter, target: Fighter): number {
  if (!isMirroredTo(battle, attacker, target)) return 1;
  const count = Math.min(3, imagesOf(target));
  return battle.edition === '5.1' ? (TURNED_FROM[count] - 1) / 20 : ((HIT_FROM - 1) / 6) ** count;
}
