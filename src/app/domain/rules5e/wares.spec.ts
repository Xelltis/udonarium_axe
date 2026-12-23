import { MARKETS } from '@axe/domain/adventure/run-records';
import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { carriedAtMost } from '@axe/domain/rules5e/burdens';
import { RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { materialBehind, spellsWithMaterials } from '@axe/domain/rules5e/spell-materials';
import {
  ammoBehind,
  ammoWare,
  animalBehind,
  type AnimalId,
  animalSheetOf,
  animalWare,
  magicBehind,
  magicWare,
  type Market,
  soldFor,
  type Ware,
  WARE_SHELVES,
  wareOf,
  waresOf,
  weaponBehind,
  weaponWare,
  weightFor,
} from '@axe/domain/rules5e/wares';
import { battleOf, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const GP = 100;
const spellsOf = (edition: RulesEdition) => rulesShelf(edition).spells;
const ware = (id: string, edition: RulesEdition = '5.2.1'): Ware | undefined =>
  wareOf(id, edition, (spell) => rulesShelf(edition).spellOf(spell));
const stock = (
  edition: RulesEdition,
  market: Market = 'town',
  roles: readonly AdventurerRole[] = ['fighter', 'wizard', 'cleric']
) =>
  waresOf({ edition, market, spells: spellsOf(edition), party: roles.map((role) => adventurerOf(role, 5, edition)) });
const idsOf = (wares: readonly Ware[], shelf: Ware['shelf']): string[] =>
  wares.filter((one) => one.shelf === shelf).map(({ id }) => id);

describe('what weapons and ammunition go by among the wares', () => {
  it('is read as it was written, plain or silvered, and nothing else is', () => {
    expect([weaponWare('dagger'), weaponWare('longsword', true)]).toEqual([
      'weapon/dagger',
      'weapon/silvered/longsword',
    ]);
    expect(weaponBehind('weapon/dagger')).toEqual({ of: 'dagger', isSilvered: false });
    expect(weaponBehind('weapon/silvered/longsword')).toEqual({ of: 'longsword', isSilvered: true });
    expect([ammoWare('arrow'), ammoWare('bolt', true)]).toEqual(['ammo/arrow', 'ammo/silvered/bolt']);
    expect(ammoBehind('ammo/silvered/bolt')).toEqual({ kind: 'bolt', isSilvered: true });
    for (const id of ['dagger', 'weapon/spoon', 'weapon/silvered/', 'ammo/dagger'])
      expect([weaponBehind(id), ammoBehind(id)], id).toEqual([undefined, undefined]);
    expect(magicBehind(magicWare('spell-scroll/fireball'))).toBe('spell-scroll/fireball');
    expect(magicBehind('potion-of-healing')).toBeUndefined();
  });
});

describe('what a thing costs and weighs', () => {
  it('is what the tables of the books say', () => {
    expect(ware('weapon/longsword')).toMatchObject({ shelf: 'weapon', cost: 15 * GP, weight: 3, lot: 1 });
    expect(ware('weapon/club')?.cost).toBe(10);
    expect(ware('ammo/arrow')).toMatchObject({ shelf: 'ammo', cost: GP, weight: 1, lot: 20 });
    expect(ware('ammo/bullet')).toMatchObject({ cost: 3 * GP, weight: 2, lot: 10 });
    expect(ware('plate')).toMatchObject({ shelf: 'armour', cost: 1500 * GP, weight: 65 });
    expect(ware('healers-kit')).toMatchObject({ shelf: 'gear', cost: 5 * GP, weight: 3, lot: 10, least: 10 });
    expect(ware('iron-spikes')).toMatchObject({ cost: GP, lot: 10, least: 1 });
    expect(ware('lamp')).toMatchObject({ shelf: 'gear' });
  });

  it('has silver on a weapon or on ammunition by the older book alone', () => {
    expect(ware('weapon/silvered/dagger', '5.1')?.cost).toBe(102 * GP);
    expect(ware('ammo/silvered/arrow', '5.1')?.cost).toBe(201 * GP);
    expect([ware('weapon/silvered/dagger'), ware('ammo/silvered/arrow')]).toEqual([undefined, undefined]);
  });

  it('is nothing for what a book has no price for', () => {
    expect([ware('ammo/bullet', '5.1'), ware('weapon/musket', '5.1')]).toEqual([undefined, undefined]);
    expect(['alms-box', 'eyebright', 'nonsense', 'magic/nonsense'].map((id) => ware(id))).toEqual(
      Array(4).fill(undefined)
    );
    expect(ware('magic/spell-scroll/nonsense')).toBeUndefined();
    expect(ware('magic/restorative-ointment')).toBeUndefined();
  });

  it('sells what is counted by its worth in as much as goes into all that spells ask of it', () => {
    const lots = Object.fromEntries(
      ['fine-incense', 'ruby-dust', 'diamond-dust', 'gold-dust'].map((stuff) => {
        const { cost, lot } = ware(`material/${stuff}`)!;
        return [stuff, [cost, lot]];
      })
    );
    expect(lots).toEqual({
      'fine-incense': [5 * GP, 5],
      'ruby-dust': [50 * GP, 50],
      'diamond-dust': [25 * GP, 25],
      'gold-dust': [25 * GP, 25],
    });
    expect(ware('material/diamond/300')).toMatchObject({
      shelf: 'spell',
      cost: 300 * GP,
      lot: 1,
      whole: true,
      weight: 0,
    });
    expect(ware('material/silver-bar/100')?.weight).toBe(20);
    expect(ware('material/gold-dust')?.weight).toBe(0.5);
  });

  it('is for what is magic told by how hard that is to come by, in the newer book alone', () => {
    const costs = (...ids: string[]) => ids.map((id) => (ware(magicWare(id))?.cost ?? NaN) / GP);
    expect(costs('potion-of-healing', 'potion-of-greater-healing', 'potion-of-speed')).toEqual([50, 200, 20_000]);
    expect(costs('spell-scroll/fire-bolt', 'spell-scroll/fireball', 'spell-scroll/wish')).toEqual([30, 300, 100_000]);
    expect(costs('weapon-1/Longsword', 'weapon-2/Longsword', 'armour-1')).toEqual([415, 4015, 4000]);
    expect(costs('shield-1')).toEqual([410]);
    expect(ware(magicWare('ammunition-1/arrow'))).toMatchObject({
      cost: 200 * GP,
      lot: 10,
      weight: 0.5,
      shelf: 'potion',
    });
    expect(costs('necklace-of-fireballs', 'bead-of-force')).toEqual([4000, 2000]);
    const older = ['potion-of-healing', 'potion-of-greater-healing', 'spell-scroll/fireball', 'weapon-1/Longsword'];
    expect(older.map((id) => ware(magicWare(id), '5.1')?.cost)).toEqual([50 * GP, undefined, undefined, undefined]);
  });

  it('weighs what is magic as the plain thing it is made of', () => {
    const weights = ['potion-of-healing', 'weapon-1/Longsword', 'shield-1', 'staff-of-healing', 'ring-of-protection'];
    expect(weights.map((id) => ware(magicWare(id))?.weight)).toEqual([0.5, 3, 6, 4, 0]);
  });
});

describe.each(RULES_EDITIONS)('what a shop has by the %s rules', (edition) => {
  it('is on every shelf, each thing once, with a price', () => {
    const wares = stock(edition);
    expect(new Set(wares.map(({ shelf }) => shelf))).toEqual(
      new Set(WARE_SHELVES.filter((shelf) => edition === '5.2.1' || shelf !== 'magic'))
    );
    expect(new Set(wares.map(({ id }) => id)).size).toBe(wares.length);
    expect(wares.filter(({ cost, lot }) => !(cost >= 0) || !(lot >= 1))).toEqual([]);
    expect(wares.map(({ shelf }) => WARE_SHELVES.indexOf(shelf))).toEqual(
      wares.map(({ shelf }) => WARE_SHELVES.indexOf(shelf)).sort((a, b) => a - b)
    );
  });

  it('is every material a spell takes with a price told of it', () => {
    const ids = idsOf(stock(edition), 'spell').filter((id) => materialBehind(id));
    expect(ids.length).toBeGreaterThan(20);
    expect(spellsWithMaterials(edition).length).toBeGreaterThan(20);
    expect(ids).toContain('material/diamond/300');
    expect(ids).toContain('material/diamond-dust');
  });
});

describe('what magic a shop has', () => {
  it('is by the older book the weakest potion of healing alone, however large the place', () => {
    for (const market of MARKETS) {
      const wares = stock('5.1', market);
      expect([idsOf(wares, 'potion'), idsOf(wares, 'magic')]).toEqual([['magic/potion-of-healing'], []]);
    }
  });

  it('is by the newer one what the size of the place lets it have, besides what is sold everywhere', () => {
    const potions = (market: Market) => idsOf(stock('5.2.1', market), 'potion');
    expect(potions('none')).toEqual(['magic/potion-of-healing']);
    const common = ['magic/potion-of-healing', 'magic/potion-of-climbing', 'magic/bead-of-nourishment'];
    expect(potions('town')).toEqual(common);
    expect(potions('city')).toContain('magic/potion-of-heroism');
    expect(potions('city')).not.toContain('magic/potion-of-speed');
    expect(potions('wondrous')).toContain('magic/potion-of-speed');
    const magic = (market: Market) => idsOf(stock('5.2.1', market), 'magic');
    expect(magic('none')).toContain('magic/spell-scroll/fire-bolt');
    expect(magic('town')).toEqual(magic('none'));
    expect(magic('city')).toEqual(expect.arrayContaining(['magic/spell-scroll/fireball', 'magic/weapon-1/Longsword']));
    expect(magic('city')).not.toContain('magic/spell-scroll/wish');
    expect(magic('wondrous')).toContain('magic/spell-scroll/wish');
  });

  it('is what somebody of the party can use', () => {
    const fighters = stock('5.2.1', 'wondrous', ['fighter']);
    expect(fighters.filter(({ id }) => id.startsWith('magic/spell-scroll/'))).toEqual([]);
  });
});

describe('what whoever runs the adventure hands over', () => {
  it('is all a shop has and more, for nothing, what is magic and what is only found with it', () => {
    const handed = waresOf({
      edition: '5.1',
      market: 'none',
      party: [adventurerOf('fighter', 5, '5.1')],
      spells: spellsOf('5.1'),
      isHanded: true,
    });
    const byId = new Map(handed.map((one) => [one.id, one]));
    expect(byId.get('eyebright')).toMatchObject({ shelf: 'gear', cost: 0 });
    expect(byId.get('magic/weapon-1/Longsword')).toMatchObject({ shelf: 'magic', cost: 0, weight: 3 });
    expect(byId.get('magic/potion-of-speed')).toMatchObject({ shelf: 'potion', cost: 0 });
    expect(byId.get('ammo/arrow')).toMatchObject({ cost: 0, lot: 20 });
    expect(handed.filter(({ cost }) => cost > 0)).toEqual([]);
  });
});

describe('what a shop gives for something', () => {
  it('is half of what it costs, and all of it for gems and works of art', () => {
    expect(soldFor(ware('weapon/longsword')!, 1)).toBe(750);
    expect(soldFor(ware('ammo/arrow')!, 7)).toBe(17);
    expect(soldFor(ware('healers-kit')!, 10)).toBe(250);
    expect(soldFor(ware('material/diamond/300')!, 2)).toBe(600 * GP);
    expect(soldFor(ware('material/ruby-dust')!, 30)).toBe(30 * GP);
  });

  it('weighs as many as there are, and a kit till its last use as much as a full one', () => {
    expect(weightFor(ware('ammo/arrow')!, 10)).toBe(0.5);
    expect(weightFor(ware('healers-kit')!, 11)).toBe(6);
    expect(weightFor(ware('rope')!, 2)).toBe(2 * ware('rope')!.weight);
  });
});

describe.each(RULES_EDITIONS)('the animals a shop has by the %s rules', (edition) => {
  const PRICES: readonly (readonly [AnimalId, number])[] = [
    ['camel', 50],
    ['elephant', 200],
    ['draft-horse', 50],
    ['riding-horse', 75],
    ['mastiff', 25],
    ['mule', 8],
    ['pony', 30],
    ['warhorse', 400],
  ];

  it('are all those of the table, for what it says, weighing nothing on those who buy them', () => {
    const sold = stock(edition).filter(({ id }) => animalBehind(id));
    expect(sold.map(({ id, cost }) => [animalBehind(id), cost / GP]).sort()).toEqual([...PRICES].sort());
    expect(sold.every(({ shelf, weight, lot }) => shelf === 'mount' && weight === 0 && lot === 1)).toBe(true);
  });

  it('go as fast and carry as much as the creatures they are', () => {
    for (const [id] of PRICES) {
      const battle = battleOf([['one', rulesShelf(edition).monster(id), 0, 0]], { edition });
      const [{ creature }] = battle.fighters;
      const { feet, carries } = animalSheetOf(id, edition);
      expect([id, feet, carries]).toEqual([id, creature.speed.walk, carriedAtMost(battle.fighters[0])]);
    }
  });

  it('are told by what they are among the wares, and nothing else is one', () => {
    expect(animalBehind(animalWare('mule'))).toBe('mule');
    expect(['mule', 'mount/wolf', 'mount/', 'mount/toString'].map(animalBehind)).toEqual(Array(4).fill(undefined));
  });

  it('have saddles, tack and feed beside them for what the table says', () => {
    const cost = (id: string) => [wareOf(id, edition, () => undefined)?.cost, ware(id, edition)?.weight];
    expect(['saddle-exotic', 'saddle-military', 'saddle-riding', 'feed'].map(cost)).toEqual([
      [60 * GP, 40],
      [20 * GP, 30],
      [10 * GP, 25],
      [5, 10],
    ]);
    const older = ['bit-and-bridle', 'saddle-pack', 'saddlebags'].map(cost);
    expect(older).toEqual(
      edition === '5.1'
        ? [
            [2 * GP, 1],
            [5 * GP, 15],
            [4 * GP, 8],
          ]
        : Array(3).fill([undefined, undefined])
    );
  });
});
