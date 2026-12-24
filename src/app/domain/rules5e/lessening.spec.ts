import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { letFall } from '@axe/domain/rules5e/aloft';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { hasCondition } from '@axe/domain/rules5e/battle';
import { strike } from '@axe/domain/rules5e/blows';
import { hurt } from '@axe/domain/rules5e/harm';
import type { AttackAction, Creature, DamageKind, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const NEWER: RulesEdition = '5.2.1';
const OLDER: RulesEdition = '5.1';

const made = (role: AdventurerRole, level: number, edition: RulesEdition): Creature =>
  adventurerOf(role, level, edition, { spells: rulesShelf(edition).spells, picks: { people: 'dwarf' } });

const blowOf = (type: DamageKind, over: Partial<AttackAction> = {}): AttackAction => ({
  kind: 'attack',
  name: 'Blow',
  text: '',
  to: 'melee',
  reach: 5,
  bonus: 30,
  weapon: true,
  hit: { damage: [{ dice: '2d6', type }] },
  ...over,
});
const SHOT = blowOf('piercing', { to: 'ranged', range: [80, 320], reach: undefined });

/** A fight of one with a foe next to it and another six cells off. */
function fight(me: Creature, edition: RulesEdition, foe: Partial<Creature> = {}, change?: (battle: Battle) => void) {
  return (): Battle => {
    const battle = battleOf(
      [
        ['me', me, 5, 5],
        ['foe', dummy({ hp: 100, ...foe }), 6, 5],
        ['foe2', dummy({ hp: 100 }), 11, 5],
      ],
      { edition }
    );
    battle.turn = 'foe';
    change?.(battle);
    return battle;
  };
}

const struckBy =
  (action: AttackAction, by = 'foe') =>
  (battle: Battle, draw: Draw): Beat[] =>
    strike(battle, fighterIn(battle, by), action, fighterIn(battle, 'me'), draw);

describe('attacks a monk deflects', () => {
  const NAME = 'Deflect Attacks';
  const monk = made('monk', 3, NEWER);
  const make = fight(monk, NEWER);

  it('deal it less by a die, its dexterity and its level, for its reaction', () => {
    const { asked, done, battle } = askedThrough(
      make,
      struckBy(blowOf('slashing', { hit: { damage: [{ dice: '4d6', type: 'slashing' }] } })),
      rolls([15, 20], [6, 6], [6, 6], [6, 6], [6, 6], [2, 10]),
      [NAME]
    );
    expect(asked[0]).toMatchObject({
      about: { is: 'damage', who: 'foe', at: 'me', total: 24 },
      options: [{ id: NAME, dice: '-1d10+6', reaction: true }],
    });
    expect([dealtTo(done, 'me'), fighterIn(battle, 'me').reacted]).toEqual([{ slashing: 24 - 8 }, true]);
  });

  it('are turned on somebody near for a point of focus where nothing is left of them, in the same kind of damage', () => {
    const through = askedThrough(
      make,
      struckBy(blowOf('slashing')),
      rolls([15, 20], [1, 6], [1, 6], [9, 10], [6, 6], [6, 6], [1, 20]),
      [NAME, 'foe']
    );
    expect(through.asked[1]).toMatchObject({
      about: { is: 'turned', who: 'foe', at: 'me', name: 'Blow' },
      options: [{ id: 'foe', who: 'foe', left: 3 }],
    });
    expect([dealtTo(through.done, 'me'), dealtTo(through.done, 'foe')]).toEqual([
      { slashing: 0 },
      { slashing: 12 + 3 },
    ]);
    expect(fighterIn(through.battle, 'me').used).toEqual({ Ki: 1 });
    const saved = askedThrough(
      make,
      struckBy(blowOf('slashing')),
      rolls([15, 20], [1, 6], [1, 6], [9, 10], [6, 6], [6, 6], [20, 20]),
      [NAME, 'foe']
    );
    expect([dealtTo(saved.done, 'foe'), fighterIn(saved.battle, 'me').used]).toEqual([{}, { Ki: 1 }]);
    const far = askedThrough(make, struckBy(SHOT, 'foe2'), rolls([15, 20], [1, 6], [1, 6], [9, 10]), [NAME]);
    expect(far.asked[1].options.map(({ id }) => id)).toEqual(['foe', 'foe2']);
  });

  it('are of steel until it is of level 13, and struck by spells as well', () => {
    const asks = (level: number, type: DamageKind) =>
      askedThrough(fight(made('monk', level, NEWER), NEWER), struckBy(blowOf(type)), rolls([15, 20])).asked.length;
    expect([asks(3, 'fire'), asks(12, 'fire'), asks(13, 'fire'), asks(3, 'piercing')]).toEqual([0, 0, 1, 1]);
    expect(
      askedThrough(fight(made('monk', 2, NEWER), NEWER), struckBy(blowOf('piercing')), rolls([15, 20])).asked
    ).toEqual([]);
  });

  it('are lessened by one left to itself where that is worth it, and by one whose reaction is spent never', () => {
    const dealt = (dice: string, change?: (battle: Battle) => void) => {
      const battle = fight(monk, NEWER, {}, change)();
      const action = blowOf('slashing', { hit: { damage: [{ dice, type: 'slashing' }] } });
      const beats = struckBy(action)(battle, rolls([15, 20]));
      return beats.some((beat) => beat.is === 'use' && beat.name === NAME);
    };
    expect([dealt('2d6'), dealt('40d6')]).toEqual([true, false]);
    expect(dealt('2d6', (battle) => (fighterIn(battle, 'me').reacted = true))).toBe(false);
  });
});

describe('missiles a monk of the older rules catches', () => {
  const NAME = 'Deflect Missiles';
  const make = fight(made('monk', 3, OLDER), OLDER);

  it('are those of weapons from afar alone, thrown back with an attack for a point', () => {
    expect(askedThrough(make, struckBy(blowOf('slashing')), rolls([15, 20])).asked).toEqual([]);
    const ray = blowOf('cold', { to: 'ranged', range: [60, 60], reach: undefined, weapon: undefined, spell: true });
    expect(askedThrough(make, struckBy(ray, 'foe2'), rolls([15, 20], [1, 6], [1, 6])).asked).toEqual([]);
    const { asked, done, battle } = askedThrough(
      make,
      struckBy(SHOT, 'foe2'),
      rolls([15, 20], [1, 6], [1, 6], [9, 10], [15, 20], [15, 20], [3, 6], [3, 6]),
      [NAME, 'foe2']
    );
    expect(asked.map(({ about }) => about.is)).toEqual(['damage', 'turned']);
    expect(done.filter((beat) => beat.is === 'attack')).toMatchObject([
      { who: 'foe2' },
      { who: 'me', target: 'foe2', far: true, roll: { mode: 'disadvantage' } },
    ]);
    expect(dealtTo(done, 'foe2')).toEqual({ piercing: 3 + 3 + 3 });
    expect(fighterIn(battle, 'me').used).toEqual({ Ki: 1 });
  });

  it('take a hand that is free to catch, with a weapon in the other or none', () => {
    const asksOf = (grip: string[], change: (battle: Battle) => void = () => undefined): string[] => {
      const holding = fight(made('monk', 3, OLDER), OLDER, {}, (battle) => {
        fighterIn(battle, 'me').grip = grip;
        change(battle);
      });
      const { asked } = askedThrough(holding, struckBy(SHOT, 'foe2'), rolls([15, 20], [1, 6], [1, 6], [9, 10]), [NAME]);
      return asked.map(({ about }) => about.is);
    };
    const holdsFoe = (battle: Battle): void =>
      void fighterIn(battle, 'foe').effects.push({ name: 'Grapple', from: 'me', condition: 'grappled' });
    const inItsTurn = (battle: Battle): void => void (battle.turn = 'me');
    const both = ['damage', 'turned'];
    expect([asksOf([]), asksOf(['Dart']), asksOf(['Dart', 'Dart'])]).toEqual([both, both, ['damage']]);
    expect([asksOf([], holdsFoe), asksOf(['Dart'], holdsFoe)]).toEqual([both, ['damage']]);
    expect(asksOf(['Dart', 'Dart'], inItsTurn)).toEqual(['damage']);
  });

  it('are not thrown back where a giant hurled them', () => {
    const huge = fight(made('monk', 3, OLDER), OLDER, { size: 'huge' });
    const { asked } = askedThrough(huge, struckBy(SHOT), rolls([15, 20], [1, 6], [1, 6], [9, 10]), [NAME]);
    expect(asked.map(({ about }) => about.is)).toEqual(['damage']);
  });
});

describe('missiles a stone giant of the newer rules deflects', () => {
  const NAME = 'Deflect Missile';
  const make = (): Battle => {
    const battle = battleOf([
      ['me', rulesShelf(NEWER).monster('stone-giant'), 5, 5],
      ['foe', dummy({ hp: 100 }), 8, 5],
      ['foe2', dummy({ hp: 100 }), 14, 5],
      ['far', dummy({ hp: 100 }), 5, 21],
    ]);
    battle.turn = 'foe2';
    return battle;
  };

  it('deal it less by its reaction, and are turned with nothing left of them on anybody it sees in sixty feet', () => {
    const { asked, done, battle } = askedThrough(
      make,
      struckBy(SHOT, 'foe2'),
      rolls([15, 20], [4, 6], [4, 6], [2, 10], [3, 10], [1, 20]),
      [NAME, 'foe']
    );
    expect(asked[0]).toMatchObject({
      about: { is: 'damage', who: 'foe2', at: 'me', total: 8 },
      options: [{ id: NAME, dice: '-1d10+6', reaction: true }],
    });
    expect(asked[1].options.map(({ id }) => id).sort()).toEqual(['foe', 'foe2']);
    expect(done).toContainEqual(expect.objectContaining({ is: 'save', who: 'foe', ability: 'dex', dc: 17 }));
    expect([dealtTo(done, 'me'), dealtTo(done, 'foe')]).toEqual([{ piercing: 0 }, { force: 3 + 6 }]);
    expect(fighterIn(battle, 'me').reacted).toBe(true);
  });

  it('are turned on nobody where some of them is left', () => {
    const { asked, done } = askedThrough(make, struckBy(SHOT, 'foe2'), rolls([15, 20], [6, 6], [6, 6], [1, 10]), [
      NAME,
    ]);
    expect(asked.map(({ about }) => about.is)).toEqual(['damage']);
    expect(dealtTo(done, 'me')).toEqual({ piercing: 12 - 7 });
  });

  it('are none of those from near, nor any that neither bludgeon, pierce nor slash', () => {
    const ray = blowOf('cold', { to: 'ranged', range: [80, 320], reach: undefined });
    for (const [blow, by] of [
      [blowOf('slashing'), 'foe'],
      [ray, 'foe2'],
    ] as const)
      expect(askedThrough(make, struckBy(blow, by), rolls([15, 20])).asked).toEqual([]);
  });

  it('are deflected once, till it has that back on a five or a six as a turn of its own starts', () => {
    const { battle } = askedThrough(make, struckBy(SHOT, 'foe2'), rolls([15, 20], [4, 6], [4, 6], [2, 10]), [NAME]);
    const giant = fighterIn(battle, 'me');
    const has = (): boolean => {
      giant.reacted = false;
      return askedThrough(() => battle, struckBy(SHOT, 'foe2'), rolls([15, 20])).asked.length > 0;
    };
    expect(has()).toBe(false);
    beginTurn(battle, giant, rolls([4, 6]));
    expect(has()).toBe(false);
    beginTurn(battle, giant, rolls([5, 6]));
    expect(has()).toBe(true);
  });
});

describe('the ward a ranger takes against what hurts it', () => {
  const make = fight(made('ranger', 15, NEWER), NEWER);
  const burnt = (battle: Battle, draw: Draw): Beat[] => {
    const parts = [
      { type: 'fire' as const, amount: 20 },
      { type: 'cold' as const, amount: 9 },
    ];
    return hurt(battle, fighterIn(battle, 'me'), parts, { name: 'x', by: 'foe' }, draw);
  };

  it('halves one kind of what it is dealt, that and what comes of it for the rest of the turn', () => {
    const { asked, done, battle } = askedThrough(make, burnt, rolls(), ['fire']);
    expect(asked[0].options).toMatchObject([{ id: 'fire', against: 'fire' }, { id: 'cold' }]);
    expect(dealtTo(done, 'me')).toEqual({ fire: 10, cold: 9 });
    const again = askedThrough(() => battle, burnt, rolls());
    expect([again.asked, dealtTo(again.done, 'me')]).toEqual([[], { fire: 10, cold: 9 }]);
  });

  it('is not to be had against what it takes half of already', () => {
    const proof = fight({ ...made('ranger', 15, NEWER), resists: ['fire'] }, NEWER);
    const { asked } = askedThrough(proof, burnt, rolls());
    expect(asked[0].options.map(({ id }) => id)).toEqual(['cold']);
  });

  it('is not there before level 15', () => {
    expect(askedThrough(fight(made('ranger', 14, NEWER), NEWER), burnt, rolls()).asked).toEqual([]);
  });
});

it('has a monk fall softly from level 4, unharmed and on its feet from no great height', () => {
  for (const edition of [NEWER, OLDER]) {
    const falls = (level: number) => {
      const battle = fight(made('monk', level, edition), edition, {}, (one) => (fighterIn(one, 'me').up = 30))();
      const beats = letFall(battle, rolls([6, 6], [6, 6], [6, 6]));
      const me = fighterIn(battle, 'me');
      return [dealtTo(beats, 'me').bludgeoning, hasCondition(me, 'prone'), me.reacted === true];
    };
    expect([falls(3), falls(4)]).toEqual([
      [18, true, false],
      [0, false, true],
    ]);
  }
});
