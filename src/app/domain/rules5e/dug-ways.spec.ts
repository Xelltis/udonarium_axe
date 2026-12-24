import { type Battle, type Beat, type Fighter, freshTurn, isUp } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, groundIs, type Land, openGround } from '@axe/domain/rules5e/battle-ground';
import { burrow } from '@axe/domain/rules5e/burrowing';
import { takeStep } from '@axe/domain/rules5e/choose';
import { cellsToPutAt, doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring, die } from '@axe/domain/rules5e/harm';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { spellsSeen } from '@axe/domain/rules5e/standing-looks';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const ROCK = GROUND.solid | GROUND.opaque;

/** Open ground with a wall two cells thick from one side to the other, of what is told, and of something else in it. */
function walled(land: Land | undefined, bits: number, over: Readonly<Record<number, number>> = {}): BattleGround {
  const ground = openGround(COLS, COLS);
  const cells = new Uint16Array(ground.cells);
  for (let row = 0; row < COLS; row++) for (const col of [9, 10]) cells[at(col, row)] = bits;
  for (const [cell, own] of Object.entries(over)) cells[Number(cell)] = own;
  return { ...ground, cells, ...(land ? { land } : {}) };
}

const solidAt = (battle: Battle, cells: readonly number[]): number[] =>
  cells.filter((cell) => groundIs(battle.ground, cell, GROUND.solid | GROUND.door));

/** The rows of a column nobody could go through before and may now. */
const rowsOpen = (battle: Battle, col: number): number[] =>
  Array.from({ length: COLS }, (_, row) => row).filter((row) => solidAt(battle, [at(col, row)]).length < 1);

describe('a tunnel through solid rock', () => {
  function dug(edition: RulesEdition, id: string, ground: BattleGround, to = at(12, 5)): Battle {
    const battle = battleOf(
      [
        ['foe', rulesShelf(edition).monster(id), 4, 5],
        ['me', dummy({ hp: 500 }), 18, 18],
      ],
      { edition, ground }
    );
    const foe = fighterIn(battle, 'foe');
    burrow(battle, foe, to, false, rolls(), Infinity);
    expect(foe.at).toBe(to);
    return battle;
  }

  it('is left ten feet across by one that tunnels, about the middle of it, for anybody to go through for good', () => {
    for (const edition of EDITIONS) {
      const battle = dug(edition, 'purple-worm', walled('rocky', ROCK));
      expect([rowsOpen(battle, 9), rowsOpen(battle, 10)]).toEqual([
        [6, 7],
        [6, 7],
      ]);
      expect(groundIs(battle.ground, at(9, 6), GROUND.opaque)).toBe(false);
      die(battle, fighterIn(battle, 'foe'), rolls());
      for (let n = 0; n < 20; n++) beginTurn(battle, fighterIn(battle, 'foe'), rolls());
      expect(rowsOpen(battle, 9), edition).toEqual([6, 7]);
    }
    expect(rowsOpen(dug('5.2.1', 'ankheg', walled('rocky', ROCK)), 9)).toEqual([5, 6]);
  });

  it('is told of, and drawn where it is', () => {
    const battle = battleOf(
      [
        ['foe', rulesShelf('5.2.1').monster('ankheg'), 7, 5],
        ['me', dummy({ hp: 500 }), 18, 18],
      ],
      { edition: '5.2.1', ground: walled('rocky', ROCK) }
    );
    const beats = burrow(battle, fighterIn(battle, 'foe'), at(11, 5), false, rolls(), Infinity);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'works', wrought: { is: 'tunnelled', at: at(9, 5) } }));
    const drawn = spellsSeen(battle).flatMap(({ floors }) => floors.flatMap(({ cells }) => cells));
    expect([...drawn].sort((a, b) => a - b)).toEqual([at(9, 5), at(10, 5), at(9, 6), at(10, 6)]);
  });

  it('is left by none that glides through the rock, nor where there is no rock, nor through a door', () => {
    expect(rowsOpen(dug('5.1', 'xorn', walled('rocky', ROCK)), 9)).toEqual([]);
    expect(rowsOpen(dug('5.1', 'purple-worm', walled('snowy', ROCK)), 9)).toEqual([]);
    const door = dug('5.2.1', 'ankheg', walled('rocky', ROCK, { [at(9, 5)]: GROUND.door | GROUND.opaque }));
    expect([rowsOpen(door, 9), rowsOpen(door, 10)]).toEqual([[6], [5, 6]]);
  });
});

describe('eating through what is in the way', () => {
  const DOOR = GROUND.door | GROUND.opaque;
  const BARS = GROUND.solid | GROUND.barred;
  const KEY = 'action/deed/Eat Through';

  /** An ooze beside a wall of stone with something set in it, and somebody behind that. */
  function shutOff(edition: RulesEdition, id: string, set: number, side: 'foe' | 'me' = 'me'): Battle {
    const over = { [at(9, 5)]: set, [at(10, 5)]: 0 };
    const other = side === 'me' ? 'foe' : 'me';
    const battle = battleOf(
      [
        [side, rulesShelf(edition).monster(id), 7, 5],
        [other, dummy({ hp: 500 }), 11, 5],
      ],
      { edition, ground: walled(undefined, ROCK, over) }
    );
    if (id === 'gray-ooze') fighterIn(battle, side).at = at(8, 5);
    battle.turn = side;
    return battle;
  }

  const mayEat = (battle: Battle): number[] => cellsToPutAt(battle, fighterIn(battle, 'me'), KEY);

  const isOffered = (battle: Battle): boolean =>
    handUsesOf(battle, fighterIn(battle, 'me')).some(({ key }) => key === KEY);

  it('is done to a door or to bars beside it, and is over as the next turn of whoever does it starts', () => {
    for (const [edition, id] of [
      ['5.1', 'black-pudding'],
      ['5.2.1', 'black-pudding'],
      ['5.2.1', 'gray-ooze'],
    ] as const) {
      for (const set of [DOOR, BARS]) {
        const battle = shutOff(edition, id, set);
        const me = fighterIn(battle, 'me');
        doByHand(battle, me, { key: KEY, at: at(9, 5) }, rolls());
        expect([solidAt(battle, [at(9, 5)]).length, me.spent.action], `${edition} ${id} ${set}`).toEqual([1, true]);
        const beats = beginTurn(battle, me, rolls());
        expect(solidAt(battle, [at(9, 5)])).toEqual([]);
        expect(beats).toContainEqual(expect.objectContaining({ is: 'works', wrought: { is: 'eaten', at: at(9, 5) } }));
        expect(beats.filter(({ is }) => is === 'open').length).toBe(set === DOOR ? 1 : 0);
        expect(rowsOpen(battle, 9)).toEqual([5]);
      }
    }
  });

  it('is done to the whole of a door that is locked, which is locked no more, and to none stone was run about', () => {
    const cells = [at(9, 5), at(9, 6)];
    for (const [sealed, open] of [
      [undefined, [5, 6]],
      [true, []],
    ] as const) {
      const battle = shutOff('5.1', 'black-pudding', ROCK);
      battle.locks = [{ cells, ...(sealed ? { sealed } : {}) }];
      const me = fighterIn(battle, 'me');
      expect(isOffered(battle)).toBe(!sealed);
      if (!sealed) doByHand(battle, me, { key: KEY, at: at(9, 6) }, rolls());
      beginTurn(battle, me, rolls());
      expect(rowsOpen(battle, 9)).toEqual(open);
      expect(battle.locks[0].picked).toBe(sealed ? undefined : true);
    }
  });

  it('is of metal alone for one that eats no wood, and is never of stone, nor of what is out of its reach', () => {
    expect(isOffered(shutOff('5.1', 'gray-ooze', DOOR))).toBe(false);
    expect(mayEat(shutOff('5.1', 'gray-ooze', BARS))).toEqual([at(9, 5)]);
    expect(isOffered(shutOff('5.1', 'black-pudding', ROCK))).toBe(false);
    const off = shutOff('5.1', 'black-pudding', DOOR);
    fighterIn(off, 'me').at = at(5, 5);
    expect(isOffered(off)).toBe(false);
  });

  it('comes to nothing where it has gone from there, or can do nothing, by then', () => {
    const undone = [
      (battle: Battle, me: Fighter) => (me.at = at(4, 5)) && battle,
      (battle: Battle, me: Fighter) => bring(battle, me, { is: 'stunned' }, { name: 'x', by: 'foe' }),
    ];
    for (const undo of undone) {
      const battle = shutOff('5.1', 'black-pudding', DOOR);
      const me = fighterIn(battle, 'me');
      doByHand(battle, me, { key: KEY, at: at(9, 5) }, rolls());
      undo(battle, me);
      beginTurn(battle, me, rolls());
      me.at = at(7, 5);
      me.effects = [];
      beginTurn(battle, me, rolls());
      expect(solidAt(battle, [at(9, 5)])).toEqual([at(9, 5)]);
    }
  });

  it('is what an ooze left to itself does where it is shut off from everybody, and not where it gets to somebody', () => {
    const eats = (battle: Battle): boolean => {
      const foe = fighterIn(battle, 'foe');
      foe.spent = freshTurn();
      const beats: Beat[] = [];
      for (let step = takeStep(battle, foe, rolls()); step; step = takeStep(battle, foe, rolls())) beats.push(...step);
      return isUp(foe) && beats.some((beat) => beat.is === 'works' && beat.wrought.is === 'eats');
    };
    expect(eats(shutOff('5.2.1', 'black-pudding', DOOR, 'foe'))).toBe(true);
    const open = shutOff('5.2.1', 'black-pudding', DOOR, 'foe');
    fighterIn(open, 'me').at = at(5, 9);
    expect(eats(open)).toBe(false);
  });
});
