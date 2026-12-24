import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { footprintOf, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { strike } from '@axe/domain/rules5e/blows';
import { bestPlan, temperOf } from '@axe/domain/rules5e/choose';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { growInto, grownOf } from '@axe/domain/rules5e/growing';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import { endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { does, met, useOf } from '@axe/testing/rules5e-met';

const COLS = 20;
const duergar = rulesShelf('5.1').monster('duergar');
const blowOf = ({ creature }: Pick<Fighter, 'creature'>, name: string): AttackAction =>
  creature.actions!.find((one): one is AttackAction => one.name === name && one.kind === 'attack')!;
const diceOf = (fighter: Pick<Fighter, 'creature'>, name: string): string[] =>
  blowOf(fighter, name).hit!.damage!.map(({ dice }) => dice);

describe('a duergar that enlarges itself', () => {
  it('is a size larger, its weapons dealing twice their dice, once a rest', () => {
    const at = met('5.1', 'duergar');
    expect([diceOf(at.foe, 'War Pick'), diceOf(at.foe, 'Javelin')]).toEqual([['1d8+2'], ['1d6+2']]);
    const beats = does(at, 'Enlarge');
    expect(beats).toContainEqual({ is: 'grow', who: 'foe', span: 2 });
    expect([at.foe.creature.size, at.foe.span, footprintOf(at.battle.ground.grid, at.foe).length]).toEqual([
      'large',
      2,
      4,
    ]);
    expect([diceOf(at.foe, 'War Pick'), diceOf(at.foe, 'Javelin')]).toEqual([['2d8+2'], ['2d6+2']]);
    const hit = strike(at.battle, at.foe, blowOf(at.foe, 'War Pick'), at.a, rolls([15, 20], [8, 8], [8, 8]));
    expect(dealtTo(hit, 'a')).toEqual({ piercing: 18 });
    expect(useOf(at, 'Enlarge')).toBeUndefined();
  });

  it('is seen again by it, and as it was before once that is over', () => {
    const at = met('5.1', 'duergar');
    does(at, 'Invisibility');
    expect(at.foe.holding).toBe('Invisibility');
    does(at, 'Enlarge');
    expect([at.foe.holding, at.foe.effects.some(({ condition }) => condition === 'invisible')]).toEqual([
      undefined,
      false,
    ]);
    const cell = at.foe.at;
    at.foe.effects.push({ name: 'x', from: 'a', condition: 'poisoned' });
    dropEffects(at.foe, ({ name }) => name === 'x');
    expect(at.foe.span).toBe(2);
    const beats = dropEffects(at.foe, ({ boon }) => boon?.grows !== undefined);
    expect(beats).toContainEqual({ is: 'grow', who: 'foe', span: 1 });
    expect([at.foe.creature, at.foe.span, at.foe.at, at.foe.ungrown]).toEqual([duergar, 1, cell, undefined]);
  });

  it('is so for a minute', () => {
    const at = met('5.1', 'duergar', { ac: 30 });
    does(at, 'Enlarge');
    for (let turn = 1; turn <= 10; turn++) endTurn(at.battle, at.foe, rolls());
    expect(at.foe.span).toBe(2);
    endTurn(at.battle, at.foe, rolls());
    expect(at.foe.span).toBe(1);
  });

  it('takes room where there is some about it, and stays as large as it was where there is none', () => {
    const shut = (open: readonly number[]): Battle => {
      const ground = openGround(COLS, COLS);
      ground.cells.fill(GROUND.solid);
      for (const cell of open) ground.cells[cell] = 0;
      return battleOf(
        [
          ['foe', duergar, 8, 5],
          ['a', dummy(), 1, 1],
        ],
        { edition: '5.1', ground }
      );
    };
    const grows = (battle: Battle): Fighter => {
      const foe = fighterIn(battle, 'foe');
      does({ battle, foe, a: foe, friend: foe }, 'Enlarge');
      return foe;
    };
    const cell = 5 * COLS + 8;
    const back = grows(shut([cell, cell - 1, cell - COLS, cell - COLS - 1]));
    expect([back.span, back.at]).toEqual([2, cell - COLS - 1]);
    const tight = grows(shut([cell, cell + 1]));
    expect([tight.span, tight.at, tight.creature.size]).toEqual([1, cell, 'medium']);
    expect(diceOf(tight, 'War Pick')).toEqual(['2d8+2']);
    dropEffects(tight, ({ boon }) => boon?.grows !== undefined);
    expect(diceOf(tight, 'War Pick')).toEqual(['1d8+2']);
  });

  it('takes no room that somebody is in', () => {
    const ground = openGround(COLS, COLS);
    ground.cells.fill(GROUND.solid);
    for (const cell of [108, 109, 128, 129]) ground.cells[cell] = 0;
    const battle = battleOf(
      [
        ['foe', duergar, 8, 5],
        ['a', dummy(), 9, 6],
      ],
      { edition: '5.1', ground }
    );
    const foe = fighterIn(battle, 'foe');
    does({ battle, foe, a: fighterIn(battle, 'a'), friend: foe }, 'Enlarge');
    expect([foe.span, foe.at]).toEqual([1, 108]);
  });

  it('has the blows by its strength alone grow, and none that is no weapon', () => {
    const bow = { ...blowOf({ creature: duergar }, 'Javelin'), name: 'Longbow', by: 'dex' as const };
    const bite = { ...blowOf({ creature: duergar }, 'War Pick'), name: 'Bite' };
    const creature = { ...duergar, actions: [bow, bite] };
    expect(diceOf({ creature: grownOf(creature, '5.1', true) }, 'Longbow')).toEqual(['1d6+2']);
    expect(diceOf({ creature: grownOf(creature, '5.1', true) }, 'Bite')).toEqual(['1d8+2']);
  });

  it('is as large again when a fight kept is read', () => {
    const at = met('5.1', 'duergar');
    does(at, 'Enlarge');
    const read: Fighter = { ...at.foe, creature: duergar, span: 1, ungrown: undefined };
    growInto(read, '5.1');
    expect([read.span, read.creature.size, diceOf(read, 'War Pick')]).toEqual([2, 'large', ['2d8+2']]);
    growInto(read, '5.1');
    expect(diceOf(read, 'War Pick')).toEqual(['2d8+2']);
  });

  it('does so of its own accord before it strikes', () => {
    const at = met('5.1', 'duergar');
    expect(bestPlan(at.battle, at.foe, 'action', 25, temperOf(at.foe))?.use.action.name).toBe('Enlarge');
  });
});
