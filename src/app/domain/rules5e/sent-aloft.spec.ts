import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { type Footing, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { toldMoved, Trail } from '@axe/domain/rules5e/trails';
import { mayStepTo, reachFor, reachOfOwn, spaceSentTo, walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row = 5): number => row * COLS + col;
const FLIER = { walk: 30, fly: 60 } as const;

/** One so many feet up at the fifth column with some others about it, on open ground. */
function aloft(up: number, own: Partial<Creature> = {}, others: Parameters<typeof battleOf>[0] = []) {
  const battle = battleOf([['me', dummy({ hp: 100, speed: FLIER, ...own }), 5, 5], ...others], { edition: '5.2.1' });
  const me = fighterIn(battle, 'me');
  me.up = up || undefined;
  return { battle, me };
}

/** Puts a ceiling so many feet high over the cells from a column on. */
function roofFrom(battle: Battle, col: number, high: number): void {
  battle.ground = { ...openGround(COLS, COLS), ceiling: { high, cells: { get: (one) => one % COLS >= col } } };
}

describe('where something sends one that is up in the air', () => {
  const sentTo = ({ battle, me }: { battle: Battle; me: Fighter }, col: number): Footing =>
    spaceSentTo(battle, me, cell(col));

  it('is as high up as it is, for one that flies or that something holds up, and on the ground for any other', () => {
    expect(sentTo(aloft(20), 9)).toEqual({ at: cell(9), span: 1, up: 20 });
    const walker = aloft(20, { speed: { walk: 30 } });
    expect(sentTo(walker, 9)).toEqual({ at: cell(9), span: 1 });
    const held: readonly EffectOn[] = [
      { name: 'levitate', from: 'me', holdsUp: true },
      { name: 'levitate', from: 'me', boon: { lofted: 20 } },
    ];
    for (const one of held) {
      walker.me.effects = [one];
      expect(sentTo(walker, 9).up, JSON.stringify(one)).toBe(20);
    }
  });

  it('is no higher than the ceiling there lets it be', () => {
    const one = aloft(30);
    roofFrom(one.battle, 8, 20);
    expect([sentTo(one, 7).up, sentTo(one, 9).up]).toEqual([30, 15]);
  });

  it('is the air over somebody who stands there, but not the space of one who is as high up', () => {
    const { battle, me } = aloft(20, {}, [['foe', dummy(), 9, 5]]);
    const foe = fighterIn(battle, 'foe');
    expect(mayStepTo(battle, me, cell(9), 60)).toBe(true);
    foe.up = 20;
    expect(mayStepTo(battle, me, cell(9), 60)).toBe(false);
  });
});

describe('the air one goes through', () => {
  it('is easier going over what a spell left on the ground than through it, once one is higher up than that', () => {
    const feetTo = (up: number, aim: number): number => {
      const { battle, me } = aloft(up);
      const cells = Array.from({ length: COLS }, (_, row) => [6, 7, 8, 9].map((col) => cell(col, row))).flat();
      battle.standing = [
        { spell: 'web', from: 'me', cells, centre: cell(7), level: 2, dc: 13, bonus: 5, plus: 3, turns: 99 } as never,
      ];
      return reachFor(battle, me, 60, 0, false, { aim }).feet[cell(10)];
    };
    expect(feetTo(0, 0)).toBeGreaterThan(25);
    expect(feetTo(40, 40)).toBe(25);
  });

  it('is gone up into to get over what is harder going below, where that takes less', () => {
    const { battle, me } = aloft(0);
    const cells = Array.from({ length: COLS }, (_, row) =>
      Array.from({ length: 12 }, (__, col) => cell(6 + col, row))
    ).flat();
    battle.standing = [
      { spell: 'web', from: 'me', cells, centre: cell(7), level: 2, dc: 13, bonus: 5, plus: 3, turns: 99 } as never,
    ];
    const through = 12 * 10 + 5;
    expect(reachFor(battle, me, 200, 0, false, { aim: 0 }).feet[cell(18)]).toBeLessThan(through);
  });

  it('lets one that may share the space of its own side stop over it, and not in it, of its own will', () => {
    const swarm = { traits: [{ name: 'Swarm', text: '', boon: { enters: 'any' } }] } satisfies Partial<Creature>;
    const { battle, me } = aloft(0, swarm, [['friend', dummy(), 7, 5]]);
    fighterIn(battle, 'friend').side = me.side;
    const over = (aim: number): boolean => reachOfOwn(battle, me, 60, 0, aim).stops(cell(7));
    expect([over(0), over(20)]).toEqual([false, true]);
  });
});

describe('what is told of the way somebody goes', () => {
  const at = (up?: number) => ({ at: cell(5), up });

  it('is told of one that went straight up or down as well, and of nobody that is where it was', () => {
    const { me } = aloft(20);
    expect(toldMoved(me, at(20), 'step')).toEqual([]);
    expect(toldMoved(me, at(), 'step')).toEqual([
      { is: 'walk', who: 'me', way: [cell(5), cell(5)], ups: [0, 20], feet: 0, how: 'step' },
    ]);
    me.at = cell(6);
    expect(toldMoved(me, at(20), 'step')).toEqual([
      { is: 'walk', who: 'me', way: [cell(5), cell(6)], feet: 0, how: 'step' },
    ]);
  });

  it('is told in pieces, with those brought along, and takes a step back that is not told of yet', () => {
    const { battle, me } = aloft(20, {}, [['held', dummy(), 4, 5]]);
    const held = fighterIn(battle, 'held');
    const trail = new Trail(me, 'fly');
    expect(trail.hasGone).toBe(false);
    me.at = cell(6);
    trail.come();
    trail.took(5);
    const from = { at: held.at, up: held.up };
    held.at = cell(5);
    trail.bring(held, from);
    expect(trail.hasGone).toBe(true);
    expect(trail.tell()).toEqual([
      { is: 'walk', who: 'me', way: [cell(5), cell(6)], feet: 5, how: 'fly' },
      expect.objectContaining({ who: 'held', way: [cell(4), cell(5)] }),
    ]);
    expect([trail.hasGone, trail.tell()]).toEqual([false, []]);
    me.at = cell(7);
    trail.come();
    expect([trail.back(), trail.hasGone]).toEqual([{ at: cell(6), up: 20 }, false]);
  });
});

describe('one that rises where it is', () => {
  it('has ended a move there, for what cries out as somebody comes near', () => {
    const shrieker = rulesShelf('5.2.1').monster('shrieker-fungus');
    const { battle, me } = aloft(0, {}, [['foe', shrieker, 8, 5]]);
    const beats = walk(battle, me, [cell(5)], 60, rolls(), { aim: 10 });
    expect(beats).toContainEqual(expect.objectContaining({ who: 'foe', name: 'Shriek' }));
  });
});
