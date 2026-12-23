import type { RunPouch } from '@axe/domain/adventure/run-pouch';
import { traderOf } from '@axe/domain/adventure/trade';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Pack } from '@axe/domain/rules5e/arming';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { type Ware, wareOf } from '@axe/domain/rules5e/wares';
import {
  buyable,
  comesTo,
  counted,
  sellable,
  silverable,
  silvering,
} from '@axe/features/dungeon-run/run-shop/shop-rows';
import { battleOf, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

const PACK: Pack = { weapons: [{ of: 'longsword', count: 1 }], ammo: { arrow: 27 }, silvered: { bolt: 4 } };

describe('the pages of a shop', () => {
  const rules = (edition: RulesEdition = '5.1') => ({ edition, spellOf: rulesShelf(edition).spellOf });
  const ware = (id: string): Ware => wareOf(id, '5.1', rules().spellOf)!;

  function trader(pouch: Partial<RunPouch> = {}, goods: Goods = {}, edition: RulesEdition = '5.1') {
    const creature = adventurerOf('fighter', 1, edition, { pack: PACK });
    const battle = battleOf([['a', creature, 5, 5]], { edition });
    battle.goods = goods;
    return traderOf({ gold: 10, items: {}, worn: {}, ...pouch }, battle, fighterIn(battle, 'a'), []);
  }

  it('sells as much as there is money for, or as could still be dragged along, whichever is less', () => {
    const light = { load: 0, most: 100 };
    expect(buyable(trader(), ware('crowbar'), light)).toEqual({ most: 5, step: 1 });
    expect(buyable(trader({ gold: 900 }), ware('crowbar'), light)).toEqual({ most: 40, step: 1 });
    expect(buyable(trader({ gold: 1 }), ware('crowbar'), light)).toEqual({ most: 0, step: 1, bar: 'poor' });
    expect(buyable(trader({ gold: 900 }), ware('crowbar'), { load: 197, most: 100 })).toEqual({
      most: 0,
      step: 1,
      bar: 'tooMuch',
    });
    expect(buyable(trader({ gold: 900 }), ware('crowbar'), { load: 195, most: 100 }).most).toBe(1);
  });

  it('takes things a lot at a time while there are as many, and kits whole alone', () => {
    expect(sellable(trader(), 'ammo/arrow', rules())).toEqual({ most: 27, step: 20 });
    expect(sellable(trader({}, { 'healers-kit': 23 }), 'healers-kit', rules())).toEqual({
      most: 20,
      step: 10,
      bar: 'used',
    });
    expect(sellable(trader({}, { crowbar: 2 }), 'crowbar', rules())).toEqual({ most: 2, step: 1 });
    expect(sellable(trader({}, { piton: 3 }), 'piton', rules())).toMatchObject({ most: 3, step: 1 });
  });

  it('silvers what is plain, by the older book alone', () => {
    expect(silverable(trader(), rules())).toEqual(['weapon/longsword', 'ammo/arrow']);
    expect(silverable(trader({}, {}, '5.2.1'), rules('5.2.1'))).toEqual([]);
    expect(silvering(trader(), 'ammo/arrow', rules())).toEqual({ most: 27, step: 10 });
    expect(silvering(trader(), 'weapon/longsword', rules())).toEqual({ most: 1, step: 1 });
  });

  it('tells what so many come to: their price, half of it as they are sold, and that of the silver', () => {
    expect(comesTo('buy', ware('crowbar'), 3)).toBe(600);
    expect(comesTo('sell', ware('crowbar'), 3)).toBe(300);
    expect(comesTo('silver', ware('ammo/arrow'), 11)).toBe(20000);
  });

  it('goes on to the next whole step, back to the one before, and to the last piece there is', () => {
    const arrows = { most: 27, step: 10 };
    expect([1, 10, 13, 20, 27].map((now) => counted(now, arrows, 1))).toEqual([10, 20, 20, 27, 27]);
    expect([27, 20, 13, 10].map((now) => counted(now, arrows, -1))).toEqual([20, 10, 10, 10]);
    expect(counted(1, { most: 4, step: 10 }, -1)).toBe(4);
  });
});
