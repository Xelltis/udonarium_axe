import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { passivePerceptionOf } from '@axe/domain/rules5e/conditions';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import {
  feetOver,
  MILES_A_DAY,
  MILES_AN_HOUR,
  paceKept,
  paceOf,
  type TravelPace,
  walkSeconds,
} from '@axe/domain/rules5e/travel-pace';
import { battleOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

const at = (col: number, row: number) => row * 20 + col;

function going(edition: RulesEdition, pace?: TravelPace): { battle: Battle; me: Fighter; foe: Fighter } {
  const battle = battleOf(
    [
      ['me', dummy({ passivePerception: 13 }), 2, 2],
      ['foe', dummy({ passivePerception: 13 }), 9, 9],
    ],
    { edition }
  );
  battle.pace = pace;
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

describe('how fast a party goes about', () => {
  const noticed = (edition: RulesEdition, pace?: TravelPace): number[] => {
    const { battle, me, foe } = going(edition, pace);
    return [
      passivePerceptionOf(battle, me),
      passivePerceptionOf(battle, me, 'hearing'),
      passivePerceptionOf(battle, foe),
    ];
  };

  it('tells in what they notice on the way, by sight and by ear, and never in what a foe does', () => {
    expect(noticed('5.2.1', 'slow')).toEqual([18, 18, 13]);
    expect(noticed('5.2.1', 'plain')).toEqual([13, 13, 13]);
    expect(noticed('5.2.1', 'fast')).toEqual([8, 8, 13]);
    expect(noticed('5.2.1')).toEqual([13, 13, 13]);
    expect(noticed('5.1', 'slow')).toEqual([13, 13, 13]);
    expect(noticed('5.1', 'fast')).toEqual([8, 8, 13]);
  });

  it('is slow for whoever goes quietly, and told of nobody in a fight', () => {
    const { battle, me, foe } = going('5.2.1', 'fast');
    expect([paceOf(battle, me), paceOf(battle, foe)]).toEqual(['fast', undefined]);
    me.hidden = 14;
    expect(paceOf(battle, me)).toBe('slow');
    expect(paceOf(going('5.2.1').battle, me)).toBeUndefined();
  });

  it('is slow for all where any of them is held up to half its speed, by the newer rules', () => {
    const slowed = (edition: RulesEdition, feet: number): TravelPace => {
      const { battle, me } = going(edition);
      me.effects.push({ name: 'x', from: 'me', boon: { slows: feet }, until: 'spell' });
      return paceKept(battle, 'fast');
    };
    expect([slowed('5.2.1', 15), slowed('5.2.1', 10), slowed('5.1', 15)]).toEqual(['slow', 'fast', 'fast']);
    const { battle, foe } = going('5.2.1');
    foe.effects.push({ name: 'x', from: 'me', boon: { slows: 15 }, until: 'spell' });
    expect(paceKept(battle, 'fast')).toBe('fast');
  });

  it('is so many miles in an hour, and in a day of eight of them', () => {
    expect([MILES_AN_HOUR, MILES_A_DAY]).toEqual([
      { slow: 2, plain: 3, fast: 4 },
      { slow: 18, plain: 24, fast: 30 },
    ]);
  });

  it('is held up by one with no speed at all, and by none that flies as fast as ever', () => {
    const keeps = (is: Partial<Creature>, slows = 0): TravelPace => {
      const { battle, me } = going('5.2.1');
      me.creature = dummy(is);
      if (slows) me.effects.push({ name: 'x', from: 'me', boon: { slows }, until: 'spell' });
      return paceKept(battle, 'fast');
    };
    expect([{ walk: 0 }, { walk: 0, fly: 60 }].flatMap((speed) => [keeps({ speed }), keeps({ speed }, 30)])).toEqual([
      'slow',
      'slow',
      'fast',
      'slow',
    ]);
  });

  it('takes a minute for 200, 300 or 400 feet', () => {
    const paces: readonly TravelPace[] = ['slow', 'plain', 'fast'];
    expect(paces.map((pace) => walkSeconds(1200, pace))).toEqual([360, 240, 180]);
    expect([walkSeconds(0, 'plain'), walkSeconds(-5, 'plain')]).toEqual([0, 0]);
    expect(paces.map((pace) => walkSeconds(50, pace, true))).toEqual([60, 60, 60]);
  });

  it('has hard ground on the way count twice', () => {
    const { battle } = going('5.2.1');
    const { ground } = battle;
    const from = { at: at(2, 2), span: 1 };
    expect(feetOver(ground, from, { at: at(8, 2), span: 1 })).toBe(30);
    ground.cells[at(4, 2)] = GROUND.rough;
    ground.cells[at(5, 2)] = GROUND.rough;
    ground.cells[at(2, 2)] = GROUND.rough;
    ground.cells[at(5, 5)] = GROUND.rough;
    expect(feetOver(ground, from, { at: at(8, 2), span: 1 })).toBe(40);
    expect(feetOver(ground, from, { at: at(6, 6), span: 1 })).toBe(25);
    expect(feetOver(ground, from, from)).toBe(0);
    ground.cells[at(3, 2)] = GROUND.rough;
    ground.cells[at(8, 2)] = GROUND.rough;
    expect(feetOver(ground, from, { at: at(3, 2), span: 1 })).toBe(10);
    expect(feetOver(ground, from, { at: at(8, 2), span: 1 })).toBe(50);
  });
});
