import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn, isTagged } from '@axe/domain/rules5e/battle';
import { strike } from '@axe/domain/rules5e/blows';
import { takeStep } from '@axe/domain/rules5e/choose';
import { armourOf } from '@axe/domain/rules5e/conditions';
import { corrodiblesOf } from '@axe/domain/rules5e/corroding';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { AttackAction, Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { CLANKING } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { usesOf } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { does, HIT, type Met, met, ONE, TWENTY } from '@axe/testing/rules5e-met';

const blow = (name: string, more: Partial<AttackAction> = {}): AttackAction => ({
  kind: 'attack',
  name,
  text: '',
  to: 'melee',
  bonus: 10,
  reach: 5,
  hit: { damage: [{ dice: '1d8+8', type: 'piercing' }] },
  ...more,
});
const armed = (...names: string[]): Partial<Creature> => ({ actions: names.map((name) => blow(name)) });
const PLATED = { wears: 'plate', ac: 18, tags: [CLANKING] } satisfies Partial<Creature>;
const CORRODIBLE = { ...PLATED, ac: 20, tags: [CLANKING, 'shield'], ...armed('Longsword') } satisfies Partial<Creature>;

const corroded = (beats: readonly Beat[]) =>
  beats.flatMap((beat) => {
    if (beat.is !== 'corrode') return [];
    const { is: _is, name: _name, ...one } = beat;
    return [one];
  });
/** `a` strikes the monster with a blow of its own, by its name, hitting unless told otherwise. */
const strikes = ({ battle, foe }: Met, by: Fighter, name: string, draw: Draw = rolls(HIT)): Beat[] => {
  const action = by.creature.actions!.find((one): one is AttackAction => one.kind === 'attack' && one.name === name)!;
  return strike(battle, by, action, foe, draw);
};
const turnOf = ({ battle, foe }: Met, draw: Draw = rolls()): Beat[] => {
  battle.turn = foe.id;
  const beats: Beat[] = [];
  for (let step = takeStep(battle, foe, draw); step; step = takeStep(battle, foe, draw)) beats.push(...step);
  return beats;
};

describe('a pseudopod that corrodes armour', () => {
  const after = (edition: RulesEdition, monster: string, worn: Partial<Creature>): number => {
    const at = met(edition, monster, { ac: 15, ...worn });
    does(at, monster === 'black-pudding' && edition === '5.2.1' ? 'Dissolving Pseudopod' : 'Pseudopod', TWENTY);
    return armourOf(at.a);
  };

  it('has any armour with no magic in it give one less, but by the older gray ooze’s that of metal alone', () => {
    const worn = (['chain-shirt', 'hide'] as const).map((wears) => ({ wears }));
    expect(worn.map((one) => after('5.1', 'black-pudding', one))).toEqual([14, 14]);
    expect(worn.map((one) => after('5.1', 'gray-ooze', one))).toEqual([14, 15]);
    expect(worn.map((one) => after('5.2.1', 'black-pudding', one))).toEqual([14, 14]);
    expect(worn.map((one) => after('5.2.1', 'gray-ooze', one))).toEqual([14, 14]);
  });

  it('does nothing to magic armour, to a shield, or to one who wears none', () => {
    const [magic, shield] = [{ wears: 'plate', magicOn: ['armour'] } as const, { tags: ['shield'] }];
    for (const edition of ['5.1', '5.2.1'] as const) {
      expect([magic, shield, {}].map((one) => after(edition, 'black-pudding', one))).toEqual([15, 15, 15]);
    }
  });

  it('adds up with each hit till the armour is ruined, and clanks no more', () => {
    const at = met('5.2.1', 'gray-ooze', { ...PLATED, wears: 'scale-mail', ac: 14 });
    const each = Array.from({ length: 5 }, () => corroded(does(at, 'Pseudopod', TWENTY)));
    const one = (less: number) => ({ who: 'a', what: 'armour', less });
    expect(each).toEqual([[one(1)], [one(2)], [one(3)], [{ ...one(4), ruined: true }], []]);
    expect([armourOf(at.a), isTagged(at.a, CLANKING)]).toEqual([10, false]);
  });

  it('does so to one it brings down, and does not by a miss', () => {
    const at = met('5.1', 'black-pudding', PLATED);
    at.a.hp = 1;
    expect(corroded(does(at, 'Pseudopod', ONE))).toEqual([]);
    expect(corroded(does(at, 'Pseudopod', TWENTY))).toEqual([{ who: 'a', what: 'armour', less: 1 }]);
    expect(at.a.hp).toBe(0);
  });
});

describe('a weapon that strikes what corrodes it', () => {
  const wornBy = (edition: RulesEdition, monster: string, name: string, more: Partial<AttackAction> = {}): number => {
    const at = met(edition, monster, { actions: [blow(name, more)] });
    strikes(at, at.a, name);
    return at.a.corroded?.weapons?.[name] ?? 0;
  };

  it('is the worse for it where it is made of what corrodes: anything at all, by the newer book', () => {
    const all = ['Longsword', 'Club', 'Whip', 'Unarmed Strike', 'Claw'];
    const ofAll = (edition: RulesEdition, monster: string): number[] =>
      all.map((name) => wornBy(edition, monster, name));
    expect(ofAll('5.1', 'rust-monster')).toEqual([1, 0, 0, 0, 0]);
    expect(ofAll('5.1', 'gray-ooze')).toEqual([1, 0, 0, 0, 0]);
    expect(ofAll('5.1', 'black-pudding')).toEqual([1, 1, 0, 0, 0]);
    expect(ofAll('5.2.1', 'gray-ooze')).toEqual([1, 1, 1, 0, 0]);
    expect(ofAll('5.2.1', 'black-pudding')).toEqual([1, 1, 1, 0, 0]);
    expect(ofAll('5.2.1', 'rust-monster')).toEqual([0, 0, 0, 0, 0]);
  });

  it('is none the worse with magic in it, be that a spell’s, nor by a miss', () => {
    expect(wornBy('5.1', 'gray-ooze', 'Longsword', { magical: true })).toBe(0);
    const at = met('5.1', 'gray-ooze', armed('Longsword'));
    strikes(at, at.a, 'Longsword', rolls(ONE));
    at.a.effects.push({ name: 'magic-weapon', from: 'a', boon: { arms: { weapon: 'Longsword', magical: true } } });
    strikes(at, at.a, 'Longsword');
    expect(at.a.corroded).toBeUndefined();
  });

  it('is so as it is thrown as well, but not as it only shoots what strikes', () => {
    const afar = { to: 'ranged', reach: undefined, range: [80, 320] } satisfies Partial<AttackAction>;
    for (const edition of ['5.1', '5.2.1'] as const) {
      const all = ['Dagger', 'Javelin', 'Longbow', 'Hand Crossbow', 'Sling'];
      expect(all.map((name) => wornBy(edition, 'gray-ooze', name, afar))).toEqual([1, 1, 0, 0, 0]);
    }
  });

  it('is so as a spell strikes with it, and is the worse for that spell too, till it is ruined and strikes no more', () => {
    const at = met('5.2.1', 'gray-ooze');
    const casting = casterOf({}).actions![0] as SpellsAction;
    const actions = [{ ...casting, spells: [{ spell: 'true-strike' }] }, blow('Mace', { bonus: 2, plus: 0 })];
    at.a.creature = { ...at.a.creature, actions };
    at.battle.turn = 'a';
    const cast = (): { total: number; worn: number } | undefined => {
      at.a.spent = freshTurn();
      const use = handUsesOf(at.battle, at.a).find(({ name }) => name === 'true-strike');
      if (!use?.isReady) return undefined;
      const beats = doByHand(at.battle, at.a, { key: use.key, targets: ['foe'] }, rolls(HIT, HIT)) ?? [];
      const [total] = beats.flatMap((beat) => (beat.is === 'attack' ? [beat.roll.total] : []));
      return { total, worn: at.a.corroded?.weapons?.['Mace'] ?? 0 };
    };
    const [first, second] = [cast(), cast()];
    expect([first?.worn, second?.worn]).toEqual([1, 2]);
    expect(first!.total - second!.total).toBe(1);
    at.a.corroded = { weapons: { Mace: 5 } };
    expect(cast()).toBeUndefined();
  });

  it('has to have dealt it something by the newer book, and only to have hit it by the older', () => {
    const wear = (edition: RulesEdition): number => {
      const at = met(edition, 'gray-ooze', armed('Longsword'));
      at.foe.creature = { ...at.foe.creature, immune: ['piercing'] };
      strikes(at, at.a, 'Longsword');
      return at.a.corroded?.weapons?.['Longsword'] ?? 0;
    };
    expect([wear('5.1'), wear('5.2.1')]).toEqual([1, 0]);
  });

  it('deals one less each time by the older book, and hits by one less by the newer', () => {
    const come = (edition: RulesEdition, less: number): [number | undefined, number] => {
      const at = met(edition, edition === '5.1' ? 'rust-monster' : 'black-pudding', armed('Longsword'));
      at.a.corroded = { weapons: { Longsword: less } };
      const beats = strikes(at, at.a, 'Longsword', rolls(HIT, [4, 8]));
      const [struck] = beats.flatMap((beat) => (beat.is === 'attack' ? [beat.roll.total] : []));
      return [struck, dealtTo(beats, 'foe')['piercing']];
    };
    expect([come('5.1', 0), come('5.1', 3)]).toEqual([
      [25, 12],
      [25, 9],
    ]);
    expect([come('5.2.1', 0), come('5.2.1', 3)]).toEqual([
      [25, 12],
      [22, 12],
    ]);
  });

  it('is of no more use the fifth time, which the hand tells as ruined, not as dropped alone', () => {
    const at = met('5.1', 'rust-monster', armed('Longsword', 'Club'));
    at.battle.turn = 'a';
    at.a.corroded = { weapons: { Longsword: 4 } };
    const struckWith = () => usesOf(at.battle, at.a, 'action').map(({ action }) => action.name);
    expect(struckWith()).toEqual(expect.arrayContaining(['Longsword', 'Club']));
    expect(corroded(strikes(at, at.a, 'Longsword'))).toEqual([
      { who: 'a', what: 'weapon', item: 'Longsword', less: 5, ruined: true },
    ]);
    expect(struckWith()).not.toContain('Longsword');
    const [sword, club] = ['Longsword', 'Club'].map((name) =>
      handUsesOf(at.battle, at.a).find((use) => use.name === name)
    );
    expect([sword?.isReady, sword?.lost, sword?.ruined]).toEqual([false, true, true]);
    expect([club?.isReady, club?.lost, club?.ruined]).toEqual([true, undefined, undefined]);
  });

  it('is only told of for a character of somebody’s own, whose sheet nobody but they change', () => {
    const at = met('5.1', 'black-pudding', { id: 'own', wears: 'plate', actions: [blow('長剣')] });
    expect(corroded(strikes(at, at.a, '長剣'))).toEqual([
      { who: 'a', what: 'weapon', item: '長剣', less: 1, unsure: true },
    ]);
    expect(corroded(does(at, 'Pseudopod', TWENTY))).toEqual([{ who: 'a', what: 'armour', less: 1, unsure: true }]);
    expect(at.a.corroded).toBeUndefined();
  });
});

describe('the antennae of a rust monster', () => {
  it('find the armour and the weapons of metal, and by the older book a shield beside such armour', () => {
    const found = (edition: RulesEdition, worn: Partial<Creature>): string[] => {
      const { battle, foe, a } = met(edition, 'rust-monster', { ...worn, ...armed('Longsword', 'Club', 'Bite') });
      const lash = foe.creature.actions!.find(({ name }) => name === 'Antennae')!;
      const corroding = lash.kind === 'save' ? lash.fail!.corrodes! : undefined!;
      return corrodiblesOf(battle, a, corroding).map(({ what, item }) => item ?? what);
    };
    const [clad, hide] = [
      { ...PLATED, tags: ['shield'] },
      { wears: 'hide' as const, tags: ['shield'] },
    ];
    expect([found('5.1', clad), found('5.1', hide)]).toEqual([['armour', 'shield', 'Longsword'], ['Longsword']]);
    expect([found('5.2.1', clad), found('5.2.1', hide)]).toEqual([['armour', 'Longsword'], ['Longsword']]);
    expect(found('5.1', { ...clad, magicOn: ['armour', 'shield'] })).toEqual(['Longsword']);
  });

  it('corrode what a saving throw does not keep from them, and touch nobody with nothing to corrode', () => {
    const at = met('5.1', 'rust-monster', PLATED);
    expect(corroded(does(at, 'Antennae', TWENTY))).toEqual([]);
    expect(corroded(does(at, 'Antennae', ONE))).toEqual([{ who: 'a', what: 'armour', less: 1 }]);
    at.a.creature = dummy();
    expect(does(at, 'Antennae', ONE).some(({ is }) => is === 'save')).toBe(false);
  });

  it('go for what is missed the most where they see to themselves: a weapon ruined by it before its armour', () => {
    const at = met('5.1', 'rust-monster', CORRODIBLE);
    expect(corroded(does(at, 'Antennae', ONE))).toMatchObject([{ what: 'armour' }]);
    at.a.corroded = { weapons: { Longsword: 4 } };
    expect(corroded(does(at, 'Antennae', ONE))).toMatchObject([{ item: 'Longsword', ruined: true }]);
    expect(corroded(does(at, 'Antennae', ONE))).toMatchObject([{ what: 'armour' }]);
  });

  it('go for what whoever has them picks, asked where there are several to pick of', () => {
    const make = (): Battle => {
      const { battle, foe, a } = met('5.1', 'rust-monster', CORRODIBLE);
      [foe.side, a.side] = ['party', 'foes'];
      return battle;
    };
    const lash = (battle: Battle, draw: Draw): Beat[] => {
      const at = { battle, foe: fighterIn(battle, 'foe'), a: fighterIn(battle, 'a') } as Met;
      return doByHand(battle, at.foe, { key: keyOf(at, 'Antennae'), targets: ['a'] }, draw) ?? [];
    };
    const { done, asked } = askedThrough(make, lash, rolls(ONE), ['shield']);
    expect(asked.map(({ about, options }) => [about.is, options.map(({ thing, name }) => name || thing)])).toEqual([
      ['corrodes', ['armour', 'shield', 'Longsword']],
    ]);
    expect(corroded(done)).toEqual([{ who: 'a', what: 'shield', less: 1 }]);
    expect(corroded(askedThrough(make, lash, rolls(ONE)).done)).toEqual([]);
  });

  it('are what it does with its turn beside one in metal, and its bite is where that is none', () => {
    const did = (edition: RulesEdition, worn: Partial<Creature>): string[] => {
      const beats = turnOf(met(edition, 'rust-monster', worn, { friend: { hp: 0 } }));
      return [...new Set(beats.flatMap((beat) => (beat.is === 'use' || beat.is === 'attack' ? [beat.name] : [])))];
    };
    expect(did('5.1', CORRODIBLE)).toContain('Antennae');
    expect(did('5.1', {})).toEqual(['Bite']);
    expect(did('5.2.1', CORRODIBLE)).toEqual(expect.arrayContaining(['Bite', 'Antennae']));
  });
});

/** The key the hand has a use of a fighter's go by, by its name. */
function keyOf({ battle, foe }: Met, name: string): string {
  battle.turn = foe.id;
  return handUsesOf(battle, foe).find((use) => use.name === name)!.key;
}

describe('the antennae a rust monster lashes out with as it is hit, by the newer book', () => {
  const REFLEX = 'Reflexive Antennae';
  const lashed = (beats: readonly Beat[]): string[] =>
    beats.flatMap((beat) => (beat.is === 'save' && beat.name === REFLEX ? [beat.who] : []));

  it('goes for whoever hit it, once a round, and not by a miss', () => {
    const at = met('5.2.1', 'rust-monster', CORRODIBLE, { friend: CORRODIBLE });
    at.foe.hp = at.foe.maxHp = 200;
    expect(lashed(strikes(at, at.a, 'Longsword', rolls(ONE)))).toEqual([]);
    expect(at.foe.reacted).toBeFalsy();
    const beats = strikes(at, at.a, 'Longsword', rolls(HIT, [4, 8], ONE));
    expect(lashed(beats)).toEqual(['a']);
    expect(corroded(beats)).toMatchObject([{ who: 'a', less: 1 }]);
    expect(lashed(strikes(at, at.a, 'Longsword'))).toEqual([]);
    at.foe.reacted = false;
    expect(lashed(strikes(at, at.friend, 'Longsword'))).toEqual(['friend']);
  });

  it('goes for another it reaches where the one who hit it is out of reach, or has nothing to corrode', () => {
    const far = met('5.2.1', 'rust-monster', {}, { friend: CORRODIBLE });
    expect(lashed(strikes(far, far.a, 'Club', rolls(HIT, [1, 6], ONE)))).toEqual(['friend']);
    const bare = met('5.2.1', 'rust-monster');
    expect(lashed(strikes(bare, bare.a, 'Club'))).toEqual([]);
    expect(bare.foe.reacted).toBeFalsy();
  });

  it('is nothing the one of the older book does', () => {
    const at = met('5.1', 'rust-monster', CORRODIBLE);
    expect(strikes(at, at.a, 'Longsword').some(({ is }) => is === 'save')).toBe(false);
  });
});

describe('metal that lies on the ground beside a rust monster', () => {
  const lying = (edition: RulesEdition, name: string, at = 129): Met => {
    const one = met(edition, 'rust-monster', armed('Longsword', 'Club'));
    one.battle.dropped = [{ who: 'a', name, at }];
    return one;
  };
  const named = (edition: RulesEdition): string => (edition === '5.1' ? 'Antennae (Object)' : 'Destroy Metal');

  /** What comes of the hand having it touch what lies on a cell. */
  const ruined = (at: Met, edition: RulesEdition, cell = 129) =>
    corroded(doByHand(at.battle, at.foe, { key: keyOf(at, named(edition)), targets: [], at: cell }, rolls()) ?? []);

  it('is ruined at a touch, for its owner to have no more', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const at = lying(edition, 'Longsword');
      expect(ruined(at, edition)).toEqual([{ who: 'a', what: 'weapon', item: 'Longsword', less: 5, ruined: true }]);
      expect(at.battle.dropped).toEqual([]);
      expect(usesOf(at.battle, at.a, 'action').map(({ action }) => action.name)).not.toContain('Longsword');
    }
  });

  it('is nothing it can do where that is of wood, or out of its reach', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      expect(ruined(lying(edition, 'Longsword'), edition)).toHaveLength(1);
      expect(ruined(lying(edition, 'Club'), edition)).toEqual([]);
      expect(ruined(lying(edition, 'Longsword', 9), edition, 9)).toEqual([]);
      expect(ruined(lying(edition, 'Longsword'), edition, 130)).toEqual([]);
    }
  });

  it('has to be seen by the older book alone', () => {
    const isRuined = (edition: RulesEdition): boolean => {
      const at = lying(edition, 'Longsword');
      at.foe.effects.push({ name: 'x', from: 'a', condition: 'blinded' });
      return ruined(at, edition).length > 0;
    };
    expect([isRuined('5.1'), isRuined('5.2.1')]).toEqual([false, true]);
  });
});
