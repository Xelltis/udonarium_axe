import { ADVENTURER_ROLES, type AdventurerRole } from '@axe/domain/rules5e/adventurer-features';
import { goodOf, isPack, type PackId, unpacked } from '@axe/domain/rules5e/gear-goods';
import { RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { PACK, packChoiceOf, setsOutAnyhow, setsOutWith } from '@axe/domain/rules5e/starting-packs';
import { describe, expect, it } from 'vitest';

describe('starting-packs', () => {
  it('has those of a calling set out with what is in the pack of its book', () => {
    expect(setsOutWith('5.2.1', { role: 'barbarian' })).toEqual({
      backpack: 1,
      bedroll: 1,
      oil: 2,
      rations: 10,
      rope: 1,
      tinderbox: 1,
      torch: 10,
      waterskin: 1,
    });
    expect(setsOutWith('5.2.1', { role: 'cleric' })).toMatchObject({ rations: 7, lamp: 1, 'holy-amulet': 1 });
    expect(setsOutWith('5.2.1', { role: 'wizard' })).toMatchObject({ oil: 10, robe: 1, 'staff-focus': 1 });
  });

  it('has the older book choose between the packs it lays out, something to eat in the one nobody chose', () => {
    expect(packChoiceOf('druid')).toBeUndefined();
    expect(packChoiceOf('wizard')).toMatchObject({ from: 1, of: ['explorers-pack', 'scholars-pack'] });
    expect(setsOutWith('5.1', { role: 'wizard' })).toMatchObject({ rations: 10, spellbook: 1 });
    const scholar = setsOutWith('5.1', { role: 'wizard', picks: { [PACK]: 'scholars-pack' } });
    expect(scholar).toMatchObject({ sand: 1, book: 1 });
    expect(scholar['rations']).toBeUndefined();
    expect(setsOutWith('5.1', { role: 'wizard', picks: { [PACK]: 'priests-pack' } })).toMatchObject({ rations: 10 });
    for (const role of ADVENTURER_ROLES) expect(setsOutWith('5.1', { role })['rations'], role).toBeGreaterThan(4);
  });

  /** What somebody sets out with that is not in the pack of its calling, each thing with how many of it. */
  const besides = (edition: RulesEdition, role: AdventurerRole, past = '', pack = ''): string => {
    const creature = { origin: { people: 'elf', past } };
    const packed = unpacked(pack || PACKED[edition][role] || 'explorers-pack', edition);
    return Object.entries(setsOutWith(edition, { role, creature }))
      .map(([id, count]) => [id, count - (packed[id] ?? 0)] as const)
      .filter(([, count]) => count !== 0)
      .map(([id, count]) => `${count} ${id}`)
      .sort()
      .join(', ');
  };
  const PACKED: Record<RulesEdition, Partial<Record<AdventurerRole, PackId>>> = {
    '5.1': { rogue: 'burglars-pack', sorcerer: 'dungeoneers-pack', warlock: 'dungeoneers-pack' },
    '5.2.1': {
      cleric: 'priests-pack',
      paladin: 'priests-pack',
      rogue: 'burglars-pack',
      sorcerer: 'dungeoneers-pack',
      warlock: 'scholars-pack',
      wizard: 'scholars-pack',
      fighter: 'dungeoneers-pack',
    },
  };

  it.each<[RulesEdition, AdventurerRole, string]>([
    ['5.1', 'barbarian', ''],
    ['5.1', 'cleric', '1 holy-amulet'],
    ['5.1', 'druid', '1 mistletoe-focus'],
    ['5.1', 'paladin', '1 holy-amulet'],
    ['5.1', 'rogue', '1 thieves-tools'],
    ['5.1', 'sorcerer', '1 component-pouch'],
    ['5.1', 'warlock', '1 component-pouch'],
    ['5.1', 'wizard', '1 component-pouch, 1 spellbook'],
    ['5.2.1', 'barbarian', ''],
    ['5.2.1', 'cleric', '1 holy-amulet'],
    ['5.2.1', 'druid', '1 herbalism-kit, 1 wooden-staff-focus'],
    ['5.2.1', 'paladin', '1 holy-amulet'],
    ['5.2.1', 'ranger', '1 mistletoe-focus, 1 quiver'],
    ['5.2.1', 'rogue', '1 quiver, 1 thieves-tools'],
    ['5.2.1', 'sorcerer', '1 crystal-focus'],
    ['5.2.1', 'warlock', '1 book, 1 orb-focus'],
    ['5.2.1', 'wizard', '1 robe, 1 staff-focus'],
  ])('lays out by %s for a %s beside its pack: %s', (edition, role, laid) => {
    expect(besides(edition, role)).toBe(laid);
  });

  it.each<[RulesEdition, string, string]>([
    ['5.1', 'acolyte', '1 book, 1 common-clothes, 1 holy-amulet, 1 pouch, 1 vestments, 5 incense'],
    ['5.1', 'own', '1 book, 1 common-clothes, 1 holy-amulet, 1 pouch, 1 vestments, 5 incense'],
    ['5.1', 'nobody-knows', ''],
    ['5.2.1', 'acolyte', '1 book, 1 calligraphers-supplies, 1 holy-amulet, 1 robe, 10 parchment'],
    ['5.2.1', 'criminal', '1 crowbar, 1 thieves-tools, 1 travelers-clothes, 2 pouch'],
    ['5.2.1', 'sage', '1 book, 1 calligraphers-supplies, 1 robe, 8 parchment'],
    ['5.2.1', 'soldier', '1 dice-set, 1 quiver, 1 travelers-clothes, 10 healers-kit'],
  ])('lays out by %s for one who was a %s: %s', (edition, past, laid) => {
    expect(besides(edition, 'barbarian', past)).toBe(laid);
  });

  it('adds what a past sets one out with, the kit with all its uses and the game one is at home with', () => {
    const creature = { origin: { people: 'human', past: 'soldier' }, tools: { 'three-dragon-ante-set': 2 } };
    expect(setsOutWith('5.2.1', { role: 'fighter', creature })).toMatchObject({
      'healers-kit': 10,
      'three-dragon-ante': 1,
      quiver: 1,
    });
    const acolyte = { origin: { people: 'human', past: 'acolyte' } };
    expect(setsOutWith('5.2.1', { role: 'cleric', creature: acolyte })).toMatchObject({
      'holy-amulet': 2,
      parchment: 10,
    });
    expect(setsOutWith('5.1', { role: 'cleric', creature: acolyte })).toMatchObject({ incense: 5, vestments: 1 });
  });

  it('gives a bard its instrument, and a monk of the newer book the tool it is at home with', () => {
    const tools = { 'thieves-tools': 2, 'smiths-tools': 2 };
    expect(setsOutWith('5.1', { role: 'bard', creature: { tools: { lyre: 2 } } })).toMatchObject({ lyre: 1 });
    expect(setsOutWith('5.2.1', { role: 'monk', creature: { tools } })).toMatchObject({ 'smiths-tools': 1 });
    expect(setsOutWith('5.1', { role: 'monk', creature: { tools } })['smiths-tools']).toBeUndefined();
  });

  it('tells of nothing no book sells, and of no pack that is still packed', () => {
    for (const edition of RULES_EDITIONS) {
      for (const role of ADVENTURER_ROLES) {
        for (const past of ['acolyte', 'criminal', 'sage', 'soldier', 'own']) {
          for (const id of Object.keys(setsOutWith(edition, { role, creature: { origin: { people: 'elf', past } } }))) {
            expect(goodOf(id, edition), `${edition} ${role} ${past} ${id}`).toBeDefined();
            expect(isPack(id)).toBe(false);
          }
        }
      }
    }
    expect(setsOutAnyhow('5.1')).toMatchObject({ rations: 10, torch: 10, waterskin: 1 });
  });
});
