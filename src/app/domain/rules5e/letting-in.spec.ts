import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { freshTurn, hasCondition } from '@axe/domain/rules5e/battle';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const SPELLS = { bless: 1, fireball: 3, 'hold-person': 2, 'magic-missile': 1, 'fire-bolt': 0, 'finger-of-death': 7 };

/** A rakshasa of the older rules somebody plays, a friend of it and a foe, both of whom cast spells. */
function make(): Battle {
  const battle = battleOf(
    [
      ['me', { ...rulesShelf('5.1').monster('rakshasa'), hp: 500 }, 5, 5],
      ['pal', casterOf(SPELLS, { hp: 200 }), 4, 5],
      ['foe', casterOf(SPELLS, { hp: 200 }), 12, 5],
      ['foe2', dummy({ hp: 200 }), 12, 6],
    ],
    { edition: '5.1' }
  );
  for (const one of battle.fighters) one.stirred = true;
  return battle;
}

/** Has somebody cast a spell at the rakshasa as things stand. */
const casts =
  (by: string, spell: string, ...dice: (readonly [number, number])[]) =>
  (battle: Battle): Beat[] => {
    const who = fighterIn(battle, by);
    const me = fighterIn(battle, 'me');
    who.spent = freshTurn();
    battle.turn = by;
    const use = usesOf(battle, who, 'action').find(({ cast }) => cast?.spell.id === spell)!;
    return perform(battle, who, use, { targets: ['me'], at: me.at }, rolls(...dice));
  };

const through = (doing: (battle: Battle) => Beat[], picks: string[] = []) => askedThrough(make, doing, rolls(), picks);
const lets = ({ asked }: ReturnType<typeof through>) => asked.filter(({ about }) => about.is === 'lets');

describe('one no spell of a low level affects unless it wishes to be', () => {
  it('is asked of each spell that reaches it, whoever casts it, and told what it is', () => {
    for (const [by, spell] of [
      ['foe', 'fireball'],
      ['pal', 'bless'],
      ['foe', 'magic-missile'],
    ]) {
      const [one, ...more] = lets(through(casts(by, spell)));
      expect([by, more.length, one.who, one.about]).toEqual([
        by,
        0,
        'me',
        { is: 'lets', who: by, at: 'me', name: spell },
      ]);
    }
  });

  it('takes the harm of one it lets in, and none of one it does not', () => {
    const [taken, left] = [['lets'], []].map((picks) => {
      const { done } = through(casts('foe', 'fireball', [1, 20]), picks);
      return Object.keys(dealtTo(done, 'me'));
    });
    expect([taken, left]).toEqual([['fire'], []]);
  });

  it('takes what helps it only as it wishes', () => {
    const blessed = [['lets'], []].map((picks) => {
      const { battle } = through(casts('pal', 'bless'), picks);
      return fighterIn(battle, 'me').effects.some(({ name }) => name === 'bless');
    });
    expect(blessed).toEqual([true, false]);
  });

  it('is asked of none of a level too high for that, nor of one cast at somebody else', () => {
    expect(lets(through(casts('foe', 'finger-of-death', [1, 20])))).toEqual([]);
    const other = (battle: Battle): Beat[] => {
      const foe = fighterIn(battle, 'foe');
      battle.turn = 'foe';
      const use = usesOf(battle, foe, 'action').find(({ cast }) => cast?.spell.id === 'magic-missile')!;
      return perform(battle, foe, use, { targets: ['pal'] }, rolls());
    };
    expect(lets(through(other))).toEqual([]);
  });

  it('is asked of none it casts on itself', () => {
    const { asked, done } = through(casts('me', 'invisibility'));
    expect(done.length).toBeGreaterThan(0);
    expect(asked.filter(({ about }) => about.is === 'lets')).toEqual([]);
  });

  it('goes by what it said for as long as a spell lasts, and by nothing said for the next', () => {
    const doing = (battle: Battle): Beat[] => {
      const first = casts('pal', 'bless')(battle);
      const me = fighterIn(battle, 'me');
      me.effects = me.effects.filter(({ name }) => name !== 'bless');
      return [...first, ...casts('foe', 'fireball', [1, 20])(battle)];
    };
    const run = through(doing, ['lets']);
    expect(lets(run).map(({ about }) => about.is === 'lets' && about.name)).toEqual(['bless', 'fireball']);
    expect(dealtTo(run.done, 'me')).toEqual({});
  });

  it('is asked nothing where it is left to itself, taking what helps it from its own side alone', () => {
    const battle = battleOf(
      [
        ['foe', { ...rulesShelf('5.1').monster('rakshasa'), hp: 500 }, 5, 5],
        ['foe2', casterOf(SPELLS, { hp: 200 }), 4, 5],
        ['me', casterOf(SPELLS, { hp: 200 }), 12, 5],
      ],
      { edition: '5.1' }
    );
    for (const one of battle.fighters) one.stirred = true;
    const cast = (by: string, spell: string): Beat[] => {
      const who = fighterIn(battle, by);
      battle.turn = by;
      const use = usesOf(battle, who, 'action').find((one) => one.cast?.spell.id === spell)!;
      return perform(battle, who, use, { targets: ['foe'], at: fighterIn(battle, 'foe').at }, rolls([1, 20]));
    };
    expect(dealtTo(cast('me', 'fireball'), 'foe')).toEqual({});
    cast('foe2', 'bless');
    const foe = fighterIn(battle, 'foe');
    expect([foe.effects.some(({ name }) => name === 'bless'), hasCondition(foe, 'paralyzed')]).toEqual([true, false]);
  });
});
