import type { RunCast } from '@axe/domain/adventure/run-board';
import { mayHoldNeedle } from '@axe/domain/adventure/run-surprise';
import { roundsToBatter } from '@axe/domain/rules5e/battering';
import type { Battle } from '@axe/domain/rules5e/battle';
import { fixtureOfId, type FixtureSort } from '@axe/domain/rules5e/fixture-ids';
import { bestForce, burstable, chanceToBurst, type Fixture, fixturesAbout } from '@axe/domain/rules5e/fixtures';
import { isBeside } from '@axe/domain/rules5e/snare-stops';
import { holdOn } from '@axe/domain/rules5e/uses';
import { sectionsStanding } from '@axe/domain/rules5e/wall-sections';

/** Two ways of breaking something: by one check of strength, and by striking at it till it is in pieces. */
export type BreakingHow = 'burst' | 'batter';

/** Something somebody may break where they stand with no fight on, and one way of doing so. */
export interface Breaking {
  /** The name it goes by (see `Fixture` and `StruckSection`). */
  readonly id: string;
  /** What it is told as: the sort of thing it is, or for one that is opened its kind. */
  readonly what: string;
  readonly how: BreakingHow;
  readonly one: RunCast;
  /** What a check to burst it open has to come to. */
  readonly dc?: number;
  /** How many rounds it is taken to need to strike it to pieces. */
  readonly rounds?: number;
}

/** What each sort of thing of a place is offered as, the lock of a door being one more way of breaking the door. */
const OFFERED: Readonly<Record<FixtureSort, string | undefined>> = {
  door: 'door',
  lock: 'door',
  lid: 'lid',
  statue: 'statue',
  thing: 'thing',
  stone: undefined,
  face: undefined,
};

/**
 * What those of a party may break where they stand with no fight on, each way of it once for each sort of thing there
 * is, by whoever does that best: the doors that are locked, the lids of the pits they know of, the statues that breathe
 * fire, and what may have a needle in its lock and the walls spells left for good, both struck to pieces alone.
 */
export function breakingAtHand(battle: Battle, mine: readonly RunCast[]): Breaking[] {
  const best = new Map<string, { breaking: Breaking; worth: number }>();
  const offer = (breaking: Breaking, worth: number): void => {
    const key = `${breaking.how}/${breaking.what}`;
    if (worth > (best.get(key)?.worth ?? -Infinity)) best.set(key, { breaking, worth });
  };
  const offerToBatter = (one: RunCast, { id, cells }: Pick<Fixture, 'id' | 'cells'>, what: string): void => {
    // Nobody strikes at what they do not stand by, and to look a thing up among all there is takes far longer than to tell.
    if (!isBeside(battle, one.fighter, cells)) return;
    const rounds = roundsToBatter(battle, one.fighter, id);
    if (rounds < Infinity) offer({ id, what, how: 'batter', one, rounds }, -rounds);
  };
  const all = fixturesAbout(battle).filter((one) => isWorthBreaking(one) && isKnown(battle, one));
  const stone = sectionsStanding(battle).filter(
    ({ standing, section }) => standing.forGood && isKnown(battle, section)
  );
  for (const one of mine) {
    const { fighter } = one;
    if (holdOn(fighter)) continue;
    const near = new Set(burstable(battle, fighter).map(({ id }) => id));
    for (const fixture of all) {
      const { id, sort } = fixture;
      const what = fixtureOfId(id)?.kind ?? OFFERED[sort];
      if (what === undefined) continue;
      const chance = sort !== 'thing' && near.has(id) ? chanceToBurst(battle, fighter, fixture) : 0;
      if (chance > 0) offer({ id, what, how: 'burst', one, dc: bestForce(battle, fighter, fixture)?.dc }, chance);
      offerToBatter(one, fixture, what);
    }
    for (const { id, section } of stone) offerToBatter(one, { id, cells: section.cells }, 'wall');
  }
  return [...best.values()].map(({ breaking }) => breaking);
}

function isWorthBreaking({ id, sort, hp }: Fixture): boolean {
  if (hp <= 0 || OFFERED[sort] === undefined) return false;
  return sort !== 'thing' || mayHoldNeedle(fixtureOfId(id)?.kind);
}

function isKnown({ floor }: Battle, { cells }: Pick<Fixture, 'cells'>): boolean {
  return !floor || cells.some((cell) => floor.isKnown(cell));
}
