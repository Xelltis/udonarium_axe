import { ADVENTURER_ROLES, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { mastersOf, nameOfCarried, type Pack } from '@axe/domain/rules5e/arming';
import {
  AS_TRAINED,
  BY_THE_BOOK,
  BY_THE_BOOK_OTHER,
  CHAIN_MAIL,
  CLAD_IN,
  FIRST_ARMS,
  LEATHER_AND_LONGBOW,
  SECOND_ARMS,
  THIRD_ARMS,
  trainedOf,
} from '@axe/domain/rules5e/kits';
import { PAST } from '@axe/domain/rules5e/origins/origin-kit';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { heroOf } from '@axe/testing/rules5e-adventurers';

type Picks = Readonly<Record<string, string>>;

/** What an adventurer carries, by the names of its weapons and how many there are of each. */
function packOf(role: AdventurerRole, edition: RulesEdition, picks: Picks = {}, level = 1): Pack {
  const { arms } = heroOf(role, level, edition, picks);
  if (!arms) throw new Error(`a ${role} goes about with nothing`);
  return arms.pack;
}

function carried(role: AdventurerRole, edition: RulesEdition, picks: Picks = {}): string[] {
  const { weapons, shield } = packOf(role, edition, picks);
  return [
    ...weapons.map(({ of, count }) => `${nameOfCarried(edition, { of })}${count > 1 ? ` ${count}` : ''}`),
    ...(shield ? ['Shield'] : []),
  ];
}

describe('what one who has said nothing sets out with', () => {
  /** The weapon each calling struck with first before anybody chose any, and what it struck with from afar. */
  const ALWAYS: Readonly<Record<AdventurerRole, readonly [first: string, ...others: string[]]>> = {
    barbarian: ['Greataxe', 'Handaxe'],
    bard: ['Rapier', 'Dagger'],
    cleric: ['Warhammer'],
    druid: ['Scimitar', 'Sling'],
    fighter: ['Longsword', 'Javelin'],
    monk: ['Quarterstaff', 'Dart'],
    paladin: ['Longsword', 'Javelin'],
    ranger: ['Longbow', 'Shortsword'],
    rogue: ['Shortsword', 'Dagger', 'Shortbow'],
    sorcerer: ['Dagger', 'Light Crossbow'],
    warlock: ['Dagger'],
    wizard: ['Dagger'],
  };

  it('is what those of its calling always had, by the older rules', () => {
    for (const role of ADVENTURER_ROLES) {
      const names = carried(role, '5.1').map((one) => one.replace(/ \d+$/, ''));
      expect([role, names[0]]).toEqual([role, ALWAYS[role][0]]);
      for (const one of ALWAYS[role]) expect([role, names]).toEqual([role, expect.arrayContaining([one])]);
    }
  });

  it('has a warrior of the older rules throw javelins, and shoot nothing it has no ammunition for', () => {
    expect(carried('fighter', '5.1')).toEqual(['Longsword', 'Javelin 5', 'Shield']);
    expect(carried('paladin', '5.2.1')).toEqual(['Longsword', 'Javelin 5', 'Spear', 'Shortbow', 'Shield']);
    for (const edition of ['5.1', '5.2.1'] as const) {
      for (const role of ADVENTURER_ROLES) {
        const { arms, actions = [] } = heroOf(role, 1, edition);
        const shoots = actions.flatMap((one) =>
          one.kind === 'attack' && one.arm && one.to === 'ranged' ? [one.arm] : []
        );
        if (shoots.some((one) => one === 'longbow' || one === 'shortbow')) expect(arms?.pack.ammo?.arrow).toBe(20);
      }
    }
  });
});

describe('what a calling chooses of its weapons', () => {
  it('takes one weapon or another by the older book', () => {
    expect(carried('barbarian', '5.1', { [FIRST_ARMS]: 'maul', [SECOND_ARMS]: 'spear' })).toEqual([
      'Maul',
      'Spear',
      'Javelin 4',
    ]);
    expect(carried('barbarian', '5.1')).toEqual(['Greataxe', 'Handaxe 2', 'Javelin 4']);
    expect(carried('ranger', '5.1', { [FIRST_ARMS]: 'mace', [SECOND_ARMS]: 'club' })).toEqual([
      'Longbow',
      'Mace',
      'Club',
    ]);
    expect(carried('druid', '5.1')).toEqual(['Scimitar', 'Sling', 'Shield']);
    expect(carried('druid', '5.1', { [FIRST_ARMS]: 'spear' })).toEqual(['Scimitar', 'Sling', 'Spear']);
    expect(carried('rogue', '5.1', { [SECOND_ARMS]: 'shortsword' })).toEqual(['Shortsword 2', 'Dagger 2']);
  });

  it('has a fighter in leather go with a longbow and its arrows, in place of the mail', () => {
    const picks = {
      [FIRST_ARMS]: 'greatsword',
      [SECOND_ARMS]: 'whip',
      [THIRD_ARMS]: 'light-crossbow',
      [CLAD_IN]: LEATHER_AND_LONGBOW,
    };
    const one = heroOf('fighter', 1, '5.1', picks);
    expect(carried('fighter', '5.1', picks)).toEqual(['Longbow', 'Greatsword', 'Whip', 'Light Crossbow']);
    expect(one.arms?.pack.ammo).toEqual({ arrow: 20, bolt: 20 });
    expect(heroOf('fighter', 1, '5.1', { ...picks, [CLAD_IN]: CHAIN_MAIL }).ac).toBe(16 + 1);
    expect(one.ac).toBe(11 + (one.arms?.dex ?? 0) + 1);
    expect(heroOf('fighter', 1, '5.1', picks).tags).not.toContain('shield');
  });

  it('takes what the newer book lays out, or what those of its calling had here', () => {
    const acolyte = { [PAST]: 'acolyte' };
    const laidOut = (role: AdventurerRole, arms: string): string[] =>
      carried(role, '5.2.1', { ...acolyte, [FIRST_ARMS]: arms });
    expect(laidOut('fighter', BY_THE_BOOK)).toEqual(['Greatsword', 'Flail', 'Javelin 8']);
    expect(laidOut('fighter', BY_THE_BOOK_OTHER)).toEqual(['Longbow', 'Shortsword', 'Scimitar']);
    expect(laidOut('sorcerer', BY_THE_BOOK)).toEqual(['Spear', 'Dagger 2']);
    expect(carried('sorcerer', '5.2.1', { [FIRST_ARMS]: AS_TRAINED })).toEqual(carried('sorcerer', '5.2.1'));
  });
});

describe('training', () => {
  it('is with the weapons the book names for a calling', () => {
    expect(trainedOf('Fighter', { edition: '5.1', trained: [] })).toBe('all');
    expect(trainedOf('Rogue', { edition: '5.1', trained: [] })).toEqual(
      expect.arrayContaining(['rapier', 'hand-crossbow', 'mace'])
    );
    expect(trainedOf('Rogue', { edition: '5.1', trained: [] })).not.toContain('scimitar');
    expect(trainedOf('Rogue', { edition: '5.2.1', trained: [] })).toEqual(
      expect.arrayContaining(['scimitar', 'whip', 'hand-crossbow'])
    );
    expect(trainedOf('Rogue', { edition: '5.2.1', trained: [] })).not.toContain('longsword');
    expect(trainedOf('Monk', { edition: '5.2.1', trained: [] })).toEqual(
      expect.arrayContaining(['scimitar', 'spear', 'hand-crossbow'])
    );
    expect(trainedOf('Monk', { edition: '5.2.1', trained: [] })).not.toContain('rapier');
    expect([
      trainedOf('Druid', { edition: '5.1', trained: [] }).includes('scimitar'),
      trainedOf('Druid', { edition: '5.2.1', trained: [] }).includes('scimitar'),
    ]).toEqual([true, false]);
    expect(trainedOf('Cleric', { edition: '5.2.1', trained: [] }, true)).toBe('all');
  });

  it('is with those of its people besides, each of them once', () => {
    const bows = ['longsword', 'shortsword', 'shortbow', 'longbow'] as const;
    const ofWizard = trainedOf('Wizard', { edition: '5.1', trained: [] });
    expect(trainedOf('Wizard', { edition: '5.1', trained: bows })).toEqual([...ofWizard, ...bows]);
    const ofRogue = trainedOf('Rogue', { edition: '5.1', trained: bows });
    expect([...ofRogue].filter((one) => one === 'shortsword')).toHaveLength(1);
    expect(trainedOf('Fighter', { edition: '5.1', trained: bows })).toBe('all');
  });

  it('lets a cleric carry the hammer of the older book only where its people have it swing one', () => {
    const swings = (picks: Picks) => heroOf('cleric', 1, '5.1', picks).actions?.map(({ name }) => name);
    expect(swings({})).toContain('Warhammer');
    expect(swings({ people: 'human' })).not.toContain('Warhammer');
    expect(swings({ people: 'human' })).toContain('Mace');
  });
});

describe('the kinds of weapon mastered', () => {
  const many = (role: AdventurerRole, level: number) => {
    const { arms } = heroOf(role, level, '5.2.1');
    return (arms?.masters?.chosen.length ?? 0) + (arms?.masters?.carried ?? 0);
  };

  it('are as many as the level of a calling has them be', () => {
    expect([1, 3, 4, 9, 10].map((level) => many('barbarian', level))).toEqual([2, 2, 3, 3, 4]);
    expect([1, 4, 10, 16].map((level) => many('fighter', level))).toEqual([3, 4, 5, 6]);
    expect((['paladin', 'ranger', 'rogue'] as const).map((role) => many(role, 20))).toEqual([2, 2, 2]);
    expect((['wizard', 'monk', 'cleric'] as const).map((role) => many(role, 20))).toEqual([0, 0, 0]);
  });

  it('are of the kinds its calling may master, for a barbarian those to strike with from near alone', () => {
    const among = (role: AdventurerRole) => heroOf(role, 1, '5.2.1').arms?.masters?.among ?? [];
    expect(['greataxe', 'longbow'].map((of) => among('barbarian').includes(of as never))).toEqual([true, false]);
    expect(['rapier', 'longbow', 'greataxe'].map((of) => among('rogue').includes(of as never))).toEqual([
      true,
      false,
      false,
    ]);
    expect(among('fighter')).toEqual(expect.arrayContaining(['greataxe', 'longbow']));
  });

  it('are those it chose, whether it carries them or not, and then those it carries', () => {
    const { arms } = heroOf('fighter', 1, '5.2.1', { 'mastered-1': 'glaive', 'mastered-2': 'glaive' });
    expect(arms && mastersOf(arms)).toEqual(['glaive', 'longsword', 'javelin']);
  });
});
