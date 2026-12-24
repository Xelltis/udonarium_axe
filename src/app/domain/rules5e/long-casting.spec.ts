import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { atLeisure } from '@axe/domain/rules5e/casting-aside';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { doByHand, HAND_UNHOLD, type HandUse, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring, hurt } from '@axe/domain/rules5e/harm';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

/** A caster of spells of the ninth level with a friend beside it and a foe well off. */
function fight(edition: RulesEdition, ...spells: string[]): { battle: Battle; a: Fighter; b: Fighter; foe: Fighter } {
  const { spellOf } = rulesShelf(edition);
  const has = Object.fromEntries(spells.map((id) => [id, spellOf(id)!.level]));
  const battle = battleOf(
    [
      ['a', casterOf(has, { hp: 90, ac: 5 }), 10, 10],
      ['b', dummy({ hp: 90 }), 11, 10],
      ['foe', dummy({ hp: 200 }), 30, 10],
    ],
    { edition, ground: openGround(60, 20) }
  );
  const [a, b, foe] = battle.fighters;
  battle.turn = 'a';
  return { battle, a, b, foe };
}

const useOf = (battle: Battle, who: Fighter, spell: string): Use | undefined =>
  usesOf(battle, who, 'action').find(({ cast }) => cast?.spell.id === spell);
const tileOf = (battle: Battle, who: Fighter, spell: string): HandUse | undefined =>
  handUsesOf(battle, who).find(({ name }) => name === spell);
const slotsGone = ({ used }: Fighter): number =>
  Object.entries(used).reduce((sum, [key, count]) => sum + (key.startsWith('slot:') ? count : 0), 0);

/** Has a caster spend its turns on a spell, going round the table after each but the last. */
function chant(battle: Battle, who: Fighter, spell: string, turns: number): Beat[] {
  return Array.from({ length: turns }, () => {
    const beats = perform(battle, who, useOf(battle, who, spell)!, { targets: ['b'] }, rolls());
    const over = endTurn(battle, who, rolls());
    return [...beats, ...over, ...beginTurn(battle, who, rolls())];
  }).flat();
}

describe('a spell that takes a minute to cast, in a fight', () => {
  it('takes the action of ten turns, holding on to it all along, and its slot as it is cast', () => {
    for (const edition of EDITIONS) {
      const { battle, a, b } = fight(edition, 'foresight');
      expect(tileOf(battle, a, 'foresight')).toMatchObject({ asks: 'nothing', chants: 10, isReady: true });
      const beats = chant(battle, a, 'foresight', 1);
      expect(beats).toContainEqual({ is: 'chant', who: 'a', spell: 'foresight', left: 9 });
      expect([a.holding, slotsGone(a), tileOf(battle, a, 'foresight')?.chants]).toEqual(['foresight', 0, 9]);
      chant(battle, a, 'foresight', 8);
      expect([a.holding, slotsGone(a), b.effects]).toEqual(['foresight', 0, []]);
      const last = tileOf(battle, a, 'foresight');
      expect([last?.asks, last?.chants]).toEqual(['ally', undefined]);
      chant(battle, a, 'foresight', 1);
      expect([a.holding, a.chant, slotsGone(a)]).toEqual([undefined, undefined, 1]);
      expect(b.effects.map(({ name }) => name)).toEqual(['foresight']);
    }
  });

  it('fails as a turn goes by without it, and has to be begun anew', () => {
    const { battle, a } = fight('5.1', 'foresight');
    chant(battle, a, 'foresight', 4);
    a.spent.action = true;
    expect(endTurn(battle, a, rolls())).toContainEqual({ is: 'lose', who: 'a', spell: 'foresight' });
    beginTurn(battle, a, rolls());
    expect([a.holding, slotsGone(a), tileOf(battle, a, 'foresight')?.chants]).toEqual([undefined, 0, 10]);
  });

  it('fails as its caster is hurt and cannot hold on to it, or can do nothing', () => {
    const { battle, a } = fight('5.1', 'foresight');
    chant(battle, a, 'foresight', 1);
    hurt(battle, a, [{ type: 'fire', amount: 5 }], { name: 'x', by: 'foe' }, rolls([15, 20]));
    expect(a.chant?.left).toBe(9);
    hurt(battle, a, [{ type: 'fire', amount: 5 }], { name: 'x', by: 'foe' }, rolls([1, 20]));
    expect([a.chant, a.holding, a.effects]).toEqual([undefined, undefined, []]);
    chant(battle, a, 'foresight', 1);
    bring(battle, a, { is: 'stunned', until: 'minute' }, { name: 'x', by: 'foe' });
    expect(a.chant).toBeUndefined();
  });

  it('takes the place of what its caster concentrated on, and is let go of as it is told to be', () => {
    const { battle, a, b } = fight('5.1', 'foresight', 'invisibility');
    perform(battle, a, useOf(battle, a, 'invisibility')!, { targets: ['b'] }, rolls());
    expect(b.effects.length).toBeGreaterThan(0);
    a.spent = freshTurn();
    chant(battle, a, 'foresight', 1);
    expect([b.effects, a.holding]).toEqual([[], 'foresight']);
    battle.turn = 'a';
    doByHand(battle, a, { key: HAND_UNHOLD }, rolls());
    expect([a.chant, a.holding]).toEqual([undefined, undefined]);
  });

  it('is left behind as the fight is over, and cast at once with none on', () => {
    const { battle, a } = fight('5.2.1', 'foresight');
    chant(battle, a, 'foresight', 2);
    clearAfterFight(battle.fighters);
    expect([a.chant, a.holding]).toEqual([undefined, undefined]);
    expect(useOf(...atLeisure(battle, a), 'foresight')?.chants).toBeUndefined();
  });

  it('has a spell of a bonus action beside it no more than any other by the older rules', () => {
    for (const [edition, isThere] of [
      ['5.1', false],
      ['5.2.1', true],
    ] as const) {
      const { battle, a } = fight(edition, 'foresight', 'healing-word');
      battle.turn = 'a';
      perform(battle, a, useOf(battle, a, 'foresight')!, {}, rolls());
      const word = usesOf(battle, a, 'bonus').some(({ cast }) => cast?.spell.id === 'healing-word');
      expect(word).toBe(isThere);
    }
  });

  it('is nothing one left to itself begins, but what it goes on with once begun', () => {
    const { battle, a } = fight('5.1', 'foresight');
    expect(bestAim(battle, a, useOf(battle, a, 'foresight')!, temperOf(a)).worth).toBe(0);
    chant(battle, a, 'foresight', 1);
    expect(bestAim(battle, a, useOf(battle, a, 'foresight')!, temperOf(a)).worth).toBeGreaterThan(0);
  });

  it('goes on out of the slot it was begun with alone', () => {
    const { battle, a } = fight('5.1', 'conjure-elemental');
    chant(battle, a, 'conjure-elemental', 3);
    const left = usesOf(battle, a, 'action')
      .filter(({ cast }) => cast?.spell.id === 'conjure-elemental')
      .map(({ cast, chants }) => [cast?.slot, chants]);
    expect(left.length).toBeGreaterThan(1);
    expect(left).toEqual(left.map(([slot], nth) => [slot, nth === 0 ? 7 : 10]));
  });

  it('is gone on with beside a spell out of a slot by the newer rules, spending none that turn', () => {
    const { battle, a } = fight('5.2.1', 'foresight', 'healing-word');
    const word = usesOf(battle, a, 'bonus').find(({ cast }) => cast?.spell.id === 'healing-word')!;
    perform(battle, a, word, { targets: ['b'] }, rolls([1, 4], [1, 4]));
    expect(useOf(battle, a, 'foresight')?.chants).toBe(10);
    a.chant = { spell: 'foresight', slot: 9, way: undefined, left: 1 };
    expect(useOf(battle, a, 'foresight')).toBeUndefined();
  });

  it('is cast on its last turn by one left to itself, though it concentrates on that spell', () => {
    const { battle, a } = fight('5.1', 'conjure-elemental');
    chant(battle, a, 'conjure-elemental', 9);
    const last = useOf(battle, a, 'conjure-elemental')!;
    expect(last.chants).toBeUndefined();
    expect(bestAim(battle, a, last, temperOf(a)).worth).toBeGreaterThan(0);
  });

  it('calls up what it calls, once it is cast', () => {
    const { battle, a } = fight('5.1', 'conjure-elemental');
    chant(battle, a, 'conjure-elemental', 9);
    expect(battle.fighters).toHaveLength(3);
    chant(battle, a, 'conjure-elemental', 1);
    expect(battle.fighters).toHaveLength(4);
    expect(a.holding).toBe('conjure-elemental');
  });
});
