import { ADVENTURER_ROLES, adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { doAside } from '@axe/domain/rules5e/casting-aside';
import { takeStep } from '@axe/domain/rules5e/choose';
import { RARITIES } from '@axe/domain/rules5e/gear-kit';
import { gripOf } from '@axe/domain/rules5e/grips';
import { doByHand, type HandUse, handUsesOf } from '@axe/domain/rules5e/hand';
import { rollToHide } from '@axe/domain/rules5e/hiding';
import {
  gearOf,
  gearRefusal,
  isAttuned,
  magicItemOf,
  potionOf,
  potionsOf,
  rarityOfScroll,
  scrollOf,
  takenOffFor,
  withGear,
} from '@axe/domain/rules5e/magic-items';
import { potionFor } from '@axe/domain/rules5e/potions-aside';
import { type AttackAction, type Creature, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { actionNamed } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesNames, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';

const hero = (role: AdventurerRole, level = 3, edition: RulesEdition = '5.2.1'): Creature =>
  adventurerOf(role, level, edition);
const partyOf = (edition: RulesEdition): Creature[] => ADVENTURER_ROLES.map((role) => hero(role, 3, edition));

describe('what something magic goes by', () => {
  it('reads back every one there is to find, in both editions', () => {
    for (const edition of RULES_EDITIONS) {
      const all = RARITIES.flatMap((rarity) => [
        ...potionsOf(rarity, edition),
        ...gearOf(rarity, edition, partyOf(edition)),
      ]);
      expect(all.length).toBeGreaterThan(40);
      expect(new Set(all).size).toBe(all.length);
      for (const id of all) expect(magicItemOf(id), id).toMatchObject({ id });
    }
    expect(magicItemOf(scrollOf({ id: 'fireball' }))).toMatchObject({ sort: 'scroll', of: 'fireball' });
    expect(magicItemOf('weapon-2/Longsword')).toMatchObject({ sort: 'gear', base: 'weapon', plus: 2, of: 'Longsword' });
  });

  it('is nothing for a name that says too little, too much, or what there is none of', () => {
    const none = [
      '',
      'potion',
      'weapon-1',
      'weapon/Longsword',
      'armour',
      'armour-4',
      'armour-1/fire',
      'cloak-of-protection-1',
      'potion-of-resistance',
      'potion-of-resistance/slashing',
      'spell-scroll',
      'toString',
    ];
    for (const id of none) expect(magicItemOf(id), id).toBeNull();
  });

  it('has a name in Japanese', () => {
    const { items } = rulesNames();
    const bases = RULES_EDITIONS.flatMap((edition) =>
      RARITIES.flatMap((rarity) => [...potionsOf(rarity, edition), ...gearOf(rarity, edition, partyOf(edition))])
    ).map((id) => magicItemOf(id)!.base);
    expect([...new Set([...bases, 'spell-scroll'])].filter((base) => !items[base])).toEqual([]);
  });

  it('is as hard to come by as an edition has it', () => {
    expect(potionsOf('common', '5.2.1')).toEqual(['potion-of-healing', 'potion-of-climbing']);
    expect(potionsOf('rare', '5.2.1')).toContain('potion-of-invisibility');
    expect(potionsOf('rare', '5.1')).not.toContain('potion-of-invisibility');
    expect(potionsOf('veryRare', '5.1')).toContain('potion-of-invisibility');
    expect(RARITIES.flatMap((one) => potionsOf(one, '5.1'))).not.toContain('potion-of-invulnerability');
    expect([0, 1, 2, 3, 4, 5, 6, 8, 9].map((level) => rarityOfScroll({ level }))).toEqual([
      'common',
      'common',
      'uncommon',
      'uncommon',
      'rare',
      'rare',
      'veryRare',
      'veryRare',
      'legendary',
    ]);
  });
});

describe('what there is to wear', () => {
  it('is not there to be found by an edition whose book has none of it', () => {
    const allOf = (edition: RulesEdition): string[] =>
      RARITIES.flatMap((one) => [...gearOf(one, edition, partyOf(edition)), ...potionsOf(one, edition)]).map(
        (id) => magicItemOf(id)!.base
      );
    const [older, newer] = [allOf('5.1'), allOf('5.2.1')];
    for (const base of ['cloak-of-invisibility', 'sentinel-shield', 'energy-bow', 'potion-of-invulnerability']) {
      expect([base, older.includes(base), newer.includes(base)]).toEqual([base, false, true]);
    }
  });

  it('is only what somebody of the party has a use for', () => {
    const found = gearOf('uncommon', '5.2.1', partyOf('5.2.1'));
    expect(found).toEqual(
      expect.arrayContaining(['weapon-1/Longsword', 'weapon-1/Shortbow', 'shield-1', 'wand-of-the-war-mage-1'])
    );
    expect(found).not.toContain('weapon-1/Warhammer');
    expect(found).toContain('weapon-1/Dagger');
    expect(found).not.toContain('weapon-1/Off-Hand Dagger');
    expect(gearOf('uncommon', '5.2.1', [hero('fighter')])).not.toContain('weapon-1/Dagger');
    expect(gearOf('uncommon', '5.2.1', [hero('rogue')])).not.toContain('shield-1');
    expect(gearOf('rare', '5.2.1', [hero('wizard')])).toContain('bracers-of-defense');
    expect(gearOf('rare', '5.2.1', [hero('fighter')])).not.toContain('bracers-of-defense');
  });

  it('is a flaming sword and no other weapon in the older edition', () => {
    const club = dummy();
    expect(gearOf('rare', '5.2.1', [club])).toContain('flame-tongue/Club');
    expect(gearOf('rare', '5.1', [club])).not.toContain('flame-tongue/Club');
    const armed = gearOf('rare', '5.2.1', [withGear(club, ['weapon-1/Club'])]);
    expect(armed.filter((id) => id.startsWith('flame-tongue/'))).toEqual(['flame-tongue/Club']);
    expect(gearOf('rare', '5.1', [hero('fighter', 3, '5.1')])).toContain('flame-tongue/Longsword');
  });

  it('adds to what somebody has and does', () => {
    const plain = hero('fighter');
    const worn = withGear(plain, ['weapon-1/Longsword', 'shield-1', 'cloak-of-protection', 'stone-of-good-luck']);
    const sword = (of: Creature) => of.actions!.find(({ name }) => name.endsWith('Longsword')) as AttackAction;
    expect(worn.ac).toBe(plain.ac + 2);
    expect(worn.saves).toEqual(plain.saves.map((save) => save + 2));
    expect(worn.initiative).toBe(plain.initiative + 1);
    expect(worn.skills!['athletics']).toBe(plain.skills!['athletics'] + 1);
    expect(sword(worn)).toMatchObject({ bonus: sword(plain).bonus + 1, magical: true });
    expect([sword(plain), sword(worn)].map(({ hit }) => hit!.damage![0].dice)).toEqual(['1d8+3', '1d8+4']);
    expect(worn.actions!.find(({ name }) => name === 'Javelin')).toEqual(
      plain.actions!.find(({ name }) => name === 'Javelin')
    );
    expect(plain.ac).toBe(hero('fighter').ac);
    expect(withGear(plain, ['bracers-of-defense', 'nothing-known'])).toEqual(plain);
  });

  it('adds fire to a blow, wards off harm and poison, and helps a spell strike', () => {
    const fiery = withGear(hero('fighter'), ['flame-tongue/Longsword']);
    const blow = fiery.actions!.find(({ name }) => name === 'flame-tongue Longsword') as AttackAction;
    expect(blow.hit!.damage).toEqual([
      expect.objectContaining({ dice: '1d8+3' }),
      expect.objectContaining({ instead: 'twoHands' }),
    ]);
    expect(fiery.actions!.map(({ name }) => name)).toContain('flame-tongue/Longsword:light');
    const warded = withGear(hero('rogue'), ['ring-of-resistance/fire', 'periapt-of-proof-against-poison']);
    expect(warded).toMatchObject({ resists: ['fire'], immune: ['poison'], conditionImmune: ['poisoned'] });
    const bonusOf = (of: Creature) => of.actions!.flatMap((one) => (one.kind === 'spells' ? [one.bonus] : []));
    const [plain] = bonusOf(hero('wizard'));
    expect(bonusOf(withGear(hero('wizard'), ['wand-of-the-war-mage-1']))).toEqual([plain! + 1]);
  });

  it('makes up for loud armour on soft feet, and is the better without', () => {
    const faces = (role: AdventurerRole, worn: string[]): number => {
      const battle = battleOf([['a', withGear(hero(role), worn), 1, 1]]);
      const creature = fighterIn(battle, 'a').creature;
      return (
        rollToHide(battle, fighterIn(battle, 'a'), rolls([4, 20], [15, 20])).total - (creature.skills!['stealth'] ?? 1)
      );
    };
    expect(faces('fighter', [])).toBe(4);
    expect(faces('fighter', ['boots-of-elvenkind'])).toBe(4);
    expect(faces('rogue', ['boots-of-elvenkind'])).toBe(15);
  });

  it('takes off what was worn in the same place, one ring of two, and no weapon but the same one', () => {
    expect(takenOffFor(['cloak-of-protection', 'shield-1'], 'cloak-of-displacement')).toEqual(['cloak-of-protection']);
    expect(takenOffFor(['weapon-1/Longsword', 'shield-1'], 'flame-tongue/Longsword')).toEqual([]);
    expect(takenOffFor(['weapon-1/Longsword'], 'weapon-1/Longsword')).toEqual([]);
    expect(takenOffFor(['ring-of-protection'], 'ring-of-resistance/fire')).toEqual([]);
    expect(takenOffFor(['ring-of-protection', 'ring-of-resistance/fire'], 'ring-of-resistance/cold')).toEqual([
      'ring-of-resistance/fire',
    ]);
  });

  it('is refused to whom it is no good to, who has it on, and who is attuned to three things', () => {
    const three = ['cloak-of-protection', 'ring-of-protection', 'stone-of-good-luck'];
    const refusal = (role: AdventurerRole, worn: string[], id: string, edition: RulesEdition = '5.2.1') =>
      gearRefusal(hero(role), worn, id, edition);
    expect(refusal('wizard', [], 'shield-1')).toBe('unsuited');
    expect(refusal('fighter', ['shield-1'], 'shield-1')).toBe('worn');
    expect(refusal('wizard', [], 'bracers-of-archery')).toBe('unsuited');
    const twice = (id: string) => refusal('fighter', [id], id);
    expect(['weapon-1/Longsword', 'flame-tongue/Longsword', 'javelin-of-lightning/Javelin'].map(twice)).toEqual([
      null,
      'worn',
      'worn',
    ]);
    expect(refusal('fighter', three, 'flame-tongue/Longsword')).toBe('attuned');
    expect(refusal('fighter', three, 'weapon-1/Longsword')).toBeNull();
    expect(refusal('fighter', three, 'ring-of-resistance/fire')).toBeNull();
    expect(refusal('fighter', three, 'ring-of-resistance/fire', '5.1')).toBe('attuned');
    expect(isAttuned('periapt-of-proof-against-poison', '5.1')).toBe(false);
  });

  it('is taken to suit a character of somebody’s own, whose armour nobody knows of', () => {
    const own = { ...dummy(), id: 'own' };
    for (const id of ['armour-1', 'shield-1', 'bracers-of-defense', 'weapon-1/Club']) {
      expect(gearRefusal(own, [], id, '5.2.1'), id).toBeNull();
    }
  });
});

describe('the pouch a party shares', () => {
  const uses = (battle: Battle, who: Fighter, sort: HandUse['sort']): HandUse[] =>
    handUsesOf(battle, who).filter((one) => one.sort === sort);

  it('has a potion drunk or poured into another, as the edition has it, one fewer left for it', () => {
    for (const [edition, as] of [
      ['5.2.1', 'bonus'],
      ['5.1', 'action'],
    ] as const) {
      const pouch = { 'potion-of-healing': 2 };
      const battle = battleOf(
        [
          ['me', hero('wizard', 3, edition), 5, 5],
          ['friend', hero('fighter', 3, edition), 6, 5],
          ['far', hero('rogue', 3, edition), 15, 15],
          ['foe', dummy(), 5, 8],
        ],
        { edition, pouch }
      );
      const [me, friend] = ['me', 'friend'].map((id) => fighterIn(battle, id));
      friend.hp = 0;
      const [potion] = uses(battle, me, 'item');
      expect(potion).toMatchObject({ as, name: 'potion-of-healing', asks: 'ally', left: 2, isReady: true });
      expect(doByHand(battle, me, { key: potion.key, targets: ['foe'] }, seededDraw(1))).toBeNull();
      expect(doByHand(battle, me, { key: potion.key, targets: ['far'] }, seededDraw(1))).toBeNull();
      doByHand(battle, me, { key: potion.key, targets: ['friend'] }, seededDraw(1));
      expect(friend.hp).toBeGreaterThanOrEqual(4);
      expect(pouch).toEqual({ 'potion-of-healing': 1 });
      expect(uses(battle, me, 'item')).toEqual([expect.objectContaining({ left: 1, isReady: false })]);
      expect(me.spent[as]).toBe(true);
    }
  });

  it('gives what a potion gives to whoever it is poured into', () => {
    const battle = battleOf(
      [
        ['me', hero('rogue'), 5, 5],
        ['friend', hero('fighter'), 6, 5],
        ['foe', dummy(), 8, 5],
      ],
      { pouch: { 'potion-of-resistance/fire': 1 } }
    );
    const me = fighterIn(battle, 'me');
    doByHand(battle, me, { key: 'bonus/pouch/potion-of-resistance/fire', targets: ['friend'] }, seededDraw(1));
    expect(fighterIn(battle, 'friend').effects).toEqual([
      expect.objectContaining({ name: 'potion-of-resistance/fire', boon: { resists: ['fire'] }, turns: 600 }),
    ]);
    expect(me.effects).toEqual([]);
    expect(battle.pouch).toEqual({});
  });

  it('has a thing that is thrown thrown with an action in both editions, and by anybody', () => {
    for (const edition of RULES_EDITIONS) {
      const battle = battleOf(
        [
          ['me', hero('fighter', 3, edition), 2, 5],
          ['foe', dummy({ hp: 60 }), 10, 5],
        ],
        { edition, pouch: { 'bead-of-force': 1, 'necklace-of-fireballs': 1 } }
      );
      const me = fighterIn(battle, 'me');
      expect(uses(battle, me, 'item').map(({ as, name, asks, scroll }) => [as, name, asks, scroll])).toEqual([
        ['action', 'bead-of-force', 'place', undefined],
        ['action', 'necklace-of-fireballs', 'place', undefined],
      ]);
      const at = 5 * 20 + 10;
      const burst = doByHand(battle, me, { key: 'action/pouch/necklace-of-fireballs', at }, rolls([1, 20])) ?? [];
      expect(burst.filter((beat) => beat.is === 'save')).toEqual([
        expect.objectContaining({ who: 'foe', ability: 'dex', dc: 15, made: false }),
      ]);
      expect(battle.pouch).toEqual({ 'bead-of-force': 1 });
      me.spent.action = false;
      const before = fighterIn(battle, 'foe').hp;
      const force = doByHand(battle, me, { key: 'action/pouch/bead-of-force', at }, rolls([1, 20], [4, 4])) ?? [];
      expect(force.find((beat) => beat.is === 'save')).toMatchObject({ who: 'foe', dc: 15, made: false });
      expect(fighterIn(battle, 'foe').hp).toBeLessThan(before);
      expect(battle.pouch).toEqual({});
    }
  });

  it('has nothing come of drinking what is thrown, and flying of what is drunk for it', () => {
    const battle = battleOf([['me', hero('fighter'), 5, 5]], {
      pouch: { 'bead-of-force': 1, 'potion-of-flying': 1 },
    });
    const me = fighterIn(battle, 'me');
    expect(magicItemOf('bead-of-force')).toMatchObject({ sort: 'potion', thrown: true });
    expect(magicItemOf('potion-of-flying')!.thrown).toBeUndefined();
    expect(potionFor(battle, me, 'bead-of-force')).toBeNull();
    expect(doAside(battle, me, potionFor(battle, me, 'potion-of-flying')!.order, seededDraw(1))).not.toBeNull();
    expect(me.effects).toEqual([expect.objectContaining({ boon: { fly: 'speed', hovers: true }, turns: 600 })]);
    expect(battle.pouch).toEqual({ 'bead-of-force': 1 });
  });

  it('has an ointment that heals in the older edition and in no other', () => {
    expect(potionsOf('uncommon', '5.1')).toContain('restorative-ointment');
    expect(RARITIES.flatMap((one) => potionsOf(one, '5.2.1'))).not.toContain('restorative-ointment');
    expect(potionOf(magicItemOf('restorative-ointment')!)).toMatchObject({ kind: 'heal', dice: '2d8+2' });
  });

  it('is nothing to the other side', () => {
    const battle = battleOf(
      [
        ['foe', hero('wizard'), 5, 5],
        ['me', dummy(), 8, 5],
      ],
      { pouch: { 'potion-of-healing': 1, 'spell-scroll/fireball': 1 } }
    );
    expect(uses(battle, fighterIn(battle, 'foe'), 'item')).toEqual([]);
  });

  it('has a scroll read by whose calling knows the spell, as strong as its level has it', () => {
    const battle = battleOf(
      [
        ['me', hero('wizard', 5), 2, 5],
        ['other', hero('cleric', 5), 2, 7],
        ['foe', dummy({ hp: 60 }), 10, 5],
      ],
      { pouch: { 'spell-scroll/fireball': 1 } }
    );
    const me = fighterIn(battle, 'me');
    const [scroll] = uses(battle, me, 'item');
    expect(scroll).toMatchObject({ as: 'action', name: 'spell-scroll/fireball', scroll: 'fireball', asks: 'place' });
    expect(uses(battle, fighterIn(battle, 'other'), 'item')).toEqual([]);
    const beats = doByHand(battle, me, { key: scroll.key, at: 5 * 20 + 10 }, seededDraw(3)) ?? [];
    expect(beats.find((beat) => beat.is === 'save')).toMatchObject({ who: 'foe', dc: 15 });
    expect(fighterIn(battle, 'foe').hp).toBeLessThan(60);
    expect([me.used, battle.pouch]).toEqual([{}, {}]);
  });

  it('has a scroll past whoever reads it come off by a check, and gone either way', () => {
    const read = (face: number): { beats: Beat[]; hp: number; left: number } => {
      const battle = battleOf(
        [
          ['me', hero('wizard', 3), 2, 5],
          ['foe', dummy({ hp: 60 }), 10, 5],
        ],
        { pouch: { 'spell-scroll/fireball': 1 } }
      );
      const order = { key: 'action/pouch/spell-scroll/fireball', at: 5 * 20 + 10 };
      const beats = doByHand(battle, fighterIn(battle, 'me'), order, rolls([face, 20])) ?? [];
      return { beats, hp: fighterIn(battle, 'foe').hp, left: Object.keys(battle.pouch!).length };
    };
    const failed = read(9);
    expect(failed.beats).toEqual([
      expect.objectContaining({ is: 'save', who: 'me', ability: 'int', dc: 13, made: false }),
    ]);
    expect([failed.hp, failed.left]).toEqual([60, 0]);
    const made = read(10);
    expect(made.beats[0]).toMatchObject({ is: 'save', who: 'me', made: true });
    expect(made.hp).toBeLessThan(60);
  });

  it('has one who is poisoned read a scroll past it at a disadvantage', () => {
    const battle = battleOf(
      [
        ['me', hero('wizard', 3), 2, 5],
        ['foe', dummy({ hp: 60 }), 10, 5],
      ],
      { pouch: { 'spell-scroll/fireball': 1 } }
    );
    const me = fighterIn(battle, 'me');
    me.effects.push({ name: 'venom', from: 'foe', condition: 'poisoned' });
    const order = { key: 'action/pouch/spell-scroll/fireball', at: 5 * 20 + 10 };
    const beats = doByHand(battle, me, order, rolls([15, 20], [9, 20])) ?? [];
    expect(beats).toEqual([
      expect.objectContaining({
        is: 'save',
        who: 'me',
        made: false,
        roll: expect.objectContaining({ faces: [15, 9], mode: 'disadvantage' }),
      }),
    ]);
    expect(fighterIn(battle, 'foe').hp).toBe(60);
  });

  it('is gone into by itself for what heals and for nothing else', () => {
    const battle = battleOf(
      [
        ['me', hero('wizard', 5), 2, 5],
        ['friend', hero('fighter', 5), 3, 5],
        ['foe', dummy({ hp: 400 }), 6, 5],
      ],
      {
        pouch: {
          'potion-of-healing': 1,
          'potion-of-speed': 1,
          'spell-scroll/fireball': 1,
          'spell-scroll/misty-step': 1,
        },
      }
    );
    const me = fighterIn(battle, 'me');
    fighterIn(battle, 'friend').hp = 0;
    for (let step = 0; step < 10 && takeStep(battle, me, seededDraw(step)); step++);
    expect(fighterIn(battle, 'friend').hp).toBeGreaterThan(0);
    expect(battle.pouch).toEqual({ 'potion-of-speed': 1, 'spell-scroll/fireball': 1, 'spell-scroll/misty-step': 1 });
  });

  it('is struck with as magic by a magic weapon, which nothing proof against plain ones stands', () => {
    const hurtBy = (worn: string[]): number => {
      const battle = battleOf([
        ['me', withGear(hero('fighter'), worn), 5, 5],
        ['foe', dummy({ hp: 60, ac: 1, resists: ['nonmagical'] }), 6, 5],
      ]);
      const me = fighterIn(battle, 'me');
      const [sword] = gripOf(battle, me);
      expect(actionNamed(me, sword)).toBeDefined();
      doByHand(battle, me, { key: `action/blow/${sword}`, targets: ['foe'] }, rolls([10, 20], [8, 8], [8, 8]));
      return 60 - fighterIn(battle, 'foe').hp;
    };
    expect(hurtBy([])).toBe(5);
    expect(hurtBy(['weapon-1/Longsword'])).toBe(12);
  });

  it('has the spells of both editions read a scroll at their own strength', () => {
    for (const edition of RULES_EDITIONS) {
      const { spells } = rulesShelf(edition);
      const pouch = Object.fromEntries(spells.map((spell) => [scrollOf(spell), 1]));
      const battle = battleOf([['me', hero('wizard', 5, edition), 5, 5]], { edition, pouch });
      expect(uses(battle, fighterIn(battle, 'me'), 'item').length).toBeGreaterThan(40);
    }
  });
});
