import type { Battle, EffectOn, Fighter, Sapped } from '@axe/domain/rules5e/battle';
import { hasCondition, scoreOf } from '@axe/domain/rules5e/conditions';
import {
  cure,
  curedFromStore,
  type Curing,
  curingOf,
  endableFromStore,
  givenBackBy,
  isCuredBy,
} from '@axe/domain/rules5e/curing';
import type { PooledHealing, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { spellInWay } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { does, met, under } from '@axe/testing/rules5e-met';

const EDITIONS = ['5.1', '5.2.1'] as const;
const curing = (over: Partial<Curing> = {}): Curing => ({
  id: 'cure',
  conditions: undefined,
  lifts: undefined,
  endsOne: undefined,
  ...over,
});
const on = (over: Partial<EffectOn>): EffectOn => ({ name: 'ill', from: 'foe', ...over });
const sapped = (name: string, amount: number, till: Sapped['till']): Sapped => ({ name, from: 'foe', amount, till });

function one(edition: RulesEdition, over: Partial<Fighter> = {}): { battle: Battle; a: Fighter } {
  const battle = battleOf([['a', dummy({ hp: 100 }), 5, 5]], { edition });
  const a = fighterIn(battle, 'a');
  return { battle, a: Object.assign(a, over) };
}

describe('what something that cures ends', () => {
  const { battle } = one('5.1');

  it('is a condition it ends, one a boon brings among them, and what says it is cured by it', () => {
    const blind = curing({ conditions: ['blinded'] });
    expect(isCuredBy(battle, blind, on({ condition: 'blinded' }))).toBe(true);
    expect(isCuredBy(battle, blind, on({ boon: { conditions: ['blinded'] } }))).toBe(true);
    expect(isCuredBy(battle, blind, on({ condition: 'deafened' }))).toBe(false);
    expect(isCuredBy(battle, blind, on({ boon: { curedBy: ['cure'] } }))).toBe(true);
    expect(isCuredBy(battle, blind, on({ boon: { curedBy: ['wish'] } }))).toBe(false);
  });

  it('is a curse or a disease by what it lifts, each alone', () => {
    const of = (lifts: Curing['lifts']) =>
      (['curse', 'disease'] as const).map((ails) => isCuredBy(battle, curing({ lifts }), on({ ails })));
    expect([of(['curse']), of(['disease']), of(['scores']), of(undefined)]).toEqual([
      [true, false],
      [false, true],
      [false, false],
      [false, false],
    ]);
  });

  it('is what bears on the ability scores, whether set or taken down', () => {
    const scores = curing({ lifts: ['scores'] });
    expect(isCuredBy(battle, scores, on({ boon: { scores: { int: 1 } } }))).toBe(true);
    expect(isCuredBy(battle, scores, on({ lowers: { str: 2 } }))).toBe(true);
    expect(isCuredBy(battle, scores, on({ boon: { ac: 1 } }))).toBe(false);
  });

  it('is nothing that asks a higher level than it is cast at, one with no level the least of them', () => {
    const ill = on({ ails: 'disease', curedFrom: 6 });
    const at = (level?: number) => isCuredBy(battle, curing({ lifts: ['disease'], level }), ill);
    expect([at(), at(5), at(6), at(9)]).toEqual([false, false, true, true]);
  });

  it('is told of by the spell and the level it is cast at', () => {
    expect(curingOf(rulesShelf('5.1').spellOf('heal')!, 6)).toEqual({
      id: 'heal',
      conditions: ['blinded', 'deafened'],
      lifts: ['disease'],
      endsOne: undefined,
      level: 6,
    });
  });
});

describe('to cure somebody', () => {
  it('ends all of it at once, or but the first thing of the sort with all that did', () => {
    const effects = (): EffectOn[] => [
      on({ name: 'rot', ails: 'curse', boon: { unhealed: true } }),
      on({ name: 'hex', ails: 'curse', boon: { weak: true } }),
      on({ name: 'hex', condition: 'blinded' }),
    ];
    const all = one('5.1', { effects: effects() });
    cure(all.battle, curing({ lifts: ['curse'] }), all.a, rolls());
    expect(all.a.effects.map(({ name }) => name)).toEqual(['hex']);
    const single = one('5.1', { effects: effects().reverse() });
    cure(single.battle, curing({ lifts: ['curse'], endsOne: true }), single.a, rolls());
    expect(single.a.effects.map(({ name }) => name)).toEqual(['rot']);
  });

  it.each(EDITIONS)('takes one level of exhaustion off, or none where it does not (%s)', (edition) => {
    const worn = one(edition, { effects: [on({ condition: 'exhaustion' }), on({ condition: 'exhaustion' })] });
    cure(worn.battle, curing({ lifts: ['curse'] }), worn.a, rolls());
    expect(exhaustionOf(worn.a)).toBe(2);
    const beats = cure(worn.battle, curing({ lifts: ['exhaustion'] }), worn.a, rolls());
    expect(exhaustionOf(worn.a)).toBe(1);
    expect(beats).toEqual([expect.objectContaining({ is: 'condition', condition: 'exhaustion', level: 1 })]);
    cure(worn.battle, curing({ lifts: ['exhaustion'] }), worn.a, rolls());
    expect(hasCondition(worn.a, 'exhaustion')).toBe(false);
  });

  it('gives back what one thing took of the most hit points by the older rules, that no rest gives back first', () => {
    const all = [sapped('bite', 9, 'rest'), sapped('slam', 4, 'magic'), sapped('fist', 6, 'over')];
    const { battle, a } = one('5.1', { maxHp: 81, hp: 50, sapped: all });
    expect(givenBackBy(battle, a)).toEqual([all[2]]);
    expect(cure(battle, curing({ lifts: ['maxHp'] }), a, rolls())).toEqual([
      { is: 'restored', who: 'a', name: 'cure', amount: 6 },
    ]);
    cure(battle, curing({ lifts: ['maxHp'] }), a, rolls());
    expect([a.maxHp, a.sapped]).toEqual([91, [all[0]]]);
  });

  it('gives all of that back by the newer', () => {
    const { battle, a } = one('5.2.1', { maxHp: 81, sapped: [sapped('bite', 9, 'rest'), sapped('fist', 10, 'over')] });
    cure(battle, curing({ lifts: ['maxHp'] }), a, rolls());
    expect([a.maxHp, a.sapped]).toEqual([100, undefined]);
    expect(cure(battle, curing({ lifts: ['maxHp'] }), a, rolls())).toEqual([]);
  });
});

describe('what a store of healing ends', () => {
  const store = (over: Partial<PooledHealing> = {}): PooledHealing => ({
    cures: ['disease', 'poisoned'],
    cost: 5,
    each: true,
    ...over,
  });
  const ill = (): Fighter =>
    one('5.1', {
      effects: [
        on({ name: 'dog', ails: 'disease' }),
        on({ name: 'dog', condition: 'poisoned', while: 'ailing' }),
        on({ name: 'otyugh', ails: 'disease' }),
        on({ name: 'dart', condition: 'poisoned' }),
        on({ name: 'aboleth', ails: 'disease', curedFrom: 6 }),
      ],
    }).a;

  it('is each disease and each poison for as many points, but for what only a high spell cures', () => {
    expect(endableFromStore(store(), ill())).toEqual([
      { name: 'disease', price: 10 },
      { name: 'poisoned', price: 5 },
    ]);
    const { cures, over, cost } = curedFromStore(store(), 25, ill(), ['disease', 'poisoned']);
    expect([cures, over.map(({ name }) => name), cost]).toEqual([
      ['disease', 'poisoned'],
      ['dog', 'otyugh', 'dart'],
      15,
    ]);
  });

  it('is as many as the points pay for, one after another', () => {
    const { cures, over, cost } = curedFromStore(store(), 9, ill(), ['disease', 'poisoned']);
    expect([cures, over.map(({ name }) => name), cost]).toEqual([['disease'], ['dog'], 5]);
    expect(curedFromStore(store(), 4, ill(), ['poisoned'])).toEqual({ cures: [], over: [], cost: 0 });
  });

  it('is a condition whole for the price of it where it does not pay for each', () => {
    const { a } = one('5.2.1', {
      effects: [on({ name: 'dart', condition: 'poisoned' }), on({ name: 'sting', condition: 'poisoned' })],
    });
    const whole = store({ cures: ['poisoned'], each: undefined });
    expect(endableFromStore(whole, a)).toEqual([{ name: 'poisoned', price: 5 }]);
    expect(curedFromStore(whole, 5, a, ['poisoned']).over).toHaveLength(2);
    expect(curedFromStore(whole, 5, a, ['disease', 'blinded']).cures).toEqual([]);
  });
});

describe('the touch of a celestial', () => {
  it.each([
    ['deva', 'all', []],
    ['unicorn', 'poison and disease', ['blinded']],
  ])('ends what its text tells before it heals (%s: %s)', (monster, _, left) => {
    const at = met('5.1', monster);
    at.a.side = at.foe.side;
    at.a.hp = 100;
    at.a.effects.push(
      on({ condition: 'poisoned' }),
      on({ condition: 'blinded' }),
      on({ name: 'rot', ails: 'curse', boon: { unhealed: true } }),
      on({ name: 'dog', ails: 'disease' })
    );
    does(at, 'Healing Touch');
    expect(under(at.a)).toEqual(left);
    expect([at.a.effects.some(({ ails }) => ails === 'disease'), at.a.hp > 100]).toEqual([false, monster === 'deva']);
  });
});

describe('greater restoration', () => {
  const by = (edition: RulesEdition, id: string): Curing => {
    return curingOf(spellInWay(rulesShelf(edition).spellOf('greater-restoration')!, id), 5);
  };
  const names = ({ effects }: Fighter): string[] => effects.map(({ name }) => name);

  it.each([
    ['5.1', ['spell']],
    ['5.2.1', []],
  ] as const)('ends one thing that charmed somebody, or the condition whole, %s', (edition, still) => {
    const { battle, a } = one(edition, {
      effects: [
        on({ name: 'song', condition: 'charmed' }),
        on({ name: 'song', condition: 'incapacitated' }),
        on({ name: 'spell', from: 'foe2', condition: 'charmed' }),
      ],
    });
    cure(battle, by(edition, 'charmed'), a, rolls());
    expect(names(a).filter((name) => name !== 'song' || edition === '5.1')).toEqual(still);
    expect(hasCondition(a, 'charmed')).toBe(edition === '5.1');
  });

  describe.each(EDITIONS)('of %s', (edition) => {
    const worn = () =>
      one(edition, {
        effects: [
          on({ name: 'touch', lowers: { str: 2 } }),
          on({ name: 'touch', from: 'foe2', lowers: { str: 3 } }),
          on({ name: 'poison', lowers: { dex: 1, str: 1 } }),
        ],
      });

    it('gives back all of the score that is down the most, and leaves another down', () => {
      const { battle, a } = worn();
      cure(battle, by(edition, 'scores'), a, rolls());
      expect([scoreOf(a, 'str'), scoreOf(a, 'dex'), names(a)]).toEqual([10, 9, ['poison']]);
    });

    it('gives back the one down the most wherever that comes among them', () => {
      const { battle, a } = one(edition, {
        effects: [on({ name: 'touch', lowers: { str: 1 } }), on({ name: 'poison', lowers: { wis: 4 } })],
      });
      cure(battle, by(edition, 'scores'), a, rolls());
      expect([scoreOf(a, 'str'), scoreOf(a, 'wis')]).toEqual([9, 10]);
    });

    it('gives back the score whoever casts it asks for', () => {
      const cast = (battle: Battle, draw: Draw) =>
        cure(battle, by(edition, 'scores'), fighterIn(battle, 'a'), draw, fighterIn(battle, 'a'));
      const { battle, asked } = askedThrough(() => worn().battle, cast, rolls(), ['dex']);
      const a = fighterIn(battle, 'a');
      expect(asked.map(({ options }) => options.map(({ id }) => id))).toEqual([['str', 'dex']]);
      expect([scoreOf(a, 'str'), scoreOf(a, 'dex')]).toEqual([4, 10]);
    });

    it('ends the one curse of several that is asked for', () => {
      const make = () =>
        one(edition, {
          effects: [on({ name: 'rot', ails: 'curse' }), on({ name: 'hex', ails: 'curse' })],
        }).battle;
      const cast = (battle: Battle, draw: Draw) => cure(battle, by(edition, 'curse'), fighterIn(battle, 'a'), draw);
      const { battle, asked } = askedThrough(make, cast, rolls(), ['hex/foe']);
      expect([asked.length, names(fighterIn(battle, 'a'))]).toEqual([1, ['rot']]);
    });

    it('takes nothing from one a potion makes stronger, nor asks about that', () => {
      const { battle, a } = one(edition, { effects: [on({ name: 'potion', boon: { scores: { str: 25 } } })] });
      cure(battle, by(edition, 'scores'), a, rolls());
      expect([scoreOf(a, 'str'), names(a)]).toEqual([25, ['potion']]);
    });

    it('mends the mind of one who has been made feeble, all of it', () => {
      const effects = [
        on({ name: 'feeblemind', boon: { scores: { int: 1, cha: 1 }, curedBy: ['greater-restoration'] } }),
      ];
      const { battle, a } = one(edition, { effects });
      cure(battle, by(edition, 'scores'), a, rolls());
      expect(a.effects).toEqual([]);
    });

    it('mends the mind of one that had no more of it to begin with', () => {
      const { battle, a } = one(edition, {
        effects: [on({ name: 'feeblemind', boon: { scores: { int: 1, cha: 1 }, curedBy: ['greater-restoration'] } })],
      });
      a.creature = { ...a.creature, scores: [10, 10, 10, 1, 10, 1] };
      cure(battle, by(edition, 'curse'), a, rolls());
      expect(a.effects).toEqual([]);
    });
  });
});
