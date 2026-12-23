import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 40;
const at = (col: number, row: number): number => row * COLS + col;

type Placed = readonly [id: string, over: Partial<Creature>, col: number, row: number];

/** One who casts a spell from the west, and whoever is about. */
function fight(edition: RulesEdition, spell: string, whom: readonly Placed[], slot = 1): Battle {
  return battleOf(
    [
      ['a', casterOf({ [spell]: slot }, { hp: 90 }), 10, 10],
      ...whom.map(([id, over, col, row]) => [id, dummy(over), col, row] as const),
    ],
    { edition, ground: openGround(COLS, 20) }
  );
}

const useOf = (battle: Battle, spell: string): Use =>
  usesOf(battle, fighterIn(battle, 'a'), 'action').find(({ cast }) => cast?.spell.id === spell)!;

function cast(battle: Battle, spell: string, cell: number, dice: Draw): Beat[] {
  battle.turn = 'a';
  return perform(battle, fighterIn(battle, 'a'), useOf(battle, spell), { at: cell }, dice);
}

const under = (battle: Battle, is: 'blinded' | 'unconscious'): string[] =>
  battle.fighters.filter((one: Fighter) => hasCondition(one, is)).map(({ id }) => id);

describe('a dazzle of colours that takes so many hit points, by the older rules', () => {
  const ROW: readonly Placed[] = [
    ['foe', { hp: 20 }, 12, 10],
    ['foe2', { hp: 5 }, 13, 10],
    ['foe3', { hp: 12 }, 13, 11],
  ];

  it('blinds the weakest first till its caster’s next turn begins, and stops at the first it has too few for', () => {
    const battle = fight('5.1', 'color-spray', ROW);
    const beats = cast(battle, 'color-spray', at(12, 10), rolls(...Array.from({ length: 6 }, () => [3, 10] as const)));
    expect(beats.some(({ is }) => is === 'save')).toBe(false);
    expect(under(battle, 'blinded')).toEqual(['foe2', 'foe3']);
    endTurn(battle, fighterIn(battle, 'a'), rolls());
    expect(under(battle, 'blinded')).toEqual(['foe2', 'foe3']);
    battle.round++;
    beginTurn(battle, fighterIn(battle, 'a'), rolls());
    expect(under(battle, 'blinded')).toEqual([]);
  });

  it('takes two dice more for each level of its slot, and a friend like anybody else', () => {
    const battle = fight('5.1', 'color-spray', [...ROW, ['b', { hp: 9 }, 12, 9]], 3);
    const dice = Array.from({ length: 10 }, () => [4, 10] as const);
    cast(battle, 'color-spray', at(12, 10), rolls(...dice));
    expect(under(battle, 'blinded')).toEqual(['foe2', 'foe3', 'b']);
  });

  it('passes over whoever is unconscious or sees nothing, as if they were not there', () => {
    const battle = fight('5.1', 'color-spray', [
      ...ROW,
      ['foe4', { hp: 4, conditionImmune: ['blinded'], senses: { blindsight: 60 } }, 12, 11],
      ['foe5', { hp: 3 }, 12, 9],
      ['foe6', { hp: 3 }, 13, 9],
    ]);
    fighterIn(battle, 'foe5').effects.push({ name: 'x', from: 'a', condition: 'unconscious' });
    fighterIn(battle, 'foe6').effects.push({ name: 'x', from: 'a', condition: 'blinded' });
    cast(battle, 'color-spray', at(12, 10), rolls([10, 10], [3, 10], [1, 10], [1, 10], [1, 10], [1, 10]));
    expect(under(battle, 'blinded').filter((id) => id !== 'foe6')).toEqual(['foe2', 'foe3']);
  });

  it('is a save by the newer rules', () => {
    const battle = fight('5.2.1', 'color-spray', ROW);
    const beats = cast(battle, 'color-spray', at(12, 10), rolls([1, 20], [1, 20], [20, 20]));
    expect(beats.filter(({ is }) => is === 'save')).toHaveLength(3);
    expect(under(battle, 'blinded')).toHaveLength(2);
  });

  it('is turned where it takes the most of the foes, one left to itself has it, and on nobody of its own side', () => {
    const battle = fight('5.1', 'color-spray', [...ROW, ['b', { hp: 6 }, 7, 10], ['foe4', { hp: 6 }, 7, 9]]);
    const a = fighterIn(battle, 'a');
    const { worth, aim } = bestAim(battle, a, useOf(battle, 'color-spray'), temperOf(a));
    expect(worth).toBeGreaterThan(0);
    perform(battle, a, useOf(battle, 'color-spray'), aim, rolls(...Array.from({ length: 6 }, () => [10, 10] as const)));
    expect(under(battle, 'blinded')).toEqual(['foe', 'foe2', 'foe3']);
    expect(handUsesOf(battle, a).find(({ name }) => name === 'color-spray')?.asks).toBe('place');
  });
});

describe('the older sleep', () => {
  it('passes over the undead, whoever nothing charms, and whoever sleeps already', () => {
    const battle = fight('5.1', 'sleep', [
      ['foe', { hp: 3, type: 'undead' }, 20, 10],
      ['foe2', { hp: 4, conditionImmune: ['charmed'] }, 21, 10],
      ['foe3', { hp: 6 }, 20, 11],
      ['foe4', { hp: 5 }, 21, 11],
    ]);
    fighterIn(battle, 'foe4').effects.push({ name: 'x', from: 'a', condition: 'unconscious' });
    const one = fighterIn(battle, 'a');
    const { worth } = bestAim(battle, one, useOf(battle, 'sleep'), temperOf(one));
    expect(worth).toBeGreaterThan(0);
    cast(battle, 'sleep', at(20, 10), rolls([2, 8], [1, 8], [1, 8], [1, 8], [1, 8]));
    expect(under(battle, 'unconscious')).toEqual(['foe3', 'foe4']);
  });
});
