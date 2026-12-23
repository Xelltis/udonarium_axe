import { type Battle, type EffectOn, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { type BattleGround, openGround } from '@axe/domain/rules5e/battle-ground';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { ASHORE, breathHeld } from '@axe/domain/rules5e/breath';
import { GONE } from '@axe/domain/rules5e/conditions';
import { averageHarm, inflict } from '@axe/domain/rules5e/harm';
import { IMMERSED } from '@axe/domain/rules5e/immersion';
import { letTimePass } from '@axe/domain/rules5e/passing-time';
import { restLong } from '@axe/domain/rules5e/resting';
import { ROUNDS_A_DAY, ROUNDS_AN_HOUR } from '@axe/domain/rules5e/rounds';
import type { AttackAction, Creature, HitEffect, RulesEdition, SaveAction } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const monster = (edition: RulesEdition, id: string): Creature => rulesShelf(edition).monster(id);
const FAIL: [number, number] = [1, 20];
const MADE: [number, number] = [20, 20];

/** Open ground, with water so many feet deep over all of it. */
function water(deep: number): BattleGround {
  const ground = openGround(20, 20);
  return deep < 1 ? ground : { ...ground, waters: new Map([...ground.cells.keys()].map((cell) => [cell, deep])) };
}

function met(edition: RulesEdition, me: Creature, deep = 0, foe: Creature = dummy()) {
  const battle = battleOf(
    [
      ['a', me, 5, 5],
      ['foe', foe, 15, 15],
    ],
    { edition, ground: water(deep) }
  );
  settleStanding(battle, rolls());
  return { battle, a: fighterIn(battle, 'a'), foe: fighterIn(battle, 'foe') };
}

const fail = (edition: RulesEdition, id: string, name: string): HitEffect =>
  (monster(edition, id).actions!.find((one) => one.name === name) as SaveAction).fail!;

describe('steam under water', () => {
  /** What fire a breath deals somebody under the water, or on land, and what it is reckoned to. */
  function scalded(edition: RulesEdition, effect: HitEffect, deep: number): readonly [number, number] {
    const { battle, a, foe } = met(edition, dummy({ hp: 500 }), deep);
    const reckoned = averageHarm(battle, effect, foe, a, {});
    inflict(battle, foe, a, effect, { name: 'Breath', by: foe.id }, {}, rolls());
    return [500 - a.hp, Math.round(reckoned)];
  }

  it.each([
    ['5.1', 'dragon-turtle'],
    ['5.2.1', 'dragon-turtle'],
    ['5.2.1', 'steam-mephit'],
  ] as const)('harms those in it as much as on land, by %s, of a %s', (edition, id) => {
    const breath = fail(edition, id, 'Steam Breath');
    expect(scalded(edition, breath, 10)).toEqual(scalded(edition, breath, 0));
  });

  it('is so of nothing else that burns, nor of the steam the older book says nothing of', () => {
    for (const [edition, id, name] of [
      ['5.1', 'steam-mephit', 'Steam Breath'],
      ['5.2.1', 'adult-red-dragon', 'Fire Breath'],
    ] as const) {
      const breath = fail(edition, id, name);
      const [[wet], [dry]] = [scalded(edition, breath, 10), scalded(edition, breath, 0)];
      expect(wet).toBe(Math.floor(dry / 2));
    }
  });

  it('is so of the fire alone in the bite of a dragon turtle by the newer rules', () => {
    const { hit } = monster('5.2.1', 'dragon-turtle').actions!.find(({ name }) => name === 'Bite') as AttackAction;
    expect(hit!.damage!.map(({ type, scalds }) => [type, scalds])).toEqual([
      ['piercing', undefined],
      ['fire', true],
    ]);
  });

  it('is halved all the same by a resistance of the one it is dealt', () => {
    const { battle, a, foe } = met('5.2.1', dummy({ hp: 500, resists: ['fire'] }), 10);
    const breath = fail('5.2.1', 'dragon-turtle', 'Steam Breath');
    inflict(battle, foe, a, breath, { name: 'Breath', by: foe.id }, {}, rolls());
    expect(500 - a.hp).toBe(Math.floor(scalded('5.2.1', breath, 0)[0] / 2));
    expect(a.effects.some(({ name }) => name === IMMERSED)).toBe(true);
  });
});

describe('one that breathes under water alone', () => {
  const isStifled = ({ effects }: Fighter) => effects.some(({ name }) => name === ASHORE);

  it.each(EDITIONS)('goes without air out of it, by %s, and breathes in water of any depth', (edition) => {
    const held = [0, 3, 10].map((deep) => isStifled(met(edition, monster(edition, 'reef-shark'), deep).a));
    expect(held).toEqual([true, false, false]);
    expect(isStifled(met(edition, monster(edition, 'crab')).a)).toBe(false);
    expect(isStifled(met(edition, monster(edition, 'crocodile')).a)).toBe(false);
  });

  it('breathes again as it is back in the water', () => {
    const { battle, a } = met('5.2.1', monster('5.2.1', 'octopus'));
    a.effects.find(({ name }) => name === ASHORE)!.stifled = 7;
    battle.ground = water(5);
    settleStanding(battle, rolls());
    expect(isStifled(a)).toBe(false);
    battle.ground = water(0);
    settleStanding(battle, rolls());
    expect(a.effects.find(({ name }) => name === ASHORE)?.stifled).toBeUndefined();
  });

  it('holds its breath out of it as long as its book says, or as anybody does', () => {
    const held = (edition: RulesEdition, id: string) => breathHeld(met(edition, monster(edition, id)).a);
    expect([held('5.1', 'octopus'), held('5.1', 'giant-octopus')]).toEqual([300, 600]);
    expect([held('5.2.1', 'octopus'), held('5.2.1', 'giant-octopus')]).toEqual([10, 600]);
  });

  it('drops as its breath runs out by the older rules, turn by turn, and wears out by the newer', () => {
    const turns = (edition: RulesEdition, many: number) => {
      const { battle, a } = met(edition, monster(edition, 'reef-shark'));
      for (let turn = 0; turn < many; turn++) {
        beginTurn(battle, a, rolls());
        endTurn(battle, a, rolls());
      }
      return a;
    };
    const { hp } = monster('5.1', 'reef-shark');
    expect([turns('5.1', 21).hp, turns('5.1', 22).hp]).toEqual([hp, 0]);
    expect([turns('5.2.1', 20), turns('5.2.1', 21)].map(exhaustionOf)).toEqual([0, 1]);
  });

  it.each(EDITIONS)('dies of it with no fight on once enough time has gone by, by %s', (edition) => {
    const after = (id: string, rounds: number, deep = 0) => {
      const { battle, a } = met(edition, monster(edition, id), deep);
      wearBetweenFights(battle, rounds, rolls());
      return a.dead === true;
    };
    expect([after('reef-shark', 5), after('reef-shark', 60), after('reef-shark', 60, 5)]).toEqual([false, true, false]);
    const down = (rounds: number) => {
      const { battle, a } = met('5.1', monster('5.1', 'reef-shark'));
      wearBetweenFights(battle, rounds, rolls());
      return [a.hp, a.dead === true];
    };
    expect([down(22), down(26), down(27)]).toEqual([
      [0, false],
      [0, false],
      [0, true],
    ]);
    expect([after('giant-octopus', 500), after('giant-octopus', 700)]).toEqual([false, true]);
  });

  it('is no matter of drowning for those who are in the water with no fight on', () => {
    const { battle, a } = met('5.1', dummy(), 10);
    wearBetweenFights(battle, 1000, rolls());
    expect([a.hp, a.dead]).toEqual([20, undefined]);
  });
});

describe('one that must be under water every four hours', () => {
  it.each([
    ['5.1', 'sahuagin'],
    ['5.2.1', 'sahuagin-warrior'],
  ] as const)('suffocates on land after that, by %s, and not before nor once it was under', (edition, id) => {
    const { battle, a } = met(edition, monster(edition, id));
    wearBetweenFights(battle, 4 * ROUNDS_AN_HOUR - 1, rolls());
    expect([a.dry, a.dead, a.effects]).toEqual([2399, undefined, []]);
    const dry = battle.ground;
    battle.ground = water(5);
    letTimePass(battle, a, 1, rolls(), { isFighting: true });
    expect(a.dry).toBeUndefined();
    battle.ground = dry;
    letTimePass(battle, a, 2399, rolls(), { isFighting: true });
    expect(a.effects).toEqual([]);
    letTimePass(battle, a, 1, rolls(), { isFighting: true });
    expect(a.effects.map(({ name }) => name)).toEqual([ASHORE]);
    wearBetweenFights(battle, 100, rolls());
    expect(a.dead).toBe(true);
  });

  it('has no breath left to hold by then', () => {
    const { battle, a } = met('5.2.1', monster('5.2.1', 'sahuagin-warrior'));
    letTimePass(battle, a, 2400, rolls(), { isFighting: true });
    endTurn(battle, a, rolls());
    expect(exhaustionOf(a)).toBe(1);
  });

  it('is nothing to one that is not under altogether, nor to any other', () => {
    const { battle, a, foe } = met('5.1', monster('5.1', 'sahuagin'), 3, monster('5.1', 'merfolk'));
    for (const one of [a, foe]) letTimePass(battle, one, 2400, rolls(), { isFighting: true });
    expect([a.dry, foe.dry]).toEqual([2400, undefined]);
    expect(a.effects).toEqual([]);
  });
});

describe('the slime of an aboleth', () => {
  /** One whose skin has turned to slime, with `friends` beside it that can act or not. */
  function slimed(edition: RulesEdition, deep: number, isAble = false) {
    const battle = battleOf(
      [
        ['a', dummy({ hp: 100 }), 5, 5],
        ['friend', dummy(), 6, 5],
        ['foe', monster(edition, 'aboleth'), 12, 12],
      ],
      { edition, ground: water(deep) }
    );
    const [a, friend, foe] = ['a', 'friend', 'foe'].map((id) => fighterIn(battle, id));
    const gives =
      edition === '5.1'
        ? (monster('5.1', 'aboleth').actions!.find(({ name }) => name === 'Tentacle') as AttackAction).then!.full!
        : monster('5.2.1', 'aboleth').traits!.find(({ name }) => name === 'Mucus Cloud')!.fail!;
    inflict(battle, foe, a, gives, { name: 'Slime', by: 'foe' }, {}, rolls());
    if (!isAble) for (const one of [a, friend]) one.effects.push({ name: 'x', from: 'foe', condition: 'unconscious' });
    return { battle, a, foe };
  }
  const D12: [number, number] = [9, 12];

  it.each(EDITIONS)('burns one out of the water at the end of every ten minutes, by %s', (edition) => {
    const { battle, a } = slimed(edition, 0);
    letTimePass(battle, a, 99, rolls(D12), { isFighting: true });
    expect(a.hp).toBe(100);
    letTimePass(battle, a, 1, rolls(D12), { isFighting: true });
    expect(a.hp).toBe(91);
    letTimePass(battle, a, 250, rolls(D12, D12), { isFighting: false });
    expect(a.hp).toBe(73);
    letTimePass(battle, a, 50, rolls(D12), { isFighting: true });
    expect(a.hp).toBe(64);
  });

  it.each(EDITIONS)('is nothing in the water, by %s, and begins anew out of it', (edition) => {
    const { battle, a } = slimed(edition, 2);
    letTimePass(battle, a, 500, rolls(D12), { isFighting: true });
    battle.ground = water(0);
    letTimePass(battle, a, 99, rolls(D12), { isFighting: true });
    expect(a.hp).toBe(100);
  });

  it('is kept moist with no fight on by one that can act, and is not in one', () => {
    const { battle, a } = slimed('5.2.1', 0, true);
    letTimePass(battle, a, 500, rolls(D12), { isFighting: false });
    expect(a.hp).toBe(100);
    letTimePass(battle, a, 100, rolls(D12), { isFighting: true });
    expect(a.hp).toBe(91);
  });
});

describe('the will of an aboleth from afar', () => {
  /** One an aboleth has charmed. */
  function charmed(edition: RulesEdition) {
    const battle: Battle = battleOf(
      [
        ['a', dummy({ hp: 100 }), 5, 5],
        ['foe', monster(edition, 'aboleth'), 12, 12],
      ],
      { edition }
    );
    const [a, foe] = ['a', 'foe'].map((id) => fighterIn(battle, id));
    const name = edition === '5.1' ? 'Enslave' : 'Dominate Mind';
    const from = { name, by: 'foe', save: { ability: 'wis', dc: 14 } } as const;
    inflict(battle, foe, a, fail(edition, 'aboleth', name), from, {}, rolls());
    const isHeld = () => a.effects.some(({ condition }) => condition === 'charmed');
    const pass = (rounds: number, ...faces: [number, number][]) =>
      letTimePass(battle, a, rounds, rolls(...faces), { isFighting: false }).filter(({ is }) => is === 'save').length;
    expect(isHeld()).toBe(true);
    return { battle, a, foe, isHeld, pass };
  }
  const leave = (battle: Battle) => battle.fighters.splice(1, 1);

  it.each(EDITIONS)('is never shaken off for the time alone where it is near, by %s', (edition) => {
    const { isHeld, pass } = charmed(edition);
    expect(pass(3 * ROUNDS_A_DAY, MADE)).toBe(0);
    expect(isHeld()).toBe(true);
  });

  it('may be shaken off as soon as one is far off, and once a day from then on, by the older rules', () => {
    const { battle, a, foe, isHeld, pass } = charmed('5.1');
    leave(battle);
    expect(pass(10, FAIL)).toBe(1);
    expect(pass(ROUNDS_A_DAY - 11, FAIL)).toBe(0);
    expect(pass(1, FAIL)).toBe(1);
    battle.fighters.push(foe);
    expect(pass(ROUNDS_A_DAY, MADE)).toBe(0);
    leave(battle);
    expect(pass(1, MADE)).toBe(1);
    expect([isHeld(), a.effects]).toEqual([false, []]);
  });

  it('may be shaken off after each day spent far off alone, by the newer', () => {
    const { battle, foe, isHeld, pass } = charmed('5.2.1');
    leave(battle);
    expect(pass(ROUNDS_A_DAY - 2, MADE)).toBe(0);
    battle.fighters.push(foe);
    expect(pass(ROUNDS_A_DAY, MADE)).toBe(0);
    leave(battle);
    expect(pass(1, MADE)).toBe(0);
    expect(pass(1, FAIL)).toBe(1);
    expect(pass(2 * ROUNDS_A_DAY, FAIL, MADE)).toBe(2);
    expect(isHeld()).toBe(false);
  });

  it('counts one set down miles away as far off, whichever of the two it is', () => {
    for (const id of ['a', 'foe']) {
      const { battle, isHeld, pass } = charmed('5.1');
      const away: EffectOn = { name: GONE, from: 'x', turns: 4000, until: 'cured' };
      fighterIn(battle, id).effects.push(away);
      expect(pass(1, MADE)).toBe(1);
      expect(isHeld()).toBe(false);
    }
  });

  it('goes by in a fight as well, round by round', () => {
    const { battle, a, isHeld } = charmed('5.1');
    leave(battle);
    a.spent = freshTurn();
    endTurn(battle, a, rolls(MADE));
    expect(isHeld()).toBe(false);
  });
});

describe('one inured to something for a day', () => {
  it('is so till the whole day has gone by, in a fight and out of one, a long rest or not', () => {
    const { battle, a } = met('5.2.1', dummy());
    a.inured = [
      { name: 'Moan', by: 'foe' },
      { name: 'imprisonment', by: 'foe', forGood: true },
    ];
    const inuredTo = (): string[] => (a.inured ?? []).map(({ name }) => name);
    a.spent = freshTurn();
    endTurn(battle, a, rolls());
    expect(restLong(a, '5.2.1')).toBe(true);
    wearBetweenFights(battle, ROUNDS_A_DAY - 2, rolls());
    expect(inuredTo()).toEqual(['Moan', 'imprisonment']);
    wearBetweenFights(battle, 1, rolls());
    expect(inuredTo()).toEqual(['imprisonment']);
    a.inured = [{ name: 'Moan', by: 'foe', rounds: ROUNDS_A_DAY - 1 }];
    wearBetweenFights(battle, 1, rolls());
    expect(a.inured).toBeUndefined();
  });
});
