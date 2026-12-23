import { ADVENTURER_ROLES, adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { BY_THE_BOOK, BY_THE_BOOK_OTHER, FIRST_ARMS } from '@axe/domain/rules5e/kits';
import { PAST } from '@axe/domain/rules5e/origins/origin-kit';
import { FOR_GOLD, goldAtFirst, PAST_GEAR, setsOutWith } from '@axe/domain/rules5e/starting-packs';
import { describe, expect, it } from 'vitest';

const ROLES = [...ADVENTURER_ROLES].sort();
const heroOf = (role: AdventurerRole, picks: Record<string, string> = {}) =>
  adventurerOf(role, 1, '5.2.1', { seed: 'k2x9', picks });

describe('gold in place of what somebody sets out with', () => {
  it('is what the newer book has for each calling, with neither its weapons, its armour nor its pack', () => {
    const picks = { [FIRST_ARMS]: FOR_GOLD, [PAST]: 'acolyte' };
    const instead = ROLES.map((role) => goldAtFirst('5.2.1', { role, picks }));
    expect(instead).toEqual([75, 90, 110, 50, 155, 50, 150, 150, 100, 50, 100, 55]);
    for (const role of ROLES) {
      const hero = heroOf(role, picks);
      expect(hero.arms?.pack.weapons, role).toEqual([]);
      expect(hero.tags ?? [], role).not.toContain('armoured');
      expect(hero.tags ?? [], role).not.toContain('shield');
      expect(setsOutWith('5.2.1', { role, picks, creature: hero })).toEqual({
        'calligraphers-supplies': 1,
        book: 1,
        'holy-amulet': 1,
        parchment: 10,
        robe: 1,
      });
    }
    const cleric = heroOf('cleric', picks);
    expect(cleric.ac).toBe(10 + Math.floor((cleric.scores[1] - 10) / 2));
  });

  it('is fifty pieces for a past, with none of its things', () => {
    const own = { [FIRST_ARMS]: FOR_GOLD, [PAST]: 'soldier' };
    const hero = heroOf('wizard', own);
    expect(hero.arms?.pack.weapons.map(({ of }) => of)).toEqual(['spear', 'shortbow']);
    expect(hero.arms?.pack.ammo).toEqual({ arrow: 20 });
    expect(goldAtFirst('5.2.1', { role: 'wizard', picks: own, creature: hero })).toBe(55 + 14);
    const none = { ...own, [PAST_GEAR]: FOR_GOLD };
    expect(heroOf('wizard', none).arms?.pack).toEqual({ weapons: [] });
    expect(setsOutWith('5.2.1', { role: 'wizard', picks: none, creature: hero })).toEqual({});
    expect(goldAtFirst('5.2.1', { role: 'wizard', picks: none, creature: hero })).toBe(55 + 50);
  });

  it('is what is laid out beside the things of a calling otherwise, more for a fighter with the lighter set', () => {
    const goldOf = (role: AdventurerRole, arms?: string): number =>
      goldAtFirst('5.2.1', { role, picks: arms ? { [FIRST_ARMS]: arms } : {} });
    expect(ROLES.map((role) => goldOf(role))).toEqual([15, 19, 7, 9, 4, 11, 9, 7, 8, 28, 15, 5]);
    expect(goldOf('fighter', BY_THE_BOOK)).toBe(4);
    expect(goldOf('fighter', BY_THE_BOOK_OTHER)).toBe(11);
  });

  it('is the pouch of an acolyte by the older book, for one with a past of its own made of that as well', () => {
    for (const past of ['acolyte', 'own']) {
      const hero = adventurerOf('fighter', 1, '5.1', { seed: 'k2x9', picks: { [PAST]: past } });
      expect(goldAtFirst('5.1', { role: 'fighter', creature: hero })).toBe(15);
      expect(setsOutWith('5.1', { role: 'fighter', creature: hero })).toMatchObject({ 'holy-amulet': 1, vestments: 1 });
    }
  });
});

describe('the weapons of a past', () => {
  it('are carried beside those of the calling by the newer book', () => {
    const armsOf = (past: string) => heroOf('barbarian', { [PAST]: past }).arms?.pack.weapons;
    expect(armsOf('criminal')).toContainEqual({ of: 'dagger', count: 2 });
    expect(armsOf('sage')).toContainEqual({ of: 'quarterstaff', count: 1 });
    expect(armsOf('soldier')).toContainEqual({ of: 'spear', count: 1 });
    expect(armsOf('acolyte')).toHaveLength(2);
  });
});
