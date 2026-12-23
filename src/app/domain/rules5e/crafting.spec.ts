import type { Battle } from '@axe/domain/rules5e/battle';
import { type Making, makingsOf, mayHelpMake } from '@axe/domain/rules5e/crafting';
import { goodOf } from '@axe/domain/rules5e/gear-goods';
import { gearOf, scrollOf } from '@axe/domain/rules5e/magic-items';
import type { Tool } from '@axe/domain/rules5e/proficiencies';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { materialId } from '@axe/domain/rules5e/spell-materials';
import type { Market } from '@axe/domain/rules5e/wares';
import { WEAPONS } from '@axe/domain/rules5e/weapons';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, casterOf, dummy } from '@axe/testing/rules5e-fights';

/** What somebody may make in a party of it alone, with so much of the gear there is. */
function madeBy(edition: RulesEdition, creature: Creature, goods?: Battle['goods']): Map<string, Making> {
  const battle = battleOf([['me', creature, 0, 0]], { edition });
  battle.goods = goods;
  return new Map(makingsOf(battle, creature).map((one) => [one.id, one]));
}

const SMITH = dummy({ tools: { 'smiths-tools': 2 } });

describe('what adventurers make by the day', () => {
  it('is what their tools are for, and they have them there by the newer rules', () => {
    expect(madeBy('5.2.1', SMITH, { 'smiths-tools': 1 }).has('chain-mail')).toBe(true);
    expect(madeBy('5.2.1', SMITH).size).toBe(0);
    expect(madeBy('5.2.1', dummy(), { 'smiths-tools': 1 }).size).toBe(0);
    expect(madeBy('5.1', SMITH).has('chain-mail')).toBe(true);
  });

  it('takes a day for every 10 gold pieces of its worth by the newer rules, and half of that for materials', () => {
    const made = madeBy('5.2.1', SMITH, { 'smiths-tools': 1 });
    expect(goodOf('chain-mail', '5.2.1')?.cost).toBe(7500);
    expect(made.get('chain-mail')).toMatchObject({ as: 'good', count: 1, days: 8, cost: 3750 });
  });

  it('takes one for every 5 by the older, and several of what is cheap are made in one', () => {
    const made = madeBy('5.1', SMITH);
    expect(made.get('chain-mail')).toMatchObject({ count: 1, days: 15, cost: 3750 });
    const { cost, uses = 1, bundle = 1 } = goodOf('crowbar', '5.1')!;
    const many = Math.floor(500 / cost);
    expect(many).toBeGreaterThan(1);
    expect(made.get('crowbar')).toMatchObject({ days: 1, count: many * uses * bundle, cost: (many * cost) / 2 });
  });

  it('is no more than twenty of the cheapest in a day, and nothing that has no price', () => {
    const { uses = 1, bundle = 1 } = goodOf('chalk', '5.1')!;
    const mason = dummy({ tools: { 'masons-tools': 2 } });
    expect(madeBy('5.1', mason).get('chalk')).toMatchObject({ days: 1, count: 20 * uses * bundle, cost: 10 });
    const free = [...madeBy('5.1', dummy({ tools: { 'woodcarvers-tools': 2 } })).values()].filter(
      ({ cost }) => cost === 0
    );
    expect(free).toEqual([]);
  });

  it('has potions of healing brewed with an herbalism kit: in a day by the newer rules, and ten by the older', () => {
    const herbalist = dummy({ tools: { 'herbalism-kit': 2 } });
    const newer = madeBy('5.2.1', herbalist, { 'herbalism-kit': 1 }).get('potion-of-healing');
    expect(newer).toEqual({ id: 'potion-of-healing', as: 'item', count: 1, days: 1, cost: 2500, hands: 1 });
    expect(madeBy('5.1', herbalist).get('potion-of-healing')).toMatchObject({ days: 10, cost: 2500 });
  });

  it('is scrolls of the spells somebody has ready, for one who knows arcane lore or the letters', () => {
    const wizard = casterOf({ 'fire-bolt': 0, 'magic-missile': 1, fireball: 3 }, { skills: { arcana: 5 } });
    const made = madeBy('5.2.1', wizard);
    expect(made.get(scrollOf({ id: 'fire-bolt' }))).toMatchObject({ days: 1, cost: 1500, level: 0 });
    expect(made.get(scrollOf({ id: 'magic-missile' }))).toMatchObject({ days: 1, cost: 2500, level: 1 });
    expect(made.get(scrollOf({ id: 'fireball' }))).toMatchObject({ days: 5, cost: 15_000, level: 3 });
    const { skills: _, ...unread } = wizard;
    expect([...madeBy('5.2.1', unread as Creature).keys()]).not.toContain(scrollOf({ id: 'fireball' }));
    const scribe = { ...(unread as Creature), tools: { 'calligraphers-supplies': 2 } };
    expect(madeBy('5.2.1', scribe, { 'calligraphers-supplies': 1 }).has(scrollOf({ id: 'fireball' }))).toBe(true);
    expect(madeBy('5.1', wizard).size).toBe(0);
  });

  it('has a scroll cost what its spell uses up besides, one at a time', () => {
    const cleric = casterOf({ revivify: 3 }, { skills: { arcana: 5 } });
    const made = madeBy('5.2.1', cleric, {}).get(scrollOf({ id: 'revivify' }));
    const id = scrollOf({ id: 'revivify' });
    expect(made).toEqual({ id, as: 'item', count: 1, days: 5, cost: 45_000, level: 3, hands: 1 });
  });

  it('is no scroll of a spell whose lasting materials the party has not, by the goods it counts', () => {
    const wizard = casterOf({ identify: 1 }, { skills: { arcana: 5 } });
    const [scroll, pearl] = [scrollOf({ id: 'identify' }), materialId('pearl', 100)];
    expect(madeBy('5.2.1', wizard, {}).has(scroll)).toBe(false);
    expect(madeBy('5.2.1', wizard, { [pearl]: 1 }).get(scroll)).toMatchObject({ days: 1, cost: 2500 });
    expect(madeBy('5.2.1', wizard).has(scroll)).toBe(true);
  });

  it('is other things of magic for one versed in arcane lore, by how hard each is to come by', () => {
    const wright = { ...heroOf('fighter', 5), skills: { arcana: 5 }, tools: { 'smiths-tools': 3 } };
    const items = [...madeBy('5.2.1', wright, { 'smiths-tools': 1 }).values()].filter(({ as }) => as === 'item');
    const rows = { common: [5, 5000], uncommon: [10, 20_000], rare: [50, 200_000], veryRare: [125, 2_000_000] };
    expect(items.length).toBeGreaterThan(0);
    for (const { id, days, cost } of items) {
      const asked = Object.entries(rows).flatMap(([rarity, row]) =>
        gearOf(rarity as keyof typeof rows, '5.2.1', []).includes(id) ? [row] : []
      );
      if (asked.length > 0) expect(asked).toContainEqual([days, cost]);
    }
    const { skills: _, ...unversed } = wright;
    const plain = [...madeBy('5.2.1', unversed as Creature, { 'smiths-tools': 1 }).values()];
    expect(plain.some(({ as }) => as === 'item')).toBe(false);
  });

  it('takes half as long and costs half as much for potions', () => {
    const brewer = dummy({ skills: { arcana: 5 }, tools: { 'herbalism-kit': 3 } });
    const made = madeBy('5.2.1', brewer, { 'herbalism-kit': 1 });
    expect(made.get('potion-of-climbing')).toMatchObject({ days: 3, cost: 2500 });
  });

  it('is nothing with a spell in it that the maker has not ready', () => {
    const wizard = { ...heroOf('wizard', 9), tools: { 'woodcarvers-tools': 4 } };
    const versed: Creature = {
      ...wizard,
      actions: wizard.actions?.map((one) =>
        one.kind === 'spells' && one.slots ? { ...one, spells: [...one.spells, { spell: 'web', of: 'wizard' }] } : one
      ),
    };
    const wand = (maker: Creature): Making | undefined =>
      madeBy('5.2.1', maker, { 'woodcarvers-tools': 1 }).get('wand-of-web');
    expect(wand(wizard)).toBeUndefined();
    expect(wand({ ...versed, tools: { 'smiths-tools': 4 } })).toBeUndefined();
    expect(wand(versed)).toMatchObject({ id: 'wand-of-web', as: 'item', count: 1, days: 10, cost: 20_000 });
  });

  it('has arrows of magic carved and shot for a sling forged, ten of them at a time', () => {
    const made = (tool: Tool) => {
      const maker = { ...heroOf('ranger', 5), skills: { arcana: 5 }, tools: { [tool]: 3 } };
      return madeBy('5.2.1', maker, { [tool]: 1 });
    };
    const carved = made('woodcarvers-tools');
    expect(carved.get('ammunition-1/arrow')).toMatchObject({ count: 10, days: 5, cost: 10_050 });
    expect(carved.has('ammunition-1/stone')).toBe(false);
    expect(made('smiths-tools').has('ammunition-1/arrow')).toBe(false);
  });

  it('is only what is any good to somebody of the party', () => {
    const maker = dummy({ skills: { arcana: 5 }, tools: { 'woodcarvers-tools': 3 } });
    const made = (other: string): boolean => {
      const me: Parameters<typeof battleOf>[0][number] = ['me', maker, 0, 0];
      const battle = battleOf([me, [other, heroOf('wizard', 9), 1, 0]], { edition: '5.2.1' });
      battle.goods = { 'woodcarvers-tools': 1 };
      return makingsOf(battle, maker).some(({ id }) => id === 'wand-of-the-war-mage-1');
    };
    expect([made('pal'), made('foe')]).toEqual([true, false]);
  });
});

describe('weapons and ammunition made by the day', () => {
  /** What weapons and ammunition somebody makes with one tool alone. */
  function armsBy(edition: RulesEdition, tool: Tool): string[] {
    const made = madeBy(edition, dummy({ tools: { [tool]: 2 } }), { [tool]: 1 });
    return [...made.values()].filter(({ as }) => as === 'arms').map(({ id }) => id);
  }

  it('is each of them with the tools the newer book has for it', () => {
    const wooden = ['weapon/club', 'weapon/greatclub', 'weapon/quarterstaff'];
    expect(armsBy('5.2.1', 'carpenters-tools').sort()).toEqual(wooden);
    expect(armsBy('5.2.1', 'leatherworkers-tools').sort()).toEqual(['weapon/sling', 'weapon/whip']);
    expect(armsBy('5.2.1', 'tinkers-tools').sort()).toEqual(['weapon/musket', 'weapon/pistol']);
    const carved = armsBy('5.2.1', 'woodcarvers-tools');
    expect(carved).toEqual(expect.arrayContaining([...wooden, 'weapon/longbow', 'weapon/dart', 'ammo/arrow']));
    expect(carved).toEqual(expect.arrayContaining(['ammo/bolt', 'ammo/needle']));
    expect(carved.filter((id) => /longsword|sling|musket|stone|bullet/.test(id))).toEqual([]);
    const forged = armsBy('5.2.1', 'smiths-tools');
    expect(forged).toEqual(expect.arrayContaining(['weapon/longsword', 'weapon/dagger', 'ammo/stone', 'ammo/bullet']));
    expect(forged.filter((id) => [...wooden, 'weapon/whip', 'weapon/longbow', 'ammo/arrow'].includes(id))).toEqual([]);
  });

  it('leaves out no weapon of either book, and has none of one the book has not', () => {
    const tools = ['carpenters', 'leatherworkers', 'tinkers', 'woodcarvers', 'smiths', 'weavers'] as const;
    for (const edition of ['5.1', '5.2.1'] as const) {
      const all = new Set(tools.flatMap((one) => armsBy(edition, `${one}-tools`)));
      const [weapons, ammo] = ['weapon/', 'ammo/'].map((start) => [...all].filter((id) => id.startsWith(start)));
      expect(weapons.sort()).toEqual(WEAPONS[edition].map(({ id }) => `weapon/${id}`).sort());
      expect(ammo).toHaveLength(edition === '5.1' ? 4 : 5);
    }
    expect(armsBy('5.1', 'weavers-tools')).toEqual(['weapon/net']);
  });

  it('takes a day for so much of its worth, arrows a quiver at a time', () => {
    const carver = dummy({ tools: { 'woodcarvers-tools': 2 } });
    const newer = madeBy('5.2.1', carver, { 'woodcarvers-tools': 1 });
    expect(newer.get('weapon/heavy-crossbow')).toMatchObject({ count: 1, days: 5, cost: 2500, hands: 2 });
    expect(newer.get('ammo/arrow')).toMatchObject({ count: 20, days: 1, cost: 50 });
    const older = madeBy('5.1', carver);
    expect(older.get('ammo/arrow')).toMatchObject({ count: 100, days: 1, cost: 250 });
    expect(older.get('weapon/longbow')).toMatchObject({ count: 1, days: 10, cost: 2500 });
    expect(older.get('weapon/longbow')?.hands).toBeUndefined();
  });
});

describe('what something of magic is made of', () => {
  const versed = (role: Parameters<typeof heroOf>[0], tool: Tool): Creature => ({
    ...heroOf(role, 5),
    skills: { arcana: 5 },
    tools: { [tool]: 3 },
  });
  const made = (role: Parameters<typeof heroOf>[0], tool: Tool, market?: Market): Map<string, Making> => {
    const creature = versed(role, tool);
    const battle = battleOf([['me', creature, 0, 0]], { edition: '5.2.1' });
    battle.goods = { [tool]: 1 };
    return new Map(makingsOf({ ...battle, market }, creature).map((one) => [one.id, one]));
  };

  it('is the plain thing besides, which costs what it costs anywhere', () => {
    const forged = made('fighter', 'smiths-tools');
    expect(forged.get('weapon-1/Longsword')).toMatchObject({ days: 10, cost: 20_000 + 1500 });
    expect(forged.get('shield-1')).toMatchObject({ days: 10, cost: 20_000 + 1000 });
    expect(made('cleric', 'smiths-tools').get('elven-chain/chain-mail')).toMatchObject({
      days: 50,
      cost: 200_000 + 7500,
    });
    expect(forged.get('armour-1/plate')).toMatchObject({ days: 50, cost: 200_000 + 150_000 });
    const scales = made('druid', 'smiths-tools').get('dragon-scale-mail/red/scale-mail');
    expect(scales).toMatchObject({ days: 125, cost: 2_000_000 + 5000 });
  });

  it('is worked with the tools of that very thing', () => {
    const kinds = ['weapon-1/Longbow', 'weapon-1/Shortsword'];
    expect(kinds.map((id) => made('ranger', 'woodcarvers-tools').has(id))).toEqual([true, false]);
    expect(kinds.map((id) => made('ranger', 'smiths-tools').has(id))).toEqual([false, true]);
    expect([...made('fighter', 'weavers-tools').keys()].filter((id) => id.startsWith('armour-1'))).toEqual([]);
    expect(made('rogue', 'leatherworkers-tools').has('armour-1/studded-leather')).toBe(true);
    const makers = (id: string, role: Parameters<typeof heroOf>[0] = 'fighter') =>
      (
        ['smiths', 'tinkers', 'woodcarvers', 'carpenters', 'weavers', 'jewelers'].map((one) => `${one}-tools`) as Tool[]
      ).filter((tool) => made(role, tool).has(id));
    expect(makers('mithral-armour/plate')).toEqual(['smiths-tools']);
    expect(makers('rope-of-climbing')).toEqual(['tinkers-tools', 'weavers-tools']);
    expect(makers('stone-of-good-luck')).toEqual(['tinkers-tools']);
    expect(makers('elemental-gem-of-air')).toEqual(['tinkers-tools']);
    expect(makers('weapon-1/Quarterstaff', 'monk')).toEqual(['woodcarvers-tools', 'carpenters-tools']);
    expect(makers('staff-of-striking/Quarterstaff', 'monk')).toEqual(['woodcarvers-tools']);
    expect(made('fighter', 'tinkers-tools').has('weapon-1/Longsword')).toBe(false);
  });

  it('is there one time in four, but in a city three times of them', () => {
    const chance = (market?: Market) => made('fighter', 'smiths-tools', market).get('weapon-1/Longsword')?.chance;
    expect([undefined, 'none', 'town', 'city', 'wondrous'].map((one) => chance(one as Market))).toEqual([
      25, 25, 25, 75, 75,
    ]);
    const plain = [...made('cleric', 'herbalism-kit').values()].filter(({ as }) => as === 'good');
    expect([plain.length > 0, plain.every((one) => one.chance === undefined)]).toEqual([true, true]);
  });

  it('is made by the help of one with the lore and the tools, whatever spells that takes', () => {
    const making: Making = { id: 'wand-of-web', as: 'item', count: 1, days: 10, cost: 20_000, hands: 2, chance: 25 };
    const shop = battleOf([['me', dummy(), 0, 0]], { edition: '5.2.1' });
    shop.goods = { 'woodcarvers-tools': 1, 'smiths-tools': 1 };
    const helps = (one: Creature, what = making): boolean => mayHelpMake(shop, one, what);
    expect(helps(versed('fighter', 'woodcarvers-tools'))).toBe(true);
    expect(helps(versed('fighter', 'smiths-tools'))).toBe(false);
    expect(helps({ ...versed('fighter', 'woodcarvers-tools'), skills: {} })).toBe(false);
    expect(helps(versed('fighter', 'woodcarvers-tools'), { ...making, chance: undefined })).toBe(false);
  });
});
