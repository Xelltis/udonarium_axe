import { type Battle, type BattleSide, type Beat, type Fighter, freshTurn, snap } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  coverBetween,
  gaitOn,
  GROUND,
  hasLine,
  hasSight,
  openGround,
  reachOf,
  wayTo,
} from '@axe/domain/rules5e/battle-ground';
import { modeOfBlow, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { takeStep } from '@axe/domain/rules5e/choose';
import { conditionsOf } from '@axe/domain/rules5e/conditions';
import { sharingWith } from '@axe/domain/rules5e/entering';
import { longJumpOf, moverOf, strollerOf } from '@axe/domain/rules5e/gait';
import { doByHand, handReach } from '@axe/domain/rules5e/hand';
import { bring, shove } from '@axe/domain/rules5e/harm';
import type { Creature, CreatureAction, CreatureSize, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { PlainAction } from '@axe/domain/rules5e/rules-data';
import { groundAfter, type Snare } from '@axe/domain/rules5e/snares';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { doPlain, perform } from '@axe/domain/rules5e/uses';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

/** What each sign of a drawn board stands for. */
const SIGNS: Readonly<Record<string, number>> = {
  '.': 0,
  '#': GROUND.solid | GROUND.opaque,
  '%': GROUND.solid | GROUND.barred,
  '+': GROUND.door | GROUND.opaque,
  '=': GROUND.solid | GROUND.sealed | GROUND.force,
  o: GROUND.gap,
  ',': GROUND.rough,
};

const COLS = 12;

/** A board as it is drawn, a sign for each cell. */
function drawn(...rows: string[]): BattleGround {
  const ground = openGround(COLS, rows.length);
  rows.forEach((row, down) => [...row].forEach((sign, across) => (ground.cells[down * COLS + across] = SIGNS[sign])));
  return ground;
}

const at = (col: number, row: number): number => row * COLS + col;

/** One that walks the board from a cell of it, and another by itself as far off as the board goes. */
function on(
  ground: BattleGround,
  creature: Creature,
  [col, row]: [col: number, row: number],
  { edition = '5.2.1', foe = dummy({ hp: 200 }), there = [11, 0] }: Partial<Alone> = {}
): { battle: Battle; me: Fighter; foe: Fighter } {
  const battle = battleOf(
    [
      ['me', creature, col, row],
      ['foe', foe, ...there],
    ],
    { edition, ground }
  );
  battle.round = 2;
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

interface Alone {
  edition: RulesEdition;
  foe: Creature;
  there: [col: number, row: number];
}

/** A plain creature of a size, that opens doors. */
const sized = (size: CreatureSize, over: Partial<Creature> = {}): Creature => dummy({ size, hp: 200, ...over });

/** The feet from where somebody stands to a cell. */
const feetTo = (battle: Battle, who: Fighter, cell: number): number => reachFor(battle, who, 500, 0).feet[cell];

const told = <K extends Beat['is']>(beats: readonly Beat[], is: K) =>
  beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);

describe('a way narrower than whoever goes by it', () => {
  const NARROW = ['....###.....', '....###.....', '............', '....###.....', '....###.....'];

  it('is gone by at one more foot for each by one a size larger than fits it, but by none larger still', () => {
    for (const edition of EDITIONS) {
      const past = (size: CreatureSize): number => {
        const { battle, me } = on(drawn(...NARROW), sized(size), [0, 1], { edition });
        return feetTo(battle, me, at(8, 1));
      };
      expect([past('medium'), past('large'), past('huge')]).toEqual([40, 60, Infinity]);
    }
  });

  it('is gone by free of all that, by any that flows, whatever its size', () => {
    const flowing = sized('huge', { traits: [{ name: 'x', text: '', boon: { flows: true } }] });
    const { battle, me } = on(drawn(...NARROW), flowing, [0, 1]);
    expect(feetTo(battle, me, at(8, 1))).toBe(40);
  });

  it('has the doors beside it left shut by one that goes by drawn in, and that ahead opened', () => {
    const halls = ['####+#######', '............', '######+#####', '............'];
    const go = (creature: Creature, ...cells: number[]): number[] => {
      const { battle, me } = on(drawn(...halls), creature, [2, 0], { there: [11, 3] });
      return told(walk(battle, me, [me.at, ...cells], 500, rolls()), 'open').map(({ cell }) => cell);
    };
    const along = [3, 4, 5].map((col) => at(col, 0));
    expect(go(sized('large'), ...along)).toEqual([]);
    expect(go(sized('large'), ...along, at(5, 1), at(5, 2))).toEqual([at(6, 2)]);
    const flowing = sized('large', { type: 'ooze', scores: [16, 5, 16, 1, 6, 1] });
    flowing.traits = [{ name: 'x', text: '', boon: { flows: true } }];
    expect(go(flowing, ...along)).toEqual([]);
  });

  it('has nobody strike out of it past a door it is beside', () => {
    const { battle, me, foe } = on(drawn('####..######', '.....+......', '############'), sized('large'), [4, 0], {
      there: [7, 1],
    });
    expect(hasLine(battle.ground, me, foe)).toBe(false);
    battle.ground = { ...battle.ground, cells: battle.ground.cells.map((cell) => cell & ~GROUND.door) };
    expect(hasLine(battle.ground, me, foe)).toBe(true);
  });

  it('costs one more foot besides on hard ground by the older rules, and is hard ground itself by the newer', () => {
    const past = EDITIONS.map((edition) => {
      const { battle, me } = on(
        drawn(...NARROW.slice(0, 2), '....,,,.....', ...NARROW.slice(3)),
        sized('large'),
        [0, 1],
        {
          edition,
        }
      );
      return feetTo(battle, me, at(8, 1));
    });
    expect(past).toEqual([80, 60]);
  });

  it('is as wide as three cells for one of four, and as two for one of three', () => {
    const open = ['....####....', '............', '............', '............', '....####....', '............'];
    const { battle, me } = on(drawn(...open.slice(0, 5)), sized('gargantuan'), [0, 0]);
    expect(feetTo(battle, me, at(8, 0))).toBeLessThan(Infinity);
    const shut = drawn(...open.slice(0, 3), '....####....', open[4]);
    expect(feetTo(on(shut, sized('gargantuan'), [0, 0]).battle, me, at(8, 0))).toBe(Infinity);
    const huge = on(shut, sized('huge'), [0, 0]);
    expect(feetTo(huge.battle, huge.me, at(8, 0))).toBeLessThan(Infinity);
  });

  it('leads through no wall, nor between two that meet at a corner', () => {
    const wall = Array.from({ length: 5 }, () => '....#.......');
    const { battle, me } = on(drawn(...wall), sized('large'), [0, 1]);
    expect(feetTo(battle, me, at(5, 1))).toBe(Infinity);
    const corner = on(drawn('....########', '....########', '####........', '####........'), sized('large'), [0, 0]);
    expect(feetTo(corner.battle, corner.me, at(5, 2))).toBe(Infinity);
  });

  it('makes one who is in it clumsy and easy to hit by the older rules, and nobody by the newer', () => {
    const modes = EDITIONS.map((edition) => {
      const { battle, me, foe } = on(drawn(...NARROW), sized('large'), [4, 1], { edition, there: [8, 2] });
      const near = { far: false, long: false };
      return [
        modeOfBlow(battle, me, foe, near),
        modeOfBlow(battle, foe, me, near),
        saveOddsOf(battle, me, 'dex', { name: 'x', by: 'foe' }).mode,
        saveOddsOf(battle, me, 'str', { name: 'x', by: 'foe' }).mode,
      ];
    });
    expect(modes).toEqual([
      ['disadvantage', 'advantage', 'disadvantage', 'plain'],
      ['plain', 'plain', 'plain', 'plain'],
    ]);
  });

  it('lets no line out of the wall somebody in it lies over, and one along it', () => {
    const ground = drawn('############', '............', '############', '............');
    const inWay = { at: at(2, 1), span: 2 };
    expect(hasLine(ground, inWay, { at: at(2, 3), span: 1 })).toBe(false);
    expect(hasSight(ground, { at: at(2, 3), span: 1 }, inWay)).toBe(false);
    expect(hasLine(ground, inWay, { at: at(9, 1), span: 1 })).toBe(true);
    expect(coverBetween(ground, { at: at(9, 1), span: 1 }, inWay)).toBe(0);
  });

  it('is gone by at no cost, however narrow, by what has no shape of its own, bars and all', () => {
    for (const edition of EDITIONS) {
      const ooze = { ...rulesShelf(edition).monster('black-pudding'), speed: { walk: 30 } };
      const past = (row: string): number => {
        const { battle, me } = on(drawn(...NARROW.slice(0, 2), row, ...NARROW.slice(3)), ooze, [0, 1], { edition });
        return feetTo(battle, me, at(8, 1));
      };
      expect([past('............'), past('....%.......'), past('....+.......'), past('....=.......')]).toEqual([
        40,
        40,
        Infinity,
        Infinity,
      ]);
      const { battle, me, foe } = on(drawn(...NARROW), ooze, [4, 1], { edition, there: [8, 2] });
      expect(modeOfBlow(battle, me, foe, { far: false, long: false })).toBe('plain');
    }
  });
});

describe('one that goes about while nobody fights', () => {
  const over = (speed: Creature['speed'], row: string, opens?: boolean): number => {
    const { battle, me } = on(drawn(row), dummy({ hp: 200, speed }), [2, 0]);
    return reachOf(battle.ground, strollerOf(me, me.at, opens), Infinity).feet[at(6, 0)];
  };

  it('goes over what there is no footing over on the wing alone, and leaps over nothing', () => {
    expect(over({ walk: 30, fly: 60 }, '....o.......')).toBe(20);
    expect(over({ walk: 30 }, '....o.......')).toBe(Infinity);
  });

  it('goes through a door where it opens them', () => {
    expect([over({ walk: 30 }, '....+.......'), over({ walk: 30 }, '....+.......', false)]).toEqual([20, Infinity]);
  });
});

describe('one that goes through walls', () => {
  const HOUSE = ['....#.......', '....+.......', '....#.......'];

  it('goes through them, shut doors and others it has no room over as over hard ground, and not through force', () => {
    for (const edition of EDITIONS) {
      const ghost = rulesShelf(edition).monster('ghost');
      const past = (...rows: string[]): number => {
        const { battle, me } = on(drawn(...rows), ghost, [2, 0], { edition });
        return feetTo(battle, me, at(6, 0));
      };
      expect(past(...HOUSE)).toBe(25);
      expect(past('....=.......', '....=.......', '....=.......')).toBe(Infinity);
      const { battle, me } = on(drawn('............'), ghost, [2, 0], { edition, there: [4, 0] });
      expect(feetTo(battle, me, at(6, 0))).toBe(20);
      battle.ground = { ...battle.ground, ceiling: { high: 5, cells: { get: () => true } } };
      expect(feetTo(battle, me, at(6, 0))).toBe(25);
    }
  });

  it('opens no door on its way, and stops inside a wall only where it is sent', () => {
    const { battle, me } = on(drawn(...HOUSE), rulesShelf('5.1').monster('ghost'), [2, 1], { edition: '5.1' });
    expect([reachFor(battle, me, 40).stops(at(4, 1)), handReach(battle, me).cells.includes(at(4, 1))]).toEqual([
      false,
      true,
    ]);
    expect(
      told(
        walk(
          battle,
          me,
          [2, 3, 4, 5].map((col) => at(col, 1)),
          40,
          rolls()
        ),
        'open'
      )
    ).toEqual([]);
    expect(me.at).toBe(at(5, 1));
  });

  it('is harmed by ending its turn inside something', () => {
    for (const edition of EDITIONS) {
      const { battle, me } = on(drawn(...HOUSE), rulesShelf(edition).monster('ghost'), [4, 0], { edition });
      expect(told(endTurn(battle, me, rolls([7, 10])), 'hurt')).toMatchObject([{ who: 'me', amount: 7 }]);
      me.at = at(5, 0);
      expect(told(endTurn(battle, me, rolls([7, 10])), 'hurt')).toEqual([]);
    }
  });
});

describe('the space of another', () => {
  const OPEN = Array.from({ length: 6 }, () => '............');

  it('is stopped in by an elemental, that of a foe, or of anybody where it says so, but not of its own choice', () => {
    const stops = (edition: RulesEdition, id: string) => {
      const { battle, me, foe } = on(drawn(...OPEN), rulesShelf(edition).monster(id), [2, 2], {
        edition,
        there: [6, 2],
      });
      const may = (isSent: boolean): boolean => reachFor(battle, me, 60, 0, isSent).stops(foe.at);
      const foes = may(false);
      foe.side = 'party';
      return [foes, may(true), may(false)];
    };
    expect(stops('5.1', 'water-elemental')).toEqual([true, false, false]);
    expect(stops('5.2.1', 'water-elemental')).toEqual([true, false, false]);
    expect(stops('5.1', 'air-elemental')).toEqual([true, false, false]);
    expect(stops('5.2.1', 'air-elemental')).toEqual([true, true, false]);
    expect(stops('5.2.1', 'earth-elemental')).toEqual([false, false, false]);
  });

  it('is shared with a swarm either way round', () => {
    for (const edition of EDITIONS) {
      const rats = rulesShelf(edition).monster('swarm-of-rats');
      const { battle, me, foe } = on(drawn(...OPEN), rats, [2, 2], { edition, there: [5, 2] });
      expect([reachFor(battle, me, 60, 0).stops(foe.at), reachFor(battle, foe, 60, 0).stops(me.at)]).toEqual([
        true,
        true,
      ]);
    }
  });

  it('shuts nobody in who is in it already', () => {
    const { battle, me, foe } = on(drawn(...OPEN), sized('large'), [4, 2], { there: [5, 3] });
    expect(feetTo(battle, foe, at(3, 1))).toBeLessThan(Infinity);
    expect(feetTo(battle, me, at(3, 2))).toBe(5);
    foe.at = at(3, 3);
    expect(feetTo(battle, me, at(3, 2))).toBe(Infinity);
    const huge = on(drawn(...OPEN), sized('huge'), [4, 2], { foe: sized('large'), there: [5, 3] });
    expect(feetTo(huge.battle, huge.me, at(5, 2))).toBe(10);
    huge.foe.at = at(7, 3);
    expect(feetTo(huge.battle, huge.me, at(5, 2))).toBe(Infinity);
  });

  it('is not that of one high above it', () => {
    const { battle, me, foe } = on(drawn(...OPEN), sized('large'), [4, 2], { there: [5, 3] });
    expect(sharingWith(battle, foe)).toEqual([me]);
    me.up = 20;
    expect(sharingWith(battle, foe)).toEqual([]);
  });

  it('burns whoever a fire elemental comes in upon, once in a turn, and by the older rules sets them alight', () => {
    for (const edition of EDITIONS) {
      const fire = rulesShelf(edition).monster('fire-elemental');
      const { battle, me, foe } = on(drawn(...OPEN), fire, [2, 2], { edition, there: [5, 2] });
      foe.reacted = true;
      beginTurn(battle, me, rolls());
      const go = (...cols: number[]) =>
        told(
          walk(
            battle,
            me,
            cols.map((col) => at(col, 2)),
            60,
            rolls([8, 10])
          ),
          'hurt'
        );
      expect(go(2, 3, 4)).toMatchObject([{ who: 'foe', amount: 8 }]);
      expect(foe.effects.some(({ festers }) => festers !== undefined)).toBe(edition === '5.1');
      expect(go(4, 3, 2, 3, 4)).toEqual([]);
      beginTurn(battle, foe, rolls());
      expect(go(4, 5)).toEqual([]);
      expect(go(5, 6, 5)).toMatchObject([{ who: 'foe', amount: 8 }]);
    }
  });

  it('has one that ends its turn in it fall by the newer rules, unless it is larger or may be there', () => {
    const falls = (edition: RulesEdition, creature: Creature, mine: Creature): boolean => {
      const { battle, me } = on(drawn(...OPEN), mine, [4, 2], { edition, foe: creature, there: [4, 2] });
      endTurn(battle, me, rolls());
      return conditionsOf(me).includes('prone');
    };
    const [older, newer] = EDITIONS.map((edition) => rulesShelf(edition).monster('water-elemental'));
    expect([falls('5.1', older, dummy()), falls('5.2.1', newer, dummy())]).toEqual([false, true]);
    expect([falls('5.2.1', newer, sized('large')), falls('5.2.1', newer, sized('huge'))]).toEqual([true, false]);
    expect(falls('5.2.1', newer, sized('tiny'))).toBe(false);
    expect(falls('5.2.1', rulesShelf('5.2.1').monster('swarm-of-rats'), dummy())).toBe(false);
  });

  it('is where a whelming or a swarm strikes, and nowhere beside it', () => {
    for (const edition of EDITIONS) {
      const whelms = (there: [number, number]): string[] => {
        const elemental = rulesShelf(edition).monster('water-elemental');
        const { battle, me } = on(drawn(...OPEN), elemental, [4, 2], { edition, there });
        beginTurn(battle, me, rolls());
        const beats = doByHand(battle, me, { key: 'action/deed/Whelm' }, rolls()) ?? [];
        return told(beats, 'save').map(({ who }) => who);
      };
      expect([whelms([5, 3]), whelms([6, 3])]).toEqual([['foe'], []]);
    }
    const { battle, me, foe } = on(drawn(...OPEN), rulesShelf('5.1').monster('swarm-of-rats'), [2, 2], {
      edition: '5.1',
      there: [5, 2],
    });
    beginTurn(battle, me, rolls());
    const beats: Beat[] = [];
    for (let step = takeStep(battle, me, rolls()); step && beats.length < 40; step = takeStep(battle, me, rolls())) {
      beats.push(...step);
    }
    expect(told(beats, 'attack')).toMatchObject([{ target: 'foe', hit: true }]);
    expect(me.at).toBe(foe.at);
  });
});

describe('a leap', () => {
  const strong = (str: number): Creature => dummy({ hp: 200, scores: [str, 10, 10, 10, 10, 10] });

  it('goes as far as one is strong with ten feet gone on foot before it, and half as far without', () => {
    const over = (str: number, row: string, col = 0): number => {
      const { battle, me } = on(drawn(row), strong(str), [col, 0]);
      return feetTo(battle, me, at(10, 0));
    };
    expect([over(10, '....oo......'), over(9, '....oo......'), over(15, '....ooo.....')]).toEqual([50, Infinity, 50]);
    expect([over(10, '....o.......', 3), over(8, '....o.......', 3), over(8, '....o.......', 2)]).toEqual([35, 45, 50]);
    expect([over(8, '###.o.......', 3), over(20, '###.oo......', 3)]).toEqual([Infinity, 35]);
  });

  it('is told as one, over what it goes, with the feet it takes', () => {
    const { battle, me } = on(drawn('....oo......'), strong(10), [2, 0]);
    const way = wayTo(reachFor(battle, me, 60, 0), at(7, 0));
    expect(way).toEqual([2, 3, 2, 3, 4, 5, 6, 7].map((col) => at(col, 0)));
    const beats = walk(battle, me, way, 60, rolls());
    expect(told(beats, 'walk').map(({ how, feet }) => [how, feet])).toEqual([
      ['walk', 15],
      ['leap', 15],
      ['walk', 5],
    ]);
    expect([me.at, me.spent.feet]).toEqual([at(7, 0), 35]);
  });

  it('counts the feet just gone on foot, with nothing done since', () => {
    const { battle, me } = on(drawn('....oo......'), strong(10), [1, 0]);
    beginTurn(battle, me, rolls());
    walk(
      battle,
      me,
      [1, 2, 3].map((col) => at(col, 0)),
      30,
      rolls()
    );
    expect(feetTo(battle, me, at(6, 0))).toBe(15);
    me.spent.onFoot = undefined;
    expect(feetTo(battle, me, at(6, 0))).toBe(25);
  });

  it('is not begun without the feet for all of it, nor by one on the wing or lying down', () => {
    const { battle, me } = on(drawn('....oo......'), strong(10), [1, 0]);
    const way = [1, 2, 3, 4, 5, 6].map((col) => at(col, 0));
    walk(battle, me, way, 20, rolls());
    expect(me.at).toBe(at(3, 0));
    walk(battle, me, way.slice(2, 5), 60, rolls());
    expect(me.at).toBe(at(3, 0));
    bring(battle, me, { is: 'prone' }, { name: 'x', by: 'foe' });
    expect(feetTo(battle, me, at(6, 0))).toBe(Infinity);
    expect(feetTo(battle, me, at(2, 0))).toBe(10);
    const bird = on(drawn('....oo......'), dummy({ speed: { walk: 10, fly: 60 } }), [3, 0]);
    expect(told(walk(bird.battle, bird.me, way.slice(2), 60, rolls()), 'walk').map(({ how }) => how)).toEqual(['fly']);
    bird.me.at = at(3, 0);
    bring(bird.battle, bird.me, { is: 'prone' }, { name: 'x', by: 'foe' });
    expect(feetTo(bird.battle, bird.me, at(6, 0))).toBe(Infinity);
  });

  it('takes a run of its own each time, and any deed but a dash ends that', () => {
    const cells = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((col) => at(col, 0));
    const goes = (row: string, way: number[]): number => {
      const { battle, me } = on(drawn(row, '............'), strong(10), [way[0], 0], { there: [0, 1] });
      snap(fighterIn(battle, 'foe'));
      walk(battle, me, way, 60, rolls());
      return me.at;
    };
    expect([goes('....oo......', cells.slice(2)), goes('....oo......', cells)]).toEqual([at(3, 0), at(9, 0)]);
    expect([goes('....oo.oo...', cells), goes('....oo...oo.', [...cells, at(10, 0), at(11, 0)])]).toEqual([
      at(6, 0),
      at(11, 0),
    ]);
    const { battle, me } = on(drawn('....oo......'), strong(10), [1, 0]);
    const runUp = (what: PlainAction): number => {
      me.at = at(1, 0);
      beginTurn(battle, me, rolls());
      walk(battle, me, cells.slice(0, 3), 30, rolls());
      doPlain(battle, me, what, 'action', rolls());
      return feetTo(battle, me, at(6, 0));
    };
    expect([runUp('dash'), runUp('slip'), runUp('dodge')]).toEqual([15, 15, 25]);
    beginTurn(battle, me, rolls());
    me.spent.onFoot = 10;
    perform(battle, me, { as: 'action', action: me.creature.actions![0] }, { targets: ['foe'] }, rolls());
    expect(me.spent.onFoot).toBeUndefined();
  });

  it('takes one larger as many feet as it moves', () => {
    const { battle, me } = on(drawn('..oo........', '..oo........'), sized('large'), [0, 0]);
    expect(feetTo(battle, me, at(4, 0))).toBe(35);
    me.spent.onFoot = 10;
    expect(feetTo(battle, me, at(4, 0))).toBe(20);
    const beats = walk(battle, me, wayTo(reachFor(battle, me, 20, 0), at(4, 0)), 20, rolls());
    expect(told(beats, 'walk').map(({ how, feet }) => [how, feet])).toEqual([
      ['leap', 15],
      ['walk', 5],
    ]);
    me.at = at(0, 0);
    me.spent.onFoot = 5;
    expect(feetTo(battle, me, at(4, 0))).toBe(30);
    walk(
      battle,
      me,
      [0, 1, 2, 3, 4].map((col) => at(col, 0)),
      30,
      rolls()
    );
    expect(me.at).toBe(at(4, 0));
  });

  it('comes down on hard ground on its feet by a check, or lies there', () => {
    const lands = (face: number) => {
      const { battle, me } = on(drawn('....o,......'), strong(12), [3, 0]);
      const beats = walk(
        battle,
        me,
        [3, 4, 5, 6].map((col) => at(col, 0)),
        60,
        rolls([face, 20])
      );
      return [told(beats, 'save').map(({ dc, check, made }) => [dc, check, made]), conditionsOf(me), me.at];
    };
    expect(lands(10)).toEqual([[[10, true, true]], [], at(6, 0)]);
    expect(lands(9)).toEqual([[[10, true, false]], ['prone'], at(5, 0)]);
    const { battle, me } = on(drawn('....o.......'), strong(12), [3, 0]);
    const way = [3, 4, 5].map((col) => at(col, 0));
    expect(told(walk(battle, me, way, 60, rolls([1, 20])), 'save')).toEqual([]);
  });

  it('is over nobody, and comes down on nobody but to go on', () => {
    const { battle, me, foe } = on(drawn('....o.......'), strong(12), [3, 0], { there: [5, 0] });
    expect(feetTo(battle, me, at(7, 0))).toBe(Infinity);
    foe.side = 'party';
    expect([feetTo(battle, me, at(6, 0)), reachFor(battle, me, 60, 0).stops(at(5, 0))]).toEqual([15, false]);
    const way = [3, 4, 5, 6].map((col) => at(col, 0));
    walk(battle, me, way, 10, rolls());
    expect(me.at).toBe(at(3, 0));
    walk(battle, me, way.slice(0, 3), 60, rolls());
    expect(me.at).toBe(at(3, 0));
    walk(battle, me, way, 15, rolls());
    expect(me.at).toBe(at(6, 0));
  });

  it('draws the blow of one whose reach it leaves', () => {
    const { battle, me } = on(drawn('....o.......', '............'), strong(12), [3, 0], { there: [2, 0] });
    const beats = walk(
      battle,
      me,
      [3, 4, 5].map((col) => at(col, 0)),
      60,
      rolls([15, 20])
    );
    expect(told(beats, 'use')).toMatchObject([{ who: 'foe', as: 'reaction' }]);
  });

  it('clears a trap one knows of, and is taken over none just noticed', () => {
    const trap = (known: boolean): Snare => ({ id: 's', kind: 'darts', cells: [at(4, 0)], tier: 0, known });
    const { battle, me } = on(drawn('............'), { ...strong(12), passivePerception: 30 }, [1, 0]);
    const way = [1, 2, 3, 4, 5, 6].map((col) => at(col, 0));
    battle.snares = [trap(false)];
    walk(battle, me, way, 60, rolls());
    expect(me.at).toBe(at(3, 0));
    const beats = walk(battle, me, way.slice(2), 60, rolls());
    expect([me.at, told(beats, 'sprung')]).toEqual([at(6, 0), []]);
  });

  it('is longer for what leaps well, from where it stands or with a run, or by being nimble', () => {
    const far = (edition: RulesEdition, id: string, over: Partial<Creature> = {}) => {
      const { me } = on(drawn('............'), { ...rulesShelf(edition).monster(id), ...over }, [0, 0], { edition });
      return Object.values(longJumpOf(me));
    };
    expect([far('5.1', 'frog'), far('5.2.1', 'giant-toad'), far('5.1', 'bulette')]).toEqual([
      [10, 10],
      [20, 20],
      [30, 30],
    ]);
    expect([far('5.1', 'lion'), far('5.2.1', 'cat'), far('5.1', 'cat')]).toEqual([
      [25, 8.5],
      [15, 7.5],
      [3, 1.5],
    ]);
    const { me } = on(drawn('............'), dummy({ scores: [12, 14, 10, 10, 10, 10] }), [0, 0]);
    me.creature.traits = [{ name: 'x', text: '', leaps: { plus: 'dex' } }];
    me.effects.push({ name: 'jump', from: 'me', boon: { leapTimes: 3 } });
    expect(longJumpOf(me)).toEqual({ running: 42, standing: 18 });
  });

  it('takes one of three cells past two of a drop with four of moving, and one of two over a hole beside it', () => {
    const { battle, me } = on(drawn('...oo.......', '...oo.......', '...oo.......'), sized('huge'), [0, 0]);
    me.spent.onFoot = 10;
    expect(feetTo(battle, me, at(4, 0))).toBe(20);
    const hole = on(drawn('..o.........', '............'), sized('large'), [0, 0]);
    expect(feetTo(hole.battle, hole.me, at(3, 0))).toBe(15);
    hole.me.creature.scores = [5, 10, 10, 10, 10, 10];
    expect(feetTo(hole.battle, hole.me, at(3, 0))).toBe(25);
  });

  it('goes over a drop aslant past open ground and not between two walls', () => {
    const open = on(drawn('............', '.oooooooooo.', '............'), strong(20), [2, 0]);
    expect(feetTo(open.battle, open.me, at(2, 2))).toBe(10);
    const shut = on(drawn('...#########', '###o########', '####........'), strong(20), [2, 0]);
    expect(feetTo(shut.battle, shut.me, at(4, 2))).toBe(Infinity);
  });
});

describe('one that is pushed', () => {
  it('falls into an open pit it comes over, unless it is in the air', () => {
    const pit: Snare = { id: 's', kind: 'pit', cells: [at(6, 0), at(7, 0)], tier: 0, known: true, sprung: 1 };
    const pushed = (foe: Creature, up?: number, along?: { x: number; y: number }, feet = 20) => {
      const { battle, me, foe: target } = on(drawn('............'), dummy(), [4, 0], { foe, there: [5, 0] });
      target.up = up;
      battle.snares = [pit];
      battle.ground = groundAfter(battle.ground, battle.snares);
      const beats = shove(battle, me, target, feet, { name: 'x', along }, rolls([5, 6]));
      return [target.at, told(beats, 'hurt').map(({ amount }) => amount), conditionsOf(target)];
    };
    expect(pushed(dummy())).toEqual([at(6, 0), [5], ['prone']]);
    expect(pushed(dummy({ speed: { walk: 0, fly: 30 } }))).toEqual([at(9, 0), [], []]);
    expect(pushed(dummy(), 20)).toEqual([at(9, 0), [], []]);
    expect(pushed(dummy(), undefined, { x: 1, y: 0 })).toEqual([at(9, 0), [], []]);
    expect(pushed(dummy(), undefined, { x: 1, y: 0 }, 10)).toEqual([at(7, 0), [5], ['prone']]);
  });

  it('goes through no shut door, and on into a fire, to walk out of it again', () => {
    const past = (row: string, feet = 10): number => {
      const { battle, me, foe } = on(drawn(row), dummy(), [4, 0], { there: [5, 0] });
      shove(battle, me, foe, feet, { name: 'x' }, rolls());
      return foe.at;
    };
    expect([past('......+.....'), past('......oo....')]).toEqual([at(5, 0), at(7, 0)]);
    const { battle, me } = on(drawn('......ooo...'), dummy({ scores: [3, 10, 10, 10, 10, 10] }), [7, 0]);
    expect([feetTo(battle, me, at(9, 0)), feetTo(battle, me, at(5, 0))]).toEqual([10, 10]);
    walk(
      battle,
      me,
      [7, 8, 9].map((col) => at(col, 0)),
      30,
      rolls()
    );
    expect(me.at).toBe(at(9, 0));
  });

  it('is moved along a narrow way it is in, but into none', () => {
    const { battle, me, foe } = on(drawn('....########', '............', '....########'), dummy(), [4, 1], {
      foe: sized('large'),
      there: [5, 1],
    });
    shove(battle, me, foe, 10, { name: 'x' }, rolls());
    expect(foe.at).toBe(at(7, 1));
    foe.at = at(2, 1);
    me.at = at(1, 1);
    shove(battle, me, foe, 10, { name: 'x' }, rolls());
    expect(foe.at).toBe(at(2, 1));
  });
});

describe('one that chooses its own way', () => {
  const OPEN = Array.from({ length: 6 }, () => '............');

  const plays = (battle: Battle, me: Fighter): Beat[] => {
    beginTurn(battle, me, rolls());
    const beats: Beat[] = [];
    for (let step = takeStep(battle, me, rolls()); step && beats.length < 40; step = takeStep(battle, me, rolls())) {
      beats.push(...step);
    }
    return beats;
  };

  it('comes in upon those it burns by that, going from one it has burned to another for it, if of the other side', () => {
    for (const edition of EDITIONS) {
      const goesTo = (entered: string[], home?: BattleSide): string[] => {
        const fire = rulesShelf(edition).monster('fire-elemental');
        const { battle, me, foe } = on(drawn(...OPEN), fire, [2, 2], { edition, there: [2, 2] });
        const other = { ...structuredClone(foe), id: 'other', at: at(8, 2), home };
        other.creature.ac = 14;
        battle.fighters.push(other);
        foe.reacted = true;
        beginTurn(battle, me, rolls());
        me.spent.entered = entered;
        for (let step = takeStep(battle, me, rolls()), n = 0; step && n < 9; step = takeStep(battle, me, rolls())) n++;
        return sharingWith(battle, me).map(({ id }) => id);
      };
      expect([goesTo(['foe']), goesTo(['foe', 'other']), goesTo(['foe'], 'party')]).toEqual([
        ['other'],
        ['foe'],
        ['foe'],
      ]);
    }
  });

  it('gets out of a fire before it strikes', () => {
    const { battle, me } = on(drawn('......ooo...', '............'), dummy(), [8, 0], { there: [9, 1] });
    expect(told(plays(battle, me), 'attack')).toHaveLength(1);
    expect(gaitOn(battle.ground, me).isOpen(me.at)).toBe(true);
  });

  it('goes round to where it has room, by the older rules', () => {
    const chill: CreatureAction = {
      kind: 'save',
      name: 'Chill',
      text: '',
      save: 'con',
      dc: 13,
      range: 5,
      fail: { damage: [{ dice: '3d6', type: 'cold' }] },
    };
    const ends = EDITIONS.map((edition) => {
      const board = drawn(OPEN[0], '....#.......', OPEN[0], '....#.......', OPEN[0], OPEN[0]);
      const { battle, me } = on(board, sized('large', { actions: [chill] }), [2, 2], { edition, there: [5, 2] });
      expect(told(plays(battle, me), 'save')).toHaveLength(1);
      return gaitOn(board, moverOf(me)).isTight(me.at);
    });
    expect(ends).toEqual([false, true]);
  });
});

it('costs one who lies on the ground a foot more for each to crawl', () => {
  for (const edition of EDITIONS) {
    const { battle, me } = on(drawn('....,,......'), dummy(), [0, 0], { edition });
    bring(battle, me, { is: 'prone' }, { name: 'x', by: 'foe' });
    me.spent = freshTurn();
    expect([feetTo(battle, me, at(2, 0)), feetTo(battle, me, at(5, 0))]).toEqual([20, 60]);
  }
});
