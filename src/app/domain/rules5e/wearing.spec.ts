import type { Corroded } from '@axe/domain/rules5e/battle';
import { isTagged } from '@axe/domain/rules5e/battle';
import { armourOf } from '@axe/domain/rules5e/conditions';
import { ARMOURED, IN_PLATE, IN_STUDDED } from '@axe/domain/rules5e/gear-kit';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { CLANKING, METAL_CLAD, modifierOf } from '@axe/domain/rules5e/rules-data';
import {
  armourLostBy,
  armourOn,
  ARMOURS,
  corrodedOf,
  isRuined,
  isWeaponOf,
  isWornOf,
  lessWorn,
  tagsUnworn,
  weaponWearOf,
} from '@axe/domain/rules5e/wearing';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const DEX = 1;
const scoresOf = (dex: number): number[] => [10, dex, 10, 10, 10, 10];
const PLATED = { wears: 'plate', ac: 18, tags: [ARMOURED, CLANKING, METAL_CLAD] } satisfies Partial<Creature>;
const bearing = (corroded: Corroded | undefined, creature: Partial<Creature>) => {
  const fighter = fighterIn(battleOf([['a', dummy(creature), 3, 3]]), 'a');
  fighter.corroded = corroded;
  return fighter;
};

describe('the armour of the creatures of the books', () => {
  it('adds up to the armour class each has, with its dexterity and its shield, in both books', () => {
    for (const edition of EDITIONS) {
      const clad = rulesShelf(edition).monsters.filter(({ wears }) => wears);
      expect(clad.length).toBeGreaterThan(25);
      const sums = clad.map(({ id, wears, scores, tags }) => {
        const { ac, most } = ARMOURS[wears!];
        const dex = most > 0 ? Math.min(most, modifierOf(scores[DEX])) : 0;
        return [id, ac + dex + (tags?.includes('shield') ? 2 : 0)];
      });
      expect(sums).toEqual(clad.map(({ id, ac }) => [id, ac]));
    }
  });

  it('is what it is told to wear, or what its tags tell of one who is told no more', () => {
    const { monster } = rulesShelf('5.1');
    expect([monster('knight'), monster('rust-monster')].map(armourOn)).toEqual(['plate', undefined]);
    const told = [[], [ARMOURED], [ARMOURED, METAL_CLAD], [ARMOURED, IN_STUDDED], [ARMOURED, METAL_CLAD, IN_PLATE]];
    expect(told.map((tags) => armourOn(dummy({ tags })))).toEqual([
      undefined,
      'leather',
      'splint',
      'studded-leather',
      'plate',
    ]);
  });

  it('is nothing that may corrode where magic is in it, though that is stilled for now', () => {
    const magic = dummy({ ...PLATED, magicOn: ['armour'] });
    expect([dummy(PLATED), magic, dummy({ ...PLATED, enchanted: magic })].map(armourOn)).toEqual([
      'plate',
      undefined,
      undefined,
    ]);
    expect(armourOn(dummy({ ...PLATED, magicOn: ['shield'] }))).toBe('plate');
  });
});

describe('what a thing is made of', () => {
  it('is metal for the heavier armours and all but a few weapons, and for a shield beside such armour', () => {
    const clad = (wears: Creature['wears'], what: 'armour' | 'shield', made: 'metal' | 'metalOrWood' = 'metal') =>
      isWornOf(dummy({ wears, tags: ['shield'] }), made, what);
    expect([clad('chain-shirt', 'armour'), clad('hide', 'armour'), clad('hide', 'armour', 'metalOrWood')]).toEqual([
      true,
      false,
      false,
    ]);
    expect([clad('plate', 'shield'), clad('leather', 'shield'), clad('leather', 'shield', 'metalOrWood')]).toEqual([
      true,
      false,
      true,
    ]);
    const made = ['Longsword', 'Off-Hand Dagger', 'Club', 'Greatclub', 'Quarterstaff', 'Longbow', 'Whip', 'Sling'];
    expect(made.filter((name) => isWeaponOf(name, 'metal'))).toEqual(['Longsword', 'Off-Hand Dagger']);
    expect(made.filter((name) => !isWeaponOf(name, 'metalOrWood'))).toEqual(['Whip', 'Sling']);
  });
});

describe('armour that has corroded', () => {
  const lost = (less: number, creature: Partial<Creature>): number =>
    armourLostBy(bearing({ armour: { of: creature.wears!, less } }, creature));

  it('gives so much less, till it gives no more than going without does and is ruined', () => {
    expect([0, 1, 7].map((less) => lost(less, PLATED))).toEqual([0, 1, 7]);
    expect(lost(8, PLATED)).toBe(8);
    expect(lost(8, { ...PLATED, scores: scoresOf(16) })).toBe(5);
    expect(lost(8, { ...PLATED, scores: scoresOf(8) })).toBe(9);
    const hide = { wears: 'hide', ac: 14, scores: scoresOf(18) } as const;
    expect([1, 2].map((less) => lost(less, hide))).toEqual([1, 0]);
    const studded = { wears: 'studded-leather', ac: 15, scores: scoresOf(16) } as const;
    expect([1, 2].map((less) => lost(less, studded))).toEqual([1, 2]);
  });

  it('takes the style that goes by armour with it as it is ruined', () => {
    const traits = [{ name: 'Defense', text: '' }];
    expect([7, 8].map((less) => lost(less, { ...PLATED, ac: 19, traits }))).toEqual([7, 9]);
  });

  it('is told of its wearer no more once ruined, the shield still on its arm', () => {
    const tags = [...PLATED.tags, 'shield', 'monk'];
    const left = (corroded: Corroded): string[] =>
      tags.filter((tag) => isTagged(bearing(corroded, { ...PLATED, ac: 20, tags }), tag));
    expect(left({ armour: { of: 'plate', less: 7 }, shield: 1 })).toEqual(tags);
    expect(left({ armour: { of: 'plate', less: 8 } })).toEqual(['shield', 'monk']);
    expect(left({ shield: 2 })).toEqual(tags.filter((tag) => tag !== 'shield'));
  });

  it('is none the worse for one who has changed into another, or into magic armour', () => {
    const corroded: Corroded = { armour: { of: 'chain-mail', less: 3 }, shield: 1 };
    const tags = ['shield'];
    expect(armourOf(bearing(corroded, { wears: 'chain-mail', ac: 18, tags }))).toBe(14);
    expect(armourOf(bearing(corroded, { wears: 'plate', ac: 20, tags }))).toBe(19);
    expect(armourOf(bearing(corroded, { wears: 'chain-mail', ac: 19, tags, magicOn: ['armour', 'shield'] }))).toBe(19);
    expect(armourOf(bearing({ shield: 2 }, { wears: 'plate', ac: 20, tags }))).toBe(18);
  });
});

describe('all that has corroded of what somebody has', () => {
  const blow = (name: string, more: Partial<AttackAction> = {}): AttackAction => ({
    ...(dummy().actions![0] as AttackAction),
    name,
    ...more,
  });

  it('is its armour, its shield and its weapons, as long as it has them, each ruined or not', () => {
    const corroded: Corroded = {
      armour: { of: 'plate', less: 2 },
      shield: 2,
      weapons: { Longsword: 5, Dagger: 1, Mace: 1, Spear: 3 },
    };
    const actions = [blow('Longsword'), blow('Mace', { magical: true })];
    const armed = { ...PLATED, tags: ['shield'], actions, bonus: [blow('Dagger')] };
    expect(corrodedOf(bearing(corroded, armed))).toEqual([
      { what: 'armour', less: 2, ruined: false },
      { what: 'shield', less: 2, ruined: true },
      { what: 'weapon', item: 'Longsword', less: 5, ruined: true },
      { what: 'weapon', item: 'Dagger', less: 1, ruined: false },
    ]);
    expect(corrodedOf(bearing(corroded, { wears: 'leather' }))).toEqual([]);
    expect(corrodedOf(bearing(undefined, armed))).toEqual([]);
  });

  it('leaves a weapon as good as it was where magic is in it, though that is stilled for now', () => {
    const wear = (creature: Partial<Creature>, one: AttackAction): number =>
      weaponWearOf(bearing({ weapons: { Mace: 2 } }, creature), one);
    const magic = blow('Mace', { magical: true });
    expect([wear({}, blow('Mace')), wear({}, blow('Club')), wear({}, magic)]).toEqual([2, 0, 0]);
    expect(wear({ enchanted: dummy({ bonus: [magic] }) }, blow('Mace'))).toBe(0);
  });

  it('is ruined for a weapon by five, for a shield by two, and for armour as it gives no more than ten', () => {
    const ruined = (corroded: Corroded, what: 'armour' | 'shield' | 'weapon', item?: string): boolean =>
      isRuined(corroded, { what, item });
    expect([4, 5].map((less) => ruined({ weapons: { Mace: less } }, 'weapon', 'Mace'))).toEqual([false, true]);
    expect([1, 2].map((shield) => ruined({ shield }, 'shield'))).toEqual([false, true]);
    expect([3, 4].map((less) => ruined({ armour: { of: 'scale-mail', less } }, 'armour'))).toEqual([false, true]);
    expect([ruined({}, 'armour'), ruined({}, 'shield'), ruined({}, 'weapon', 'Mace')]).toEqual([false, false, false]);
  });
});

describe('a creature with some of what it wears off', () => {
  it('goes without the armour, the shield or both, and is as it was where it has none of that', () => {
    const plated = dummy({ ...PLATED, ac: 20, tags: ['shield', ...PLATED.tags], scores: scoresOf(14) });
    const told = ({ ac, wears, tags = [] }: Creature) => [ac, wears, tags];
    expect(told(lessWorn(plated, ['shield']))).toEqual([18, 'plate', PLATED.tags]);
    expect(told(lessWorn(plated, ['armour']))).toEqual([14, undefined, ['shield']]);
    expect(told(lessWorn(plated, ['armour', 'shield']))).toEqual([12, undefined, []]);
    const bare = dummy({ ac: 13 });
    expect(lessWorn(bare, ['shield'])).toBe(bare);
    expect(lessWorn(plated, [])).toBe(plated);
  });

  it('has the tags left that tell of nothing it wears', () => {
    expect(tagsUnworn(dummy({ tags: ['shield', 'rope', ...PLATED.tags] }))).toEqual(['rope']);
    expect(tagsUnworn(dummy())).toEqual([]);
  });
});
