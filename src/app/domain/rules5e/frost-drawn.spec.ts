import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { BURNING } from '@axe/domain/rules5e/burning';
import { handleOne } from '@axe/domain/rules5e/hands';
import { NO_LIGHTS } from '@axe/domain/rules5e/lamps';
import { isBright, isLit } from '@axe/domain/rules5e/light-sources';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { blowOfItem } from '@axe/domain/rules5e/weapons';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { armedHero } from '@axe/testing/rules5e-weapons';
import { describe, expect, it } from 'vitest';

const BRAND = 'frost-brand/Longsword';
const BLOW = blowOfItem(BRAND);

/** One with a frost brand put away, and some on fire: a friend and a foe so many cells off. */
function made(edition: RulesEdition, { friend, foe }: { friend?: number; foe?: number }): Battle {
  const armed = armedHero('fighter', edition, [{ of: 'longsword', count: 1 }], { level: 5 });
  const battle = battleOf(
    [
      ['me', withGear(armed, [BRAND], edition), 5, 5],
      ['friend', dummy(), 5 + (friend ?? 1), 6],
      ['foe', dummy(), 5 + (foe ?? 1), 5],
    ],
    { edition }
  );
  battle.turn = 'me';
  const me = fighterIn(battle, 'me');
  me.grip = [];
  for (const [id, at] of [
    ['friend', friend],
    ['foe', foe],
  ] as const) {
    if (at !== undefined) fighterIn(battle, id).effects.push({ name: 'burning', from: 'x', festers: BURNING });
  }
  return battle;
}

const draws = (battle: Battle): Beat[] => handleOne(battle, fighterIn(battle, 'me'), BLOW, true);
const burning = (battle: Battle): string[] =>
  battle.fighters.flatMap(({ id, effects }) => (effects.some(({ festers }) => festers) ? [id] : []));

describe('a frost brand as it is drawn', () => {
  it.each(RULES_EDITIONS)('puts out what burns within 30 feet, once in an hour, by %s', (edition) => {
    const battle = made(edition, { friend: 6, foe: 7 });
    expect(draws(battle)).toContainEqual(expect.objectContaining({ is: 'use', name: BRAND, as: 'trait' }));
    expect(burning(battle)).toEqual(['foe']);
    const me = fighterIn(battle, 'me');
    fighterIn(battle, 'friend').effects.push({ name: 'burning', from: 'x', festers: BURNING });
    me.spent = freshTurn();
    handleOne(battle, me, BLOW, false);
    me.spent = freshTurn();
    draws(battle);
    expect(burning(battle)).toEqual(['friend', 'foe']);
  });

  it('is asked of whoever draws it, where there is any flame', () => {
    const through = (to: { friend?: number; foe?: number }, picks: string[]) =>
      askedThrough(() => made('5.2.1', to), draws, rolls(), picks);
    const done = through({ foe: 2 }, [BRAND]);
    expect(done.asked.map(({ about }) => about.is)).toEqual(['quenches']);
    expect(burning(done.battle)).toEqual([]);
    expect(burning(through({ foe: 2 }, []).battle)).toEqual(['foe']);
    expect(through({}, []).asked).toEqual([]);
    expect(through({ foe: 7 }, []).asked).toEqual([]);
    const banished = (): Battle => {
      const battle = made('5.2.1', { foe: 2 });
      fighterIn(battle, 'foe').gone = true;
      return battle;
    };
    expect(askedThrough(banished, draws, rolls(), []).asked).toEqual([]);
  });

  it('is left alone by one left to itself where but a foe burns', () => {
    const battle = made('5.2.1', { foe: 2 });
    draws(battle);
    expect(burning(battle)).toEqual(['foe']);
  });

  it('is used by one left to itself that burns, and counts nobody who is out of the world', () => {
    const battle = made('5.2.1', {});
    const [me, friend] = ['me', 'friend'].map((id) => fighterIn(battle, id));
    const burns = () => ({ name: 'burning', from: 'x', festers: BURNING });
    friend.effects.push(burns());
    friend.gone = true;
    draws(battle);
    expect(burning(battle)).toEqual(['friend']);
    me.effects.push(burns());
    me.grip = [];
    me.spent = freshTurn();
    draws(battle);
    expect(burning(battle)).toEqual(['friend']);
  });

  it('puts nothing out as another weapon is drawn, nor as it is put away', () => {
    const battle = made('5.2.1', { friend: 1 });
    const me = fighterIn(battle, 'me');
    me.grip = [BLOW];
    handleOne(battle, me, BLOW, false);
    me.spent = freshTurn();
    handleOne(battle, me, 'Longsword', true);
    expect([me.grip, burning(battle)]).toEqual([['Longsword'], ['friend']]);
  });

  it('puts out lights too, those of lanterns among them, within its reach', () => {
    const lit = (): Battle => {
      const battle = made('5.2.1', {});
      fighterIn(battle, 'friend').lamp = { id: 'hooded-lantern', left: 40 };
      battle.goods = {};
      const torch = { id: 'torch', left: 5, at: fighterIn(battle, 'foe').at, by: 'foe' } as const;
      battle.lights = { ...NO_LIGHTS, lying: [torch] };
      return battle;
    };
    const { done, asked, battle } = askedThrough(lit, draws, rolls(), [BRAND]);
    expect(asked.map(({ about }) => about.is)).toEqual(['quenches']);
    const told = done.flatMap((one) => (one.is === 'lamp' ? [`${one.lamp} ${one.does}`] : []));
    expect(told).toEqual(['hooded-lantern doused', 'torch doused']);
    expect([fighterIn(battle, 'friend').lamp, battle.lights?.lying]).toEqual([undefined, []]);
  });

  it('leaves a light alone that burns beyond its reach, and asks nothing about that', () => {
    const lit = (): Battle => {
      const battle = made('5.2.1', {});
      battle.lights = { ...NO_LIGHTS, lying: [{ id: 'torch', left: 5, at: 5 * 20 + 12, by: 'foe' }] };
      return battle;
    };
    expect(askedThrough(lit, draws, rolls(), []).asked).toEqual([]);
  });

  it.each(RULES_EDITIONS)('sheds light where it freezes for as long as it is in hand, by %s', (edition) => {
    const battle = made(edition, {});
    const me = fighterIn(battle, 'me');
    battle.ground = { ...battle.ground, cells: battle.ground.cells.map((cell) => cell | GROUND.dark) };
    const far = (feet: number) => ({ at: me.at + feet / 5, span: 1 });
    me.grip = [BLOW];
    expect(isLit(battle, far(5))).toBe(false);
    battle.clime = { cold: true };
    expect([5, 20, 25].map((feet) => isLit(battle, far(feet)))).toEqual([true, true, false]);
    expect([10, 15].map((feet) => isBright(battle, far(feet)))).toEqual([true, false]);
    me.grip = [];
    expect(isLit(battle, far(5))).toBe(false);
  });

  it('puts out webs on fire about it', () => {
    const battle = made('5.2.1', { friend: 1 });
    const web = { spell: 'web', from: 'foe', cells: [107], centre: 107, level: 2, dc: 13, bonus: 5, plus: 3, turns: 9 };
    battle.standing.push({ ...web, alight: [{ cells: [107], round: 2, turn: 'me' }] });
    draws(battle);
    expect(battle.standing[0].alight).toBeUndefined();
    const webbed = (): Battle => {
      const alone = made('5.2.1', {});
      alone.standing.push({ ...web, alight: [{ cells: [107], round: 2, turn: 'me' }] });
      return alone;
    };
    expect(askedThrough(webbed, draws, rolls(), []).asked.map(({ about }) => about.is)).toEqual(['quenches']);
  });
});
