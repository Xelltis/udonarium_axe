import { type Battle, type Beat, type Fighter, flies, freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import type { Use } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { armourOf, hasCondition, speedOf } from '@axe/domain/rules5e/conditions';
import { moverOf } from '@axe/domain/rules5e/gait';
import { hasHands } from '@axe/domain/rules5e/grappling';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { bring, hurt } from '@axe/domain/rules5e/harm';
import { asImbued, emptyArms } from '@axe/domain/rules5e/imbued';
import type { AttackAction, Creature, CreatureAction, DamageKind, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const HIT: [number, number] = [19, 20];

const BREATH: CreatureAction = {
  kind: 'save',
  name: 'Fire Breath',
  text: '',
  save: 'dex',
  dc: 30,
  half: true,
  range: 60,
  targets: 1,
  fail: { damage: [{ dice: '20', type: 'fire' }] },
};
const CLUB: AttackAction = {
  kind: 'attack',
  name: 'Club',
  text: '',
  to: 'melee',
  bonus: 2,
  reach: 5,
  hit: { damage: [{ dice: '1d4', type: 'bludgeoning' }] },
};

/** A caster of a spell with a friend beside it, another a little off and a foe, on wide open ground. */
function fight(
  edition: RulesEdition,
  spell: string,
  {
    over = {},
    friend = {},
    foe = {},
  }:
    | Record<'over' | 'friend' | 'foe', Partial<Creature>>
    | Partial<Record<'over' | 'friend' | 'foe', Partial<Creature>>> = {}
): { battle: Battle; a: Fighter; b: Fighter; c: Fighter; foe: Fighter } {
  const { level } = rulesShelf(edition).spellOf(spell)!;
  const battle = battleOf(
    [
      ['a', casterOf({ [spell]: level }, { hp: 60, ...over }), 10, 10],
      ['b', dummy({ hp: 60, ...friend }), 11, 10],
      ['c', dummy({ hp: 60 }), 10, 12],
      ['foe', dummy({ hp: 200, ...foe }), 14, 10],
    ],
    { edition, ground: openGround(60, 20) }
  );
  const [a, b, c, enemy] = battle.fighters;
  return { battle, a, b, c, foe: enemy };
}

interface Cast {
  readonly way?: string;
  readonly slot?: number;
  readonly on?: readonly string[];
}

function castOf(battle: Battle, who: Fighter, { way, slot }: Cast = {}): Use | undefined {
  return [...usesOf(battle, who, 'action'), ...usesOf(battle, who, 'bonus')].find(
    ({ cast }) => cast && (way === undefined || cast.way === way) && (slot === undefined || cast.slot === slot)
  );
}

/** Has somebody cast its spell, with a fresh turn after. */
function lay(battle: Battle, who: Fighter, cast: Cast = {}, draw: Draw = rolls()): Beat[] {
  const use = castOf(battle, who, cast);
  if (!use) throw new Error('nothing is cast');
  const beats = perform(battle, who, use, { targets: [...(cast.on ?? ['b'])] }, draw);
  who.spent = freshTurn();
  return beats;
}

/** Has somebody do what goes by a name with its action, with a fresh turn after. */
function does(
  battle: Battle,
  who: Fighter,
  name: string,
  aim: { targets?: string[]; at?: number },
  draw: Draw
): Beat[] {
  const use = usesOf(battle, who, 'action').find(({ action }) => action.name === name);
  if (!use) throw new Error(`${name} is not to be done`);
  const beats = perform(battle, who, use, aim, draw);
  who.spent = freshTurn();
  return beats;
}

const wounded = (battle: Battle, who: Fighter, type: DamageKind, from: { magical?: boolean; name?: string } = {}) => {
  const beats = hurt(battle, who, [{ type, amount: 10 }], { name: 'x', ...from }, rolls());
  return dealtTo(beats, who.id)[type];
};
const isUnder = ({ effects }: Fighter, name: string): boolean => effects.some((one) => one.name === name);
const namesOf = (battle: Battle, who: Fighter): string[] =>
  (['action', 'bonus'] as const).flatMap((as) => usesOf(battle, who, as).map(({ action }) => action.name));

describe('a body turned into mist', () => {
  it('goes about only by flying ten feet, hovering whatever becomes of it, by either edition', () => {
    for (const edition of EDITIONS) {
      const { battle, a, b } = fight(edition, 'gaseous-form', { friend: { speed: { walk: 30, swim: 40, fly: 60 } } });
      lay(battle, a);
      expect([speedOf(battle, b), speedOf(battle, b, 'swim'), flies(b)]).toEqual([10, 0, true]);
      b.effects.push({ name: 'fly', from: 'a', boon: { fly: 60 } });
      expect(speedOf(battle, b)).toBe(10);
      b.up = 30;
      bring(battle, b, { is: 'stunned', until: 'minute' }, { name: 'x', by: 'foe' });
      settleStanding(battle, rolls());
      expect(b.up).toBe(30);
    }
  });

  it('strikes nobody, casts nothing, holds nobody and takes nothing out of the pouch', () => {
    for (const edition of EDITIONS) {
      const { battle, a } = fight(edition, 'gaseous-form', { over: { bonus: [{ ...CLUB, name: 'Quick Club' }] } });
      battle.pouch = { 'potion-of-healing': 1 };
      const before = namesOf(battle, a);
      expect(before).toEqual(expect.arrayContaining(['Club', 'Quick Club', 'Grapple', 'Spellcasting']));
      lay(battle, a, { on: ['a'] });
      expect(namesOf(battle, a)).toEqual(edition === '5.1' ? [] : ['regain-form']);
    }
  });

  it('flies whatever its own body does, and has no hands to shut a door with', () => {
    const { battle, a, b } = fight('5.1', 'gaseous-form');
    expect([flies(b), hasHands(battle, b)]).toEqual([false, true]);
    lay(battle, a);
    expect([flies(b), hasHands(battle, b)]).toEqual([true, false]);
  });

  it('goes through any opening and into the space of anybody, but opens no door', () => {
    const { battle, a, b } = fight('5.2.1', 'gaseous-form');
    expect(moverOf(b)).toMatchObject({ opens: true, flows: false });
    lay(battle, a);
    expect(moverOf(b)).toMatchObject({ opens: false, flows: true, narrowest: 1 });
    expect(b.effects.some(({ boon }) => boon?.enters === 'any')).toBe(true);
  });

  it('takes half of what no magic deals by the older rules, a breath with it, and all of what magic does', () => {
    const { battle, a, b, foe } = fight('5.1', 'gaseous-form', { foe: { actions: [BREATH, CLUB] } });
    lay(battle, a);
    expect(wounded(battle, b, 'slashing')).toBe(5);
    expect(wounded(battle, b, 'fire')).toBe(5);
    expect(wounded(battle, b, 'slashing', { magical: true })).toBe(10);
    expect(dealtTo(does(battle, foe, 'Fire Breath', { targets: ['b'] }, rolls()), 'b')).toEqual({ fire: 10 });
    const plain = fight('5.1', 'gaseous-form', { foe: { actions: [BREATH] } });
    expect(dealtTo(does(plain.battle, plain.foe, 'Fire Breath', { targets: ['b'] }, rolls()), 'b')).toEqual({
      fire: 20,
    });
  });

  it('takes half of any blow and all of the rest by the newer, and cannot be knocked down', () => {
    const { battle, a, b } = fight('5.2.1', 'gaseous-form');
    lay(battle, a);
    expect(wounded(battle, b, 'slashing', { magical: true })).toBe(5);
    expect(wounded(battle, b, 'fire')).toBe(10);
    bring(battle, b, { is: 'prone' }, { name: 'x', by: 'foe' });
    expect(hasCondition(b, 'prone')).toBe(false);
  });

  it('saves with advantage by strength, dexterity and constitution alone', () => {
    const { battle, a, b } = fight('5.1', 'gaseous-form');
    lay(battle, a);
    const modeOf = (ability: 'str' | 'dex' | 'con' | 'wis') =>
      rollSave(battle, b, ability, 10, { name: 'x', by: 'foe' }, rolls([3, 20], [15, 20])).made;
    expect(['str', 'dex', 'con', 'wis'].map((one) => modeOf(one as 'str'))).toEqual([true, true, true, false]);
  });

  it('is itself again as it drops to 0 hit points', () => {
    for (const edition of EDITIONS) {
      const { battle, a, b } = fight(edition, 'gaseous-form', { friend: { hp: 8 } });
      lay(battle, a);
      wounded(battle, b, 'fire', { magical: true });
      expect([b.hp, isUnder(b, 'gaseous-form'), hasCondition(b, 'unconscious')]).toEqual([0, false, true]);
    }
  });

  it('is itself again by an action of its own by the newer rules alone', () => {
    const { battle, a, b } = fight('5.2.1', 'gaseous-form');
    lay(battle, a);
    does(battle, b, 'regain-form', {}, rolls());
    expect(isUnder(b, 'gaseous-form')).toBe(false);
    expect(namesOf(battle, b)).toContain('Club');
    const older = fight('5.1', 'gaseous-form');
    lay(older.battle, older.a);
    expect(namesOf(older.battle, older.b)).toEqual([]);
  });

  it('is laid on one more out of a higher slot by the newer rules, and on nobody with no body by the older', () => {
    const { battle, a, b, c } = fight('5.2.1', 'gaseous-form');
    c.at = 9 * 60 + 10;
    lay(battle, a, { slot: 4, on: ['b', 'c'] });
    expect([b, c].map((one) => isUnder(one, 'gaseous-form'))).toEqual([true, true]);
    const older = fight('5.1', 'gaseous-form', { friend: { traits: rulesShelf('5.1').monster('specter').traits } });
    lay(older.battle, older.a);
    expect(isUnder(older.b, 'gaseous-form')).toBe(false);
  });

  it('is not what one left to itself makes of a friend in a fight, and what one in it gets out of', () => {
    const { battle, a, b } = fight('5.2.1', 'gaseous-form');
    expect(bestAim(battle, a, castOf(battle, a)!, temperOf(a)).worth).toBeLessThanOrEqual(0);
    lay(battle, a);
    const back = usesOf(battle, b, 'action').find(({ action }) => action.name === 'regain-form')!;
    expect(bestAim(battle, b, back, temperOf(b)).worth).toBeGreaterThan(0);
    b.hp = 10;
    expect(bestAim(battle, b, back, temperOf(b)).worth).toBe(0);
    b.hp = 60;
    fighterIn(battle, 'foe').dead = true;
    expect(bestAim(battle, b, back, temperOf(b)).worth).toBe(0);
  });
});

describe('a bond that wards another', () => {
  it('makes it the harder to hit and to harm, and its caster takes as much as it does, whatever that resists', () => {
    for (const edition of EDITIONS) {
      const { battle, a, b } = fight(edition, 'warding-bond', { over: { resists: ['fire'], immune: ['cold'] } });
      lay(battle, a);
      expect(armourOf(b)).toBe(13);
      expect(rollSave(battle, b, 'int', 11, { name: 'x', by: 'foe' }, rolls([10, 20])).made).toBe(true);
      const beats = hurt(battle, b, [{ type: 'fire', amount: 11 }], { name: 'x', by: 'foe' }, rolls());
      expect([dealtTo(beats, 'b'), dealtTo(beats, 'a')]).toEqual([{ fire: 5 }, { fire: 5 }]);
      hurt(battle, b, [{ type: 'cold', amount: 8 }], { name: 'x', by: 'foe' }, rolls());
      expect([b.hp, a.hp]).toEqual([51, 51]);
      hurt(battle, a, [{ type: 'acid', amount: 8 }], { name: 'x', by: 'foe' }, rolls());
      expect([b.hp, a.hp]).toEqual([51, 43]);
    }
  });

  it('is laid on another than its caster alone', () => {
    const { battle, a } = fight('5.2.1', 'warding-bond');
    lay(battle, a, { on: ['a'] });
    expect(isUnder(a, 'warding-bond')).toBe(false);
  });

  it('is over beyond sixty feet, and as its caster drops', () => {
    const { battle, a, b } = fight('5.1', 'warding-bond');
    lay(battle, a);
    b.at = 10 * 60 + 22;
    settleStanding(battle, rolls());
    expect(isUnder(b, 'warding-bond')).toBe(true);
    b.at += 1;
    settleStanding(battle, rolls());
    expect(isUnder(b, 'warding-bond')).toBe(false);
    b.at = 10 * 60 + 11;
    lay(battle, a);
    hurt(battle, a, [{ type: 'acid', amount: 60 }], { name: 'x', by: 'foe' }, rolls());
    expect(isUnder(b, 'warding-bond')).toBe(false);
    const other = fight('5.1', 'warding-bond');
    lay(other.battle, other.a);
    other.a.gone = true;
    settleStanding(other.battle, rolls());
    expect(isUnder(other.b, 'warding-bond')).toBe(false);
  });

  it('is over as either of the two is given it again', () => {
    const { battle, a, b, c } = fight('5.1', 'warding-bond');
    c.creature = casterOf({ 'warding-bond': 2 });
    c.at = 9 * 60 + 10;
    lay(battle, a);
    lay(battle, c, { on: ['a'] });
    expect([a, b].map((one) => isUnder(one, 'warding-bond'))).toEqual([true, false]);
    lay(battle, a);
    lay(battle, c, { on: ['b'] });
    expect(b.effects.filter(({ name }) => name === 'warding-bond').map(({ from }) => from)).toEqual(['c']);
  });

  it('is worth laying on one with a foe at it by one with none, and most of its hit points left', () => {
    const { battle, a, foe } = fight('5.1', 'warding-bond');
    const worth = () => bestAim(battle, a, castOf(battle, a)!, temperOf(a));
    expect(worth().worth).toBeLessThanOrEqual(0);
    foe.at = 10 * 60 + 12;
    expect(worth()).toMatchObject({ aim: { targets: ['b'] } });
    expect(worth().worth).toBeGreaterThan(0);
    a.hp = 30;
    expect(worth().worth).toBeLessThanOrEqual(0);
    a.hp = 60;
    a.at = 10 * 60 + 13;
    expect(worth().worth).toBeLessThanOrEqual(0);
  });
});

describe('a staff filled with the power of nature', () => {
  const armed = (cr: number, wis = 16): Partial<Creature> => {
    const { actions = [] } = casterOf({ shillelagh: 0 });
    return {
      cr,
      scores: [12, 10, 10, 10, wis, 10],
      actions: [actions[0], { ...CLUB, bonus: 3, hit: { damage: [{ dice: '1d4+1', type: 'bludgeoning' }] } }],
    };
  };
  const struck = (edition: RulesEdition, cr: number, foe: Partial<Creature> = {}, wis?: number) => {
    const { battle, a, foe: enemy } = fight(edition, 'shillelagh', { over: armed(cr, wis), foe });
    enemy.at = 10 * 60 + 9;
    lay(battle, a);
    const beats = does(battle, a, 'Club', { targets: ['foe'] }, rolls(HIT, [1, 4]));
    const blow = beats.find((beat) => beat.is === 'attack');
    return { battle, a, bonus: blow?.is === 'attack' ? blow.roll.total - 19 : 0, dealt: dealtTo(beats, 'foe') };
  };

  it('strikes with a d8 and the ability it is cast by, as magic does, by the older rules', () => {
    const { bonus, dealt } = struck('5.1', 17, { resists: ['nonmagical'] });
    expect([bonus, dealt]).toEqual([5, { bludgeoning: 5 }]);
  });

  it('strikes with larger dice as its caster grows, of its own kind or of force, by the newer', () => {
    const { a, battle } = struck('5.2.1', 1);
    const diceAt = (cr: number) => {
      a.creature = { ...a.creature, cr };
      lay(battle, a);
      return a.effects.find(({ name }) => name === 'shillelagh')?.boon?.arms?.dice;
    };
    expect([1, 4, 5, 10, 11, 16, 17].map(diceAt)).toEqual(['1d8', '1d8', '1d10', '1d10', '1d12', '1d12', '2d6']);
    expect(Object.keys(struck('5.2.1', 1, { resists: ['bludgeoning'] }).dealt)).toEqual(['force']);
    expect(Object.keys(struck('5.2.1', 1, { resists: ['force'] }).dealt)).toEqual(['bludgeoning']);
  });

  it('strikes with strength where that is no worse', () => {
    const { bonus, dealt } = struck('5.1', 1, {}, 8);
    expect([bonus, dealt]).toEqual([3, { bludgeoning: 3 }]);
  });

  it('strikes as the weapon does by itself where magic is stilled', () => {
    const { battle, a } = struck('5.1', 1);
    a.stilled = true;
    const beats = does(battle, a, 'Club', { targets: ['foe'] }, rolls(HIT, [4, 4]));
    expect(dealtTo(beats, 'foe')).toEqual({ bludgeoning: 5 });
  });

  it('is over as the weapon leaves its hands, and is cast by none with no such weapon', () => {
    const { a } = struck('5.1', 1);
    expect(isUnder(a, 'shillelagh')).toBe(true);
    emptyArms(a, 'Club');
    expect(isUnder(a, 'shillelagh')).toBe(false);
    const bare = fight('5.1', 'shillelagh', {
      over: { actions: [casterOf({ shillelagh: 0 }).actions![0], { ...CLUB, name: 'Mace' }] },
    });
    expect(castOf(bare.battle, bare.a)).toBeUndefined();
  });

  it('is worth casting with a foe soon to be struck, and nothing with none near', () => {
    const { battle, a, foe } = fight('5.2.1', 'shillelagh', { over: armed(5) });
    const worth = () => bestAim(battle, a, castOf(battle, a)!, temperOf(a)).worth;
    expect(worth()).toBeGreaterThan(0);
    foe.at = 10 * 60 + 20;
    expect(worth()).toBeLessThanOrEqual(0);
  });

  it('has the druid of the older book strike as its own words say', () => {
    const druid = rulesShelf('5.1').monster('druid');
    const battle = battleOf(
      [
        ['foe', druid, 5, 5],
        ['a', dummy({ hp: 90 }), 6, 5],
      ],
      { edition: '5.1' }
    );
    const foe = fighterIn(battle, 'foe');
    const dealt = () =>
      dealtTo(does(battle, foe, 'Quarterstaff', { targets: ['a'] }, rolls(HIT, [8, 8])), 'a').bludgeoning;
    expect(dealt()).toBeLessThanOrEqual(8);
    const spell = usesOf(battle, foe, 'bonus').find(({ cast }) => cast?.spell.id === 'shillelagh')!;
    perform(battle, foe, spell, { targets: ['foe'] }, rolls());
    foe.spent = freshTurn();
    expect(dealt()).toBe(10);
  });
});

describe('a breath like that of a dragon', () => {
  const at = 10 * 60 + 14;

  it('is breathed by whoever it is given with its action, against the difficulty of its caster, as often as it likes', () => {
    const { battle, a, b, foe } = fight('5.2.1', 'dragons-breath');
    const beats = lay(battle, a, { way: 'cold', slot: 4 });
    expect(beats.some((beat) => beat.is === 'boon')).toBe(true);
    foe.at = 10 * 60 + 13;
    for (const [face, dealt] of [
      [12, { cold: 5 }],
      [13, { cold: 2 }],
    ] as const) {
      const dice: [number, number][] = [1, 1, 1, 1, 1].map((one) => [one, 6]);
      const breathed = does(battle, b, "Dragon's Breath", { at }, rolls(...dice, [face, 20]));
      expect(dealtTo(breathed, 'foe')).toEqual(dealt);
    }
    expect(b.used).toEqual({});
  });

  it('is one of five kinds, and goes as its caster stops concentrating', () => {
    const { battle, a, b } = fight('5.2.1', 'dragons-breath');
    const ways = usesOf(battle, a, 'bonus').flatMap(({ cast }) => (cast?.slot === 2 ? [cast.way] : []));
    expect(ways).toEqual(['acid', 'cold', 'fire', 'lightning', 'poison']);
    lay(battle, a);
    expect(namesOf(battle, b)).toContain("Dragon's Breath");
    bring(battle, a, { is: 'stunned', until: 'minute' }, { name: 'x', by: 'foe' });
    expect(namesOf(battle, b)).not.toContain("Dragon's Breath");
  });

  it('is worth giving with foes about to breathe on, and what one left to itself breathes', () => {
    const { battle, a, b, c, foe } = fight('5.2.1', 'dragons-breath');
    const worth = () => bestAim(battle, a, castOf(battle, a, { slot: 2 })!, temperOf(a)).worth;
    const alone = worth();
    c.side = 'foes';
    c.home = 'foes';
    c.at = foe.at + 60;
    expect(worth()).toBeGreaterThan(Math.max(0, alone));
    lay(battle, a);
    foe.at = 10 * 60 + 12;
    c.at = 11 * 60 + 12;
    const breath = usesOf(battle, b, 'action').find(({ action }) => action.name === "Dragon's Breath")!;
    expect(bestAim(battle, b, breath, temperOf(b)).worth).toBeGreaterThan(0);
  });
});

describe('a body altered', () => {
  const near = (edition: RulesEdition, over: Partial<Creature> = {}) => {
    const made = fight(edition, 'alter-self', { over: { scores: [14, 10, 10, 10, 16, 10], ...over } });
    made.foe.at = 10 * 60 + 9;
    return made;
  };

  it('strikes unarmed with what it has grown, by strength by the older rules and by its magic by the newer', () => {
    for (const [edition, bonus, dealt] of [
      ['5.1', 5, 4],
      ['5.2.1', 5, 4],
    ] as const) {
      const { battle, a } = near(edition);
      const fist = () => {
        const beats = does(battle, a, 'Unarmed Strike', { targets: ['foe'] }, rolls(HIT, [1, 6]));
        const blow = beats.find((beat) => beat.is === 'attack');
        return [blow?.is === 'attack' ? blow.roll.total - 19 : 0, dealtTo(beats, 'foe')];
      };
      expect(fist()).toEqual([4, { bludgeoning: 3 }]);
      lay(battle, a, { way: 'claws', on: [] });
      expect(fist()).toEqual([bonus, { slashing: dealt }]);
    }
  });

  it('strikes with its weapons as before, and unarmed with its own dice where those are larger', () => {
    const { actions = [] } = casterOf({ 'alter-self': 2 });
    const { battle, a } = near('5.1', { actions: [...actions, { ...CLUB, name: 'Mace' }] });
    lay(battle, a, { way: 'claws', on: [] });
    const clubbed = does(battle, a, 'Mace', { targets: ['foe'] }, rolls(HIT, [3, 4]));
    expect(dealtTo(clubbed, 'foe')).toEqual({ bludgeoning: 3 });
    const fist: AttackAction = {
      ...CLUB,
      name: 'Unarmed Strike',
      hit: { damage: [{ dice: '1d10', type: 'bludgeoning' }] },
    };
    const arms = { dice: '1d6', type: 'slashing' } as const;
    a.effects = [{ name: 'alter-self', from: 'a', boon: { unarmed: arms } }];
    expect(asImbued(a, fist).hit?.damage).toEqual([{ dice: '1d10', type: 'slashing' }]);
  });

  it('strikes as magic does by the older rules', () => {
    const { battle, a, foe } = near('5.1');
    foe.creature = { ...foe.creature, immune: ['nonmagical'] };
    lay(battle, a, { way: 'horns', on: [] });
    const beats = does(battle, a, 'Unarmed Strike', { targets: ['foe'] }, rolls(HIT, [1, 6]));
    expect(dealtTo(beats, 'foe')).toEqual({ piercing: 4 });
  });

  it('is at home in the water, or of another look', () => {
    const { battle, a } = near('5.1');
    lay(battle, a, { way: 'aquatic', on: [] });
    expect(speedOf(battle, a, 'swim')).toBe(30);
    expect(a.effects.some(({ boon }) => boon?.breathesWater)).toBe(true);
    const other = near('5.1');
    lay(other.battle, other.a, { way: 'appearance', on: [] });
    expect(other.a.effects.some(({ boon }) => boon?.disguised)).toBe(true);
    const next = usesOf(other.battle, other.a, 'action').filter(({ cast, standing }) => cast && standing);
    expect(next.map(({ cast }) => cast?.way)).toContain('appearance');
  });

  it('is altered otherwise by an action later, out of no slot, and in place of what it was', () => {
    for (const edition of EDITIONS) {
      const { battle, a } = near(edition);
      lay(battle, a, { way: 'claws', slot: 2, on: [] });
      const again = () => usesOf(battle, a, 'action').filter(({ cast, standing }) => cast && standing);
      expect(again().map(({ cast }) => cast?.way)).toEqual(['aquatic', 'appearance', 'horns', 'hooves']);
      const spent = { ...a.used };
      perform(battle, a, again()[0], {}, rolls());
      expect([a.spent.action, a.used]).toEqual([true, spent]);
      a.spent = freshTurn();
      expect(a.effects.filter(({ name }) => name === 'alter-self').map(({ boon }) => boon?.swims)).toEqual([true]);
      expect(a.holding).toBe('alter-self');
      expect(again().map(({ cast }) => cast?.way)).toEqual(['appearance', 'claws', 'horns', 'hooves']);
      const hand = handUsesOf(battle, a).filter(({ name, isReady }) => name === 'alter-self' && isReady);
      expect(hand.length).toBeGreaterThan(0);
    }
  });

  it('is what one with its head under water makes of itself, and nobody else', () => {
    const { battle, a } = near('5.1');
    const worth = (way: string) => bestAim(battle, a, castOf(battle, a, { way, slot: 2 })!, temperOf(a)).worth;
    expect(['aquatic', 'claws', 'appearance'].map(worth).every((one) => one <= 0)).toBe(true);
    a.effects.push({ name: 'x', from: 'a', boon: { airless: 'water' } });
    expect(worth('aquatic')).toBeGreaterThan(0);
  });
});
