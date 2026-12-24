import { type Answer, type Asked, AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { askedAtRest, HIT_DIE, leaveShapesToRest } from '@axe/domain/rules5e/rest-choices';
import { hitDiceLeft, restLong, restShort } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { DiceThrown } from '@axe/domain/rules5e/rules-dice';
import { shapeInto } from '@axe/domain/rules5e/shapes';
import { type Faced, facing, heroOf } from '@axe/testing/rules5e-adventurers';
import { rolls, rulesShelf } from '@axe/testing/rules5e-fights';

describe('rest-choices', () => {
  type Face = readonly [face: number, sides: number];

  interface Rested extends Faced {
    readonly asked: Asked[];
    readonly beats: Beat[];
    readonly thrown: DiceThrown | null;
    readonly sated: Set<string>;
  }

  /** A short rest of one whose player answers what it is asked with what is picked, one thing after another. */
  function rests(
    who: Creature,
    was: (me: Fighter, at: Faced) => void,
    picks: readonly string[],
    faces: readonly Face[] = [],
    edition: RulesEdition = '5.2.1'
  ): Rested {
    const asked: Asked[] = [];
    let answers: readonly Answer[] = [];
    for (;;) {
      const at = facing(who, edition);
      at.me.used['Heroic Inspiration'] = 1;
      was(at.me, at);
      at.battle.asking = askingWith(({ id }) => id !== 'me', answers);
      const [beats, sated] = [[] as Beat[], new Set<string>()];
      const draw = rolls(...faces);
      try {
        const [thrown] = restShort(
          at.me,
          draw,
          askedAtRest(at.battle, draw, (beat) => beats.push(beat), sated)
        );
        return { ...at, asked, beats, thrown, sated };
      } catch (error) {
        if (!(error instanceof AskedNow) || asked.length >= picks.length) throw error;
        asked.push(error.asked);
        answers = [...error.answers, { key: error.asked.key, pick: picks[asked.length - 1] }];
      }
    }
  }

  const fighter = heroOf('fighter', 5, '5.2.1', {}, 'a');

  it('asks for each hit die after the last, how it stands told with it, till no more are rolled', () => {
    const { me, asked, thrown, sated } = rests(
      fighter,
      (one) => (one.hp = 1),
      [HIT_DIE, HIT_DIE, PASS],
      [
        [3, 10],
        [4, 10],
      ]
    );
    const [first, second, third] = asked;
    expect(asked.map(({ about: { is } }) => is)).toEqual(['mends', 'mends', 'mends']);
    expect(first.about).toMatchObject({ who: 'me', faces: [], total: 1, dc: me.maxHp });
    expect(first.options).toEqual([{ id: HIT_DIE, name: HIT_DIE, dice: 'd10', left: 5 }]);
    expect(second.about).toMatchObject({ faces: [3], total: me.hp - 4 - thrown!.plus / 2 });
    expect(third.options[0].left).toBe(3);
    expect([thrown?.faces, hitDiceLeft(me), sated.has('me')]).toEqual([[3, 4], 3, true]);
  });

  it('lets a die be rolled with a single hit point missing, and asks for none with nothing missing, or once sated', () => {
    const scratched = rests(fighter, (one) => (one.hp = one.maxHp - 1), [HIT_DIE], [[1, 10]]);
    expect([scratched.me.hp, scratched.asked.length]).toEqual([scratched.me.maxHp, 1]);
    expect(rests(fighter, () => undefined, []).asked).toEqual([]);

    const { battle, me } = facing(fighter);
    me.hp = 1;
    battle.asking = askingWith(() => false, []);
    expect(
      restShort(
        me,
        rolls(),
        askedAtRest(battle, rolls(), () => undefined, new Set(['me']))
      )
    ).toEqual([]);
  });

  it('throws a hit die again with the inspiration of the newer rules, where whoever rests would', () => {
    const { me, asked, beats, thrown } = rests(
      fighter,
      (one) => {
        one.hp = 1;
        one.effects.push({ name: 'Heroic Inspiration', from: 'me', until: 'cured', boon: { inspires: true } });
      },
      [HIT_DIE, 'd10/2', PASS],
      [
        [2, 10],
        [9, 10],
      ]
    );
    expect(asked[1].about).toMatchObject({ is: 'dice', name: HIT_DIE, faces: [2] });
    expect(thrown?.faces).toEqual([9]);
    expect(beats).toEqual([{ is: 'rerolls', who: 'me', by: 'Heroic Inspiration', sides: 10, from: 2, to: 9 }]);
    expect(me.effects).toEqual([]);
  });

  it('gives a hit point at the least for a die by the newer rules, and none by the older', () => {
    const frail = (edition: RulesEdition): Creature => {
      const one = heroOf('wizard', 1, edition, {}, 'a');
      return { ...one, scores: one.scores.map((score, at) => (at === 2 ? 4 : score)) };
    };
    const hpBy = (edition: RulesEdition): number =>
      rests(frail(edition), (one) => (one.hp = 1), [HIT_DIE], [[1, 6]], edition).me.hp;
    expect([hpBy('5.2.1'), hpBy('5.1')]).toEqual([2, 1]);
  });

  describe('for what comes back once a day', () => {
    const wizard = heroOf('wizard', 6, '5.2.1', {}, 'a');
    const spent = (one: Fighter): void => void Object.assign(one.used, { 'slot:1': 2, 'slot:2': 1, 'slot:3': 1 });

    it('asks which slots a wizard has back, as far as half its level goes, one after another', () => {
      const { me, asked } = rests(wizard, spent, ['slot:1', 'slot:2']);
      expect(asked.map(({ about }) => about.left)).toEqual([3, 2]);
      expect(asked.map(({ options }) => options.map(({ slot }) => slot))).toEqual([
        [3, 2, 1],
        [2, 1],
      ]);
      expect(me.used).toMatchObject({ 'slot:1': 1, 'slot:2': 0, 'slot:3': 1, 'Arcane Recovery': 1 });
    });

    it('keeps it for another rest where none is picked, and has it spent where only some are', () => {
      expect(rests(wizard, spent, [PASS]).me.used['Arcane Recovery']).toBeUndefined();
      const { used } = rests(wizard, spent, ['slot:1', PASS]).me;
      expect([used['Arcane Recovery'], used['slot:1'], used['slot:2']]).toEqual([1, 1, 1]);
    });

    it('asks a sorcerer whether it has its points back now, though few are spent', () => {
      const sorcerer = heroOf('sorcerer', 6, '5.2.1', {}, 'a');
      const some = (one: Fighter): void => void (one.used['Sorcery Points'] = 1);
      const taken = rests(sorcerer, some, ['Sorcerous Restoration']);
      expect(taken.asked[0].about).toEqual({ is: 'regains', who: 'me', name: 'Sorcerous Restoration' });
      expect(taken.me.used['Sorcerous Restoration']).toBe(1);
      expect(rests(sorcerer, some, [PASS]).me.used).toMatchObject({ 'Sorcery Points': 1 });
      expect(rests(sorcerer, () => undefined, []).asked).toEqual([]);
    });
  });

  describe('in the shape of a beast', () => {
    const druid = (edition: RulesEdition): Creature => heroOf('druid', 8, edition, {}, 'a');
    const asBear = (one: Fighter, edition: RulesEdition): void => {
      const keeps = edition === '5.1' ? 'people' : 'calling';
      const form = rulesShelf(edition).monster('brown-bear');
      shapeInto(one, form, { name: 'Wild Shape', by: 'me', turns: 2400, keeps }, edition);
    };

    it('is asked whether it stays in it, and is in its own again where it does not, or nobody is asked', () => {
      const { battle, me } = facing(druid('5.1'), '5.1');
      asBear(me, '5.1');
      battle.asking = askingWith(() => false, []);
      expect(() => leaveShapesToRest(battle, [me])).toThrow(AskedNow);
      const key = '0/staysIn/me/me//Wild Shape';
      battle.asking = askingWith(() => false, [{ key, pick: 'stay-in-shape' }]);
      expect(leaveShapesToRest(battle, [me])).toEqual([]);
      expect(me.form?.id).toBe('brown-bear');
      battle.asking = undefined;
      expect(leaveShapesToRest(battle, [me])).toContainEqual(expect.objectContaining({ is: 'shape', into: null }));
      expect(me.form).toBeUndefined();
    });

    it('spends the hit dice of the beast on its hit points by the older rules, its own left as they are', () => {
      const hurt = (one: Fighter): void => {
        one.hp = 5;
        asBear(one, '5.1');
        one.form!.hp = 4;
        one.effects.push({ name: 'gear/caltrops', from: 'me', boon: { slows: 10, tillMended: true } });
      };
      const { me } = rests(druid('5.1'), hurt, [HIT_DIE, PASS], [[6, 10]], '5.1');
      expect([me.hp, me.form?.hp, me.form?.spent, hitDiceLeft(me)]).toEqual([5, 13, 1, 8]);
      expect(me.effects.some(({ boon }) => boon?.tillMended)).toBe(false);
      restLong(me, '5.1');
      expect([me.hp, me.form?.hp, me.form?.spent]).toEqual([me.maxHp, me.form?.maxHp, undefined]);
    });
  });
});
