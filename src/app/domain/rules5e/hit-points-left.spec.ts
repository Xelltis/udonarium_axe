import { type Battle, type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { effectFor, inflict } from '@axe/domain/rules5e/harm';
import type { Creature, HitEffect, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const MISSED: [number, number] = [2, 20];
const MADE: [number, number] = [19, 20];

interface Spoken {
  battle: Battle;
  foes: Fighter[];
  beats: ReturnType<typeof perform>;
}

/** The divine word spoken to some foes in a row, each with as many hit points left and of a kind of creature. */
function speak(
  edition: RulesEdition,
  foes: readonly (readonly [hp: number, over?: Partial<Creature>])[],
  saves: readonly [number, number][] = foes.map(() => MISSED)
): Spoken {
  const battle = battleOf(
    [
      ['me', casterOf({ 'divine-word': 7 }), 5, 5],
      ...foes.map(([, over], at) => [`foe-${at}`, dummy({ hp: 200, ...over }), 7, 3 + at] as const),
    ].map(([id, creature, col, row]) => [id, creature, col, row] as [string, Creature, number, number]),
    { edition }
  );
  const said = foes.map((_, at) => fighterIn(battle, `foe-${at}`));
  said.forEach((foe, at) => (foe.hp = foes[at][0]));
  const me = fighterIn(battle, 'me');
  const use = usesOf(battle, me, 'bonus').find(({ cast }) => cast?.spell.id === 'divine-word');
  if (!use) throw new Error('no divine word');
  const beats = perform(battle, me, use, { targets: said.map(({ id }) => id) }, rolls(...saves));
  return { battle, foes: said, beats };
}

const lainOn = (foe: Fighter): string[] =>
  foe.effects.flatMap(({ condition }) => (condition ? [condition] : [])).sort();

describe('a divine word', () => {
  it.each(EDITIONS)('does to each that fails its save what the hit points it has left call for, by %s', (edition) => {
    const { foes } = speak(edition, [[51], [50], [40], [30], [20]]);
    expect(foes.map(lainOn)).toEqual([
      [],
      ['deafened'],
      ['blinded', 'deafened'],
      ['blinded', 'deafened', 'stunned'],
      foes[4].dead ? lainOn(foes[4]) : 'alive',
    ]);
    expect(foes.map(({ dead }) => dead === true)).toEqual([false, false, false, false, true]);
  });

  it.each(EDITIONS)('is looked up at once by the fewest it has a word for, by %s', (edition) => {
    const { fail } = rulesShelf(edition).spellOf('divine-word')!;
    const one = fighterIn(battleOf([['foe', dummy({ hp: 200 }), 5, 5]]), 'foe');
    const worst = [51, 41, 31, 21, 20].map((hp) => {
      one.hp = hp;
      const { conditions = [], dies } = effectFor(fail!, one);
      return dies ? 'dies' : conditions.length;
    });
    expect(worst).toEqual([0, 1, 2, 3, 'dies']);
  });

  it('is saved against the better by one hard to stun, and foretold so, where it would stun that one', () => {
    const battle = battleOf(
      [
        ['me', casterOf({ 'divine-word': 7 }), 5, 5],
        ['foe-low', dummy({ hp: 200 }), 7, 3],
        ['foe-high', dummy({ hp: 200 }), 7, 4],
      ],
      { edition: '5.2.1' }
    );
    const [me, low, high] = battle.fighters;
    [low.hp, high.hp] = [30, 60];
    for (const { id, effects } of [low, high])
      effects.push({ name: 'steady', from: id, boon: { savesWellAgainst: ['stunned'] } });
    const { key } = handUsesOf(battle, me).find(({ name }) => name === 'divine-word')!;
    const foretold = prospectsOf(battle, me, key, handReach(battle, me));
    const chanceFor = (who: string): number => foretold.find((one) => one.who === who)!.chance;
    expect(chanceFor(low.id)).toBeLessThan(chanceFor(high.id));
    const beats = doByHand(battle, me, { key, targets: [low.id, high.id] }, rolls([2, 20], [3, 20], [2, 20]))!;
    const modes = beats.flatMap((beat) => (beat.is === 'save' ? [[beat.who, beat.roll.mode]] : []));
    expect(modes).toEqual([
      [low.id, 'advantage'],
      [high.id, 'plain'],
    ]);
  });

  it('lasts a minute, ten or an hour by how few they are', () => {
    const { battle, foes } = speak('5.2.1', [[50], [40], [30]]);
    const tills = foes.map((foe) => foe.effects.find(({ condition }) => condition === 'deafened')!.turns);
    expect(tills).toEqual([10, 100, 600]);
    expect(battle.round).toBe(1);
  });

  it.each(['celestial', 'elemental', 'fey', 'fiend'] as const)(
    'sends one that is %s off however many it has left',
    (type) => {
      const { foes } = speak(
        '5.1',
        [
          [200, { type }],
          [45, { type }],
          [200, { type }],
        ],
        [MISSED, MISSED, MADE]
      );
      expect(foes.map(({ gone }) => gone === true)).toEqual([true, true, false]);
      expect(foes.map(isUp)).toEqual([false, false, true]);
    }
  );

  it('leaves everybody else where they are, and does nothing to one that makes its save', () => {
    const { foes } = speak('5.2.1', [[200], [20]], [MISSED, MADE]);
    expect(foes.map(({ gone, dead, effects }) => [gone, dead, effects])).toEqual([
      [undefined, undefined, []],
      [undefined, undefined, []],
    ]);
  });
});

describe('what a blow lays on the one it brings down', () => {
  const effect: HitEffect = {
    damage: [{ dice: '10', type: 'piercing' }],
    conditions: [{ is: 'poisoned', until: 'minute' }],
    push: 10,
  };

  function struck(hp: number, target: 'friend' | 'foe') {
    const battle = battleOf([
      ['me', dummy({ hp: 100 }), 5, 5],
      ['friend', dummy({ hp: 100 }), 6, 5],
      ['foe', dummy({ hp: 100 }), 6, 5],
    ]);
    const one = fighterIn(battle, target);
    one.hp = hp;
    inflict(battle, fighterIn(battle, 'me'), one, effect, { name: 'Sting', by: 'me' }, {}, rolls());
    return one;
  }

  it('lies on it all the same while it lives, and pushes it', () => {
    const one = struck(5, 'friend');
    expect([one.hp, one.dead, lainOn(one).includes('poisoned')]).toEqual([0, undefined, true]);
    expect(one.at % 20).toBe(8);
  });

  it('is nothing to one that dies of it', () => {
    const one = struck(5, 'foe');
    expect([one.dead, lainOn(one).includes('poisoned'), one.at % 20]).toEqual([true, false, 6]);
  });
});
