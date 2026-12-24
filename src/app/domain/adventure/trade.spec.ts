import type { RunPouch } from '@axe/domain/adventure/run-pouch';
import {
  coinsTold,
  corrodedBeside,
  countHad,
  lotsPaidFor,
  readTrade,
  sellableOf,
  silverCost,
  thingsHad,
  type TradeAsked,
  traded,
  type Trader,
  traderOf,
  writeTrade,
} from '@axe/domain/adventure/trade';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Pack } from '@axe/domain/rules5e/arming';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { wareOf } from '@axe/domain/rules5e/wares';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const POUCH: RunPouch = { gold: 100, items: {}, worn: {} };
const PACK: Pack = { weapons: [{ of: 'longsword', count: 1 }], ammo: { arrow: 20 } };
const rules = (edition: RulesEdition = '5.1') => ({ edition, spellOf: rulesShelf(edition).spellOf });

/** A fighter with a pack, or somebody of a sheet of their own, before a shop with what the party has. */
function before(
  { edition = '5.1', pack = PACK, pouch = {}, goods = {}, own = false, worn = [] as string[] } = {} as Partial<{
    edition: RulesEdition;
    pack: Pack;
    pouch: Partial<RunPouch>;
    goods: Goods;
    own: boolean;
    worn: string[];
  }>,
  change: (battle: Battle, fighter: Fighter) => void = () => undefined
): Trader {
  const creature = own ? dummy() : adventurerOf('fighter', 1, edition, { pack });
  const battle = battleOf([['a', creature, 5, 5]], { edition });
  battle.goods = goods;
  const fighter = fighterIn(battle, 'a');
  change(battle, fighter);
  return traderOf({ ...POUCH, ...pouch }, battle, fighter, worn);
}

const buy = (id: string, count = 1): TradeAsked => ({ is: 'buy', count, id });
const sell = (id: string, count = 1): TradeAsked => ({ is: 'sell', count, id });
const goldOf = (trader: Trader | null) => [trader?.pouch.gold, trader?.pouch.change ?? 0];

describe('what is asked for in a shop', () => {
  it('is read as it was written, and nothing else is', () => {
    const asked: TradeAsked[] = [
      buy('magic/weapon-1/Light Crossbow', 2),
      sell('ammo/arrow', 7),
      { is: 'coins', count: -1500, id: '' },
      { is: 'silver', count: 1, id: 'weapon/dagger' },
    ];
    for (const one of asked) expect(readTrade(writeTrade(one))).toEqual(one);
    const nonsense = ['', 'buy', 'buy 1', 'buy 1 ', 'buy 0 rope', 'buy -1 rope', 'buy 1000 rope', 'steal 1 rope'];
    for (const one of [...nonsense, 'coins 5 rope', 'coins 0 ', 'buy 1.5 rope', 'coins 2000000000 '])
      expect(readTrade(one), one).toBeNull();
  });
});

describe('what is bought', () => {
  it('is paid for out of the pouch, to the copper, and comes into it', () => {
    const now = traded(before({ goods: { torch: 2 } }), buy('torch', 5), rules());
    expect([now?.pouch.goods, goldOf(now)]).toEqual([{ torch: 7 }, [99, 95]]);
    const whole = traded(now!, buy('torch', 95), rules());
    expect([whole?.pouch.goods, goldOf(whole)]).toEqual([{ torch: 102 }, [99, 0]]);
  });

  it('is not to be had for more than there is money', () => {
    expect(traded(before(), buy('plate'), rules())).toBeNull();
    expect(traded(before(), buy('weapon/longsword', 7), rules())).toBeNull();
    expect(traded(before(), buy('weapon/longsword', 6), rules())).not.toBeNull();
    expect(lotsPaidFor(POUCH, wareOf('weapon/longsword', '5.1', rules().spellOf)!)).toBe(6);
    expect(lotsPaidFor(POUCH, wareOf('mistletoe-focus', '5.1', rules().spellOf)!)).toBe(100);
  });

  it('is all that is in it for a pack, and as many as are sold together for the rest', () => {
    expect(traded(before(), buy('dungeoneers-pack'), rules())?.pouch.goods).toMatchObject({ piton: 10, crowbar: 1 });
    expect(traded(before(), buy('healers-kit', 2), rules())?.pouch.goods).toEqual({ 'healers-kit': 20 });
    expect(traded(before(), buy('material/ruby-dust', 2), rules())?.pouch.goods).toEqual({ 'material/ruby-dust': 100 });
    expect(traded(before(), buy('magic/potion-of-healing', 2), rules())?.pouch.items).toEqual({
      'potion-of-healing': 2,
    });
  });

  it('is among what one carries to fight with for a weapon and for ammunition, which are counted there', () => {
    const now = traded(traded(before(), buy('weapon/dagger', 2), rules())!, buy('ammo/arrow'), rules());
    expect(now?.pack).toEqual({ weapons: [PACK.weapons[0], { of: 'dagger', count: 2 }], ammo: { arrow: 40 } });
    expect(now?.pouch.goods).toEqual({});
    const own = traded(traded(before({ own: true }), buy('weapon/dagger', 2), rules())!, buy('ammo/arrow'), rules());
    expect([own?.pack, own?.pouch.goods]).toEqual([undefined, { 'weapon/dagger': 2, 'ammo/arrow': 20 }]);
  });

  it('is nothing the book has no price for, which whoever runs the adventure may hand over all the same', () => {
    expect(traded(before(), buy('eyebright'), rules())).toBeNull();
    const handed = traded(before(), { is: 'give', count: 3, id: 'eyebright' }, rules());
    expect([handed?.pouch.goods, goldOf(handed)]).toEqual([{ eyebright: 3 }, [100, 0]]);
    expect(traded(before(), { is: 'give', count: 1, id: 'plate' }, rules())?.pouch.goods).toEqual({ plate: 1 });
    expect(traded(before(), { is: 'give', count: 1, id: 'nonsense' }, rules())).toBeNull();
    expect(traded(before(), { is: 'give', count: 1, id: 'magic/nonsense' }, rules())).toBeNull();
    const cloak = traded(before(), { is: 'give', count: 1, id: 'magic/cloak-of-protection' }, rules());
    expect(cloak?.pouch.items).toEqual({ 'cloak-of-protection': 1 });
  });

  it('takes the place of a weapon that has corroded', () => {
    const spoiled = before({}, (_, fighter) => (fighter.corroded = { weapons: { Longsword: 2 }, shield: 1 }));
    expect(traded(spoiled, buy('weapon/longsword'), rules())?.pack?.weapons).toEqual([{ of: 'longsword', count: 1 }]);
    expect(traded(before(), buy('weapon/longsword'), rules())?.pack?.weapons).toEqual([{ of: 'longsword', count: 2 }]);
    expect(corrodedBeside({ weapons: { Longsword: 2, Dagger: 1 }, shield: 1 }, 'longsword')).toEqual({
      weapons: { Dagger: 1 },
      shield: 1,
    });
    expect(corrodedBeside({ weapons: { Longsword: 2 } }, 'longsword')).toBeUndefined();
  });
});

describe('what is sold', () => {
  it('goes for half of what it costs, and for all of it where it is a gem', () => {
    const trader = before({ goods: { rope: 2, 'material/diamond/300': 1 } });
    const now = traded(trader, sell('rope', 2), rules());
    expect([now?.pouch.goods, goldOf(now)]).toEqual([{ 'material/diamond/300': 1 }, [101, 0]]);
    expect(goldOf(traded(trader, sell('material/diamond/300'), rules()))).toEqual([400, 0]);
    const armed = traded(trader, sell('weapon/longsword'), rules());
    expect([armed?.pack?.weapons, goldOf(armed)]).toEqual([[], [107, 50]]);
    expect(traded(trader, sell('ammo/arrow', 8), rules())?.pack?.ammo).toEqual({ arrow: 12 });
  });

  it('is no more than there is', () => {
    const trader = before({ goods: { rope: 1 } });
    expect(traded(trader, sell('rope', 2), rules())).toBeNull();
    expect(traded(trader, sell('torch'), rules())).toBeNull();
    expect(traded(trader, sell('weapon/dagger'), rules())).toBeNull();
  });

  it('is counted as it is left of ammunition that was shot', () => {
    const shot = before({}, (_, fighter) => (fighter.quiver = { arrow: 5 }));
    expect(countHad(shot, 'ammo/arrow')).toBe(5);
    expect(traded(shot, buy('ammo/arrow'), rules())?.pack?.ammo).toEqual({ arrow: 25 });
    expect(traded(shot, sell('ammo/arrow', 6), rules())).toBeNull();
    const spent = before({}, (_, fighter) => (fighter.quiver = { arrow: 0 }));
    expect([countHad(spent, 'ammo/arrow'), thingsHad(spent)]).toEqual([0, ['weapon/longsword']]);
  });

  it('is none of the armour or the shield somebody has on that is magic, whose kind their pack does not have', () => {
    const pack: Pack = { ...PACK, armour: 'plate', shield: true };
    const packOf = (worn: string[]) => before({ pack, worn }).pack;
    expect(packOf([])).toMatchObject({ armour: 'plate', shield: true });
    expect(packOf(['armour-1/plate'])).toMatchObject({ shield: true });
    expect(packOf(['armour-1/plate', 'shield-1'])).toEqual(PACK);
  });

  it('is told why it is not to be sold', () => {
    const of = (trader: Trader, id: string, edition: RulesEdition = '5.1') => sellableOf(trader, id, rules(edition));
    const kit = before({ goods: { 'healers-kit': 13, 'alms-box': 1 } });
    expect(of(kit, 'healers-kit')).toEqual({ count: 10, bar: 'used' });
    expect(traded(kit, sell('healers-kit', 5), rules())).toBeNull();
    expect(goldOf(traded(kit, sell('healers-kit', 10), rules()))).toEqual([102, 50]);
    expect(of(kit, 'alms-box')).toEqual({ count: 0, bar: 'priceless' });
    const spoiled = before({}, (_, fighter) => (fighter.corroded = { weapons: { Longsword: 2 } }));
    expect(of(spoiled, 'weapon/longsword')).toEqual({ count: 0, bar: 'spoiled' });
    const lying = before({}, (battle) => (battle.dropped = [{ who: 'a', name: 'Longsword', at: 5 }]));
    expect(of(lying, 'weapon/longsword')).toEqual({ count: 0, bar: 'away' });
    const enchanted = before({ worn: ['weapon-1/Longsword'] });
    expect(of(enchanted, 'weapon/longsword')).toEqual({ count: 0, bar: 'enchanted' });
  });

  it('is of what is magic only what is known, whole and lets go of whoever has it', () => {
    const items = { '?weapon-1/Longsword': 1, 'wand-of-magic-missiles': 2, '~potion-of-speed': 1 };
    const kept = { 'wand-of-magic-missiles': [{ charges: { used: 3 } }] };
    const trader = before({ edition: '5.2.1', pouch: { items, kept, cursed: { b: ['potion-of-speed'] } } });
    const of = (id: string) => sellableOf(trader, `magic/${id}`, rules('5.2.1'));
    expect(of('wand-of-magic-missiles')).toEqual({ count: 1, bar: 'used' });
    expect(of('~potion-of-speed')).toEqual({ count: 0, bar: 'cursed' });
    expect(of('?weapon-1/Longsword')).toEqual({ count: 0, bar: 'unknown' });
    expect(thingsHad(trader)).toContain('magic/wand-of-magic-missiles');
    expect(goldOf(traded(trader, sell('magic/wand-of-magic-missiles'), rules('5.2.1')))).toEqual([300, 0]);
  });

  it('is none of what holds somebody or lies about for as long as it does', () => {
    const net = before({ edition: '5.2.1', goods: { net: 2 } }, (_, fighter) =>
      fighter.effects.push({ name: 'gear/net/throw', from: 'a' })
    );
    expect(sellableOf(net, 'net', rules('5.2.1'))).toEqual({ count: 1, bar: 'away' });
  });
});

describe('animals', () => {
  it('are paid for and counted by themselves, out of the goods', () => {
    const now = traded(before({ goods: { rope: 1 } }), buy('mount/mule', 2), rules());
    expect([now?.animals, now?.pouch.goods, goldOf(now)]).toEqual([{ 'mount/mule': 2 }, { rope: 1 }, [84, 0]]);
    expect([countHad(now!, 'mount/mule'), countHad(now!, 'mount/pony')]).toEqual([2, 0]);
    expect(thingsHad(now!)).toContain('mount/mule');
  });

  it('are sold for half, no more of them than are free to go', () => {
    const trader = { ...before(), animals: { 'mount/mule': 3 }, free: { 'mount/mule': 1 } };
    expect(sellableOf(trader, 'mount/mule', rules())).toEqual({ count: 1, bar: 'away' });
    const now = traded(trader, sell('mount/mule'), rules());
    expect([now?.animals, goldOf(now)]).toEqual([{ 'mount/mule': 2 }, [104, 0]]);
    expect(traded(trader, sell('mount/mule', 2), rules())).toBeNull();
    expect(traded(before(), sell('mount/mule'), rules())).toBeNull();
  });
});

describe('silver', () => {
  const silver = (id: string, count = 1): TradeAsked => ({ is: 'silver', count, id });

  it('is put on a weapon, or on ten pieces of ammunition, for a hundred pieces of gold by the older book', () => {
    const now = traded(before(), silver('weapon/longsword'), rules());
    expect([now?.pack?.weapons, goldOf(now)]).toEqual([[{ of: 'longsword', count: 1, metal: 'silvered' }], [0, 0]]);
    expect(traded(now!, silver('weapon/longsword'), rules())).toBeNull();
    const shots = traded(before(), silver('ammo/arrow', 10), rules());
    expect(shots?.pack).toMatchObject({ ammo: { arrow: 10 }, silvered: { arrow: 10 } });
    const rich = { pouch: { gold: 1000 } };
    expect(traded(before(rich), silver('weapon/longsword', 2), rules())).toBeNull();
    const eaten = before(rich, (_, fighter) => (fighter.corroded = { weapons: { Longsword: 2 } }));
    expect(traded(eaten, silver('weapon/longsword'), rules())).toBeNull();
    expect([silverCost('ammo/arrow', 11), silverCost('weapon/dagger', 2)]).toEqual([20_000, 20_000]);
  });

  it('is not put on what has it already, nor on anything by the newer book', () => {
    const rich = before({ pouch: { gold: 1000 } });
    const once = traded(rich, silver('weapon/longsword'), rules())!;
    expect(traded(once, silver('weapon/silvered/longsword'), rules())).toBeNull();
    expect(traded(rich, silver('rope'), rules())).toBeNull();
    expect(
      traded(before({ edition: '5.2.1', pouch: { gold: 1000 } }), silver('weapon/longsword'), rules('5.2.1'))
    ).toBeNull();
  });

  it('is on what is sold again, for half of all it cost', () => {
    const trader = before({ pack: { weapons: [{ of: 'dagger', count: 1, metal: 'silvered' }] } });
    expect(thingsHad(trader)).toEqual(['weapon/silvered/dagger']);
    expect(goldOf(traded(trader, sell('weapon/silvered/dagger'), rules()))).toEqual([151, 0]);
  });
});

describe('money', () => {
  it('is given and taken by whoever runs the adventure, but no more than there is', () => {
    expect(goldOf(traded(before(), { is: 'coins', count: 1550, id: '' }, rules()))).toEqual([115, 50]);
    expect(goldOf(traded(before(), { is: 'coins', count: -10_000, id: '' }, rules()))).toEqual([0, 0]);
    expect(traded(before(), { is: 'coins', count: -10_001, id: '' }, rules())).toBeNull();
  });

  it('is told in gold, silver and copper', () => {
    expect(coinsTold(31_242)).toEqual({ gold: 312, silver: 4, copper: 2 });
  });
});
