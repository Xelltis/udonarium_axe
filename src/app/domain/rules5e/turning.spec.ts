import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { canReact } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND } from '@axe/domain/rules5e/battle-ground';
import { doSave } from '@axe/domain/rules5e/blows';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { checkModeOf, feetLeft, hasCondition } from '@axe/domain/rules5e/conditions';
import { bring, die, hurt } from '@axe/domain/rules5e/harm';
import type { Creature, RulesEdition, SaveAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cellAt = (col: number, row: number) => row * COLS + col;

/** Whether a fighter gets to each of the cells given within so many feet, as it stands. */
function reaches(battle: Battle, fighter: Fighter, feet: number, cells: readonly number[]): boolean[] {
  const reach = reachFor(battle, fighter, feet);
  return cells.map((cell) => reach.feet[cell] <= feet);
}

/** Raises walls on the board where the test given holds of a cell's column and row. */
function wallWhere(battle: Battle, is: (col: number, row: number) => boolean): void {
  const { grid } = battle.ground;
  const cells = battle.ground.cells.slice();
  for (let cell = 0; cell < cells.length; cell++) {
    if (is(cell % grid.cols, Math.floor(cell / grid.cols))) cells[cell] = GROUND.solid | GROUND.opaque;
  }
  battle.ground = { grid, cells };
}

/** Where those in a fight of turning stand, by their ids. */
type TurnPlaces = Partial<Record<'me' | 'foe' | 'friend', readonly [number, number]>>;

/**
 * A fight of one who turns the undead, or the unholy, as the calling and level given has it, against what is given
 * 10 feet off it, unless placed elsewhere, with a friend of its own where one is given; it turns them, the dice of
 * their saves as given, failing where none are.
 */
function turnFight(
  edition: RulesEdition,
  foe: Creature,
  {
    places = {},
    friend,
    calling = ['cleric', 2],
    saves = [[1, 20]],
  }: {
    places?: TurnPlaces;
    friend?: Creature;
    calling?: readonly ['cleric' | 'paladin', number];
    saves?: (readonly [number, number])[];
  } = {}
) {
  const at: TurnPlaces = { me: [2, 5], foe: [4, 5], friend: [3, 7], ...places };
  const turner = adventurerOf(calling[0], calling[1], edition);
  const battle = battleOf(
    [
      ['me', turner, ...at.me!],
      ['foe', foe, ...at.foe!],
      ...(friend ? [['friend', friend, ...at.friend!] as const] : []),
    ],
    { edition }
  );
  const [me, them] = ['me', 'foe'].map((id) => fighterIn(battle, id));
  const turn = () => {
    const action = me.creature.actions!.find(({ name }) => name.startsWith('Turn ')) as SaveAction;
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    return doSave(battle, me, action, {}, 'action', rolls(...saves));
  };
  return { battle, me, foe: them, turn };
}

const skeleton = (edition: RulesEdition): Creature => rulesShelf(edition).monster('skeleton')!;

/** How a fighter flees as something on it has it, if it does. */
const flightOf = (fighter: Fighter) => fighter.effects.find((one) => one.flees)?.flees;

describe('coming no nearer of one own will', () => {
  it('keeps one frightened from coming nearer whoever it fears, though it goes round it or away', () => {
    const battle = battleOf([
      ['me', dummy(), 2, 5],
      ['foe', dummy(), 6, 5],
    ]);
    const foe = fighterIn(battle, 'foe');
    const cells = [cellAt(5, 5), cellAt(6, 6), cellAt(7, 5)];
    expect(reaches(battle, foe, 30, cells)).toEqual([true, true, true]);
    foe.effects.push({ name: 'fear', from: 'me', condition: 'frightened' });
    expect(reaches(battle, foe, 30, cells)).toEqual([false, true, true]);
    walk(battle, foe, [cellAt(6, 5), cellAt(5, 5), cellAt(4, 5)], 30, rolls());
    expect(foe.at).toBe(cellAt(6, 5));
  });

  it('keeps one frightened by what lays fear among the rest it does from coming nearer, but not one gone', () => {
    const battle = battleOf([
      ['me', dummy(), 2, 5],
      ['foe', dummy(), 6, 5],
    ]);
    const [me, foe] = ['me', 'foe'].map((id) => fighterIn(battle, id));
    foe.effects.push({ name: 'dread', from: 'me', boon: { conditions: ['frightened'] } });
    expect(reaches(battle, foe, 30, [cellAt(5, 5)])).toEqual([false]);
    expect(checkModeOf(battle, foe, 'str')).toBe('disadvantage');
    me.gone = true;
    expect(reaches(battle, foe, 30, [cellAt(5, 5)])).toEqual([true]);
  });

  it('has one frightened come at a foe it does not fear, away from whoever it fears', () => {
    const battle = battleOf([
      ['me', dummy({ hp: 200 }), 2, 5],
      ['dread', dummy(), 18, 5],
      ['foe', dummy(), 14, 5],
    ]);
    const foe = fighterIn(battle, 'foe');
    foe.effects.push({ name: 'fear', from: 'dread', condition: 'frightened' });
    battle.turn = 'foe';
    for (let steps = 0; takeStep(battle, foe, rolls()) && steps < 40; steps++);
    expect(feetBetween(battle.ground.grid, foe, fighterIn(battle, 'me'))).toBeLessThan(60);
  });

  it('keeps one turned from coming nearer within 30 feet of whoever turned it, and from there no nearer', () => {
    const battle = battleOf(
      [
        ['me', dummy(), 2, 5],
        ['foe', dummy(), 6, 5],
      ],
      { edition: '5.1' }
    );
    const foe = fighterIn(battle, 'foe');
    foe.effects.push({ name: 'Turn Undead', from: 'me', boon: { flees: 'turned' }, flees: 'turned', until: 'hurt' });
    expect(reaches(battle, foe, 30, [cellAt(5, 5), cellAt(6, 6), cellAt(7, 5)])).toEqual([false, true, true]);
    foe.at = cellAt(10, 5);
    expect(reaches(battle, foe, 30, [cellAt(9, 5), cellAt(8, 5), cellAt(8, 2)])).toEqual([true, false, false]);
  });
});

describe('turning undead by the older book', () => {
  it('turns those that can see or hear the one who turns them, and leaves them neither frightened nor helpless', () => {
    const turnedIf = (...conditions: ('blinded' | 'deafened')[]) => {
      const { foe, turn } = turnFight('5.1', skeleton('5.1'));
      for (const condition of conditions) foe.effects.push({ name: condition, from: 'x', condition });
      turn();
      return flightOf(foe);
    };
    expect([turnedIf(), turnedIf('blinded'), turnedIf('deafened'), turnedIf('blinded', 'deafened')]).toEqual([
      'turned',
      'turned',
      'turned',
      undefined,
    ]);
    const { foe, turn } = turnFight('5.1', skeleton('5.1'));
    turn();
    expect([hasCondition(foe, 'frightened'), hasCondition(foe, 'incapacitated'), canReact(foe)]).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('has one turned dash as far away as it can on its turn, taking no reactions, even from one who is down', () => {
    for (const down of [false, true]) {
      const { battle, me, foe, turn } = turnFight('5.1', skeleton('5.1'));
      turn();
      if (down) {
        me.hp = 0;
        me.effects.push({ name: 'knocked out', from: 'x', condition: 'unconscious' });
      }
      const beats = beginTurn(battle, foe, rolls());
      expect(beats.filter((beat) => beat.is === 'use')).toMatchObject([{ who: 'foe', name: 'Dash', as: 'action' }]);
      expect([feetBetween(battle.ground.grid, foe, me), feetLeft(battle, foe), canReact(foe)]).toEqual([70, 0, false]);
    }
  });

  it('has one turned break loose first of what holds it, and dodge where it cannot move', () => {
    const held = turnFight('5.1', skeleton('5.1'));
    held.turn();
    held.foe.effects.push({ name: 'web', from: 'me', condition: 'restrained', escape: 10 });
    const beats = beginTurn(held.battle, held.foe, rolls([20, 20]));
    expect(beats.find((beat) => beat.is === 'save')).toMatchObject({ who: 'foe', name: 'web', made: true });
    expect(feetBetween(held.battle.ground.grid, held.foe, held.me)).toBe(40);
    const stuck = turnFight('5.1', skeleton('5.1'));
    stuck.turn();
    stuck.foe.effects.push({ name: 'stone', from: 'me', condition: 'restrained' });
    beginTurn(stuck.battle, stuck.foe, rolls());
    expect([stuck.foe.at, stuck.foe.dodging, stuck.foe.spent.action]).toEqual([cellAt(4, 5), true, true]);
  });

  it('has one turned shake off first what it may by its action, then flee on foot', () => {
    const { battle, me, foe, turn } = turnFight('5.1', skeleton('5.1'));
    turn();
    foe.effects.push({ name: 'dance', from: 'me', boon: { speedTimes: 0 }, shakes: { ability: 'wis', dc: 10 } });
    const beats = beginTurn(battle, foe, rolls([20, 20]));
    expect(beats.find((beat) => beat.is === 'save')).toMatchObject({ who: 'foe', name: 'dance', made: true });
    expect(feetBetween(battle.ground.grid, foe, me)).toBe(40);
  });

  it('ends the turning of one as it is hurt', () => {
    const { battle, foe, turn } = turnFight('5.1', skeleton('5.1'));
    turn();
    expect(flightOf(foe)).toBe('turned');
    hurt(battle, foe, [{ type: 'fire', amount: 1 }], { name: 'x', by: 'me' }, rolls());
    expect(flightOf(foe)).toBeUndefined();
  });

  it('has the unholy turned as the undead are, fiends with them, if they see or hear the paladin', () => {
    const fiend = dummy({ type: 'fiend', saves: [0, 0, 0, 0, -20, 0] });
    const turnedIf = (...conditions: ('blinded' | 'deafened')[]) => {
      const { foe, turn } = turnFight('5.1', fiend, { calling: ['paladin', 3] });
      for (const condition of conditions) foe.effects.push({ name: condition, from: 'x', condition });
      turn();
      return flightOf(foe);
    };
    expect([turnedIf(), turnedIf('blinded', 'deafened')]).toEqual(['turned', undefined]);
  });
});

describe('turning undead by the newer book', () => {
  it('turns those the cleric chooses alone, frightened and helpless, and moving as far away as they can', () => {
    const { battle, me, foe, turn } = turnFight('5.2.1', skeleton('5.2.1'), { friend: skeleton('5.2.1') });
    turn();
    const friend = fighterIn(battle, 'friend');
    expect([flightOf(foe), flightOf(friend)]).toEqual(['far', undefined]);
    expect([hasCondition(foe, 'frightened'), hasCondition(foe, 'incapacitated')]).toEqual([true, true]);
    const beats = beginTurn(battle, foe, rolls());
    expect(beats.filter((beat) => beat.is === 'use')).toEqual([]);
    expect([feetBetween(battle.ground.grid, foe, me), feetLeft(battle, foe)]).toEqual([40, 0]);
  });

  it('ends all of the turning of one as it is hurt', () => {
    const { battle, foe, turn } = turnFight('5.2.1', skeleton('5.2.1'));
    turn();
    hurt(battle, foe, [{ type: 'fire', amount: 1 }], { name: 'x', by: 'me' }, rolls());
    expect(foe.effects.filter((one) => one.name === 'Turn Undead')).toEqual([]);
  });

  it('has one turned go as far as it can, though it goes past a foe that strikes at it on the way', () => {
    const { battle, me, foe, turn } = turnFight('5.2.1', skeleton('5.2.1'), {
      places: { me: [2, 10], foe: [4, 10], friend: [9, 9] },
      friend: dummy({ hp: 200 }),
    });
    wallWhere(battle, (col, row) => col === 8 && row !== 10);
    turn();
    beginTurn(battle, foe, rolls());
    expect([foe.at % COLS > 8, feetBetween(battle.ground.grid, foe, me)]).toEqual([true, 40]);
  });

  it('has one turned that has nowhere farther to go stay where it is, its feet spent', () => {
    const { battle, foe, turn } = turnFight('5.2.1', skeleton('5.2.1'));
    wallWhere(battle, (col, row) => col >= 5 || (col === 4 && row !== 5));
    turn();
    beginTurn(battle, foe, rolls());
    expect([foe.at, feetLeft(battle, foe)]).toEqual([cellAt(4, 5), 0]);
  });

  it('ends the turning of all as the cleric is incapacitated, falls or dies, and nothing else of its', () => {
    const helpless = turnFight('5.2.1', skeleton('5.2.1'));
    helpless.turn();
    helpless.foe.effects.push({ name: 'mark', from: 'me', boon: { easyToHit: true } });
    bring(helpless.battle, helpless.me, { is: 'incapacitated' }, { name: 'x', by: 'foe' });
    expect(helpless.foe.effects.map((one) => one.name)).toEqual(['mark']);
    const fallen = turnFight('5.2.1', skeleton('5.2.1'));
    fallen.turn();
    hurt(fallen.battle, fallen.me, [{ type: 'fire', amount: fallen.me.hp }], { name: 'x', by: 'foe' }, rolls());
    expect([fallen.me.hp, fallen.me.dead]).toEqual([0, undefined]);
    expect(fallen.foe.effects.filter((one) => one.name === 'Turn Undead')).toEqual([]);
    const dead = turnFight('5.2.1', skeleton('5.2.1'));
    dead.turn();
    die(dead.battle, dead.me, rolls());
    expect(dead.foe.effects.filter((one) => one.name === 'Turn Undead')).toEqual([]);
  });
});

describe('what turning is worth', () => {
  it.each(['5.1', '5.2.1'] as const)('weighs turning an undead foe as taking it out of the fight, %s', (edition) => {
    const worthAt = (foe: Creature) => {
      const { battle, me } = turnFight(edition, foe);
      const use = usesOf(battle, me, 'action').find(({ action }) => action.name === 'Turn Undead')!;
      return bestAim(battle, me, use, temperOf(me)).worth;
    };
    expect(worthAt(skeleton(edition))).toBeGreaterThan(3);
    expect(worthAt(dummy())).toBeLessThanOrEqual(0);
  });
});
