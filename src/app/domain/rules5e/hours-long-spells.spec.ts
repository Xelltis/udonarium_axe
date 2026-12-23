import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import { askingWith } from '@axe/domain/rules5e/asking';
import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { berriesLeft, EATING, HANDING_OVER } from '@axe/domain/rules5e/berries';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import type { Use } from '@axe/domain/rules5e/blows';
import { doAside, hasAsides } from '@axe/domain/rules5e/casting-aside';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { doByHand, type HandOrder, handReach, handUsesOf, prospectsOf, useBehind } from '@axe/domain/rules5e/hand';
import { rollInitiative } from '@axe/domain/rules5e/initiative';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { mayBeSurprised } from '@axe/domain/rules5e/surprise';
import { tendingOf } from '@axe/domain/rules5e/tending-aside';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

const CLUB: AttackAction = {
  kind: 'attack',
  name: 'Club',
  text: '',
  to: 'melee',
  bonus: 2,
  reach: 5,
  hit: { damage: [{ dice: '1d4', type: 'bludgeoning' }] },
};

/** One of the party who casts a spell, a friend beside it, and a foe beside that one where there is to be a fight. */
function party(
  edition: RulesEdition,
  spell: string,
  { friend = {}, hasFoe = true }: { friend?: Partial<Creature>; hasFoe?: boolean } = {}
): { battle: Battle; a: Fighter; b: Fighter; foe: Fighter } {
  const { level } = rulesShelf(edition).spellOf(spell)!;
  const foes: [string, Creature, number, number][] = [['foe', dummy({ hp: 200, actions: [CLUB] }), 12, 10]];
  const battle = battleOf(
    [
      ['a', casterOf({ [spell]: level }, { hp: 90 }), 10, 10],
      ['b', dummy({ hp: 90, actions: [CLUB], ...friend }), 11, 10],
      ...(hasFoe ? foes : []),
    ],
    { edition, ground: openGround(60, 20) }
  );
  const [a, b, foe] = battle.fighters;
  return { battle, a, b, foe };
}

function orderOf(battle: Battle, who: Fighter, name: string): { key: string } {
  return { key: handUsesOf(battle, who).find((use) => use.name === name)!.key };
}

/** Has somebody cast a spell with no fight on, however long that takes. */
function castAside(battle: Battle, who: Fighter, spell: string, targets?: string[], draw: Draw = rolls()): Beat[] {
  battle.turn = who.id;
  const beats = doAside(battle, who, { ...orderOf(battle, who, spell), ...(targets ? { targets } : {}) }, draw);
  if (!beats) throw new Error(`${spell} is not cast`);
  return beats;
}

const useBehindOf = (battle: Battle, who: Fighter, { key }: HandOrder): string | undefined =>
  useBehind(battle, who, key)?.cast?.spell.id;

const namesOn = ({ effects }: Fighter): string[] => effects.map(({ name }) => name);
const eatingOf = (battle: Battle, who: Fighter): { as: Use['as']; use: Use }[] =>
  (['action', 'bonus'] as const).flatMap((as) =>
    usesOf(battle, who, as)
      .filter(({ action }) => action.name === EATING)
      .map((use) => ({ as, use }))
  );

describe('a glimpse of what is to come', () => {
  it('has every roll of a d20 thrown twice for the better, and whoever strikes at one throw for the worse', () => {
    for (const edition of EDITIONS) {
      const { battle, a, b, foe } = party(edition, 'foresight');
      castAside(battle, a, 'foresight', ['b']);
      battle.turn = 'b';
      const modes = [
        rollSave(battle, b, 'cha', 10, { name: 'x', by: 'foe' }, rolls([3, 20], [15, 20])).made,
        rollCheck(battle, b, { ability: 'int', plus: 0, dc: 10 }, rolls([3, 20], [15, 20])).total,
        rollInitiative(battle, [b], [], rolls([3, 20], [15, 20]))[0].faces,
      ];
      expect(modes).toEqual([true, 15, [3, 15]]);
      const struck = (who: Fighter, at: string): Beat | undefined => {
        const use = usesOf(battle, who, 'action').find(({ action }) => action.name === 'Club')!;
        const beats = perform(battle, who, use, { targets: [at] }, rolls([19, 20], [2, 20]));
        who.spent = freshTurn();
        return beats.find((beat) => beat.is === 'attack');
      };
      expect([struck(b, 'foe'), struck(foe, 'b')]).toMatchObject([
        { roll: { mode: 'advantage' } },
        { roll: { mode: 'disadvantage' } },
      ]);
    }
  });

  it('is never taken by surprise by the older rules, and is by the newer', () => {
    for (const [edition, may] of [
      ['5.1', false],
      ['5.2.1', true],
    ] as const) {
      const { battle, a, b } = party(edition, 'foresight');
      castAside(battle, a, 'foresight', ['b']);
      expect(mayBeSurprised(b)).toBe(may);
    }
  });

  it('is over on one as it is cast on another', () => {
    const { battle, a, b } = party('5.1', 'foresight');
    castAside(battle, a, 'foresight', ['b']);
    a.used = {};
    castAside(battle, a, 'foresight', ['a']);
    expect([namesOn(a), namesOn(b)]).toEqual([['foresight'], []]);
    b.effects.push({ name: 'foresight', from: 'foe', boon: { attacksBadly: true } });
    a.used = {};
    castAside(battle, a, 'foresight', ['a']);
    expect([namesOn(a), namesOn(b)]).toEqual([['foresight'], ['foresight']]);
  });

  it('is what one left to itself casts on itself with no fight on, once', () => {
    const { battle, a, b } = party('5.2.1', 'foresight', { hasFoe: false });
    const order = tendingOf(battle, a);
    expect(order?.targets).toEqual(['a']);
    doAside(battle, a, order!, rolls());
    a.used = {};
    expect(tendingOf(battle, a)).toBeNull();
    a.effects = [];
    b.effects.push({ name: 'foresight', from: 'a' });
    expect(tendingOf(battle, a)).toBeNull();
  });

  it('is alone in that, for what takes no more than an action is cast as the fight is near', () => {
    const { battle, a } = party('5.2.1', 'longstrider', { hasFoe: false });
    expect(handUsesOf(battle, a).some(({ name }) => name === 'longstrider')).toBe(true);
    expect(tendingOf(battle, a)).toBeNull();
  });
});

describe('a spell that lasts till it is cast again', () => {
  it('leaves nothing of what it was before, standing by itself or on whom it was cast', () => {
    const cast = (battle: Battle, who: Fighter, spell: string, target: string): void => {
      const use = usesOf(battle, who, 'bonus').find((one) => one.cast?.spell.id === spell && !one.standing)!;
      perform(battle, who, use, { targets: [target] }, rolls([1, 20]));
      who.spent = freshTurn();
    };
    const armed = party('5.2.1', 'magic-weapon');
    cast(armed.battle, armed.a, 'magic-weapon', 'b');
    cast(armed.battle, armed.a, 'magic-weapon', 'a');
    expect([namesOn(armed.a), namesOn(armed.b)]).toEqual([['magic-weapon'], []]);
    const floating = party('5.1', 'spiritual-weapon');
    cast(floating.battle, floating.a, 'spiritual-weapon', 'foe');
    cast(floating.battle, floating.a, 'spiritual-weapon', 'foe');
    expect(floating.battle.standing).toHaveLength(1);
  });
});

describe('a body that heals of itself for an hour', () => {
  it('gets back what is rolled, and a hit point as each of its turns begins, though it lies fallen', () => {
    for (const edition of EDITIONS) {
      const { battle, a, b } = party(edition, 'regenerate');
      b.hp = 10;
      castAside(battle, a, 'regenerate', ['b'], rolls([1, 8], [2, 8], [3, 8], [4, 8]));
      expect(b.hp).toBe(35);
      beginTurn(battle, b, rolls());
      expect(b.hp).toBe(36);
      b.hp = 0;
      beginTurn(battle, b, rolls());
      expect(b.hp).toBe(1);
      b.hp = b.maxHp;
      expect(beginTurn(battle, b, rolls()).some(({ is }) => is === 'heal')).toBe(false);
    }
  });

  it('gets back ten hit points a minute between fights, for no longer than the hour', () => {
    const { battle, a, b } = party('5.1', 'regenerate', { friend: { hp: 2000 } });
    b.hp = 1;
    castAside(battle, a, 'regenerate', ['b'], rolls([1, 8], [1, 8], [1, 8], [1, 8]));
    wearBetweenFights(battle, 10, rolls());
    expect(b.hp).toBe(30);
    wearBetweenFights(battle, 1000, rolls());
    expect(b.hp).toBe(30 + 590);
    expect(namesOn(b)).toEqual([]);
  });

  it('is what one left to itself heals the worst off with, where it has nothing else', () => {
    const { battle, a, b } = party('5.2.1', 'regenerate', { hasFoe: false });
    b.hp = 10;
    expect(tendingOf(battle, a)?.targets).toEqual(['b']);
  });
});

describe('a handful of berries', () => {
  const eat = (battle: Battle, who: Fighter, whom = who): Beat[] => {
    who.spent = freshTurn();
    return perform(battle, who, eatingOf(battle, who)[0].use, { targets: [whom.id] }, rolls());
  };
  const handing = (battle: Battle, who: Fighter) =>
    handUsesOf(battle, who).filter(({ name, isReady }) => name.endsWith('berries') && isReady);
  const has = (...them: Fighter[]): number[] => them.map(berriesLeft);

  it('is ten, eaten one at a time for a hit point, with an action by the older rules and a bonus action by the newer', () => {
    for (const [edition, as] of [
      ['5.1', 'action'],
      ['5.2.1', 'bonus'],
    ] as const) {
      const { battle, a, b, foe } = party(edition, 'goodberry');
      expect(eatingOf(battle, a)).toEqual([]);
      castAside(battle, a, 'goodberry');
      expect(eatingOf(battle, a).map((one) => one.as)).toEqual([as]);
      expect([eatingOf(battle, b), eatingOf(battle, foe)]).toEqual([[], []]);
      expect(handUsesOf(battle, a).find(({ name }) => name === EATING)).toMatchObject({ asks: 'ally', left: 10 });
      a.hp = 20;
      for (let nth = 0; nth < 10; nth++) eat(battle, a);
      expect([a.hp, berriesLeft(a), eatingOf(battle, a), namesOn(a)]).toEqual([30, 0, [], []]);
    }
  });

  it('is fed to one beside whoever has it in hand, and has one that lay dying up again', () => {
    for (const edition of EDITIONS) {
      const { battle, a, b, foe } = party(edition, 'goodberry');
      castAside(battle, a, 'goodberry');
      b.hp = 0;
      battle.turn = 'a';
      a.spent = freshTurn();
      const { key } = orderOf(battle, a, EATING);
      const whom = prospectsOf(battle, a, key, handReach(battle, a)).map(({ who }) => who);
      expect([whom, foe.hp]).toEqual([['a', 'b'], 200]);
      doByHand(battle, a, { key, targets: ['b'] }, rolls());
      expect([b.hp, ...has(a, b)]).toEqual([1, 9, 0]);
    }
  });

  it('is handed over, as many as one likes, to a friend beside one with hands to take them, once in a turn at no cost', () => {
    const made = (): Battle => {
      const { battle, a } = party('5.1', 'goodberry');
      castAside(battle, a, 'goodberry');
      battle.turn = 'a';
      a.spent = freshTurn();
      return battle;
    };
    const order = { key: `bonus/deed/${HANDING_OVER}`, targets: ['b'] };
    const { done, battle, asked } = askedThrough(
      made,
      (on, draw) => doByHand(on, on.fighters[0], order, draw),
      rolls(),
      ['4']
    );
    expect(asked.map(({ about, options }) => [about.is, about.at, options.length])).toEqual([['handsOver', 'b', 10]]);
    expect(done).toEqual([{ is: 'berries', does: 'gives', who: 'a', to: 'b', count: 4 }]);
    const [a, b] = battle.fighters;
    expect([...has(a, b), a.spent.action, a.spent.bonus]).toEqual([6, 4, undefined, undefined]);
    expect(eatingOf(battle, b)).toHaveLength(1);
    expect(handing(battle, a).map(({ as, isFree }) => [as, isFree])).toEqual([['action', undefined]]);
    b.creature = { ...b.creature, type: 'beast', actions: [] };
    expect(doByHand(battle, a, { ...order, key: `action/deed/${HANDING_OVER}` }, rolls())).toBeNull();
    const kept = askedThrough(made, (on, draw) => doByHand(on, on.fighters[0], order, draw), rolls());
    expect([has(...kept.battle.fighters), kept.battle.fighters[0].spent.handled]).toEqual([[10, 0, 0], undefined]);
  });

  it('is taken out of the hand of a friend that can do nothing with it, by one beside that', () => {
    const { battle, a, b, foe } = party('5.2.1', 'goodberry');
    castAside(battle, a, 'goodberry');
    b.spent = freshTurn();
    battle.turn = 'b';
    expect(handing(battle, b)).toEqual([]);
    a.hp = 0;
    expect(handing(battle, foe)).toEqual([]);
    expect(doByHand(battle, b, { key: handing(battle, b)[0].key }, rolls())).toEqual([
      { is: 'berries', does: 'takes', who: 'b', to: 'a', count: 10 },
    ]);
    expect(has(a, b)).toEqual([0, 10]);
  });

  it('is there beside what another casting left, each lot till a day has gone by, and the older eaten first', () => {
    const { battle, a, b } = party('5.2.1', 'goodberry');
    castAside(battle, a, 'goodberry');
    wearBetweenFights(battle, 4000, rolls());
    castAside(battle, a, 'goodberry');
    expect(berriesLeft(a)).toBe(20);
    a.effects.reverse();
    eat(battle, a);
    expect(a.effects.map(({ boon }) => boon?.berries)).toEqual([10, 9]);
    const use = usesOf(battle, a, 'bonus').find(({ action }) => action.name === HANDING_OVER)!;
    battle.asking = askingWith(() => false, [{ key: `0/handsOver/a/a/b/${HANDING_OVER}`, pick: '12' }]);
    perform(battle, a, use, { targets: ['b'] }, rolls());
    battle.asking = undefined;
    expect([a, b].map((one) => one.effects.map(({ boon, turns }) => [boon?.berries, turns]))).toEqual([
      [[7, 14400]],
      [
        [9, 10400],
        [3, 14400],
      ],
    ]);
    wearBetweenFights(battle, 10400, rolls());
    expect(has(a, b)).toEqual([7, 3]);
  });

  it('goes to nobody out of reach, and out of no hands but those one has', () => {
    const { battle, a, b, foe } = party('5.1', 'goodberry');
    castAside(battle, a, 'goodberry');
    battle.turn = 'a';
    a.spent = freshTurn();
    const use = usesOf(battle, a, 'bonus').find(({ action }) => action.name === HANDING_OVER)!;
    b.at = 0;
    for (const { id } of [b, foe]) expect(perform(battle, a, use, { targets: [id] }, rolls())).toEqual([]);
    expect([...has(a, b, foe), a.spent.handled]).toEqual([10, 0, 0, undefined]);
    a.creature = { ...a.creature, type: 'beast', actions: [] };
    expect(handing(battle, a)).toEqual([]);
  });

  it('is nothing for one with no body to eat with', () => {
    const { battle, a } = party('5.1', 'goodberry');
    castAside(battle, a, 'goodberry');
    a.effects.push({ name: 'gaseous-form', from: 'a', boon: { bodiless: true } });
    expect(eatingOf(battle, a)).toEqual([]);
  });

  it('is what one left to itself makes for the wounded where there is none yet, and feeds them', () => {
    const { battle, a, b } = party('5.2.1', 'goodberry', { hasFoe: false });
    expect(tendingOf(battle, a)).toBeNull();
    b.hp = 0;
    const order = tendingOf(battle, a);
    expect(useBehindOf(battle, a, order!)).toBe('goodberry');
    doAside(battle, a, order!, rolls());
    expect(berriesLeft(a)).toBe(10);
    doAside(battle, a, tendingOf(battle, a)!, rolls());
    expect([b.hp, berriesLeft(a)]).toEqual([1, 9]);
  });

  it('is handed out by one left to itself, for each to have as many, once nobody is badly hurt', () => {
    const { battle, a, b } = party('5.2.1', 'goodberry', { hasFoe: false });
    castAside(battle, a, 'goodberry');
    doAside(battle, a, tendingOf(battle, a)!, rolls());
    expect(has(a, b)).toEqual([5, 5]);
    expect([tendingOf(battle, a), tendingOf(battle, b)]).toEqual([null, null]);
    expect(hasAsides({ ...b, creature: { ...b.creature, actions: [CLUB] } })).toBe(true);
    a.effects = [{ ...a.effects.find(({ boon }) => boon?.berries)!, boon: { berries: 1 } }];
    b.effects = [];
    expect([has(a, b), tendingOf(battle, a)]).toEqual([[1, 0], null]);
  });

  it('is nothing one left to itself casts in a fight, nor eats there for the one hit point, but has the fallen up with', () => {
    const { battle, a, b } = party('5.1', 'goodberry');
    a.hp = 10;
    const worthOf = (find: (use: Use) => boolean): number =>
      bestAim(battle, a, usesOf(battle, a, 'action').find(find)!, temperOf(a)).worth;
    expect(worthOf(({ cast }) => cast?.spell.id === 'goodberry')).toBeLessThanOrEqual(0);
    castAside(battle, a, 'goodberry');
    battle.turn = 'a';
    a.spent = freshTurn();
    const eats = ({ action }: Use): boolean => action.name === EATING;
    expect(worthOf(eats)).toBeLessThanOrEqual(0);
    b.hp = 0;
    expect(worthOf(eats)).toBeGreaterThan(0);
  });
});
