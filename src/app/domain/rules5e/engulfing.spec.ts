import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { type BattleGround, feetBetween, footprintOf, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { conditionsOf } from '@axe/domain/rules5e/conditions';
import { waysOff } from '@axe/domain/rules5e/going';
import { doByHand, HAND_WALK } from '@axe/domain/rules5e/hand';
import type { CreatureSize, RulesEdition, SmallAction } from '@axe/domain/rules5e/rules-data';
import { swallow, takingInOf } from '@axe/domain/rules5e/swallowing';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const EDITIONS = ['5.1', '5.2.1'] as const;
const HARDY = { hp: 500 };
const MADE = [19, 20] as const;
const FAILED = [2, 20] as const;
/** The dice of its acid, which it rolls before those it comes over make their saves. */
const ACID = Array.from({ length: 3 }, () => [4, 6] as const);

type Placed = Parameters<typeof battleOf>[0][number];

/** A cube that has shown itself, at the right of whoever else is there, with its turn begun. */
function cubed(edition: RulesEdition, others: Placed[], over: Parameters<typeof battleOf>[1] = {}): Battle {
  const battle = battleOf([['foe', rulesShelf(edition).monster('gelatinous-cube'), 8, 5], ...others], {
    edition,
    ...over,
  });
  battle.turn = 'foe';
  fighterIn(battle, 'foe').noticedBy = battle.fighters.map(({ id }) => id);
  return battle;
}

/** Has the cube move over somebody on its way to a cell, with the dice of those it comes over. */
function engulfs(battle: Battle, to: number, ...dice: (readonly [number, number])[]): Beat[] {
  const foe = fighterIn(battle, 'foe');
  const use = usesOf(battle, foe, 'action').find(({ action }) => action.name === 'Engulf')!;
  return perform(battle, foe, use, { at: to }, rolls(...dice));
}

/** A dead end two cells high at the left of the board, which the cube fills from one side to the other. */
function lane(top: number, high: number): BattleGround {
  const ground = openGround(COLS, COLS);
  const cells = new Uint16Array(ground.cells);
  for (let cell = 0; cell < cells.length; cell++) {
    const [col, row] = [cell % COLS, Math.floor(cell / COLS)];
    if (col < 1 || row < top || row >= top + high) cells[cell] = GROUND.solid | GROUND.opaque;
  }
  return { ...ground, cells };
}

/** The cells the cube may engulf its way to. */
function cellsToGo(battle: Battle, foe: Fighter): ReadonlySet<number> {
  const engulf = foe.creature.actions?.find(({ name }) => name === 'Engulf') as SmallAction;
  return new Set(waysOff(battle, foe, engulf.goes!).keys());
}

const cellsOf = (battle: Battle, fighter: Fighter): number[] => footprintOf(battle.ground.grid, fighter);
const insideOf = (battle: Battle): string[] =>
  battle.fighters.flatMap(({ id, within }) => (within === 'foe' ? [id] : []));
const savesOf = (beats: readonly Beat[], who: string) =>
  beats.flatMap((beat) => (beat.is === 'save' && beat.who === who ? [beat] : []));

describe('a cube that moves over somebody', () => {
  it('has whoever fails to get out of its way inside of it, hurt and held fast, and takes them along', () => {
    for (const edition of EDITIONS) {
      const battle = cubed(edition, [['me', dummy(HARDY), 6, 5]]);
      const beats = engulfs(battle, at(6, 5), ...ACID, FAILED);
      const [foe, me] = [fighterIn(battle, 'foe'), fighterIn(battle, 'me')];
      expect(insideOf(battle), edition).toEqual(['me']);
      expect(dealtTo(beats, 'me')).toEqual({ acid: 12 });
      expect(conditionsOf(me)).toContain('restrained');
      expect(foe.at).toBe(at(6, 5));
      foe.spent = freshTurn();
      engulfs(battle, at(4, 5));
      expect(foe.at).toBe(at(4, 5));
      expect(cellsOf(battle, foe)).toContain(me.at);
      expect(insideOf(battle)).toEqual(['me']);
    }
  });

  it('burns whom it holds as its turns begin, twice as badly by the older rules', () => {
    for (const [edition, acid] of [
      ['5.1', 24],
      ['5.2.1', 12],
    ] as const) {
      const battle = cubed(edition, [['me', dummy(HARDY), 6, 5]]);
      engulfs(battle, at(6, 5), ...ACID, FAILED);
      expect(dealtTo(beginTurn(battle, fighterIn(battle, 'foe'), rolls()), 'me'), edition).toEqual({ acid });
    }
  });

  it('is got away from beside it by whoever makes it, unhurt by the older rules and half as hurt by the newer', () => {
    for (const [edition, harm] of [
      ['5.1', {}],
      ['5.2.1', { acid: 6 }],
    ] as const) {
      const battle = cubed(edition, [['me', dummy(HARDY), 6, 5]]);
      const beats = engulfs(battle, at(6, 5), ...ACID, MADE);
      const [foe, me] = [fighterIn(battle, 'foe'), fighterIn(battle, 'me')];
      expect(insideOf(battle), edition).toEqual([]);
      expect(dealtTo(beats, 'me')).toEqual(harm);
      expect(beats).toContainEqual(expect.objectContaining({ is: 'walk', who: 'me', how: 'pushed' }));
      expect(feetBetween(battle.ground.grid, foe, me)).toBe(5);
      expect(savesOf(beats, 'me')).toHaveLength(1);
    }
  });

  it('takes in whoever has nowhere beside it to get to, with no saying whether they would have made it', () => {
    /** The cube comes a step on over somebody of a size in a dead end, with large ones of its side about. */
    const comesOn = (edition: RulesEdition, size: CreatureSize, me: number, cube: number, other: number) => {
      const battle = cubed(
        edition,
        [
          ['me', dummy({ ...HARDY, size }), me, 1],
          ['foe2', dummy({ ...HARDY, size: 'large' }), other, 1],
          ['foe3', dummy({ ...HARDY, size: 'large' }), other === 5 ? 0 : 15, 1],
        ],
        { ground: lane(1, 2) }
      );
      fighterIn(battle, 'foe').at = at(cube, 1);
      const beats = engulfs(battle, at(cube - 1, 1), ...ACID, MADE);
      return [insideOf(battle).length, savesOf(beats, 'me').map(({ made }) => made)];
    };
    expect(comesOn('5.1', 'medium', 2, 3, 9)).toEqual([0, [true]]);
    expect(comesOn('5.1', 'medium', 1, 2, 9)).toEqual([1, []]);
    expect(comesOn('5.2.1', 'medium', 1, 2, 9)).toEqual([0, [true]]);
    expect(comesOn('5.2.1', 'large', 1, 3, 9)).toEqual([0, [true]]);
    expect(comesOn('5.2.1', 'large', 1, 3, 5)).toEqual([1, []]);
  });

  it('asks again of whoever got away from it by the older rules, and no second time in one move by the newer', () => {
    for (const [edition, asked] of [
      ['5.1', 2],
      ['5.2.1', 1],
    ] as const) {
      const battle = cubed(edition, [['me', dummy(HARDY), 6, 1]], { ground: lane(1, 2) });
      const foe = fighterIn(battle, 'foe');
      foe.at = at(7, 1);
      foe.creature = { ...foe.creature, speed: { walk: 60 } };
      const beats = engulfs(battle, at(2, 1), ...ACID, MADE, ...ACID, MADE);
      expect(savesOf(beats, 'me').length, edition).toBeGreaterThanOrEqual(asked);
      expect(savesOf(beats, 'me').length === 1, edition).toBe(asked === 1);
    }
  });

  it('moves nobody aside whom it has killed on the way', () => {
    const battle = cubed('5.2.1', [['me', dummy({ hp: 1 }), 6, 5]]);
    const me = fighterIn(battle, 'me');
    const beats = engulfs(battle, at(6, 5), ...ACID, MADE);
    expect([me.dead, me.at, me.within]).toEqual([true, at(6, 5), undefined]);
    expect(beats).not.toContainEqual(expect.objectContaining({ is: 'walk', who: 'me' }));
  });

  it('leaves whoever gets away in the space that is the least trouble: clear, off its way, with room, and near', () => {
    const gets = (edition: RulesEdition, spoil?: (battle: Battle) => void, to = at(6, 5)): number => {
      const battle = cubed(edition, [['me', dummy(HARDY), 7, 5]]);
      spoil?.(battle);
      engulfs(battle, to, ...ACID, MADE, MADE, MADE);
      return fighterIn(battle, 'me').at;
    };
    const near = gets('5.1', undefined, at(7, 5));
    const webs = (battle: Battle): void => {
      battle.standing.push({
        spell: 'web',
        from: 'x',
        cells: [near],
        centre: near,
        level: 2,
        dc: 1,
        bonus: 0,
        plus: 0,
        turns: 100,
      });
    };
    expect(gets('5.1', webs, at(7, 5))).not.toBe(near);
    const wall = (...cells: number[]): ((battle: Battle) => void) => {
      return ({ ground }) => {
        for (const cell of cells) ground.cells[cell] = GROUND.solid | GROUND.opaque;
      };
    };
    expect(near).toBe(at(7, 4));
    expect(gets('5.2.1', wall(at(7, 4)), at(7, 5))).toBe(at(6, 4));
    const large = (spoil: (battle: Battle) => void): number => {
      const battle = cubed('5.2.1', [['me', dummy({ ...HARDY, size: 'large' }), 5, 5]]);
      spoil(battle);
      engulfs(battle, at(6, 5), ...ACID, MADE, MADE, MADE);
      return fighterIn(battle, 'me').at;
    };
    expect([large(() => undefined), large(wall(at(5, 3)))]).toEqual([at(5, 3), at(5, 7)]);
  });

  it('comes over no more than four, or one that is large, and over none it has no room for or that are larger', () => {
    for (const edition of EDITIONS) {
      const row: Placed[] = [0, 1, 2, 3, 4].map((nth) => [`m${nth}`, dummy(HARDY), 14, nth]);
      const battle = cubed(edition, [['me', dummy(HARDY), 6, 5], ...row]);
      const foe = fighterIn(battle, 'foe');
      const mayGo = (): boolean => cellsToGo(battle, foe).has(at(6, 5));
      expect(mayGo(), edition).toBe(true);
      const holds = (count: number, size: CreatureSize): void => {
        const kept = row.map(([id]) => fighterIn(battle, id));
        for (const one of kept)
          Object.assign(one, { creature: { ...one.creature, size }, within: undefined, effects: [] });
        for (const one of kept.slice(0, count)) swallow(battle, foe, one, takingInOf(foe)!.swallows, 'Engulf');
      };
      holds(3, 'medium');
      expect(mayGo(), edition).toBe(true);
      holds(4, 'medium');
      expect(mayGo(), edition).toBe(false);
      holds(1, 'large');
      expect(mayGo(), edition).toBe(false);
      holds(0, 'medium');
      const me = fighterIn(battle, 'me');
      me.creature = { ...me.creature, size: 'huge' };
      expect(mayGo(), edition).toBe(false);
    }
  });

  it('is struck at as it goes by the older rules, and by nobody by the newer', () => {
    for (const [edition, isStruck] of [
      ['5.1', true],
      ['5.2.1', false],
    ] as const) {
      const battle = cubed(edition, [['me', dummy(HARDY), 10, 5]]);
      const beats = engulfs(battle, at(6, 5));
      expect(
        beats.some((beat) => beat.is === 'use' && beat.as === 'reaction'),
        edition
      ).toBe(isStruck);
    }
  });
});

describe('somebody who comes into a cube', () => {
  it('makes the save of it for the worse, and is taken in or back out beside it', () => {
    for (const edition of EDITIONS) {
      const walksIn = (...dice: (readonly [number, number])[]): [Battle, Beat[]] => {
        const battle = cubed(edition, [['me', dummy(HARDY), 7, 5]]);
        battle.turn = 'me';
        const beats = walk(battle, fighterIn(battle, 'me'), [at(7, 5), at(8, 5)], 30, rolls(...ACID, ...dice));
        return [battle, beats];
      };
      const [taken, told] = walksIn(MADE, FAILED);
      expect(insideOf(taken), edition).toEqual(['me']);
      expect(savesOf(told, 'me')).toEqual([
        expect.objectContaining({ made: false, roll: expect.objectContaining({ mode: 'disadvantage', total: 2 }) }),
      ]);
      const [out] = walksIn(MADE, MADE);
      expect(insideOf(out), edition).toEqual([]);
      expect(fighterIn(out, 'me').at).toBe(at(7, 5));
    }
  });

  it('is caught as it comes in, not again as it goes on in there, and not by one that is out cold', () => {
    const goes = (spoil: (foe: Fighter, battle: Battle) => void): Record<string, number>[] => {
      const row: Placed[] = [0, 1, 2, 3].map((nth) => [`m${nth}`, dummy(HARDY), 14, nth]);
      const sides = [7, 10].flatMap((col): Placed[] => [
        [`by${col}`, dummy(HARDY), col, 5],
        [`under${col}`, dummy(HARDY), col, 6],
      ]);
      const me: Placed = ['me', dummy({ ...HARDY, size: 'small' }), 6, 5];
      const battle = cubed('5.1', [me, ...row, ...sides], { ground: lane(5, 2) });
      const foe = fighterIn(battle, 'foe');
      spoil(foe, battle);
      battle.turn = 'me';
      return [
        [at(6, 5), at(7, 5), at(8, 5)],
        [at(8, 5), at(9, 5)],
      ].map((way) => dealtTo(walk(battle, fighterIn(battle, 'me'), way, 30, rolls(...ACID)), 'me'));
    };
    const fills = (foe: Fighter, battle: Battle): void => {
      for (const { id } of battle.fighters.filter((one) => /^m\d/.test(one.id)))
        swallow(battle, foe, fighterIn(battle, id), takingInOf(foe)!.swallows, 'Engulf');
    };
    expect(goes(fills)).toEqual([{ acid: 12 }, {}]);
    expect(goes((foe) => (foe.hp = 0))).toEqual([{}, {}]);
  });

  it('is nothing one does of its own will, though the hand may have it', () => {
    const battle = cubed('5.2.1', [
      ['me', dummy(HARDY), 7, 5],
      ['foe2', dummy(HARDY), 11, 5],
    ]);
    battle.turn = 'me';
    const me = fighterIn(battle, 'me');
    expect(reachFor(battle, me, 30, 0).feet[at(8, 5)]).toBe(Infinity);
    expect(reachFor(battle, me, 30, 0, true).feet[at(8, 5)]).toBeLessThan(Infinity);
    const beats = doByHand(battle, me, { key: HAND_WALK, to: at(8, 5) }, rolls(...ACID, FAILED, FAILED));
    expect(beats && insideOf(battle)).toEqual(['me']);
  });
});

describe('somebody a cube holds', () => {
  /** Somebody inside of a cube, with a friend beside it whose turn it is. */
  function held(edition: RulesEdition, friend = dummy(HARDY)): Battle {
    const battle = cubed(edition, [
      ['me', dummy(HARDY), 6, 5],
      ['friend', friend, 8, 7],
    ]);
    engulfs(battle, at(6, 5), ...ACID, FAILED);
    fighterIn(battle, 'friend').at = at(6, 7);
    battle.turn = 'friend';
    return battle;
  }

  it('is pulled out by a friend beside it, who is burnt by it: only as it comes off by the newer rules', () => {
    for (const [edition, dc, harm] of [
      ['5.1', MADE, { acid: 12 }],
      ['5.1', FAILED, { acid: 12 }],
      ['5.2.1', MADE, { acid: 12 }],
      ['5.2.1', FAILED, {}],
    ] as const) {
      const battle = held(edition);
      const friend = fighterIn(battle, 'friend');
      const beats = doByHand(battle, friend, { key: 'action/plain/free', targets: ['me'] }, rolls(dc));
      expect(beats && dealtTo(beats, 'friend'), `${edition} ${dc[0]}`).toEqual(harm);
      expect(insideOf(battle)).toEqual(dc === MADE ? [] : ['me']);
    }
  });

  it('is pulled out by a friend that settles for itself', () => {
    for (const edition of EDITIONS) {
      const battle = held(edition);
      const beats = takeStep(battle, fighterIn(battle, 'friend'), rolls(MADE)) ?? [];
      expect(insideOf(battle), `${edition} ${JSON.stringify(beats[0])}`).toEqual([]);
    }
  });
});
