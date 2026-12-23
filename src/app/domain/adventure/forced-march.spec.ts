import { bearMarch, marchOn, readMarch, weightOfHours } from '@axe/domain/adventure/forced-march';
import { DAY_S, HOUR_S } from '@axe/domain/adventure/run-time';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { battleOf, dummy, rolls } from '@axe/testing/rules5e-fights';

describe('a day of walking', () => {
  it('has each hour past the eighth be told as it is over', () => {
    const day = marchOn(undefined, 100, 7 * HOUR_S);
    expect(day).toEqual({ march: { began: 100, walked: 7 * HOUR_S }, past: [] });
    const eighth = marchOn(day.march, 200, HOUR_S);
    expect(eighth.past).toEqual([]);
    expect(marchOn(eighth.march, 300, HOUR_S - 1).past).toEqual([]);
    expect(marchOn(eighth.march, 300, HOUR_S)).toEqual({ march: { began: 100, walked: 9 * HOUR_S }, past: [1] });
    expect(marchOn(eighth.march, 300, 3 * HOUR_S).past).toEqual([1, 2, 3]);
    expect(marchOn({ began: 0, walked: 10 * HOUR_S }, 300, HOUR_S).past).toEqual([3]);
  });

  it('begins anew a day after it began', () => {
    const march = { began: 0, walked: 9 * HOUR_S };
    expect(marchOn(march, DAY_S - 1, HOUR_S).past).toEqual([2]);
    expect(marchOn({ ...march, began: 5 * DAY_S }, 5 * DAY_S + 1, HOUR_S).past).toEqual([2]);
    expect(marchOn(march, DAY_S, HOUR_S)).toEqual({ march: { began: DAY_S, walked: HOUR_S }, past: [] });
  });

  it('is read as none where it says too little', () => {
    expect(readMarch({ began: 5, walked: 6 })).toEqual({ began: 5, walked: 6 });
    expect(readMarch({ began: 0, walked: 1 })).toEqual({ began: 0, walked: 1 });
    for (const raw of [undefined, null, {}, { began: 5 }, { began: -1, walked: 5 }, { began: 5, walked: 0 }])
      expect(readMarch(raw)).toBeUndefined();
  });

  it.each(['5.1', '5.2.1'] as const)('is tried against ten and one more for each hour by %s', (edition) => {
    const worn = (hour: number, face: number): number => {
      const battle = battleOf([['me', dummy({ hp: 90 }), 2, 2]], { edition });
      bearMarch(battle, battle.fighters, [hour], rolls([face, 20]));
      return exhaustionOf(battle.fighters[0]);
    };
    expect([worn(1, 11), worn(1, 10), worn(3, 13), worn(3, 12)]).toEqual([0, 1, 0, 1]);
  });

  it('counts twice high up by the newer rules', () => {
    expect(weightOfHours({ edition: '5.2.1', clime: { heights: true } })).toBe(2);
    expect(weightOfHours({ edition: '5.2.1', clime: { cold: true } })).toBe(1);
    expect(weightOfHours({ edition: '5.2.1' })).toBe(1);
    expect(weightOfHours({ edition: '5.1', clime: { heights: true } })).toBe(1);
  });
});

describe('one that goes further in a day before it tires', () => {
  it('has only the hours past those of its own tire it', () => {
    const battle = battleOf([['horse', dummy({ hp: 90 }), 2, 2]], { edition: '5.2.1' });
    const [horse] = battle.fighters;
    horse.effects.push({ name: 'shoes', from: 'horse', boon: { hoursADay: 12 } });
    const wornAfter = (...past: number[]): number => {
      bearMarch(battle, [horse], past, rolls(...past.map(() => [1, 20] as const)));
      return exhaustionOf(horse);
    };
    expect(wornAfter(1, 2, 3, 4)).toBe(0);
    expect(wornAfter(5)).toBe(1);
  });
});
