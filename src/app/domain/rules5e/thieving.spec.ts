import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { disarm } from '@axe/domain/rules5e/snare-stops';
import { kegAt, type Snare } from '@axe/domain/rules5e/snares';
import { inTheWay, type Lock, mayPick, pickLock, toHand } from '@axe/domain/rules5e/thieving';
import { doPlain } from '@axe/domain/rules5e/uses';
import { handDoes, heroOf, knowing, offered } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
/** The cells of a column of the board of twenty by twenty. */
const column = (col: number): number[] => Array.from({ length: COLS }, (_, row) => row * COLS + col);
/** The cell of the door in the wall, and of one before it. */
const DOOR = 5 * COLS + 10;

/** A rogue on one side of a wall and a foe on the other, with a door in the wall that is locked. */
function walled(edition: RulesEdition = '5.2.1', level = 3, at = 9): { battle: Battle; me: Fighter; lock: Lock } {
  const battle = battleOf(
    [
      ['me', knowing(heroOf('rogue', level, edition), []), at, 5],
      ['foe', dummy({ hp: 200 }), 15, 5],
    ],
    { edition }
  );
  for (const cell of column(10)) battle.ground.cells[cell] |= GROUND.solid | GROUND.opaque;
  const lock: Lock = { cells: [DOOR] };
  battle.locks = [lock];
  return { battle, me: fighterIn(battle, 'me'), lock };
}

const wireAt = (cells: number[], over: Partial<Snare> = {}): Snare => ({
  id: 't',
  kind: 'needle',
  cells,
  tier: 0,
  known: true,
  ...over,
});
const is = (beats: readonly Beat[] | null, kind: Beat['is']) => (beats ?? []).filter((beat) => beat.is === kind);

describe('picking a lock', () => {
  it('is a check of 15 that leaves the door shut and no more, by the newer rules with advantage', () => {
    const { battle, me, lock } = walled();
    const beats = pickLock(battle, lock, me, rolls([2, 20], [8, 20]));
    expect(beats).toMatchObject([
      { is: 'unlock', who: 'me', dc: 15, made: true, cells: [DOOR], roll: { faces: [2, 8], total: 15 } },
    ]);
    expect(battle.ground.cells[DOOR] & (GROUND.solid | GROUND.door)).toBe(GROUND.door);
    expect(mayPick(battle, me, lock)).toBe(false);
  });

  it('goes by dexterity and the proficiency with the tools alone by the older', () => {
    const { battle, me, lock } = walled('5.1');
    const [beat] = pickLock(battle, lock, me, rolls([10, 20]));
    expect(beat).toMatchObject({ made: true, roll: { faces: [10], total: 15 } });
    expect(lock.picked).toBe(true);
  });

  it('takes thieves’ tools, and standing by the door on either side of the wall', () => {
    const { battle, me, lock } = walled();
    expect(mayPick(battle, me, lock)).toBe(true);
    expect(mayPick(battle, { ...me, creature: heroOf('fighter', 3) }, lock)).toBe(false);
    expect(mayPick(battle, { ...me, at: me.at - 1 }, lock)).toBe(false);
  });
});

describe('the check a trap is seen to with', () => {
  const trapOf: Record<RulesEdition, Snare> = {
    '5.1': wireAt([64], { kind: 'net' }),
    '5.2.1': { id: 't', kind: 'needle', cells: [], tier: 0, known: true },
  };
  const rolled = (edition: RulesEdition, role: 'rogue' | 'fighter') => {
    const battle = battleOf([['a', heroOf(role, 5, edition), 3, 3]], { edition });
    const [beat] = disarm(battle, { ...trapOf[edition] }, fighterIn(battle, 'a'), rolls([10, 20], [12, 20], [1, 20]));
    return beat.is === 'disarm' ? beat.roll!.faces.length : 0;
  };

  it('has advantage by the newer rules for one proficient with the tools, and none against anybody', () => {
    expect([rolled('5.2.1', 'rogue'), rolled('5.2.1', 'fighter')]).toEqual([2, 1]);
  });

  it('has disadvantage by the older for one without the tools', () => {
    expect([rolled('5.1', 'rogue'), rolled('5.1', 'fighter')]).toEqual([1, 2]);
  });
});

describe('fast hands', () => {
  const bonus = (battle: Battle, me: Fighter): string[] =>
    handUsesOf(battle, me)
      .filter(({ as, isReady }) => as === 'bonus' && isReady)
      .map(({ name }) => name);

  it('pick a lock and see to a trap with the bonus action from level 3, where there is one to hand', () => {
    const { battle, me } = walled();
    battle.snares = [wireAt([me.at - 1])];
    expect(bonus(battle, me)).toEqual(expect.arrayContaining(['Fast Hands: Pick a Lock', 'Fast Hands: Disarm a Trap']));
    const done = handDoes(battle, me, 'Fast Hands: Pick a Lock', {}, rolls([15, 20], [15, 20]));
    expect(is(done, 'unlock')).toHaveLength(1);
    expect([me.spent.bonus, me.spent.action]).toEqual([true, undefined]);
    expect(bonus(battle, me)).not.toContain('Fast Hands: Pick a Lock');
    const early = walled('5.2.1', 2);
    expect(bonus(early.battle, early.me)).not.toContain('Fast Hands: Pick a Lock');
  });

  it('are the action of anybody else who may, offered only where there is something to hand', () => {
    const { battle, me } = walled('5.2.1', 2);
    expect(offered(battle, me, 'Pick a Lock')).toHaveLength(1);
    expect(offered(battle, me, 'Disarm a Trap')).toEqual([]);
    expect(is(doPlain(battle, me, 'unlock', 'action', rolls([15, 20], [15, 20])), 'unlock')).toHaveLength(1);
    expect(me.spent.action).toBe(true);
    expect(offered(battle, me, 'Pick a Lock')).toEqual([]);
  });

  it('light a keg of powder with the bonus action', () => {
    const { battle, me } = walled('5.1');
    battle.snares = [kegAt('k', 5 * COLS + 3, 0)];
    const done = handDoes(battle, me, 'light-keg', { at: 5 * COLS + 3 }, rolls(), (use) => use.as === 'bonus');
    expect(is(done, 'sprung')).toHaveLength(1);
    expect([me.spent.bonus, me.spent.action]).toEqual([true, undefined]);
  });

  it('use what is magic and takes an action with the bonus action by the newer rules, and not by the older', () => {
    const ways = (edition: RulesEdition): string[] => {
      const { battle, me } = walled(edition);
      battle.pouch = { 'bead-of-force': 1 };
      return handUsesOf(battle, me)
        .filter(({ name }) => name === 'bead-of-force')
        .map(({ as }) => as);
    };
    expect(ways('5.2.1').sort()).toEqual(['action', 'bonus']);
    expect(ways('5.1')).toEqual(['action']);
  });
});

describe('what is in the way of one that is played by nobody', () => {
  const steps = (battle: Battle, me: Fighter, draws: () => ReturnType<typeof rolls>): Beat[] => {
    const all: Beat[] = [];
    for (let nth = 0; nth < 8; nth++) {
      const beats = takeStep(battle, me, draws());
      if (!beats || beats.length < 1) break;
      all.push(...beats);
    }
    return all;
  };
  const twenties = (): ReturnType<typeof rolls> => rolls(...Array.from({ length: 12 }, () => [20, 20] as const));

  it('is a lock it goes up to and picks as a bonus action, and then goes through the door', () => {
    const { battle, me } = walled('5.2.1', 3, 6);
    const done = steps(battle, me, twenties);
    expect(is(done, 'unlock')).toMatchObject([{ made: true }]);
    expect(is(done, 'use')[0]).toMatchObject({ name: 'Fast Hands: Pick a Lock', as: 'bonus' });
    expect(is(done, 'open').length + is(done, 'walk').length).toBeGreaterThan(1);
  });

  it('is let be where there is a way round it, and where it has no tools for it', () => {
    const open = walled();
    open.battle.ground.cells[2 * COLS + 10] = 0;
    expect(is(steps(open.battle, open.me, twenties), 'unlock')).toEqual([]);
    const bare = walled();
    bare.me.creature = heroOf('fighter', 3);
    expect(is(steps(bare.battle, bare.me, twenties), 'unlock')).toEqual([]);
  });

  it('is a trap it knows of that lies right across the only way', () => {
    const { battle, me } = walled();
    battle.locks = [];
    fighterIn(battle, 'foe').at = 15 * COLS + 17;
    const passage = [0, 1, 2, 3, 4].map((step) => DOOR + step);
    for (const col of [11, 12, 13, 14]) {
      for (const cell of column(col)) battle.ground.cells[cell] |= GROUND.solid | GROUND.opaque;
    }
    for (const cell of passage) battle.ground.cells[cell] = 0;
    const wire = wireAt(passage);
    battle.snares = [wire];
    expect(toHand(battle, me, 'snare')).toBe(wire);
    expect(inTheWay(battle, me, () => (wire.known ? [] : [me.at, DOOR]))).toMatchObject({ what: 'snare', thing: wire });
    expect(is(steps(battle, me, twenties), 'disarm')).toMatchObject([{ made: true }]);
    expect(wire.off).toBe(true);
  });
});
