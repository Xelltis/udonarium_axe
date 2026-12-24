import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { rollSave, type SaveAgainst } from '@axe/domain/rules5e/battle-rolls';
import { strike } from '@axe/domain/rules5e/blows';
import { doByHand } from '@axe/domain/rules5e/hand';
import { askSaves } from '@axe/domain/rules5e/harm';
import { rollInitiative } from '@axe/domain/rules5e/initiative';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { actionNamed } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const NEWER: RulesEdition = '5.2.1';
const OLDER: RulesEdition = '5.1';

type Die = readonly [face: number, sides: number];

/** An adventurer of a calling with nothing left to do about its rolls but what a test is about. */
function made(role: AdventurerRole, level: number, edition: RulesEdition, only: string, seed?: string): Creature {
  const one = adventurerOf(role, level, edition, { spells: rulesShelf(edition).spells, seed });
  return {
    ...one,
    traits: one.traits?.filter(({ name, mends, does }) => name === only || (!mends && does !== 'inspired')),
  };
}

/** A fight of one adventurer beside a friend, with a foe next to both, anew each time. */
function fight(me: Creature, edition: RulesEdition, foe: Partial<Creature> = {}, change?: (battle: Battle) => void) {
  return (): Battle => {
    const battle = battleOf(
      [
        ['me', me, 5, 5],
        ['foe', dummy({ hp: 200, ...foe }), 6, 5],
        ['friend', dummy({ hp: 50 }), 6, 6],
      ],
      { edition }
    );
    change?.(battle);
    return battle;
  };
}

const check =
  (dc: number, who = 'me') =>
  (battle: Battle, draw: Draw) =>
    rollCheck(battle, fighterIn(battle, who), { ability: 'int', plus: 0, dc }, draw).total;
const save =
  (dc: number, who = 'me', against: Partial<SaveAgainst> = {}) =>
  (battle: Battle, draw: Draw) =>
    rollSave(battle, fighterIn(battle, who), 'int', dc, { name: 'x', by: 'foe', ...against }, draw).made;
const blow =
  (who: string, target: string, name = 'Club') =>
  (battle: Battle, draw: Draw): Beat[] => {
    const attacker = fighterIn(battle, who);
    return strike(battle, attacker, actionNamed(attacker, name) as AttackAction, fighterIn(battle, target), draw);
  };
const isHit = (beats: readonly Beat[]) => beats.some((beat) => beat.is === 'attack' && beat.hit);
const hurtBy = (beats: readonly Beat[]) => beats.reduce((sum, beat) => sum + (beat.is === 'hurt' ? beat.amount : 0), 0);

/** A fight in which a bard has inspired `me`. */
const inspired = (edition: RulesEdition) =>
  fight(dummy(), edition, {}, (battle) => {
    const bard = made('bard', 1, edition, '');
    const giver = battleOf([['bard', bard, 5, 6]], { edition }).fighters[0];
    battle.fighters.push(giver);
    battle.turn = 'bard';
    doByHand(battle, giver, { key: 'bonus/deed/Bardic Inspiration', targets: ['me'] }, rolls());
  });

describe('the inspiration of a bard', () => {
  it('is added to a test that failed by the newer rules, and before anybody is told by the older', () => {
    const newer = askedThrough(inspired(NEWER), check(12), rolls([9, 20], [4, 6]), ['Bardic Inspiration']);
    expect(newer.asked[0]).toMatchObject({
      about: { is: 'check', total: 9, dc: 12, made: false },
      options: [{ id: 'Bardic Inspiration', dice: '+1d6' }],
    });
    expect([newer.done, fighterIn(newer.battle, 'me').effects]).toEqual([13, []]);
    expect(askedThrough(inspired(NEWER), check(12), rolls([12, 20])).asked).toEqual([]);

    const older = askedThrough(inspired(OLDER), check(12), rolls([12, 20], [4, 6]), ['Bardic Inspiration']);
    expect(older.asked[0].about).not.toHaveProperty('made');
    expect(older.done).toBe(16);
  });

  it('is kept for later where it is let be', () => {
    const { battle } = askedThrough(inspired(NEWER), save(12), rolls([2, 20]));
    expect(fighterIn(battle, 'me').effects.map(({ name }) => name)).toEqual(['Bardic Inspiration']);
  });
});

describe('the words a bard cuts with', () => {
  const NAME = 'Cutting Words';
  const bard = (edition: RulesEdition) => made('bard', 3, edition, NAME);

  it('take the die of its inspiration off an attack that hit by the newer rules, by its reaction', () => {
    const make = fight(bard(NEWER), NEWER);
    const { asked, done, battle } = askedThrough(make, blow('foe', 'friend'), rolls([9, 20], [5, 6]), [NAME]);
    expect(asked[0]).toMatchObject({ who: 'me', about: { is: 'attack', who: 'foe', made: true } });
    expect(asked[0].options).toEqual([{ id: NAME, name: NAME, dice: '-1d6', left: 3, reaction: true }]);
    expect(isHit(done)).toBe(false);
    expect(fighterIn(battle, 'me')).toMatchObject({ reacted: true, used: { 'Bardic Inspiration': 1 } });
    expect(askedThrough(make, blow('foe', 'friend'), rolls([2, 20])).asked).toEqual([]);
  });

  it('are asked for before anybody is told by the older rules, of those alone who hear them and may be charmed', () => {
    const asks = (foe: Partial<Creature> = {}, change?: (battle: Battle) => void) =>
      askedThrough(fight(bard(OLDER), OLDER, foe, change), check(10, 'foe'), rolls([2, 20])).asked.length;
    expect(asks()).toBe(1);
    expect(asks({ conditionImmune: ['charmed'] })).toBe(0);
    expect(
      asks({}, (battle) => fighterIn(battle, 'foe').effects.push({ name: 'x', from: 'x', condition: 'deafened' }))
    ).toBe(0);
  });

  it('take it off the damage somebody rolled, once for a roll that is dealt to several', () => {
    const make = fight(bard(NEWER), NEWER);
    const struck = askedThrough(make, blow('foe', 'friend'), rolls([19, 20], [6, 6], [3, 6]), [NAME]);
    expect(struck.asked[0].about).toEqual({ is: 'damage', who: 'foe', at: 'friend', name: 'Club', total: 8 });
    expect(hurtBy(struck.done)).toBe(5);

    const burst = (battle: Battle, draw: Draw) => {
      const asked = { save: 'dex', dc: 30, fail: { damage: [{ dice: '4d6', type: 'fire' }] } } as const;
      const whom = ['me', 'friend'].map((id) => fighterIn(battle, id));
      return askSaves(
        battle,
        fighterIn(battle, 'foe'),
        whom,
        { ...asked, fail: { damage: [...asked.fail.damage] } },
        { name: 'Burst', by: 'foe' },
        draw
      );
    };
    const fire: Die[] = [
      [6, 6],
      [6, 6],
      [6, 6],
      [6, 6],
    ];
    const both = askedThrough(make, burst, rolls(...fire, [1, 20], [5, 6], [1, 20]), [NAME]);
    expect(both.asked.filter(({ about }) => about.is === 'damage')).toHaveLength(1);
    expect(hurtBy(both.done)).toBe(19 * 2);
  });

  it('are kept by a bard left to itself for damage that would bring somebody of its side down', () => {
    const cuts = (hp: number) => {
      const battle = fight(bard(NEWER), NEWER, {}, (one) => (fighterIn(one, 'friend').hp = hp))();
      battle.fighters[0].used = { 'Bardic Inspiration': 1 };
      return hurtBy(blow('foe', 'friend')(battle, rolls([19, 20], [6, 6], [3, 6]))) < 8;
    };
    expect([cuts(50), cuts(8), cuts(1)]).toEqual([false, true, false]);
  });
});

it('has a bard have a save against being charmed or frightened rolled again with advantage, its own or that of one near', () => {
  const NAME = 'Countercharm';
  const make = fight(made('bard', 7, NEWER, NAME), NEWER);
  const against = { brings: ['frightened'] as const };
  const { done, asked, battle } = askedThrough(make, save(15, 'friend', against), rolls([3, 20], [4, 20], [17, 20]), [
    NAME,
  ]);
  expect(asked[0]).toMatchObject({ who: 'me', about: { who: 'friend' }, options: [{ reaction: true }] });
  expect([done, fighterIn(battle, 'me').reacted]).toEqual([true, true]);
  expect(askedThrough(make, save(15, 'friend'), rolls([3, 20])).asked).toEqual([]);
  expect(askedThrough(make, save(20, 'me', against), rolls([3, 20])).asked).toHaveLength(1);
});

describe('what an adventurer adds to a test of its own', () => {
  it('is the die of its inspiration for a peerless bard, spent by the newer rules only where it does', () => {
    const NAME = 'Peerless Skill';
    const used = (edition: RulesEdition, dc: number) => {
      const made14 = made('bard', 14, edition, NAME);
      const { battle, asked } = askedThrough(fight(made14, edition), check(dc), rolls([9, 20], [2, 10]), [NAME]);
      return [asked.length, fighterIn(battle, 'me').used['Bardic Inspiration'] ?? 0, 'made' in asked[0].about];
    };
    expect(used(NEWER, 11)).toEqual([1, 1, true]);
    expect(used(NEWER, 19)).toEqual([1, 0, true]);
    expect(used(OLDER, 19)).toEqual([1, 1, false]);
    const attack = blow('me', 'foe', 'Dagger');
    const strikes = (edition: RulesEdition) =>
      askedThrough(fight(made('bard', 14, edition, NAME), edition, { ac: 30 }), attack, rolls([12, 20])).asked.length;
    expect([strikes(NEWER), strikes(OLDER)]).toEqual([1, 0]);
  });

  it('is a ten-sided die for a tactical fighter, for a second wind that is not spent where it does not do', () => {
    const NAME = 'Tactical Mind';
    const used = (dc: number) => {
      const make = fight(made('fighter', 2, NEWER, NAME), NEWER);
      const { battle } = askedThrough(make, check(dc), rolls([9, 20], [5, 10]), [NAME]);
      return fighterIn(battle, 'me').used;
    };
    expect([used(14), used(15)]).toEqual([{ 'Second Wind': 1 }, {}]);
  });

  it('is a ten-sided die for a warlock with luck of its patron, as often as each edition has it', () => {
    const NAME = 'Dark One’s Own Luck'.replace('’', "'");
    const left = (edition: RulesEdition) =>
      askedThrough(fight(made('warlock', 6, edition, NAME), edition), save(15), rolls([9, 20], [6, 10]), [NAME]);
    expect(left(NEWER)).toMatchObject({ done: true, asked: [{ options: [{ left: 4 }] }] });
    expect(left(OLDER)).toMatchObject({ done: true, asked: [{ options: [{ left: 1 }] }] });
  });
});

it('has a monk roll a failed save again for a point of its own', () => {
  for (const [edition, name] of [
    [NEWER, 'Disciplined Survivor'],
    [OLDER, 'Diamond Soul'],
  ] as const) {
    const make = fight(made('monk', 14, edition, name), edition);
    const { done, asked, battle } = askedThrough(make, save(15), rolls([2, 20], [18, 20]), [name]);
    expect([done, asked[0].options[0].left, fighterIn(battle, 'me').used]).toEqual([true, 14, { Ki: 1 }]);
  }
});

it('has a rogue with luck turn a failed test into a 20, but an attack into a hit by the older rules', () => {
  const NAME = 'Stroke of Luck';
  const make = (edition: RulesEdition) => fight(made('rogue', 20, edition, NAME), edition, { ac: 40 });
  const struck = (edition: RulesEdition) =>
    askedThrough(make(edition), blow('me', 'foe', 'Shortsword'), rolls([2, 20]), [NAME]).done;
  expect(struck(NEWER)[0]).toMatchObject({ hit: true, crit: true, roll: { faces: [20] } });
  expect(struck(OLDER)[0]).toMatchObject({ hit: true, crit: false, roll: { faces: [2] } });
  for (const edition of [NEWER, OLDER])
    expect(askedThrough(make(edition), check(19), rolls([2, 20]), [NAME]).done).toBe(20);
  expect(askedThrough(make(NEWER), save(30), rolls([2, 20])).asked).toEqual([]);
  expect(askedThrough(make(NEWER), save(20), rolls([2, 20]), [NAME]).done).toBe(true);
  expect(askedThrough(make(OLDER), save(20), rolls([2, 20])).asked).toEqual([]);
});

it('has a champion of the older rules hold its shield before one beside it, for an attack to be rolled the worse', () => {
  const NAME = 'Protection';
  const make = fight(made('fighter', 10, OLDER, NAME), OLDER);
  const guarded = askedThrough(make, blow('foe', 'friend'), rolls([19, 20], [3, 20]), [NAME]);
  expect(guarded.asked[0]).toMatchObject({ who: 'me', about: { is: 'aimed', who: 'foe', at: 'friend', name: 'Club' } });
  expect(guarded.done.find(({ is }) => is === 'attack')).toMatchObject({ hit: false, roll: { mode: 'disadvantage' } });
  expect(fighterIn(guarded.battle, 'me').reacted).toBe(true);
  expect(isHit(askedThrough(make, blow('foe', 'friend'), rolls([19, 20], [3, 20])).done)).toBe(true);
  expect(askedThrough(make, blow('foe', 'me'), rolls([2, 20])).asked).toEqual([]);
});

describe('the roll for who acts first, which no number is set for', () => {
  /** What the two came to, `me` before the foe, with what `me` was asked in between. */
  const acts = (make: () => Battle, picks: readonly string[], ...dice: Die[]) => {
    const both = (battle: Battle, draw: Draw) =>
      rollInitiative(battle, [fighterIn(battle, 'me'), fighterIn(battle, 'foe')], [], draw).map(({ total }) => total);
    const { asked, done, battle } = askedThrough(make, both, rolls(...dice), picks);
    return { battle, done, asked: asked.map(({ about, options }) => [about, options.map(({ id }) => id)]) };
  };

  it('has the die of a bard added to it by the older rules, and by the newer not, as it cannot fail', () => {
    const NAME = 'Bardic Inspiration';
    const older = acts(inspired(OLDER), [NAME], [9, 20], [4, 6], [15, 20]);
    expect(older).toMatchObject({ asked: [[{ who: 'me', total: 9 }, [NAME]]], done: [13, 15] });
    expect(acts(inspired(NEWER), [NAME], [9, 20], [15, 20])).toMatchObject({ asked: [], done: [9, 15] });
  });

  it('has that of a foe cut into by the older rules, and by nobody caught off its guard, who has no reaction yet', () => {
    const NAME = 'Cutting Words';
    const words = (caught: boolean) => {
      const make = fight(made('bard', 3, OLDER, NAME), OLDER, {}, (battle) => {
        if (caught) fighterIn(battle, 'me').reacted = true;
      });
      return acts(make, [NAME], [9, 20], [15, 20], [4, 6]);
    };
    expect(words(false)).toMatchObject({ asked: [[{ who: 'foe', total: 15 }, [NAME]]], done: [12, 11] });
    expect(words(true).asked).toEqual([]);
  });

  it('is rolled again for Heroic Inspiration, by the newer rules', () => {
    const NAME = 'Heroic Inspiration';
    const { asked, done, battle } = acts(
      fight(made('fighter', 1, NEWER, NAME), NEWER),
      [NAME],
      [2, 20],
      [18, 20],
      [12, 20]
    );
    expect(asked).toMatchObject([[{ who: 'me', faces: [2] }, [NAME]]]);
    expect([done, fighterIn(battle, 'me').used]).toEqual([[21, 12], { [NAME]: 1 }]);
  });
});

describe('what comes back to an adventurer in a fight', () => {
  const withFeat = (id: string): Creature => {
    for (let at = 0; at < 200; at++) {
      const one = made('fighter', 20, NEWER, id, `${at}`);
      if (one.traits?.some(({ name }) => name === id)) return one;
    }
    throw new Error(`nobody has ${id}`);
  };

  it('is the hit it takes in place of a miss, as its next turn begins', () => {
    const NAME = 'Boon of Combat Prowess';
    const make = fight(withFeat(NAME), NEWER, { ac: 40 });
    const { done, battle } = askedThrough(make, blow('me', 'foe', 'Longsword'), rolls([1, 20]), [NAME]);
    expect(done[0]).toMatchObject({ hit: true, crit: false });
    const me = fighterIn(battle, 'me');
    expect(me.used).toMatchObject({ [NAME]: 1 });
    delete battle.asking;
    beginTurn(battle, me, rolls());
    expect(me.used).not.toHaveProperty([NAME]);
  });

  it('is the fate it mends or spoils of anybody near, as it rolls for who acts first', () => {
    const NAME = 'Boon of Fate';
    const make = fight(withFeat(NAME), NEWER);
    const helped = askedThrough(make, check(14, 'friend'), rolls([9, 20], [3, 4], [2, 4]), [NAME]);
    expect([helped.done, helped.asked[0].options[0].dice]).toEqual([14, '+2d4']);
    const spoilt = askedThrough(make, check(8, 'foe'), rolls([9, 20], [3, 4], [2, 4]), [NAME]);
    expect([spoilt.done, spoilt.asked[0].options[0].dice]).toEqual([4, '-2d4']);
    const me = fighterIn(spoilt.battle, 'me');
    expect(me.used).toMatchObject({ [NAME]: 1 });
    delete spoilt.battle.asking;
    rollInitiative(spoilt.battle, [me], [], rolls());
    expect(me.used).not.toHaveProperty([NAME]);
  });

  it('is Heroic Inspiration, as each turn of a fighter of the tenth level begins, and of no other', () => {
    const left = (level: number) => {
      const one = adventurerOf('fighter', level, NEWER, { spells: rulesShelf(NEWER).spells });
      expect(one.traits?.filter(({ name }) => name === 'Heroic Inspiration')).toHaveLength(1);
      const battle = fight(one, NEWER)();
      const me = fighterIn(battle, 'me');
      me.used = { 'Heroic Inspiration': 1 };
      beginTurn(battle, me, rolls());
      return me.used['Heroic Inspiration'] ?? 0;
    };
    expect([left(9), left(10)]).toEqual([1, 0]);
  });
});
