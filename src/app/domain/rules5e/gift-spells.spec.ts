import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import { harmOfFall } from '@axe/domain/rules5e/aloft';
import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { ETHEREAL, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { rollDeathSave, rollSave } from '@axe/domain/rules5e/battle-rolls';
import type { Use } from '@axe/domain/rules5e/blows';
import { goBreathless } from '@axe/domain/rules5e/breath';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { canSee, hasCondition, stopHolding } from '@axe/domain/rules5e/conditions';
import { worthOfDice } from '@axe/domain/rules5e/gift-worth';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { heal, hurt } from '@axe/domain/rules5e/harm';
import type { Creature, DamageKind, RulesEdition, TestKind } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

interface Cast {
  readonly way?: string;
  readonly slot?: number;
  readonly targets?: readonly string[];
}

/** A caster of a spell with two friends beside it and a foe some way off, on wide open ground. */
function fight(
  edition: RulesEdition,
  spell: string,
  over: Partial<Creature> = {},
  foe: Partial<Creature> = {}
): Battle {
  const { level } = rulesShelf(edition).spellOf(spell)!;
  return battleOf(
    [
      ['a', casterOf({ [spell]: level }, { hp: 60 }), 10, 10],
      ['b', dummy({ hp: 60, ...over }), 11, 10],
      ['c', dummy({ hp: 60, ...over }), 10, 11],
      ['foe', dummy({ hp: 60, ...foe }), 18, 10],
    ],
    { edition, ground: openGround(40, 20) }
  );
}

function castOf(battle: Battle, { way, slot }: Cast = {}, who = 'a'): Use {
  const found = usesOf(battle, fighterIn(battle, who), 'action').find(
    ({ cast }) => cast && (way === undefined || cast.way === way) && (slot === undefined || cast.slot === slot)
  );
  if (!found) throw new Error(`nothing is cast by ${way ?? 'any way'}`);
  return found;
}

/** Has the first of a fight cast its spell on some of those by it, with a fresh turn after. */
function lay(battle: Battle, cast: Cast = {}, draw: Draw = rolls()): Beat[] {
  const who = fighterIn(battle, 'a');
  const beats = perform(battle, who, castOf(battle, cast), { targets: [...(cast.targets ?? ['b'])] }, draw);
  who.spent = freshTurn();
  return beats;
}

/** What the spell of a fight is worth to its caster, by a way of it, and whom it would rather have it. */
function aimed(battle: Battle, cast: Cast = {}): { worth: number; targets: readonly string[] } {
  const who = fighterIn(battle, 'a');
  const { worth, aim } = bestAim(battle, who, castOf(battle, cast), temperOf(who));
  return { worth, targets: aim.targets ?? [] };
}

const checked = (battle: Battle, who: string, skill: string, ...faces: number[]) =>
  rollCheck(battle, fighterIn(battle, who), { ability: 'dex', skill, plus: 0 }, rolls(...thrown(faces)));
const thrown = (faces: readonly number[]): [number, number][] => faces.map((face) => [face, 20]);
const holds = ({ effects }: Fighter): readonly string[] => effects.map(({ name }) => name);

describe('the spells that give somebody the better of a roll', () => {
  it('lets whoever is guided add a d4 to one check of its choice, before or after it, by the older rules', () => {
    const make = () => {
      const battle = fight('5.1', 'guidance');
      lay(battle);
      return battle;
    };
    const check = (battle: Battle, draw: Draw) =>
      rollCheck(battle, fighterIn(battle, 'b'), { ability: 'str', plus: 0, dc: 14, name: 'x' }, draw);
    const dice = (): Draw => rolls([12, 20], [3, 4]);
    const { asked, done, battle } = askedThrough(make, check, dice(), ['guidance']);
    expect(asked[0].options).toEqual([expect.objectContaining({ name: 'guidance', dice: '+1d4' })]);
    expect(done.total).toBe(15);
    expect([holds(fighterIn(battle, 'b')), fighterIn(battle, 'a').holding]).toEqual([[], undefined]);
    const blind = (one: Battle, draw: Draw) =>
      rollCheck(one, fighterIn(one, 'b'), { ability: 'str', plus: 0 }, draw).total;
    expect(askedThrough(make, blind, dice(), ['guidance']).done).toBe(15);
    const kept = askedThrough(make, check, dice());
    expect([kept.done.total, holds(fighterIn(kept.battle, 'b'))]).toEqual([12, ['guidance']]);
    const save = (one: Battle, draw: Draw) =>
      rollSave(one, fighterIn(one, 'b'), 'wis', 14, { name: 'x', by: 'foe', grave: true }, draw).made;
    expect(askedThrough(make, save, dice(), ['guidance']).asked).toEqual([]);
  });

  it('adds a d4 to every check with the one skill chosen, by the newer rules', () => {
    const battle = fight('5.2.1', 'guidance');
    lay(battle, { way: 'stealth' });
    const check = (skill: string) =>
      rollCheck(battle, fighterIn(battle, 'b'), { ability: 'dex', skill, plus: 0 }, rolls([10, 20], [3, 4])).total;
    expect([check('stealth'), check('stealth'), check('acrobatics')]).toEqual([13, 13, 10]);
    expect(usesOf(battle, fighterIn(battle, 'a'), 'action').filter(({ cast }) => cast)).toHaveLength(18);
  });

  it('lets whoever is resistant add a d4 to one save of its choice by the older rules, ending the spell', () => {
    const make = () => {
      const battle = fight('5.1', 'resistance');
      lay(battle);
      return battle;
    };
    const save = (battle: Battle, draw: Draw) =>
      rollSave(battle, fighterIn(battle, 'b'), 'wis', 14, { name: 'x', by: 'foe', grave: true }, draw).made;
    const { asked, done, battle } = askedThrough(make, save, rolls([12, 20], [3, 4]), ['resistance']);
    expect([asked.length, done, holds(fighterIn(battle, 'b'))]).toEqual([1, true, []]);
    expect(fighterIn(battle, 'a').holding).toBeUndefined();
  });

  it('takes a d4 off what is dealt of the kind chosen, once a turn, by the newer rules', () => {
    const battle = fight('5.2.1', 'resistance');
    lay(battle, { way: 'fire' });
    const b = fighterIn(battle, 'b');
    const burn = (type: DamageKind, ...more: { type: DamageKind; amount: number }[]) =>
      hurt(battle, b, [{ type, amount: 10 }, ...more], { by: 'foe', name: 'x' }, rolls([3, 4]));
    expect(dealtTo(burn('cold'), 'b')).toEqual({ cold: 10 });
    const beats = burn('fire', { type: 'cold', amount: 2 });
    expect(dealtTo(beats, 'b')).toEqual({ fire: 7, cold: 2 });
    expect(beats).toContainEqual(expect.objectContaining({ is: 'dulled', who: 'b', name: 'resistance', by: 3 }));
    expect(dealtTo(burn('fire'), 'b')).toEqual({ fire: 10 });
    beginTurn(battle, fighterIn(battle, 'foe'), rolls());
    expect(dealtTo(burn('fire'), 'b')).toEqual({ fire: 7 });
  });

  it('takes what is over of a small harm of the kind chosen off what comes with it', () => {
    const battle = fight('5.2.1', 'resistance');
    lay(battle, { way: 'fire' });
    const parts = [
      { type: 'slashing' as const, amount: 8 },
      { type: 'fire' as const, amount: 1 },
    ];
    const beats = hurt(battle, fighterIn(battle, 'b'), parts, { by: 'foe', name: 'x' }, rolls([4, 4]));
    expect(dealtTo(beats, 'b')).toEqual({ slashing: 5, fire: 0 });
  });

  it.each(EDITIONS)('has the checks of the ability chosen made with advantage, and no others (%s)', (edition) => {
    const battle = fight(edition, 'enhance-ability');
    lay(battle, { way: 'dex', slot: 2 });
    expect([checked(battle, 'b', 'stealth', 5, 15).total, checked(battle, 'c', 'stealth', 5, 15).total]).toEqual([
      15, 5,
    ]);
    const strong = rollCheck(battle, fighterIn(battle, 'b'), { ability: 'str', plus: 0 }, rolls([5, 20], [15, 20]));
    expect(strong.total).toBe(5);
  });

  it('lends hit points with endurance and a safe fall with grace, by the older rules alone', () => {
    const tough = fight('5.1', 'enhance-ability');
    lay(tough, { way: 'con', slot: 2 }, rolls([5, 6], [4, 6]));
    const b = fighterIn(tough, 'b');
    expect(b.tempHp).toBe(9);
    b.tempHp = 4;
    stopHolding(tough, fighterIn(tough, 'a'));
    expect([b.tempHp, holds(b)]).toEqual([0, []]);
    const other = fight('5.1', 'enhance-ability');
    lay(other, { way: 'con', slot: 2 }, rolls([5, 6], [4, 6]));
    fighterIn(other, 'b').tempHp = 12;
    stopHolding(other, fighterIn(other, 'a'));
    expect(fighterIn(other, 'b').tempHp).toBe(12);
    const [older, newer] = EDITIONS.map((edition) => {
      const battle = fight(edition, 'enhance-ability');
      lay(battle, { way: 'dex', slot: 2 });
      const falls = fighterIn(battle, 'b');
      const harms = [20, 30].map((feet) => harmOfFall(falls, feet));
      falls.effects.push({ name: 'x', from: 'foe', condition: 'stunned' });
      return [...harms, harmOfFall(falls, 20)];
    });
    expect([older, newer]).toEqual([
      [0, 3, 2],
      [2, 3, 2],
    ]);
    expect(() => castOf(fight('5.2.1', 'enhance-ability'), { way: 'con' })).toThrow();
  });

  it('enhances one more for each slot above the second, each its own way by the newer rules alone', () => {
    const cast: Cast = { way: 'str', slot: 3, targets: ['b', 'c'] };
    const [older, newer] = EDITIONS.map((edition) =>
      askedThrough(
        () => fight(edition, 'enhance-ability'),
        (battle, draw) => lay(battle, cast, draw),
        rolls(),
        ['wis']
      )
    );
    const wells = ({ battle }: { battle: Battle }) =>
      ['b', 'c'].map((id) => fighterIn(battle, id).effects.map(({ boon }) => boon?.checksWell?.[0]));
    expect([older.asked.length, wells(older)]).toEqual([0, [['str'], ['str']]]);
    expect(newer.asked.map(({ about }) => about)).toEqual([{ is: 'ways', who: 'a', at: 'c', name: 'enhance-ability' }]);
    expect(newer.asked[0].options.map(({ way }) => way)).toEqual(['str', 'dex', 'int', 'wis', 'cha']);
    expect(wells(newer)).toEqual([['str'], ['wis']]);
    const own = fight('5.2.1', 'enhance-ability');
    lay(own, cast);
    expect(wells({ battle: own })).toEqual([['str'], ['str']]);
  });

  it.each(EDITIONS)('masks its caster and those of its side within thirty feet of it (%s)', (edition) => {
    const battle = fight(edition, 'pass-without-trace');
    lay(battle, { targets: ['a'] });
    const sneaks = () => ['a', 'b', 'foe'].map((id) => checked(battle, id, 'stealth', 10).total);
    expect(sneaks()).toEqual([20, 20, 10]);
    expect(checked(battle, 'b', 'acrobatics', 10).total).toBe(10);
    fighterIn(battle, 'b').at += 7;
    expect(sneaks()).toEqual([20, 10, 10]);
  });

  it.each(EDITIONS)('masks those alone its caster picks near it, whichever side they are of (%s)', (edition) => {
    const cast = (picks: string[]) =>
      askedThrough(
        () => fight(edition, 'pass-without-trace'),
        (battle) => lay(battle, { targets: ['a'] }),
        rolls(),
        picks
      );
    const sneaks = ({ battle }: { battle: Battle }) =>
      ['a', 'b', 'c', 'foe'].map((id) => checked(battle, id, 'stealth', 10).total);
    const all = cast([]);
    expect(all.asked.map(({ about, options }) => [about.is, options.map(({ who }) => who)])).toEqual([
      ['takesIn', ['b', 'c', 'foe']],
    ]);
    expect(sneaks(all)).toEqual([20, 20, 20, 10]);
    const picked = cast(['c', 'foe']);
    expect(sneaks(picked)).toEqual([20, 10, 20, 10]);
    fighterIn(picked.battle, 'foe').at -= 2;
    expect(sneaks(picked)).toEqual([20, 10, 20, 20]);
  });

  it.each(EDITIONS)('has the hopeful save by wisdom and from death the better, and heal the most (%s)', (edition) => {
    const battle = fight(edition, 'beacon-of-hope');
    lay(battle, { targets: ['b'] });
    const [b, c] = ['b', 'c'].map((id) => fighterIn(battle, id));
    const saved = (one: Fighter, ability: 'wis' | 'dex') =>
      rollSave(battle, one, ability, 12, { name: 'x', by: 'foe' }, rolls([5, 20], [15, 20])).made;
    expect([saved(b, 'wis'), saved(b, 'dex'), saved(c, 'wis')]).toEqual([true, false, false]);
    for (const one of [b, c]) one.hp = 0;
    const died = (one: Fighter) => rollDeathSave(battle, one, rolls([5, 20], [15, 20])).made;
    expect([died(b), died(c)]).toEqual([true, false]);
    const dice = { sides: 8, faces: [1, 3], plus: 3 };
    for (const one of [b, c]) heal(battle, one, 7, 'cure-wounds', 'a', dice);
    expect([b.hp, c.hp]).toEqual([19, 7]);
  });
});

describe('the spells that have somebody see, breathe and be spared', () => {
  it.each([
    ['5.1', [12, 13]],
    ['5.2.1', [30, 31]],
  ] as const)('has one see in the dark as far as the book tells (%s)', (edition, [near, far]) => {
    const battle = fight(edition, 'darkvision');
    battle.ground.cells.fill(GROUND.dark);
    const [b, foe] = ['b', 'foe'].map((id) => fighterIn(battle, id));
    b.at = 10 * 40;
    const sees = () =>
      [near, far].map((cells) => {
        foe.at = b.at + cells;
        return canSee(battle, b, foe);
      });
    expect(sees()).toEqual([false, false]);
    b.at = 10 * 40 + 11;
    lay(battle);
    b.at = 10 * 40;
    expect(sees()).toEqual([true, false]);
  });
  it.each(EDITIONS)('shows its caster what is invisible, and what is on the Ethereal Plane (%s)', (edition) => {
    const battle = fight(edition, 'see-invisibility');
    const [a, b, foe] = ['a', 'b', 'foe'].map((id) => fighterIn(battle, id));
    foe.effects.push({ name: 'x', from: 'foe', condition: 'invisible' });
    expect(aimed(battle).worth).toBeGreaterThan(0);
    lay(battle, { targets: ['a'] });
    expect([canSee(battle, a, foe), canSee(battle, b, foe)]).toEqual([true, false]);
    foe.effects = [];
    foe.within = ETHEREAL;
    expect([canSee(battle, a, foe), canSee(battle, b, foe)]).toEqual([true, false]);
    expect(aimed(fight(edition, 'see-invisibility')).worth).toBeLessThanOrEqual(0);
  });

  it.each(EDITIONS)('has one see truly within a hundred and twenty feet (%s)', (edition) => {
    const battle = fight(edition, 'true-seeing');
    const [a, b, foe] = ['a', 'b', 'foe'].map((id) => fighterIn(battle, id));
    foe.effects.push({ name: 'x', from: 'foe', condition: 'invisible' });
    lay(battle);
    expect([canSee(battle, a, foe), canSee(battle, b, foe)]).toEqual([false, true]);
    foe.at = 10 * 40 + 36;
    expect(canSee(battle, b, foe)).toBe(false);
    foe.effects = [];
    foe.at = 10 * 40 + 18;
    foe.within = ETHEREAL;
    expect([canSee(battle, a, foe), canSee(battle, b, foe)]).toEqual([false, true]);
  });

  it.each(EDITIONS)('has as many as ten breathe under water, so that none of them drowns (%s)', (edition) => {
    const battle = fight(edition, 'water-breathing');
    const [b, c] = ['b', 'c'].map((id) => fighterIn(battle, id));
    lay(battle);
    const drowns = (one: Fighter): boolean => {
      one.effects.push({ name: 'x', from: 'foe', boon: { airless: 'water' } });
      for (let turn = 0; turn < 20; turn++) goBreathless(battle, one, edition === '5.1' ? 'start' : 'end', rolls());
      return one.hp < 60 || one.dead === true || hasCondition(one, 'exhaustion');
    };
    expect([drowns(b), drowns(c)]).toEqual([false, true]);
    expect(rulesShelf(edition).spellOf('water-breathing')).toMatchObject({ targets: 10 });
  });

  it.each(EDITIONS)('protects from the one kind of energy its caster chooses (%s)', (edition) => {
    const battle = fight(edition, 'protection-from-energy');
    lay(battle, { way: 'cold' });
    const dealt = (type: DamageKind) =>
      dealtTo(hurt(battle, fighterIn(battle, 'b'), [{ type, amount: 10 }], { by: 'foe', name: 'x' }, rolls()), 'b');
    expect([dealt('cold'), dealt('acid')]).toEqual([{ cold: 5 }, { acid: 10 }]);
  });

  it('makes a creature that casts it on itself alone invisible, and nobody else', () => {
    const asked = (creature: Creature) => {
      const battle = battleOf([
        ['a', creature, 1, 1],
        ['b', dummy(), 2, 1],
      ]);
      return handUsesOf(battle, fighterIn(battle, 'a')).find(({ name }) => name === 'invisibility')?.asks;
    };
    expect(asked(rulesShelf('5.2.1').monster('imp'))).toBe('nothing');
    expect(asked(casterOf({ invisibility: 2 }))).toBe('ally');
  });

  it.each(EDITIONS)('makes another invisible than its caster, and one more for each higher slot (%s)', (edition) => {
    const battle = fight(edition, 'invisibility');
    lay(battle, { slot: 3, targets: ['b', 'c'] });
    expect(['a', 'b', 'c'].map((id) => holds(fighterIn(battle, id)))).toEqual([[], ['invisibility'], ['invisibility']]);
  });
});

describe('a mind of its own with the spells that give something', () => {
  const burning: Partial<Creature> = {
    actions: [
      {
        kind: 'attack',
        name: 'x',
        text: '',
        to: 'melee',
        bonus: 4,
        reach: 5,
        hit: { damage: [{ dice: '6d6', type: 'fire' }] },
      },
    ],
  };

  it('guards against the kind of harm its foes deal, and against none that they do not', () => {
    for (const spell of ['resistance', 'protection-from-energy']) {
      const battle = fight('5.2.1', spell, {}, burning);
      const [fire, cold] = ['fire', 'cold'].map((way) => aimed(battle, { way }).worth);
      expect([fire > 0, fire > cold]).toEqual([true, true]);
    }
  });

  it('gives sight in the dark to one who has none, where there is a foe there to be seen', () => {
    const battle = fight('5.2.1', 'darkvision');
    expect(aimed(battle).worth).toBeLessThanOrEqual(0);
    battle.ground.cells.fill(GROUND.dark);
    fighterIn(battle, 'c').creature.senses = { darkvision: 120 };
    fighterIn(battle, 'a').creature.senses = { darkvision: 120 };
    expect(aimed(battle)).toMatchObject({ targets: ['b'] });
    expect(aimed(battle).worth).toBeGreaterThan(0);
  });

  it('gives breath to those who are drowning before those who are dry', () => {
    const battle = fight('5.2.1', 'water-breathing');
    const dry = aimed(battle).worth;
    fighterIn(battle, 'c').effects.push({ name: 'x', from: 'foe', boon: { airless: 'water' } });
    const wet = aimed(battle);
    expect([dry <= 0, wet.worth > 0, wet.targets.includes('c')]).toEqual([true, true, true]);
  });

  it('gives hope where one is dying or worn down', () => {
    const hoped = (hp: number, steady?: boolean) => {
      const battle = fight('5.2.1', 'beacon-of-hope');
      Object.assign(fighterIn(battle, 'b'), { hp, steady });
      return aimed(battle).worth;
    };
    expect(hoped(1)).toBeGreaterThan(hoped(60));
    expect(hoped(0)).toBeGreaterThan(hoped(0, true));
  });

  it('gives the better of a check to one held fast first, by what it breaks loose with', () => {
    const helped = (spell: string, way: string, isHeld: boolean) => {
      const battle = fight('5.2.1', spell);
      if (isHeld) fighterIn(battle, 'b').effects.push({ name: 'x', from: 'foe', condition: 'grappled', escape: 13 });
      return aimed(battle, { way }).worth;
    };
    for (const [spell, way, other] of [
      ['guidance', 'athletics', 'arcana'],
      ['enhance-ability', 'str', 'int'],
    ]) {
      expect(helped(spell, way, true)).toBeGreaterThan(helped(spell, way, false));
      expect(helped(spell, other, true)).toBe(helped(spell, other, false));
    }
  });

  it('thinks the most of dice on what strikes, and the least of those on checks alone', () => {
    const one = fighterIn(fight('5.2.1', 'guidance'), 'b');
    const worths = [undefined, ['save'], ['check']].map((rollsFor) =>
      worthOfDice({ rolls: '1d4', rollsFor: rollsFor as TestKind[] | undefined }, one)
    );
    expect([...worths].sort((a, b) => b - a)).toEqual(worths);
    expect(new Set(worths).size).toBe(3);
  });
});
