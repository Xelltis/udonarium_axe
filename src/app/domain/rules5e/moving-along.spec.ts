import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { settleImmersed } from '@axe/domain/rules5e/immersion';
import type { Creature, CreatureTrait, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { groundAfter, type Snare } from '@axe/domain/rules5e/snares';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 12;
const at = (col: number, row = 0): number => row * COLS + col;

interface Met {
  battle: Battle;
  me: Fighter;
}

/** Somebody at the left end of a board, in its turn, a foe out of the way at the far corner of it. */
function onGround(creature: Creature, ground: BattleGround, edition: RulesEdition = '5.2.1'): Met {
  const battle = battleOf(
    [
      ['me', creature, 0, 0],
      ['foe', dummy({ hp: 200 }), 11, 2],
    ],
    { edition, ground }
  );
  return { battle, me: fighterIn(battle, 'me') };
}

/** A creature with something of its own that bears on how it gets about, by the name of that. */
const having = (trait: Partial<CreatureTrait>): Creature =>
  dummy({ hp: 200, traits: [{ name: 'Its Way', text: '', ...trait }] });

/** A board all under water so deep, but for its first two columns. */
function pond(deep: number): BattleGround {
  const ground = openGround(COLS, 3);
  const wet = [...ground.cells.keys()].filter((cell) => cell % COLS > 1);
  return { ...ground, waters: new Map(wet.map((cell) => [cell, deep])) };
}

const feetTo = ({ battle, me }: Met, cell: number): number => reachFor(battle, me, 500, 0).feet[cell];

const wayTo = (col: number): number[] => Array.from({ length: col + 1 }, (_, one) => at(one));

const swum = { crosses: ['liquid', 'wall'] } as const;

describe('one who moves across water', () => {
  it('goes over it as over the ground in its own turn, and as slowly as anybody in that of another', () => {
    const runner = onGround(having(swum), pond(20));
    const other = onGround(dummy(), pond(20));
    expect([feetTo(runner, at(5)), feetTo(other, at(5))]).toEqual([25, 45]);
    runner.battle.turn = 'foe';
    expect(feetTo(runner, at(5))).toBe(45);
  });

  it('is under it once it stops there, and swims from there on', () => {
    const met = onGround(having(swum), pond(20));
    walk(met.battle, met.me, wayTo(5), 30, rolls());
    expect([met.me.at, met.me.spent.feet]).toEqual([at(5), 25]);
    settleImmersed(met.battle);
    expect(met.me.effects.map(({ name }) => name)).toEqual(['immersed']);
    expect(feetTo(met, at(6))).toBe(10);
  });

  it('comes dry to the other bank', () => {
    const { waters, ...ground } = pond(20);
    const met = onGround(having(swum), {
      ...ground,
      waters: new Map([...(waters ?? [])].filter(([c]) => c % COLS < 5)),
    });
    walk(met.battle, met.me, wayTo(5), 30, rolls());
    settleImmersed(met.battle);
    expect([met.me.at, met.me.effects]).toEqual([at(5), []]);
  });

  it.each<RulesEdition>(['5.1', '5.2.1'])('is a monk by %s from level 9 on', (edition) => {
    const goes = [8, 9].map((level) => feetTo(onGround(heroOf('monk', level, edition), pond(20), edition), at(5)));
    expect(goes).toEqual([45, 25]);
  });
});

describe('one who runs up walls', () => {
  /** Somebody on the floor of a pit thirty feet deep. */
  function inPit(creature: Creature, edition: RulesEdition): Met {
    const snare: Snare = { id: 'p', kind: 'pit', cells: [at(0)], tier: 1, sprung: 1, known: true };
    const met = onGround(creature, groundAfter(openGround(COLS, 3), [snare]), edition);
    met.battle.snares = [snare];
    met.me.up = -30;
    return met;
  }

  it('gets out of a pit as smooth as those of the newer rules, where nobody else climbs', () => {
    expect(feetTo(inPit(dummy(), '5.2.1'), at(1))).toBe(Infinity);
    expect(feetTo(inPit(having(swum), '5.2.1'), at(1))).toBe(35);
  });

  it('cannot stop on one, and gets nowhere without the feet for all of it', () => {
    const met = inPit(having(swum), '5.2.1');
    const beats = walk(met.battle, met.me, [at(0), at(1)], 30, rolls());
    expect([met.me.at, met.me.up, beats.some(({ is }) => is === 'climb')]).toEqual([at(0), -30, false]);
  });

  it('goes up one as fast as over the ground by the older rules', () => {
    expect(feetTo(inPit(dummy(), '5.1'), at(1))).toBe(65);
    expect(feetTo(inPit(having(swum), '5.1'), at(1))).toBe(35);
  });
});

describe('one with the stride of the land', () => {
  /** A board that is rough all over. */
  function rough(): BattleGround {
    const ground = openGround(COLS, 3);
    return { ...ground, cells: ground.cells.map((kind) => kind | GROUND.rough) };
  }

  it('is not slowed by rough ground, nor by the space of another', () => {
    expect(feetTo(onGround(dummy(), rough(), '5.1'), at(4))).toBe(40);
    const strides = onGround(having({ does: 'landsStride' }), rough(), '5.1');
    expect(feetTo(strides, at(4))).toBe(20);
  });

  it('is slowed all the same by what a spell left lying', () => {
    const met = onGround(having({ does: 'landsStride' }), openGround(COLS, 3), '5.1');
    const spell = 'spike-growth';
    const cells = [...met.battle.ground.cells.keys()];
    met.battle.standing.push({ from: 'foe', spell, level: 2, dc: 15, bonus: 7, plus: 4, round: 1, turns: 10, cells });
    expect(feetTo(met, at(4))).toBe(40);
  });

  it.each([
    ['ranger', 8],
    ['druid', 6],
  ] as const)('is a %s of level %i, who saves the better against plants of magic', (role, level) => {
    const met = onGround(heroOf(role, level, '5.1'), rough(), '5.1');
    expect(feetTo(met, at(4))).toBe(20);
    const against = (name: string) => saveOddsOf(met.battle, met.me, 'str', { name, spell: true, by: 'foe' }).mode;
    expect([against('entangle'), against('web')]).toEqual(['advantage', 'plain']);
  });
});

describe('Escape the Horde', () => {
  /** Somebody who walks off from beside a foe, and what the foe rolls as it strikes at them for that. */
  function leaving(creature: Creature): Beat[] {
    const battle = battleOf([
      ['me', creature, 5, 5],
      ['foe', dummy({ hp: 200 }), 5, 6],
    ]);
    const me = fighterIn(battle, 'me');
    const cols = battle.ground.grid.cols;
    return walk(battle, me, [5 * cols + 5, 4 * cols + 5], 30, rolls([12, 20], [3, 20], [1, 6]));
  }

  it('has those one leaves the reach of strike at a disadvantage', () => {
    const rolled = (creature: Creature) =>
      leaving(creature).flatMap((one) => (one.is === 'attack' ? one.roll.mode : []));
    expect(rolled(dummy({ hp: 200 }))).toEqual(['plain']);
    expect(rolled(heroOf('ranger', 7))).toEqual(['disadvantage']);
  });

  it('weighs what it would draw by leaving half as heavily as others do', () => {
    const dreadOf = (trait: Partial<CreatureTrait>): number => {
      const battle = battleOf([
        ['me', having(trait), 5, 5],
        ['foe', dummy({ hp: 200 }), 5, 6],
      ]);
      return reachFor(battle, fighterIn(battle, 'me'), 30).dread[4 * battle.ground.grid.cols + 5];
    };
    expect(dreadOf({ does: 'escapesHorde' })).toBe(dreadOf({}) / 2);
    expect(dreadOf({})).toBeGreaterThan(0);
  });
});
