import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { bring } from '@axe/domain/rules5e/harm';
import {
  boonOfOmen,
  drinkOfSpring,
  isIllOmen,
  isInNeedOfWater,
  isOmen,
  prayAtShrine,
} from '@axe/domain/rules5e/wonders';
import { battleOf, dummy, fighterIn, rolls, seededDraw } from '@axe/testing/rules5e-fights';

describe('the springs and the shrines of a floor', () => {
  let battle: Battle;
  let [a, b, c]: Fighter[] = [];

  beforeEach(() => {
    battle = battleOf([
      ['a', dummy(), 1, 1],
      ['b', dummy(), 2, 1],
      ['c', dummy(), 3, 1],
    ]);
    [a, b, c] = ['a', 'b', 'c'].map((id) => fighterIn(battle, id));
  });

  describe('a spring', () => {
    it('gives all who drink of it the same back, thrown once, and has one who is down on their feet again', () => {
      [a.hp, b.hp] = [5, 0];
      const beats = drinkOfSpring(battle, a, [a, b], 1, rolls([3, 4], [2, 4]));
      expect([a.hp, b.hp]).toEqual([12, 7]);
      expect(beats[0]).toEqual({ is: 'use', who: 'a', name: 'holy-spring', as: 'action', targets: ['a', 'b'] });
      const healed = beats.flatMap((beat) => (beat.is === 'heal' ? [beat] : []));
      expect(healed.map(({ who, by, amount }) => [who, by, amount])).toEqual([
        ['a', 'a', 7],
        ['b', 'a', 7],
      ]);
      expect(healed[1].thrown![0]).toBe(healed[0].thrown![0]);
      expect(beats).toContainEqual({ is: 'up', who: 'b' });
    });

    it('takes poison off those who drink of it, and nothing else', () => {
      bring(battle, c, { is: 'poisoned' }, { name: 'bite', by: 'foe' });
      bring(battle, c, { is: 'prone' }, { name: 'shove', by: 'foe' });
      const beats = drinkOfSpring(battle, a, [c], 1, rolls());
      expect([hasCondition(c, 'poisoned'), hasCondition(c, 'prone')]).toEqual([false, true]);
      expect(beats.map(({ is }) => is)).toEqual(['use', 'condition']);
    });

    it('is of use to those who are hurt, down or poisoned, and not to the whole or the dead', () => {
      bring(battle, a, { is: 'poisoned' }, { name: 'bite', by: 'foe' });
      b.hp = 0;
      expect([a, b, c].map(isInNeedOfWater)).toEqual([true, true, false]);
      [a.dead, b.gone] = [true, true];
      expect([a, b].map(isInNeedOfWater)).toEqual([false, false]);
    });

    it('rots the eyes of all who drink of it where it is tainted, and heals them none the less', () => {
      [a.hp, b.hp] = [5, 5];
      drinkOfSpring(battle, a, [a, b], 1, rolls([3, 4], [2, 4], [1, 20], [1, 20]), { foul: true });
      expect([a.hp, b.hp]).toEqual([12, 12]);
      const rotting = [a, b, c].map(({ effects }) => effects.some(({ name }) => name === 'Sight Rot'));
      expect(rotting).toEqual([true, true, false]);
    });

    it('is as strong as the healing potions found so deep down', () => {
      const least = (floor: number): number => {
        [a.maxHp, a.hp] = [200, 1];
        drinkOfSpring(battle, a, [a], floor, () => 0);
        return a.hp - 1;
      };
      expect([1, 4, 5, 8, 9, 12, 13, 16, 40].map(least)).toEqual([4, 4, 8, 8, 16, 16, 30, 30, 30]);
    });
  });

  describe('a shrine', () => {
    /** The omens of every lot that may be drawn for somebody as they are. */
    const omensFor = (who: Fighter): Set<string> => {
      const names = Array.from({ length: 300 }, (_, seed) => {
        const before = structuredClone(who);
        const beats = prayAtShrine(battle, who, seededDraw(seed), rolls());
        Object.assign(who, before);
        return beats.map((beat) => ('name' in beat ? (beat.name ?? '') : '')).find(isOmen) ?? '';
      });
      return new Set(names);
    };

    it('answers with a blessing about twice as often as with a curse', () => {
      const ill = Array.from({ length: 600 }, (_, seed) => {
        const beats = prayAtShrine(battle, b, seededDraw(seed), rolls());
        [b.hp, b.effects] = [b.maxHp, []];
        return beats.some((beat) => 'name' in beat && isIllOmen(beat.name ?? ''));
      }).filter(Boolean).length;
      expect(ill).toBeGreaterThan(160);
      expect(ill).toBeLessThan(240);
    });

    it('never closes the wounds of somebody whole, and never takes the last of somebody’s hit points', () => {
      expect(omensFor(a)).toEqual(
        new Set(['omen-might', 'omen-ward', 'omen-stride', 'omen-doubt', 'omen-frailty', 'omen-weariness', 'omen-toll'])
      );
      a.hp = 5;
      expect(omensFor(a).has('omen-mend')).toBe(true);
      expect(omensFor(a).has('omen-toll')).toBe(false);
      a.hp = 6;
      expect(omensFor(a).has('omen-toll')).toBe(true);
    });

    /** Has somebody come under the omen of a kind that is so far along the kinds they may be given. */
    const pray = (who: Fighter, isIll: boolean, nth: number) =>
      prayAtShrine(battle, who, rolls([isIll ? 1 : 10, 10], [nth * 2 + 1, 8]), rolls());

    it('lays on them what a blessing or a curse does, which outlasts any walk about the floor', () => {
      const beats = pray(a, false, 0);
      expect(a.effects).toMatchObject([{ name: 'omen-might', from: 'a', boon: { rolls: '+1d4' }, turns: 600 }]);
      expect(beats).toEqual([
        { is: 'use', who: 'a', name: 'old-shrine', as: 'action', targets: ['a'] },
        { is: 'boon', who: 'a', name: 'omen-might', on: true },
      ]);
      pray(b, true, 1);
      expect(b.effects).toMatchObject([{ name: 'omen-frailty', from: '', boon: { ac: -2 } }]);
    });

    it('closes every wound of somebody, or takes a quarter of all they may have', () => {
      a.hp = 3;
      pray(a, false, 3);
      expect(a.hp).toBe(a.maxHp);
      const beats = pray(a, true, 3);
      expect([a.hp, a.maxHp]).toEqual([15, 20]);
      expect(beats[1]).toMatchObject({ is: 'hurt', name: 'omen-toll', amount: 5, parts: [{ type: 'necrotic' }] });
    });
  });

  it('tells what an omen lays on somebody, and which of them are ill', () => {
    expect(['omen-ward', 'omen-mend', 'bless'].map(boonOfOmen)).toEqual([{ ac: 2 }, null, null]);
    expect(['omen-ward', 'omen-toll', 'bless'].map(isIllOmen)).toEqual([false, true, false]);
  });
});
