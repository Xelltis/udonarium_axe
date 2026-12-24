import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { doByHand, HAND_LOFT, HAND_UNHOLD, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { bring } from '@axe/domain/rules5e/harm';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachOfOwn } from '@axe/domain/rules5e/walking';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 40;
const at = (col: number, row: number): number => row * COLS + col;

const CLUB: AttackAction = {
  kind: 'attack',
  name: 'Club',
  text: '',
  to: 'melee',
  bonus: 2,
  reach: 5,
  hit: { damage: [{ dice: '1d4', type: 'bludgeoning' }] },
};
const BOW: AttackAction = { ...CLUB, name: 'Bow', to: 'ranged', range: [80, 320], reach: undefined };

/** One who holds others up in the air, a friend beside it, and a foe up close, with a wall along the north of them. */
function fight(edition: RulesEdition, foe: Partial<Creature> = {}): Battle {
  const ground = openGround(COLS, 20);
  for (let col = 0; col < COLS; col++) ground.cells[at(col, 5)] = GROUND.solid;
  const battle = battleOf(
    [
      ['a', casterOf({ levitate: 2 }, { hp: 60 }), 10, 10],
      ['b', dummy({ hp: 60 }), 11, 10],
      ['foe', dummy({ hp: 60, actions: [CLUB], ...foe }), 13, 10],
    ],
    { edition, ground }
  );
  battle.turn = 'a';
  return battle;
}

/** Casting it, or moving whom it holds already as its caster left it. */
const useOf = (battle: Battle, isLeft = false): Use | undefined =>
  usesOf(battle, fighterIn(battle, 'a'), 'action').find(
    ({ cast, standing }) => cast?.spell.id === 'levitate' && !!standing === isLeft
  );
const raise = (battle: Battle, who: string, dice: Draw, isLeft = false): Beat[] => {
  const beats = perform(battle, fighterIn(battle, 'a'), useOf(battle, isLeft)!, { targets: [who] }, dice);
  fighterIn(battle, 'a').spent = freshTurn();
  return beats;
};
const keyOfHeld = (battle: Battle): string =>
  handUsesOf(battle, fighterIn(battle, 'a')).filter(({ name }) => name === 'levitate')[1].key;
const highOf = (battle: Battle, id: string): number => fighterIn(battle, id).up ?? 0;
const FAIL = [1, 20] as const;

describe('a spell that holds one creature up in the air', () => {
  it('asks a save of constitution of a foe, and none of a friend or of its caster, held for as long as it is concentrated on', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition);
      const tile = handUsesOf(battle, fighterIn(battle, 'a')).find(({ name }) => name === 'levitate')!;
      const whom = prospectsOf(battle, fighterIn(battle, 'a'), tile.key, handReach(battle, fighterIn(battle, 'a')));
      expect([tile.asks, whom.map(({ who }) => who)]).toEqual(['anyone', ['a', 'b', 'foe']]);
      const made = raise(battle, 'foe', rolls([20, 20]));
      expect(made).toContainEqual(expect.objectContaining({ is: 'save', who: 'foe', ability: 'con', made: true }));
      expect(highOf(battle, 'foe')).toBe(0);
      for (const id of ['a', 'b']) {
        const on = fight(edition);
        const beats = raise(on, id, rolls());
        expect(beats.some(({ is }) => is === 'save')).toBe(false);
        expect(beats).toContainEqual({ is: 'rise', who: id, up: 20 });
        expect([highOf(on, id), fighterIn(on, 'a').holding]).toEqual([20, 'levitate']);
      }
    }
  });

  it('is cast on nobody larger than a man by the older rules, by whose weight it goes', () => {
    const isOn = (edition: RulesEdition): boolean => {
      const battle = fight(edition, { size: 'large' });
      raise(battle, 'foe', rolls(FAIL));
      return highOf(battle, 'foe') > 0;
    };
    expect(EDITIONS.map(isOn)).toEqual([false, true]);
  });

  it('raises nobody in chains, whom nothing moves', () => {
    const battle = fight('5.2.1');
    fighterIn(battle, 'b').effects.push({ name: 'imprisonment', from: 'foe', boon: { chained: true } });
    expect(raise(battle, 'b', rolls()).some(({ is }) => is === 'rise')).toBe(false);
    expect(highOf(battle, 'b')).toBe(0);
  });

  it('is as high as its caster likes, up to twenty feet, and moved as far again later with an action, unasked', () => {
    const make = (): Battle => fight('5.2.1');
    const first = askedThrough(make, (on) => raise(on, 'foe', rolls(FAIL)), rolls(FAIL), ['10']);
    const [ask] = first.asked.filter(({ about }) => about.is === 'heights');
    expect([ask.about.at, ask.options.map(({ feet }) => feet)]).toEqual(['foe', [5, 10, 15, 20]]);
    expect(highOf(first.battle, 'foe')).toBe(10);
    const held = (): Battle => {
      const battle = make();
      raise(battle, 'foe', rolls(FAIL));
      fighterIn(battle, 'foe').up = 10;
      return battle;
    };
    const later = askedThrough(held, (on) => raise(on, 'foe', rolls(), true), rolls(), ['0']);
    expect(later.asked[0].options.map(({ feet }) => feet)).toEqual([0, 5, 15, 20, 25, 30]);
    expect(later.done.some(({ is }) => is === 'save')).toBe(false);
    expect(highOf(later.battle, 'foe')).toBe(0);
  });

  it('is moved by its caster to nobody else, nor out of the range of the spell', () => {
    const battle = fight('5.1');
    raise(battle, 'foe', rolls(FAIL));
    const a = fighterIn(battle, 'a');
    const whomOf = handUsesOf(battle, a)
      .filter(({ name }) => name === 'levitate')
      .map(({ key }) => prospectsOf(battle, a, key, handReach(battle, a)).map(({ who }) => who));
    expect(whomOf).toEqual([['a', 'b', 'foe'], ['foe']]);
    fighterIn(battle, 'foe').at = at(30, 10);
    expect(prospectsOf(battle, a, keyOfHeld(battle), handReach(battle, a))).toEqual([]);
    fighterIn(battle, 'foe').at = at(13, 10);
    fighterIn(battle, 'foe').up = 55;
    raise(battle, 'foe', rolls(), true);
    expect(highOf(battle, 'foe')).toBe(60);
  });

  it.each(EDITIONS)(
    'is moved by a caster who neither sees whom it holds nor has a way open to them, by %s',
    (edition) => {
      const battle = fight(edition);
      const a = fighterIn(battle, 'a');
      const whomOf = (): string[][] =>
        handUsesOf(battle, a)
          .filter(({ name }) => name === 'levitate')
          .map(({ key }) => prospectsOf(battle, a, key, handReach(battle, a)).map(({ who }) => who));
      raise(battle, 'foe', rolls(FAIL));
      bring(battle, a, { is: 'blinded' }, { name: 'dust', by: 'foe' });
      battle.ground = { ...battle.ground, cells: battle.ground.cells.slice() };
      for (let row = 5; row < 20; row++) battle.ground.cells[at(12, row)] = GROUND.solid | GROUND.opaque;
      expect(whomOf()).toEqual([['a'], ['foe']]);
      fighterIn(battle, 'foe').up = 5;
      raise(battle, 'foe', rolls(), true);
      expect(highOf(battle, 'foe')).toBe(25);
    }
  );

  it('has whoever is held go nowhere but along a wall beside them, wings or none, half as fast as they walk', () => {
    const battle = fight('5.2.1', { speed: { walk: 30, fly: 60 } });
    raise(battle, 'foe', rolls(FAIL));
    const foe = fighterIn(battle, 'foe');
    expect([speedOf(battle, foe), speedOf(battle, foe, 'fly')]).toEqual([0, 0]);
    foe.at = at(13, 6);
    battle.turn = 'foe';
    expect([speedOf(battle, foe), speedOf(battle, foe, 'fly')]).toEqual([15, 0]);
    const { feet } = reachOfOwn(battle, foe, 60);
    expect([feet[at(16, 6)], feet[at(13, 7)]].every((one) => one < Infinity)).toBe(true);
    expect(feet[at(13, 8)]).toBe(Infinity);
  });

  it('floats whoever is held down to the ground as it ends, unhurt', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition);
      raise(battle, 'foe', rolls(FAIL));
      const beats = doByHand(battle, fighterIn(battle, 'a'), { key: HAND_UNHOLD }, rolls())!;
      expect(beats).toContainEqual({ is: 'rise', who: 'foe', up: 0 });
      expect(beats.some(({ is }) => is === 'fall' || is === 'hurt')).toBe(false);
      expect([highOf(battle, 'foe'), fighterIn(battle, 'foe').hp]).toEqual([0, 60]);
    }
  });

  it('has its caster go up and down by it as it moves, no more than twenty feet of each turn', () => {
    const up = (): Battle => {
      const battle = fight('5.1');
      raise(battle, 'a', rolls());
      return battle;
    };
    const { asked, battle } = askedThrough(
      up,
      (on) => doByHand(on, fighterIn(on, 'a'), { key: HAND_LOFT }, rolls())!,
      rolls(),
      ['5']
    );
    const a = fighterIn(battle, 'a');
    const has = (): boolean => handUsesOf(battle, a).some(({ key }) => key === HAND_LOFT);
    expect(useOf(battle, true)).toBeUndefined();
    expect(asked[0].options.map(({ feet }) => feet)).toEqual([0, 5, 10, 15, 25, 30, 35, 40]);
    expect([highOf(battle, 'a'), a.spent.action ?? false, has()]).toEqual([5, false, true]);
    battle.asking = undefined;
    doByHand(battle, a, { key: HAND_LOFT }, rolls());
    expect([highOf(battle, 'a'), has()]).toEqual([10, false]);
    a.spent = freshTurn();
    expect(has()).toBe(true);
  });

  it('has nobody go up and down of its own who is held there by another', () => {
    const battle = fight('5.2.1');
    raise(battle, 'b', rolls());
    const offers = (id: string): boolean => {
      battle.turn = id;
      return handUsesOf(battle, fighterIn(battle, id)).some(({ key }) => key === HAND_LOFT);
    };
    expect(['a', 'b'].map(offers)).toEqual([false, false]);
  });

  it('is cast by one left to itself at a foe it keeps from striking, sooner than at one that shoots', () => {
    const worthOf = (foe: Partial<Creature>): number => {
      const battle = fight('5.2.1', foe);
      const a = fighterIn(battle, 'a');
      return bestAim(battle, a, useOf(battle)!, temperOf(a)).worth;
    };
    expect(worthOf({})).toBeGreaterThan(worthOf({ actions: [CLUB, BOW] }));
    expect(worthOf({})).toBeGreaterThan(0);
    const battle = fight('5.2.1');
    raise(battle, 'foe', rolls(FAIL));
    const a = fighterIn(battle, 'a');
    expect(bestAim(battle, a, useOf(battle)!, temperOf(a)).worth).toBeLessThanOrEqual(0);
  });
});
