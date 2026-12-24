import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import { type Creature, RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import {
  LOOSE_STUFFS,
  materialBehind,
  materialId,
  type MaterialNeeded,
  materialsOf,
  materialsWanted,
  setAside,
  spellsWithMaterials,
} from '@axe/domain/rules5e/spell-materials';
import { rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

describe.each(RULES_EDITIONS)('the materials of spells that have a price, %s', (edition) => {
  const { spells } = rulesShelf(edition);

  it('are told of for spells of the book alone, each of which takes such a material', () => {
    for (const id of spellsWithMaterials(edition)) {
      if (materialsOf(edition, id).length < 1) continue;
      expect(spells.find((one) => one.id === id)?.material, id).toBe('costly');
    }
  });

  it('come to what the book has the spell use up', () => {
    const other = new Set(['instant-summons', 'gentle-repose']);
    for (const { id, consumes = 0 } of spells) {
      const used = materialsOf(edition, id).filter((one) => one.used);
      const sum = used.reduce((all, { gp, count = 1 }) => all + gp * count, 0);
      if (!other.has(id)) expect([id, sum]).toEqual([id, consumes]);
    }
  });

  it('leave out no spell but those the price of whose material the book does not tell', () => {
    const untold = edition === '5.1' ? ['protection-from-evil-and-good'] : ['true-strike'];
    const costly = spells.filter(({ material }) => material === 'costly').map(({ id }) => id);
    expect(costly.filter((id) => materialsOf(edition, id).length < 1)).toEqual(untold);
  });
});

describe('what is taken out of the goods of a party for a material', () => {
  const take = (goods: Goods, need: MaterialNeeded, times?: number) => setAside(goods, need, times);

  it('is the cheapest piece that is worth enough, and none where none is', () => {
    const goods = { 'material/diamond/50': 3, 'material/diamond/500': 1, 'material/diamond/1000': 1 };
    expect(take(goods, { stuff: 'diamond', gp: 300 })).toEqual({ 'material/diamond/500': 1 });
    expect(take(goods, { stuff: 'diamond', gp: 1000 })).toEqual({ 'material/diamond/1000': 1 });
    expect(take(goods, { stuff: 'diamond', gp: 1001 })).toBeUndefined();
    expect(take(goods, { stuff: 'pearl', gp: 1 })).toBeUndefined();
  });

  it('is as many pieces as are asked for, each worth enough', () => {
    const goods = { 'material/platinum-ring/50': 3 };
    const rings: MaterialNeeded = { stuff: 'platinum-ring', gp: 50, count: 2 };
    expect(take(goods, rings)).toEqual({ 'material/platinum-ring/50': 2 });
    expect(take(goods, rings, 2)).toBeUndefined();
  });

  it('is several pieces that are worth it together, the dearest first, only where they may be', () => {
    const goods = { 'material/diamond/50': 9, 'material/diamond/200': 1 };
    const together: MaterialNeeded = { stuff: 'diamond', gp: 300, together: true };
    expect(take(goods, together)).toEqual({ 'material/diamond/200': 1, 'material/diamond/50': 2 });
    expect(take({ 'material/diamond/50': 5 }, together)).toBeUndefined();
    expect(take(goods, { stuff: 'diamond', gp: 300 })).toBeUndefined();
    expect(take({ ...goods, 'material/diamond/500': 1 }, together)).toEqual({ 'material/diamond/500': 1 });
  });

  it('is so much of what is counted by its worth', () => {
    expect(take({ 'material/ruby-dust': 60 }, { stuff: 'ruby-dust', gp: 50 })).toEqual({ 'material/ruby-dust': 50 });
    expect(take({ 'material/ruby-dust': 49 }, { stuff: 'ruby-dust', gp: 50 })).toBeUndefined();
  });

  it('is a thing the books sell where that is what the spell takes, any of the holy symbols for one', () => {
    expect(take({ 'holy-water': 2 }, { stuff: 'holy-water', gp: 25 })).toEqual({ 'holy-water': 1 });
    expect(take({}, { stuff: 'ink', gp: 10 })).toBeUndefined();
    expect(take({ 'holy-emblem': 1 }, { stuff: 'holy-symbol', gp: 5 })).toEqual({ 'holy-emblem': 1 });
    expect(take({ rope: 1 }, { stuff: 'holy-symbol', gp: 5 })).toBeUndefined();
    expect(take({}, { stuff: 'coins', gp: 0.02 })).toEqual({});
  });
});

describe('what a material goes by', () => {
  it('tells what it is of and what a piece of it is worth', () => {
    expect(materialBehind(materialId('diamond', 300))).toEqual({ stuff: 'diamond', gp: 300 });
    for (const stuff of LOOSE_STUFFS) expect(materialBehind(materialId(stuff, 40))).toEqual({ stuff, gp: 1 });
    for (const id of ['rope', 'material/diamond', 'material/diamond/0', 'material/ruby-dust/5', 'material/tin/5']) {
      expect(materialBehind(id), id).toBeUndefined();
    }
  });

  it('is told of by the spells of some people that take it', () => {
    const cleric = adventurerOf('cleric', 9, '5.2.1');
    const known = ['revivify', 'divination', 'augury', 'bless'].map((spell) => ({ spell }));
    const one = { ...cleric, actions: [{ kind: 'spells', name: 'x', text: '', spells: known }] } as Creature;
    const wanted = materialsWanted('5.2.1', [one, one], rulesShelf('5.2.1').spellOf);
    expect(Object.fromEntries(wanted)).toEqual({
      'material/diamond/300': ['revivify'],
      'material/fine-incense': ['divination'],
      'material/diviners-tokens/25': ['augury'],
    });
  });
});
