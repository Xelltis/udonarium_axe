import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { mastersOf, nameOfCarried, type Pack, together } from '@axe/domain/rules5e/arming';
import { packed } from '@axe/domain/rules5e/kits';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { armedHero, type ArmedHow, blowOf } from '@axe/testing/rules5e-weapons';

const namesOf = (blows: Creature['actions'] = []): string[] =>
  blows.flatMap((one) => (one.kind === 'attack' ? [one.name] : []));
const diceOf = ({ hit }: AttackAction) =>
  hit?.damage?.map(({ dice, instead }) => (instead ? `${instead} ${dice}` : dice));

/** The blow with one weapon alone of an adventurer that carries no other. */
function with1(
  role: AdventurerRole,
  edition: RulesEdition,
  of: Pack['weapons'][number]['of'],
  how: ArmedHow = {},
  count = 1
): AttackAction {
  const one = armedHero(role, edition, [{ of, count }], how);
  return blowOf(one, nameOfCarried(edition, { of }));
}

describe('the blows of what somebody carries', () => {
  it('strikes with each weapon by the numbers of the table and its own', () => {
    const { scores, arms } = armedHero('fighter', '5.1', [{ of: 'longsword', count: 1 }]);
    expect([scores[0], arms?.str]).toEqual([16, 3]);
    const sword = with1('fighter', '5.1', 'longsword');
    expect(sword).toMatchObject({ to: 'melee', reach: 5, bonus: 5, by: 'str', arm: 'longsword' });
    expect(diceOf(sword)).toEqual(['1d8+3', 'twoHands 1d10+3']);
    expect(with1('fighter', '5.1', 'glaive')).toMatchObject({ reach: 10, bonus: 5 });
    expect(with1('fighter', '5.1', 'javelin')).toMatchObject({ to: 'either', reach: 5, range: [30, 120] });
    expect(with1('fighter', '5.1', 'light-crossbow')).toMatchObject({ to: 'ranged', range: [80, 320], by: 'dex' });
  });

  it('uses the better of strength and dexterity with a finesse weapon, and either way for a thrown one', () => {
    expect(with1('rogue', '5.1', 'rapier')).toMatchObject({ by: 'dex' });
    expect(with1('fighter', '5.1', 'rapier')).toMatchObject({ by: 'str', bonus: 5 });
    expect(with1('fighter', '5.1', 'dart')).toMatchObject({ by: 'str', to: 'ranged' });
    expect(with1('rogue', '5.1', 'mace')).toMatchObject({ by: 'str' });
  });

  it('adds nothing of its practice to a weapon it is not trained with', () => {
    const { arms, scores } = armedHero('wizard', '5.1', [{ of: 'greataxe', count: 1 }]);
    expect(scores[0]).toBe(8);
    expect(arms?.trained).not.toContain('greataxe');
    expect(with1('wizard', '5.1', 'greataxe').bonus).toBe(-1);
    expect(with1('wizard', '5.1', 'dagger').bonus).toBe(5);
  });

  it('tells apart what is silvered, and counts such as another weapon', () => {
    const one = armedHero('fighter', '5.1', [
      { of: 'longsword', count: 1, metal: 'silvered' },
      { of: 'longsword', count: 1 },
    ]);
    expect(namesOf(one.actions)).toEqual(['Silvered Longsword', 'Longsword']);
    expect(blowOf(one, 'Silvered Longsword').metal).toBe('silvered');
    expect(blowOf(one, 'Longsword').metal).toBeUndefined();
  });

  it('has a monk strike by dexterity with the weapons of its kind, by its own die where that is no worse', () => {
    expect(with1('monk', '5.1', 'quarterstaff')).toMatchObject({ by: 'dex' });
    expect(diceOf(with1('monk', '5.1', 'club', { level: 5 }))).toEqual(['1d6+3']);
    expect(diceOf(with1('monk', '5.1', 'club', { level: 1 }))).toEqual(['1d4+3']);
    expect(with1('monk', '5.1', 'greatclub')).toMatchObject({ by: 'str' });
    expect(with1('monk', '5.2.1', 'greatclub')).toMatchObject({ by: 'dex' });
    expect(with1('monk', '5.2.1', 'scimitar')).toMatchObject({ by: 'dex', bonus: 5 });
    expect(with1('monk', '5.1', 'scimitar').bonus).toBe(3);
  });

  it('throws a net that holds whom it hits and harms nobody', () => {
    const net = with1('fighter', '5.1', 'net');
    expect(net).toMatchObject({ to: 'ranged', range: [5, 15], maxSize: 'large', needs: ['formed'] });
    expect(net.hit?.damage).toBeUndefined();
    expect(net.hit?.conditions).toMatchObject([
      { is: 'restrained', escape: 10, escapes: { by: 'str', skilled: false }, thing: { ac: 10, hp: 5 } },
    ]);
  });
});

describe('the other hand', () => {
  const others = (edition: RulesEdition, weapons: Pack['weapons'], how: ArmedHow = {}) =>
    namesOf(armedHero('barbarian', edition, weapons, how).bonus);

  it('is for anybody with two light weapons, whatever its calling', () => {
    for (const role of ['barbarian', 'bard', 'wizard', 'cleric'] as const) {
      const one = armedHero(role, '5.1', [{ of: 'dagger', count: 2 }]);
      const other = blowOf(one, 'Off-Hand Dagger');
      expect(other).toMatchObject({ offHand: true });
      expect(diceOf(other)).toEqual(['1d4']);
      expect(other.bonus).toBe(blowOf(one, 'Dagger').bonus);
    }
  });

  it('takes a second light weapon, of another kind or the same', () => {
    expect(others('5.2.1', [{ of: 'dagger', count: 1 }])).toEqual([]);
    expect(
      others('5.2.1', [
        { of: 'dagger', count: 1 },
        { of: 'sickle', count: 1 },
      ])
    ).toEqual(['Off-Hand Dagger', 'Off-Hand Sickle']);
    expect(
      others('5.2.1', [
        { of: 'dagger', count: 1 },
        { of: 'longsword', count: 1 },
      ])
    ).toEqual([]);
  });

  it('strikes but from near by the older rules, and not beside a shield', () => {
    const pistols: Pack['weapons'] = [
      { of: 'hand-crossbow', count: 1 },
      { of: 'dagger', count: 1 },
    ];
    expect([others('5.1', pistols), others('5.2.1', pistols)]).toEqual([
      [],
      ['Off-Hand Hand Crossbow', 'Off-Hand Dagger'],
    ]);
    const daggers: Pack['weapons'] = [{ of: 'dagger', count: 2 }];
    expect([others('5.1', daggers, { shield: true }), others('5.2.1', daggers, { shield: true })]).toEqual([
      [],
      ['Off-Hand Dagger'],
    ]);
  });

  it('adds its ability for one whose style that is', () => {
    const picks = { 'fighting-style': 'two-weapon' };
    const one = armedHero('fighter', '5.1', [{ of: 'shortsword', count: 2 }], { picks });
    expect(blowOf(one, 'Off-Hand Shortsword').addsAbility).toBe(true);
    const plain = armedHero('fighter', '5.1', [{ of: 'shortsword', count: 2 }]);
    expect(blowOf(plain, 'Off-Hand Shortsword').addsAbility).toBeUndefined();
  });
});

describe('masteries', () => {
  it('has each weapon do what its mastery does, for one who has mastered it', () => {
    const of = (id: Pack['weapons'][number]['of']) => with1('fighter', '5.2.1', id);
    expect(of('greataxe').cleaves).toBe(true);
    expect(of('greatsword').grazes).toBe(true);
    expect(of('dagger').nicks).toBe(true);
    expect(of('quarterstaff').then).toMatchObject({
      save: 'con',
      dc: 8 + 3 + 2,
      fail: { conditions: [{ is: 'prone' }] },
    });
    expect(with1('wizard', '5.2.1', 'quarterstaff').then).toBeUndefined();
    expect(with1('fighter', '5.1', 'greataxe').cleaves).toBeUndefined();
  });

  it('counts what it chose first, and then what it carries, as many as it has learnt', () => {
    const one = armedHero(
      'paladin',
      '5.2.1',
      [
        { of: 'mace', count: 1 },
        { of: 'maul', count: 1 },
      ],
      { picks: { 'mastered-1': 'flail' } }
    );
    expect(one.arms && mastersOf(one.arms)).toEqual(['flail', 'mace']);
    const chosen = { chosen: ['mace'], carried: 1, among: ['mace', 'maul'] } as const;
    expect(one.arms && mastersOf({ ...one.arms, masters: chosen })).toEqual(['mace', 'maul']);
  });
});

describe('packs', () => {
  it('come to all that is in them, a case for each kind of what they shoot', () => {
    const pack = together(packed([{ of: 'longbow', count: 1 }]), packed([{ of: 'shortbow', count: 1 }], true), {
      weapons: [{ of: 'longbow', count: 1 }],
      silvered: { arrow: 5 },
    });
    expect(pack).toEqual({
      weapons: [
        { of: 'longbow', count: 2 },
        { of: 'shortbow', count: 1 },
      ],
      ammo: { arrow: 40 },
      silvered: { arrow: 5 },
      shield: true,
    });
    expect(packed([{ of: 'blowgun', count: 1 }]).ammo).toEqual({ needle: 50 });
  });

  it('keep what is silvered apart from what is not', () => {
    const plain: Pack = { weapons: [{ of: 'dagger', count: 1 }] };
    const silvered: Pack = { weapons: [{ of: 'dagger', count: 1, metal: 'silvered' }] };
    expect(together(plain, silvered, silvered).weapons).toEqual([
      { of: 'dagger', count: 1 },
      { of: 'dagger', count: 2, metal: 'silvered' },
    ]);
  });
});
