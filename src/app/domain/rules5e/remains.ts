import type { Battle, CalledUp, Fighter } from '@axe/domain/rules5e/battle';
import { type BattleGround, footprintOf, GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import { writeSettled } from '@axe/domain/rules5e/monster-variants';
import { isInRepose } from '@axe/domain/rules5e/raising';
import type { Creature, CreatureSize } from '@axe/domain/rules5e/rules-data';
import type { Waking } from '@axe/domain/rules5e/slain-rise';

/** What is left of somebody dead: nothing but bones, or a body with flesh on them. */
export type RemainsKind = 'bones' | 'corpse';

/** What is left of one of the folk who died, lying about where it may be made to rise. */
export interface Remains {
  /** What it goes by: the mark of whoever died, or the name of the heap of bones on the board. */
  readonly id: string;
  /** The first of the cells it lies on, and how many those are across. */
  at: number;
  readonly span: number;
  /** What it is; `itself` for what is left of one that is none of the folk, but comes back to life by itself. */
  readonly of: RemainsKind | 'itself';
  /** The languages whoever it is left of knew in life, which one that rises out of it may understand yet. */
  readonly tongues?: readonly string[];
  /** The round of the fight going on in which whoever it is left of died in it. */
  readonly diedOn?: number;
  /** Whether it is left of one who had risen from the dead already. */
  readonly hadRisen?: true;
  /** Whether the spirit of whoever it was has risen out of it. */
  readonly spiritless?: true;
  /** What it will rise as by itself, and when, for one killed by something that has its dead do so. */
  readonly waking?: Waking;
}

/** What those who were made to rise out of what was left of the folk leave as they are brought down again. */
const LEFT_BY: Readonly<Record<string, RemainsKind>> = {
  skeleton: 'bones',
  zombie: 'corpse',
  ghoul: 'corpse',
  ghast: 'corpse',
  wight: 'corpse',
  mummy: 'corpse',
};

/** How large those are out of whose bones or bodies somebody is made to rise. */
const SIZES: readonly CreatureSize[] = ['medium', 'small'];

/** How far from where a body fell it is taken to lie where another lies there already, in cells. */
const APART_RINGS = 6;

/** Whether a creature is one of those made to rise out of what was left of somebody, and so leaves that again. */
export function isRisenDead({ id }: Pick<Creature, 'id'>): boolean {
  return id in LEFT_BY;
}

/**
 * What a creature leaves that dies, out of which the dead may be made to rise, or it rises by itself: nothing, for any
 * other than the folk that does not.
 */
export function leftOf(creature: Creature, waking?: Waking): Pick<Remains, 'of' | 'hadRisen' | 'tongues'> | undefined {
  if (waking?.isItself) return { of: 'itself' };
  if (!SIZES.includes(creature.size)) return undefined;
  const { tongues } = creature;
  const knew = tongues?.length ? { tongues } : {};
  if (isRisenDead(creature)) return { of: LEFT_BY[creature.id], hadRisen: true, ...knew };
  return countsAsOneOf(creature, ['humanoid']) ? { of: 'corpse', ...knew } : undefined;
}

/** What is settled of one that rises out of what is left of somebody: the languages that one knew in life. */
export function knownInLife({ tongues }: Partial<Pick<Remains, 'tongues'>>): Pick<CalledUp, 'settled'> {
  return tongues ? { settled: writeSettled({ tongues }) } : {};
}

/**
 * What is left of one of those in a fight, where it lies dead and nothing has kept its body from rising: a statue of
 * ice is no corpse until it thaws.
 */
function bodyOf(one: Fighter): Remains | undefined {
  const { dead, dust, statue, gone, called, diedOn, deadFor, risen, creature, id, at, span, waking } = one;
  if (!dead || dust || gone || risen === 'body' || isInRepose(one) || statue) return undefined;
  if (called && (diedOn ?? deadFor) === undefined) return undefined;
  const left = leftOf(creature, waking);
  if (!left) return undefined;
  return {
    id,
    at,
    span,
    ...left,
    ...(diedOn === undefined ? {} : { diedOn }),
    ...(risen === 'spirit' ? { spiritless: true } : {}),
    ...(waking ? { waking } : {}),
  };
}

/**
 * Everything that is left of the folk who died about a place and may be made to rise: the bodies of those of the fight,
 * of those who were carried off the board, and the bones that lay there. Each lies on cells of its own.
 */
export function remainsAbout(battle: Battle): Remains[] {
  const { fighters, about = [], remains = [], ground } = battle;
  return lieApart(ground, [...[...fighters, ...about].flatMap((one) => bodyOf(one) ?? []), ...remains]);
}

/** Some of what is left of the dead with those moved aside that lie where another does, to the nearest free ground. */
function lieApart(ground: BattleGround, all: readonly Remains[]): Remains[] {
  const taken = new Set<number>();
  const isFree = (at: number, span: number): boolean => {
    const cells = footprintOf(ground.grid, { at, span });
    return (
      cells.length === span * span && cells.every((one) => !taken.has(one) && !groundIs(ground, one, GROUND.solid))
    );
  };
  return all.map((one) => {
    const { at, span } = one;
    const under = footprintOf(ground.grid, one);
    const lies = under.some((cell) => taken.has(cell))
      ? (nearestTo(ground.grid, at, (to) => isFree(to, span)) ?? at)
      : at;
    for (const cell of footprintOf(ground.grid, { at: lies, span })) taken.add(cell);
    return lies === at ? one : { ...one, at: lies };
  });
}

/** The cell nearest to one, but that itself, that does for something, of those no farther off than a few cells. */
export function nearestTo(
  { cols, rows }: BattleGround['grid'],
  at: number,
  isOne: (at: number) => boolean
): number | undefined {
  const [col, row] = [at % cols, Math.floor(at / cols)];
  for (let ring = 1; ring <= APART_RINGS; ring++) {
    for (let y = Math.max(0, row - ring); y <= Math.min(rows - 1, row + ring); y++) {
      for (let x = Math.max(0, col - ring); x <= Math.min(cols - 1, col + ring); x++) {
        if (Math.max(Math.abs(x - col), Math.abs(y - row)) === ring && isOne(y * cols + x)) return y * cols + x;
      }
    }
  }
  return undefined;
}

/** Has something have risen out of what is left of somebody: the body itself, which is gone from there, or its spirit. */
export function riseFrom(battle: Battle, id: string, as: 'body' | 'spirit'): void {
  const one = [...battle.fighters, ...(battle.about ?? [])].find((other) => other.id === id);
  if (one) one.risen = as;
  else {
    battle.remains = battle.remains?.flatMap((left) => {
      if (left.id !== id) return [left];
      return as === 'body' ? [] : [{ ...left, spiritless: true as const }];
    });
  }
}
