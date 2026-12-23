import { makesOut } from '@axe/domain/adventure/lookout';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { ETHEREAL, GROUND, openGround, UNDERGROUND } from '@axe/domain/rules5e/battle-ground';
import { modeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { canSee, findsOut } from '@axe/domain/rules5e/conditions';
import { worthOfOwnGift } from '@axe/domain/rules5e/own-gifts';
import type { AttackAction, Creature, RulesEdition, SmallAction } from '@axe/domain/rules5e/rules-data';
import { feelsStir } from '@axe/domain/rules5e/sensing';
import { takenBySurprise } from '@axe/domain/rules5e/surprise';
import { mayStepTo } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const cell = (col: number, row: number): number => row * COLS + col;

interface Met {
  battle: Battle;
  a: Fighter;
  foe: Fighter;
}

/** An ankheg, which feels what stirs within sixty feet, with somebody so many cells off, on ground as told. */
function met(edition: RulesEdition, far = 4, a: Partial<Creature> = {}, change?: (cells: Uint16Array) => void): Met {
  const ground = openGround(COLS, COLS);
  change?.(ground.cells);
  const battle = battleOf(
    [
      ['foe', rulesShelf(edition).monster('ankheg'), 2, 5],
      ['a', dummy({ hp: 60, ...a }), 3 + far, 5],
    ],
    { edition, ground }
  );
  return { battle, a: fighterIn(battle, 'a'), foe: fighterIn(battle, 'foe') };
}
const unseen = ({ a }: Met): void => void a.effects.push({ name: 'x', from: 'a', condition: 'invisible' });
const bite = ({ creature }: Fighter): AttackAction =>
  creature.actions!.find((one): one is AttackAction => one.kind === 'attack')!;
const modeAt = ({ battle, a, foe }: Met): string =>
  modeOfBlow(battle, foe, a, { far: false, long: false }, { action: bite(foe) });

describe('feeling what stirs through the ground', () => {
  it.each(BOOKS)('is knowing where somebody is, and not seeing them (%s)', (edition) => {
    const at = met(edition);
    expect([canSee(at.battle, at.foe, at.a), modeAt(at)]).toEqual([true, 'plain']);
    unseen(at);
    at.a.hidden = 30;
    expect([findsOut(at.battle, at.foe, at.a), canSee(at.battle, at.foe, at.a)]).toEqual([true, false]);
    expect(modeAt(at)).toBe('disadvantage');
  });

  it.each(BOOKS)('goes as far as the sense does, whatever is between (%s)', (edition) => {
    const wall = (cells: Uint16Array): void => {
      for (let row = 0; row < COLS; row++) cells[cell(5, row)] = GROUND.solid | GROUND.opaque;
    };
    const feels = (far: number): boolean => {
      const { battle, foe, a } = met(edition, far, {}, wall);
      return feelsStir(battle, foe, a);
    };
    expect([feels(12), feels(13)]).toEqual([true, false]);
    const { battle, foe, a } = met(edition, 4, {}, wall);
    expect(canSee(battle, foe, a)).toBe(false);
  });

  it.each(BOOKS)('is of nothing in the air, inside of another, or off the plane (%s)', (edition) => {
    const feels = (a: Partial<Creature>, change?: (at: Met) => void): boolean => {
      const at = met(edition, 4, a);
      change?.(at);
      return feelsStir(at.battle, at.foe, at.a);
    };
    expect(feels({})).toBe(true);
    expect(feels({ speed: { walk: 30, fly: 30 } })).toBe(false);
    expect([feels({}, ({ a }) => (a.up = 10)), feels({}, ({ foe }) => (foe.up = 10))]).toEqual([false, false]);
    expect(feels({}, ({ a }) => (a.within = 'foe'))).toBe(false);
    expect(feels({}, ({ a }) => (a.within = ETHEREAL))).toBe(false);
    expect(feels({}, ({ a }) => (a.up = -10))).toBe(true);
  });

  it.each(BOOKS)('is of one that goes through the ground, and by it, whatever else that one can do (%s)', (edition) => {
    const at = met(edition, 4, { speed: { walk: 30, fly: 30, burrow: 30 } });
    expect(feelsStir(at.battle, at.foe, at.a)).toBe(false);
    at.a.within = UNDERGROUND;
    expect([feelsStir(at.battle, at.foe, at.a), canSee(at.battle, at.foe, at.a)]).toEqual([true, false]);
    at.foe.within = UNDERGROUND;
    expect(feelsStir(at.battle, at.foe, at.a)).toBe(true);
    at.a.within = undefined;
    expect(feelsStir(at.battle, at.foe, at.a)).toBe(false);
    at.a.creature = { ...at.a.creature, speed: { walk: 30 } };
    expect(feelsStir(at.battle, at.foe, at.a)).toBe(true);
  });

  it('is of nobody without a body by the older rules', () => {
    const feels = (edition: RulesEdition): boolean => {
      const traits = [{ name: 'Incorporeal Movement', text: '', does: 'incorporeal' as const }];
      const { battle, foe, a } = met(edition, 4, { traits });
      return feelsStir(battle, foe, a);
    };
    expect([feels('5.1'), feels('5.2.1')]).toEqual([false, true]);
  });

  it('is of what is on the same ground or in the same water', () => {
    const { battle, foe, a } = met('5.2.1');
    battle.ground = { ...battle.ground, waters: new Map([[a.at, 10]]) };
    expect(feelsStir(battle, foe, a)).toBe(false);
    battle.ground = { ...battle.ground, waters: new Map([...battle.ground.cells.keys()].map((at) => [at, 10])) };
    expect(feelsStir(battle, foe, a)).toBe(true);
  });

  it('finds out one that keeps still by its nature by the newer rules alone, there being nothing to feel by the older', () => {
    const finds = (edition: RulesEdition): boolean => {
      const traits = [{ name: 'False Appearance', text: '', unnoticed: 'always' as const }];
      const { battle, foe, a } = met(edition, 4, { traits });
      return findsOut(battle, foe, a);
    };
    expect(BOOKS.map(finds)).toEqual([false, true]);
  });

  it.each(BOOKS)('has nobody come upon it unawares, but one who flies (%s)', (edition) => {
    const surprises = (a: Partial<Creature>): boolean => {
      const at = met(edition, 4, a);
      at.a.hidden = 30;
      return takenBySurprise(at.battle, [at.foe], [at.a]).length > 0;
    };
    expect([surprises({}), surprises({ speed: { walk: 30, fly: 30 } })]).toEqual([false, true]);
  });

  it('has one that teleports where it does not see keep clear of whom any of its side feels', () => {
    const steps = (far: number): boolean => {
      const { battle, foe, a } = met('5.2.1', far);
      a.effects.push({ name: 'x', from: 'a', condition: 'invisible' });
      return mayStepTo(battle, foe, a.at - (foe.span - 1), 500, true);
    };
    expect([steps(4), steps(14)]).toEqual([false, true]);
  });

  it('is worth to one what it finds by it that it knew nothing of, on the ground', () => {
    const worth = (change?: (at: Met) => void): number | undefined => {
      const battle = battleOf([
        ['foe', dummy({ hp: 60 }), 2, 5],
        ['a', dummy({ hp: 60 }), 6, 5],
      ]);
      const at = { battle, foe: fighterIn(battle, 'foe'), a: fighterIn(battle, 'a') };
      unseen(at);
      change?.(at);
      const gives = { senses: { tremorsense: 60 } };
      return worthOfOwnGift(battle, at.foe, { kind: 'gives', name: 'Feel', text: '', gives } as SmallAction);
    };
    const hides = ({ a }: Met): void => void (a.hidden = 30);
    const flies = (at: Met): void => {
      hides(at);
      at.a.up = 10;
    };
    expect([worth(), worth(hides), worth(flies)]).toEqual([0, 4, 0]);
  });

  it('has a lookout make out whoever comes in the dark, though not through a wall', () => {
    const makes = (change?: (cells: Uint16Array) => void): boolean => {
      const { battle, foe, a } = met('5.2.1', 7, {}, change);
      foe.creature = { ...foe.creature, senses: { tremorsense: 60 } };
      return makesOut(battle, { fighter: foe, mood: 'guard' }, a);
    };
    const dark = (cells: Uint16Array): void => void cells.fill(GROUND.dark);
    const walled = (cells: Uint16Array): void => {
      for (let row = 0; row < COLS; row++) cells[cell(5, row)] = GROUND.solid | GROUND.opaque;
    };
    expect([makes(), makes(dark), makes(walled)]).toEqual([true, true, false]);
  });
});
