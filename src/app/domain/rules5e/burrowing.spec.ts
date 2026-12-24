import { seeToAfter } from '@axe/domain/rules5e/aftermath';
import { type Battle, type Beat, type Fighter, foesOf, freshTurn } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  feetBetween,
  GROUND,
  isUnderground,
  type Land,
  openGround,
} from '@axe/domain/rules5e/battle-ground';
import { burrow, mayBurrowTo } from '@axe/domain/rules5e/burrowing';
import { takeStep } from '@axe/domain/rules5e/choose';
import { canSee, hasCondition } from '@axe/domain/rules5e/conditions';
import { cellsToPutAt, doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring } from '@axe/domain/rules5e/harm';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { groundAfter } from '@axe/domain/rules5e/snares';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const HARDY = { hp: 500 };

const landed = (land?: Land): BattleGround => ({ ...openGround(COLS, COLS), ...(land ? { land } : {}) });

/** A monster with its turn begun and somebody of the party so many cells off, on ground of some kind. */
function digging(edition: RulesEdition, id: string, col = 9, land: Land | null = 'rocky'): Battle {
  const battle = battleOf(
    [
      ['foe', rulesShelf(edition).monster(id), 5, 5],
      ['me', dummy(HARDY), col, 5],
    ],
    { edition, ground: landed(land ?? undefined) }
  );
  battle.turn = 'foe';
  return battle;
}

/** The ways through the ground open to a creature, by the names of them. */
const waysOf = (battle: Battle, who: Fighter): string[] =>
  usesOf(battle, who, 'bonus').flatMap(({ action }) => (action.kind === 'burrows' ? [action.name] : []));

/** What a creature spends on going through the ground to a cell, or null where it may not. */
function spends(battle: Battle, to: number, under = false): number | null {
  const foe = fighterIn(battle, 'foe');
  const beats = burrow(battle, foe, to, under, rolls());
  return beats.length > 0 ? foe.spent.feet : null;
}

/** Has whoever it is take the whole of its turn by itself. */
function takesTurn(battle: Battle, who: Fighter, draw = rolls()): Beat[] {
  battle.turn = who.id;
  const beats = beginTurn(battle, who, draw);
  for (let step = takeStep(battle, who, draw); step; step = takeStep(battle, who, draw)) beats.push(...step);
  return [...beats, ...endTurn(battle, who, draw)];
}

/** A wall from one side of the board to the other. */
function walled(ground: BattleGround, col: number): BattleGround {
  const cells = new Uint16Array(ground.cells);
  for (let row = 0; row < COLS; row++) cells[at(col, row)] = GROUND.solid | GROUND.opaque;
  return { ...ground, cells };
}

describe('going through the ground', () => {
  it('is for what glides through rock, or tunnels through it, where the rock is natural', () => {
    for (const edition of EDITIONS) {
      for (const id of ['xorn', 'earth-elemental']) {
        expect(waysOf(digging(edition, id), fighterIn(digging(edition, id), 'foe')), `${edition} ${id}`).toEqual([
          'burrow',
          'burrow-under',
        ]);
        const built = digging(edition, id, 9, null);
        expect(waysOf(built, fighterIn(built, 'foe')), `${edition} ${id}`).toEqual([]);
        expect(spends(built, at(7, 5))).toBeNull();
      }
    }
  });

  it('is through snow and ice for whatever burrows, and through rock for none that only does', () => {
    for (const id of ['adult-white-dragon', 'bulette', 'ankheg']) {
      const [snow, rock] = (['snowy', 'rocky'] as const).map((land) => digging('5.1', id, 15, land));
      expect(waysOf(snow, fighterIn(snow, 'foe')), id).not.toEqual([]);
      expect(waysOf(rock, fighterIn(rock, 'foe')), id).toEqual([]);
    }
    const walker = digging('5.1', 'ogre', 9, 'snowy');
    expect(waysOf(walker, fighterIn(walker, 'foe'))).toEqual([]);
  });

  it('takes the feet across, or those down till it is all under and up again, whichever is more', () => {
    const xorn = (): Battle => digging('5.2.1', 'xorn', 19);
    expect(spends(xorn(), at(9, 5))).toBe(20);
    expect(spends(xorn(), at(6, 5))).toBe(10);
    expect(spends(xorn(), at(6, 5), true)).toBe(5);
    expect(spends(xorn(), at(5, 5), true)).toBe(5);
    expect(spends(xorn(), at(10, 5))).toBeNull();
    const large = (): Battle => digging('5.2.1', 'earth-elemental', 19);
    expect(spends(large(), at(6, 5))).toBe(20);
    expect(spends(large(), at(6, 5), true)).toBe(10);
    expect(spends(large(), at(11, 5))).toBe(30);
  });

  it('takes twice the feet of one that tunnels', () => {
    const ankheg = (): Battle => digging('5.2.1', 'ankheg', 19);
    expect(spends(ankheg(), at(6, 5))).toBeNull();
    const worm = (edition: RulesEdition, dashed = 0): Battle => {
      const battle = digging(edition, 'purple-worm', 19);
      fighterIn(battle, 'foe').spent.dashed = dashed;
      return battle;
    };
    expect(spends(worm('5.2.1'), at(6, 5), true)).toBe(40);
    expect([spends(worm('5.1'), at(6, 5), true), spends(worm('5.1', 30), at(6, 5), true)]).toEqual([null, 40]);
    expect(spends(digging('5.2.1', 'ankheg', 19, 'snowy'), at(6, 5), true)).toBe(10);
  });

  it('comes off the same feet as walking', () => {
    const battle = digging('5.2.1', 'xorn', 19);
    const foe = fighterIn(battle, 'foe');
    foe.spent.feet = 10;
    expect(spends(battle, at(8, 5))).toBeNull();
    expect(spends(battle, at(7, 5))).toBe(20);
    expect(waysOf(battle, foe)).toEqual([]);
    foe.spent.dashed = 20;
    expect(spends(battle, at(9, 5))).toBe(30);
  });

  it('takes one at the bottom of a pit so many feet less down, and as many up as the pit is deep', () => {
    for (const [up, across, under, out] of [
      [-10, 1, 5, 10],
      [-5, 1, 5, 5],
      [-10, 4, 20, 20],
      [-20, 1, 5, 20],
      [0, 0, 5, null],
    ] as const) {
      const spent = [true, false].map((stays) => {
        const battle = digging('5.2.1', 'giant-badger', 15, 'snowy');
        const foe = fighterIn(battle, 'foe');
        foe.creature = { ...foe.creature, speed: { walk: 30, burrow: 30 } };
        foe.up = up;
        const feet = spends(battle, foe.at + across, stays);
        if (feet !== null) expect(foe.up).toBeUndefined();
        return feet;
      });
      expect(spent, `${up} ${across}`).toEqual([under, out]);
    }
  });

  it('is up onto a space with room that nobody is in, and anywhere on the board under it', () => {
    const battle = digging('5.2.1', 'xorn', 7);
    const foe = fighterIn(battle, 'foe');
    battle.ground = walled(battle.ground, 8);
    expect([at(7, 5), at(8, 5), at(9, 5)].map((to) => mayBurrowTo(battle, foe, to, true))).toEqual([
      false,
      false,
      true,
    ]);
    expect([at(7, 5), at(8, 5), at(9, 5)].map((to) => mayBurrowTo(battle, foe, to, false))).toEqual([true, true, true]);
    expect(mayBurrowTo(battle, foe, foe.at, true)).toBe(false);
    const large = digging('5.2.1', 'earth-elemental');
    fighterIn(large, 'foe').at = at(17, 5);
    expect(mayBurrowTo(large, fighterIn(large, 'foe'), at(19, 5), false)).toBe(false);
  });

  it('is nothing one does lying down, held fast, on the wing, or on another plane', () => {
    const goes = (spoil: (foe: Fighter, battle: Battle) => void): boolean => {
      const battle = digging('5.2.1', 'xorn');
      const foe = fighterIn(battle, 'foe');
      spoil(foe, battle);
      return mayBurrowTo(battle, foe, at(7, 5), true);
    };
    expect(goes(() => undefined)).toBe(true);
    expect(goes((foe, battle) => bring(battle, foe, { is: 'prone' }, { name: 'x', by: 'me' }))).toBe(false);
    expect(goes((foe, battle) => bring(battle, foe, { is: 'grappled' }, { name: 'x', by: 'me' }))).toBe(false);
    expect(goes((foe) => (foe.up = 10))).toBe(false);
    expect(goes((foe) => (foe.within = 'ethereal'))).toBe(false);
  });
});

describe('somebody in the ground', () => {
  it('comes at nobody and is come at by nobody, and neither sees the other', () => {
    const battle = digging('5.2.1', 'xorn', 6);
    const [foe, me] = ['foe', 'me'].map((id) => fighterIn(battle, id));
    me.reacted = true;
    expect(foesOf(battle, me)).toEqual([foe]);

    const beats = burrow(battle, foe, foe.at, true, rolls());

    expect(beats).toEqual([{ is: 'burrows', who: 'foe' }]);
    expect([foesOf(battle, me), foesOf(battle, foe)]).toEqual([[], []]);
    expect([canSee(battle, me, foe), canSee(battle, foe, me)]).toEqual([false, false]);
    me.within = 'underground';
    expect(feetBetween(battle.ground.grid, me, foe)).toBe(Infinity);
  });

  it('is struck at by whoever it leaves the reach of as it goes in, once', () => {
    const battle = digging('5.2.1', 'xorn', 6);
    const foe = fighterIn(battle, 'foe');
    const beats = burrow(battle, foe, foe.at, true, rolls());
    expect(beats.filter((beat) => beat.is === 'use')).toEqual([
      expect.objectContaining({ who: 'me', as: 'reaction', targets: ['foe'] }),
    ]);
    expect(beats.findIndex(({ is }) => is === 'use')).toBeLessThan(beats.findIndex(({ is }) => is === 'burrows'));
    expect(burrow(battle, foe, at(8, 5), false, rolls()).some(({ is }) => is === 'use')).toBe(false);
  });

  it('is let go unstruck by one that cannot see it', () => {
    const battle = digging('5.2.1', 'xorn', 6);
    const [foe, me] = ['foe', 'me'].map((id) => fighterIn(battle, id));
    bring(battle, me, { is: 'blinded' }, { name: 'x', by: 'foe' });
    expect(burrow(battle, foe, foe.at, true, rolls()).some(({ is }) => is === 'use')).toBe(false);
  });

  it('goes nowhere once such a blow holds it fast or shoves it off where it was', () => {
    for (const hit of [{ conditions: [{ is: 'restrained' as const, until: 'minute' as const }] }, { push: 10 }]) {
      const battle = digging('5.2.1', 'xorn', 6);
      const [foe, me] = ['foe', 'me'].map((id) => fighterIn(battle, id));
      const [club] = me.creature.actions!;
      me.creature = {
        ...me.creature,
        actions: [{ ...club, hit: { ...hit, damage: [{ dice: '1', type: 'cold' }] } } as typeof club],
      };
      const beats = burrow(battle, foe, at(3, 5), true, rolls([20, 20]));
      expect([beats.some(({ is }) => is === 'use'), isUnderground(foe), foe.spent.feet]).toEqual([true, false, 0]);
    }
  });

  it('is not in it that is brought down by such a blow', () => {
    const battle = digging('5.2.1', 'xorn', 6);
    const foe = fighterIn(battle, 'foe');
    foe.hp = 1;
    burrow(battle, foe, foe.at, true, rolls([20, 20]));
    expect([isUnderground(foe), foe.spent.feet]).toEqual([false, 0]);
  });

  it('lets go of whom it had hold of', () => {
    const battle = digging('5.2.1', 'xorn', 6);
    const [foe, me] = ['foe', 'me'].map((id) => fighterIn(battle, id));
    me.reacted = true;
    bring(battle, me, { is: 'grappled', escape: 14 }, { name: 'Grip', by: 'foe' });
    burrow(battle, foe, foe.at, true, rolls());
    expect(hasCondition(me, 'grappled')).toBe(false);
  });

  it('comes up out of it, and is as before', () => {
    const battle = digging('5.2.1', 'xorn', 8);
    const foe = fighterIn(battle, 'foe');
    burrow(battle, foe, at(6, 5), true, rolls());
    const beats = burrow(battle, foe, at(7, 5), false, rolls());
    expect(beats).toEqual([
      { is: 'walk', who: 'foe', way: [at(6, 5), at(7, 5)], feet: 5, how: 'under' },
      { is: 'burrows', who: 'foe', back: true },
    ]);
    expect([foe.within, foe.at]).toEqual([undefined, at(7, 5)]);
    expect(foesOf(battle, foe).map(({ id }) => id)).toEqual(['me']);
  });

  it('meets what lies where it comes up, and nothing of it under there', () => {
    const [lies, saves] = [true, false].map((under) => {
      const battle = digging('5.2.1', 'xorn');
      const foe = fighterIn(battle, 'foe');
      const cells = [at(7, 5)];
      battle.standing.push({
        spell: 'cloudkill',
        from: 'me',
        cells,
        centre: at(7, 5),
        level: 5,
        dc: 30,
        bonus: 0,
        plus: 0,
        turns: 100,
      });
      const name = under ? 'burrow-under' : 'burrow';
      const use = usesOf(battle, foe, 'bonus').find(({ action }) => action.name === name)!;
      return perform(battle, foe, use, { at: at(7, 5) }, rolls()).some(({ is }) => is === 'save');
    });
    expect([lies, saves]).toEqual([false, true]);
  });

  it('startles what cries out at whoever comes near as it comes up, and not from under there', () => {
    const cries = [true, false].map((under) => {
      const battle = digging('5.2.1', 'xorn', 11);
      fighterIn(battle, 'me').creature = rulesShelf('5.2.1').monster('shrieker-fungus');
      return burrow(battle, fighterIn(battle, 'foe'), at(8, 5), under, rolls()).some(({ is }) => is === 'use');
    });
    expect(cries).toEqual([false, true]);
  });

  it('may not stay under where it is already', () => {
    const battle = digging('5.2.1', 'xorn');
    const foe = fighterIn(battle, 'foe');
    burrow(battle, foe, at(6, 5), true, rolls());
    expect([at(6, 5), at(5, 5)].map((to) => mayBurrowTo(battle, foe, to, false))).toEqual([false, true]);
    expect(mayBurrowTo(battle, foe, at(6, 5), true)).toBe(true);
  });

  it('sets off a trap it comes up on, for one of the party', () => {
    const digger: Partial<Creature> = {
      ...HARDY,
      speed: { walk: 30, burrow: 30 },
      traits: [{ name: 'Earth Glide', text: '', digs: 'glides' }],
    };
    const battle = battleOf([['me', dummy(digger), 5, 5]], { ground: landed('rocky') });
    battle.snares = [{ id: 'p', kind: 'pit', cells: [at(8, 5)], tier: 1, sprung: 0, known: false }];
    battle.ground = groundAfter(battle.ground, battle.snares);
    const me = fighterIn(battle, 'me');
    expect(burrow(battle, me, at(8, 5), true, rolls()).some(({ is }) => is === 'sprung')).toBe(false);
    expect(burrow(battle, me, at(8, 5), false, rolls([20, 1])).some(({ is }) => is === 'sprung')).toBe(true);
  });

  it('is up again once the fight is over, beside whoever has come to stand over it', () => {
    const digger = { ...HARDY, speed: { walk: 30, burrow: 30 }, traits: [{ name: 'x', text: '', digs: 'glides' }] };
    const battle = battleOf(
      [
        ['me', dummy(digger as Partial<Creature>), 5, 5],
        ['friend', dummy(HARDY), 6, 5],
      ],
      { ground: landed('rocky') }
    );
    const [me, friend] = ['me', 'friend'].map((id) => fighterIn(battle, id));
    friend.reacted = true;
    burrow(battle, me, at(6, 5), true, rolls());
    seeToAfter(battle, rolls());
    expect(me.within).toBeUndefined();
    expect(feetBetween(battle.ground.grid, me, friend)).toBe(5);
  });
});

describe('a monster that goes through rock by itself', () => {
  it('comes up beside whom no way on the ground leads to, and strikes', () => {
    for (const edition of EDITIONS) {
      const battle = digging(edition, 'xorn', 8);
      battle.ground = walled(battle.ground, 7);
      const beats = takesTurn(battle, fighterIn(battle, 'foe'));
      expect(beats.some(({ is }) => is === 'burrows')).toBe(true);
      expect(beats.some((beat) => beat.is === 'attack' && beat.target === 'me')).toBe(true);
      expect(isUnderground(fighterIn(battle, 'foe'))).toBe(false);
    }
  });

  it('goes under it as far as it gets toward one too far off, and comes up at them the turn after', () => {
    const battle = digging('5.1', 'xorn', 14);
    battle.ground = walled(battle.ground, 7);
    const foe = fighterIn(battle, 'foe');
    const beats = takesTurn(battle, foe);
    expect(isUnderground(foe)).toBe(true);
    expect(beats.some(({ is }) => is === 'attack')).toBe(false);
    expect([foe.at % COLS, foe.spent.action]).toEqual([13, true]);
    expect(takesTurn(battle, foe).some((beat) => beat.is === 'attack' && beat.target === 'me')).toBe(true);
    expect(isUnderground(foe)).toBe(false);
  });

  it('walks where that gets it there as well', () => {
    for (const col of [8, 14]) {
      const battle = digging('5.2.1', 'xorn', col);
      expect(
        takesTurn(battle, fighterIn(battle, 'foe')).some(({ is }) => is === 'burrows'),
        `${col}`
      ).toBe(false);
    }
  });

  it('comes up where it is with nobody left to go for', () => {
    const battle = digging('5.2.1', 'xorn', 14);
    const foe = fighterIn(battle, 'foe');
    burrow(battle, foe, at(6, 5), true, rolls());
    fighterIn(battle, 'me').dead = true;
    foe.spent = freshTurn();
    takesTurn(battle, foe);
    expect(isUnderground(foe)).toBe(false);
  });
});

describe('the charge of a xorn', () => {
  it('goes through the ground as well, straight at an enemy, and takes none of its moving', () => {
    const battle = digging('5.2.1', 'xorn', 9);
    battle.ground = walled(battle.ground, 7);
    const foe = fighterIn(battle, 'foe');
    const key = 'bonus/deed/Charge';
    expect(cellsToPutAt(battle, foe, key)).toEqual([at(6, 5), at(8, 5)]);
    const charge = usesOf(battle, foe, 'bonus').find(({ action }) => action.name === 'Charge')!;
    foe.spent.feet = 20;

    const beats = perform(battle, foe, charge, { at: at(8, 5) }, rolls());

    expect(beats.filter(({ is }) => is === 'burrows')).toHaveLength(2);
    expect([foe.at, foe.within, foe.spent.feet - foe.spent.dashed]).toEqual([at(8, 5), undefined, 20]);
  });
});

describe('going through the ground by hand', () => {
  it('asks for a cell to come up at, or one to stay under', () => {
    const battle = digging('5.2.1', 'xorn', 19);
    const foe = fighterIn(battle, 'foe');
    const key = 'bonus/deed/burrow';
    expect(handUsesOf(battle, foe).find((one) => one.key === key)).toMatchObject({ asks: 'place', isReady: true });
    expect(cellsToPutAt(battle, foe, key)).toContain(at(9, 5));
    expect(cellsToPutAt(battle, foe, key)).not.toContain(at(5, 5));
    expect(cellsToPutAt(battle, foe, `${key}-under`)).toContain(at(5, 5));
    expect(doByHand(battle, foe, { key: `${key}-under`, at: at(6, 5) }, rolls())).not.toBeNull();
    expect([isUnderground(foe), foe.spent.bonus, foe.spent.action]).toEqual([true, undefined, undefined]);
    doByHand(battle, foe, { key, at: at(7, 5) }, rolls());
    expect([isUnderground(foe), foe.at]).toEqual([false, at(7, 5)]);
  });
});
