import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn, hasCondition } from '@axe/domain/rules5e/battle';
import { chanceToSave, rollSave, rollToHold } from '@axe/domain/rules5e/battle-rolls';
import { type Aim, attackOfSpell, strike } from '@axe/domain/rules5e/blows';
import { bestAim, outlookOf, saveOutlook, temperOf } from '@axe/domain/rules5e/choose';
import { handReach, prospectsOf } from '@axe/domain/rules5e/hand';
import type { Creature, RulesEdition, SaveAsked } from '@axe/domain/rules5e/rules-data';
import { formFor } from '@axe/domain/rules5e/shapes';
import { isUnmoved } from '@axe/domain/rules5e/spell-proof';
import { slowingFor } from '@axe/domain/rules5e/standing-spells';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const COLS = 20;
const cell = (col: number, row: number) => row * COLS + col;

/** The level each spell of a test is cast at as it is learnt. */
const SPELLS = {
  bless: 1,
  counterspell: 3,
  'chromatic-orb': 1,
  'dispel-magic': 3,
  eyebite: 6,
  'faerie-fire': 1,
  'fire-bolt': 0,
  fireball: 3,
  'gust-of-wind': 2,
  'hunters-mark': 1,
  'ice-knife': 1,
  'lightning-bolt': 3,
  'magic-missile': 1,
  polymorph: 4,
  sanctuary: 1,
  'scorching-ray': 2,
  sleep: 1,
  'sleet-storm': 3,
  'spirit-guardians': 3,
};

/** A monster of the books at (10, 10), one who casts spells at it from 25 feet off, and a friend of each, who breaks off none. */
function against(edition: RulesEdition, monster: string | Creature) {
  const known = Object.fromEntries(
    Object.entries(SPELLS).filter(([id]) => rulesShelf(edition).spells.some((spell) => spell.id === id))
  );
  const { counterspell: _, ...friendly } = known;
  const creature = typeof monster === 'string' ? rulesShelf(edition).monster(monster) : monster;
  const battle = battleOf(
    [
      ['me', casterOf(known, { hp: 200 }), 4, 10],
      ['foe', { ...creature, hp: 500 }, 10, 10],
      ['ally', dummy({ hp: 200 }), 4, 16],
      ['foe2', casterOf(friendly, { hp: 200 }), 13, 10],
    ],
    { edition }
  );
  const [me, foe, ally, foe2] = ['me', 'foe', 'ally', 'foe2'].map((id) => fighterIn(battle, id));
  return { battle, me, foe, ally, foe2 };
}

/** Has somebody cast a spell at a level, with the dice given. */
function cast(battle: Battle, who: Fighter, id: string, level: number, aim: Aim, ...faces: [number, number][]): Beat[] {
  who.spent = freshTurn();
  battle.turn = who.id;
  const use = [...usesOf(battle, who, 'action'), ...usesOf(battle, who, 'bonus')].find(
    ({ cast: one }) => one?.spell.id === id && one.level === level
  );
  if (!use) throw new Error(`no ${id} at ${level}`);
  return perform(battle, who, use, aim, rolls(...faces));
}

/** What is told of the spells that do nothing to somebody. */
const unmovedIn = (beats: readonly Beat[], who: string) =>
  beats.filter((beat) => beat.is === 'unmoved' && beat.who === who);

/** The one struck at by each attack told of. */
const struckIn = (beats: readonly Beat[]) => beats.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []));

describe('a creature the lower spells do nothing to', () => {
  it('takes nothing of one up to its level, whether it asks a save, is an attack or marks it, and is told so', () => {
    const { battle, me, foe, foe2 } = against('5.1', 'rakshasa');
    const ball = cast(battle, me, 'fireball', 6, { at: cell(12, 10) });
    expect(unmovedIn(ball, 'foe')).toEqual([{ is: 'unmoved', who: 'foe', name: 'fireball' }]);
    expect([foe.hp, foe2.hp < 200]).toEqual([500, true]);
    expect(ball.some((beat) => beat.is === 'save' && beat.who === 'foe')).toBe(false);
    const bolt = cast(battle, me, 'fire-bolt', 0, { targets: ['foe'] }, [20, 20]);
    expect([struckIn(bolt), unmovedIn(bolt, 'foe').length, foe.hp]).toEqual([['foe'], 1, 500]);
    expect(unmovedIn(cast(battle, me, 'magic-missile', 1, { targets: ['foe'] }), 'foe')).toHaveLength(1);
    expect(unmovedIn(cast(battle, me, 'hunters-mark', 1, { targets: ['foe'] }), 'foe')).toHaveLength(1);
    expect([foe.hp, foe.effects]).toEqual([500, []]);
  });

  it('takes one of a higher level, though it saves against that the better', () => {
    const { battle, me, foe } = against('5.1', 'rakshasa');
    const ball = cast(battle, me, 'fireball', 7, { at: cell(12, 10) });
    const save = ball.find((beat) => beat.is === 'save' && beat.who === 'foe');
    expect(save?.is === 'save' && save.roll.mode).toBe('advantage');
    expect(foe.hp).toBeLessThan(500);
  });

  it('takes what one of its own side helps it by, but no harm of theirs', () => {
    const { battle, me, foe, foe2 } = against('5.1', 'rakshasa');
    me.reacted = true;
    foe2.at = cell(10, 16);
    cast(battle, foe2, 'bless', 1, { targets: ['foe'] });
    expect(foe.effects.map(({ name }) => name)).toEqual(['bless']);
    expect(unmovedIn(cast(battle, foe2, 'fireball', 3, { at: cell(10, 10) }), 'foe')).toHaveLength(1);
    expect(foe.hp).toBe(500);
  });

  it('keeps its shape and the spells on it but where one of its own side would have it otherwise', () => {
    const { battle, me, foe, foe2 } = against('5.1', 'rakshasa');
    foe.effects = [{ name: 'bless', from: 'foe2', until: 'spell', turns: 10, boon: { rolls: '+1d4' } }];
    expect(unmovedIn(cast(battle, me, 'dispel-magic', 3, { targets: ['foe'] }), 'foe')).toHaveLength(1);
    const shaped = cast(battle, me, 'polymorph', 4, { targets: ['foe'] }, [1, 20]);
    expect([unmovedIn(shaped, 'foe').length, foe.creature.type, foe.effects.length]).toEqual([1, 'fiend', 1]);
    foe2.at = cell(10, 14);
    me.reacted = true;
    expect(unmovedIn(cast(battle, foe2, 'dispel-magic', 3, { targets: ['foe'] }), 'foe')).toEqual([]);
    expect(foe.effects).toEqual([]);
  });

  it('is passed over by a sleep, which takes nothing of its dice for it', () => {
    const { battle, me, foe, foe2 } = against('5.1', 'rakshasa');
    [foe.hp, foe2.hp] = [20, 22];
    cast(battle, me, 'sleep', 1, { at: cell(12, 10) });
    expect([foe, foe2].map((one) => hasCondition(one, 'unconscious'))).toEqual([false, true]);
  });

  it('is not slowed by a spell it walks in, nor held to one it means to strike past, nor broken off as it casts', () => {
    const { battle, me, foe, foe2 } = against('5.1', 'rakshasa');
    cast(battle, me, 'spirit-guardians', 3, {});
    expect([foe, foe2].map((one) => slowingFor(battle, one)(cell(8, 10), cell(7, 10)).times)).toEqual([1, 2]);
    me.effects = [{ name: 'sanctuary', from: 'ally', until: 'spell', turns: 10, dc: 30, boon: { sanctuary: true } }];
    foe.at = cell(5, 10);
    const clawed = strike(battle, foe, claw(foe), me, rolls([19, 20]));
    expect(clawed.map((beat) => beat.is).slice(0, 2)).toEqual(['attack', 'hurt']);
    [me.effects, me.holding, battle.standing] = [[], undefined, []];
    cast(battle, me, 'sleet-storm', 3, { at: cell(10, 10) });
    [foe.at, foe2.at] = [cell(10, 10), cell(11, 11)];
    const heldIn = (one: Fighter): number => {
      one.holding = 'fireball';
      return beginTurn(battle, one, rolls()).filter((beat) => beat.is === 'save' && beat.ability === 'con').length;
    };
    expect([heldIn(foe), heldIn(foe2)]).toEqual([0, 1]);
    foe.holding = foe2.holding = undefined;
    battle.standing = [];
    foe.creature = { ...foe.creature, actions: casterOf({ fireball: 3 }).actions };
    const ball = cast(battle, foe, 'fireball', 3, { at: cell(4, 16) });
    expect([struckBy(ball, 'me'), me.reacted ?? false]).toEqual([false, false]);
    foe2.at = cell(9, 10);
    expect(struckBy(cast(battle, foe2, 'fireball', 3, { at: cell(4, 16) }), 'me')).toBe(true);
  });

  it('looks for no chance of such a spell, in the hand or by one who chooses for itself', () => {
    const { battle, me, foe, foe2 } = against('5.1', 'rakshasa');
    battle.turn = 'me';
    const chances = (key: string) =>
      prospectsOf(battle, me, key, handReach(battle, me)).map(({ who, chance }) => [who, chance > 0]);
    expect(chances('action/spell/fire-bolt/0')).toEqual([
      ['foe', false],
      ['foe2', true],
    ]);
    const worthOf = (id: string, level: number) => {
      const use = usesOf(battle, me, 'action').find(({ cast: one }) => one?.spell.id === id && one.level === level)!;
      return bestAim(battle, me, use, temperOf(me)).worth;
    };
    [foe.hp, foe2.hp] = [5, 10];
    foe.gone = true;
    const without = worthOf('sleep', 1);
    foe.gone = undefined;
    expect(without).toBeGreaterThan(0);
    expect(worthOf('sleep', 1)).toBe(without);
    foe2.gone = true;
    expect(Math.max(worthOf('fireball', 6), worthOf('fire-bolt', 0), worthOf('sleep', 1))).toBeLessThanOrEqual(0);
    expect(worthOf('fireball', 7)).toBeGreaterThan(0);
    const asked: SaveAsked = { save: 'dex', fail: { damage: [{ dice: '8d6', type: 'fire' }] } };
    const by = { name: 'fireball', by: 'me', spell: true };
    expect(saveOutlook(battle, me, asked, foe, 13, { ...by, level: 6 })).toEqual({ fails: 0, harm: 0 });
    expect(saveOutlook(battle, me, asked, foe, 13, { ...by, level: 7 }).harm).toBeGreaterThan(0);
  });
});

/** The first blow of a creature, struck by hand. */
function claw({ creature }: Fighter) {
  const blow = creature.actions?.find((one) => one.kind === 'attack');
  if (blow?.kind !== 'attack') throw new Error('no blow');
  return blow;
}

/** Whether somebody took to breaking a spell off. */
const struckBy = (beats: readonly Beat[], who: string) =>
  beats.some((beat) => beat.is === 'use' && beat.who === who && beat.as === 'reaction');

describe('a creature that never fails a save against magic', () => {
  it('makes one with no roll, and any other as anybody does', () => {
    const { battle, me, foe } = against('5.2.1', 'rakshasa');
    const ball = cast(battle, me, 'fireball', 3, { at: cell(12, 10) });
    expect(ball.filter((beat) => 'who' in beat && beat.who === 'foe' && beat.is !== 'hurt')).toEqual([
      { is: 'saveSure', who: 'foe', name: 'fireball', ability: 'dex' },
    ]);
    expect(foe.hp).toBe(500 - 16);
    const plain = { name: 'x', by: 'me' };
    expect(rollSave(battle, foe, 'dex', 30, { ...plain, magic: true }, rolls([1, 20])).made).toBe(true);
    expect(rollSave(battle, foe, 'dex', 30, plain, rolls([1, 20])).made).toBe(false);
    expect(rollToHold(battle, foe, 'fireball', 30, 'me', rolls([1, 20])).made).toBe(false);
    expect([chanceToSave(battle, foe, 'dex', 30, { ...plain, magic: true })]).toEqual([1]);
    expect(chanceToSave(battle, foe, 'dex', 30, plain)).toBe(0);
  });

  it('is missed by the attack of any spell, whatever is rolled, but not by a weapon', () => {
    const { battle, me, foe } = against('5.2.1', 'rakshasa');
    const bolt = cast(battle, me, 'fire-bolt', 0, { targets: ['foe'] }, [20, 20]);
    expect(bolt.find((beat) => beat.is === 'attack')).toMatchObject({ hit: false, crit: false });
    expect(foe.hp).toBe(500);
    me.at = cell(9, 10);
    expect(outlookOf(battle, me, claw(me), foe).chance).toBeGreaterThan(0);
    me.spent = freshTurn();
    const use = usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === 'fire-bolt')!;
    expect(outlookOf(battle, me, attackOfSpell(me, use.cast!), foe)).toMatchObject({ chance: 0, reaches: true });
    strike(battle, me, claw(me), foe, rolls([19, 20]));
    expect(foe.hp).toBeLessThan(500);
  });

  it('is over a spell that asks of one but until it saves', () => {
    const { battle, me } = against('5.2.1', 'rakshasa');
    cast(battle, me, 'eyebite', 6, { targets: ['foe'] });
    expect(battle.standing.find(({ spell }) => spell === 'eyebite')?.saved).toEqual(['foe']);
  });

  it('is so of one spell of one caster alone, for having made its save against that', () => {
    const { battle, foe } = against('5.1', 'ogre');
    foe.inured = [{ name: 'hold-person', by: 'me' }];
    const isProof = (name: string, by: string): boolean => isUnmoved(battle, foe, by, { name, level: 2 });
    expect([isProof('hold-person', 'me'), isProof('hold-person', 'ally'), isProof('bane', 'me')]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('has nobody waste a counterspell on it', () => {
    const { battle, me, foe } = against('5.2.1', 'rakshasa');
    foe.creature = { ...foe.creature, actions: casterOf({ fireball: 3 }).actions };
    expect(struckBy(cast(battle, foe, 'fireball', 3, { at: cell(4, 16) }), 'me')).toBe(false);
    expect(me.reacted ?? false).toBe(false);
  });
});

describe('a creature whose hide turns spells aside', () => {
  const OFF: [number, number] = [5, 6];
  const BACK: [number, number] = [6, 6];

  it('takes nothing of one shot at it, with one die thrown for the whole of the spell', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, me, foe } = against(edition, 'tarrasque');
      const rays = cast(battle, me, 'scorching-ray', 2, { targets: ['foe'] }, OFF, BACK, BACK);
      expect(unmovedIn(rays, 'foe')).toEqual([{ is: 'unmoved', who: 'foe', name: 'scorching-ray', hide: { face: 5 } }]);
      expect([struckIn(rays), foe.hp, me.hp]).toEqual([[], 500, 200]);
      const darts = cast(battle, me, 'magic-missile', 1, { targets: ['foe', 'foe2'] }, OFF);
      expect([unmovedIn(darts, 'foe').length, foe.hp, fighterIn(battle, 'foe2').hp < 200]).toEqual([1, 500, true]);
    }
  });

  it('sends it back at its caster on a 6, each ray of it with a roll to hit', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, me, foe } = against(edition, 'tarrasque');
      const rays = cast(battle, me, 'scorching-ray', 2, { targets: ['foe'] }, BACK, [15, 20]);
      expect(unmovedIn(rays, 'foe')).toEqual([
        { is: 'unmoved', who: 'foe', name: 'scorching-ray', hide: { face: 6, to: 'me' } },
      ]);
      expect([struckIn(rays), foe.hp]).toEqual([['me', 'me', 'me'], 500]);
      expect(dealtTo(rays, 'me')['fire']).toBeGreaterThan(0);
      const { hp } = me;
      cast(battle, me, 'magic-missile', 1, { targets: ['foe'] }, BACK);
      expect(hp - me.hp).toBe(3 * 4);
    }
  });

  it('sends a line back along the way it came, over those by its caster, by the earlier rules alone', () => {
    const { battle, me, foe, ally, foe2 } = against('5.1', 'tarrasque');
    ally.at = cell(6, 10);
    foe2.at = cell(8, 10);
    foe.at = cell(10, 9);
    const harm = Array.from({ length: 8 }, (): [number, number] => [3, 6]);
    const back = cast(battle, me, 'lightning-bolt', 3, { at: cell(10, 10) }, ...harm, BACK);
    const saves = back.flatMap((beat) => (beat.is === 'save' ? [beat.who] : []));
    expect(saves.sort()).toEqual(['ally', 'ally', 'foe2', 'foe2', 'me']);
    expect([foe.hp, me.hp < 200, unmovedIn(back, 'foe').length]).toEqual([500, true, 1]);
    const newer = against('5.2.1', 'tarrasque');
    cast(newer.battle, newer.me, 'lightning-bolt', 3, { at: cell(10, 10) }, BACK);
    expect([newer.foe.hp < 500, newer.me.hp]).toEqual([true, 200]);
  });

  it('sends a wind back too, which blows on over it with no more dice', () => {
    const { battle, me, foe, foe2 } = against('5.1', 'tarrasque');
    foe.at = cell(8, 9);
    foe2.gone = true;
    const gust = cast(battle, me, 'gust-of-wind', 2, { at: cell(9, 10) }, BACK, [1, 20]);
    expect(gust.find((beat) => beat.is === 'save')).toMatchObject({ who: 'me', made: false });
    expect([me.at, foe.at]).toEqual([cell(1, 10), cell(8, 9)]);
    const begun = beginTurn(battle, foe, rolls([1, 6]));
    expect([unmovedIn(begun, 'foe'), foe.at]).toEqual([
      [{ is: 'unmoved', who: 'foe', name: 'gust-of-wind' }],
      cell(8, 9),
    ]);
  });

  it('is not thought worth a ray by one who chooses for itself, or shows no chance of one in the hand', () => {
    const { battle, me, foe, foe2 } = against('5.2.1', 'tarrasque');
    foe2.gone = true;
    battle.turn = 'me';
    const key = 'action/spell/scorching-ray/2';
    expect(prospectsOf(battle, me, key, handReach(battle, me))).toMatchObject([{ who: 'foe', chance: 0, amount: 0 }]);
    const use = usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === 'scorching-ray')!;
    expect(bestAim(battle, me, use, temperOf(me)).worth).toBeLessThanOrEqual(0);
    expect(foe.hp).toBe(500);
  });

  it('takes a spell of another sort like anybody', () => {
    const { battle, me, foe } = against('5.2.1', 'tarrasque');
    const ball = cast(battle, me, 'fireball', 3, { at: foe.at });
    expect([unmovedIn(ball, 'foe'), ball.some((beat) => beat.is === 'save' && beat.who === 'foe')]).toEqual([[], true]);
  });

  it('has the burst of what it sends back about its caster', () => {
    const { battle, me, foe, ally } = against('5.2.1', 'tarrasque');
    ally.at = cell(4, 11);
    const knife = cast(battle, me, 'ice-knife', 1, { targets: ['foe'] }, BACK);
    const saves = knife.flatMap((beat) => (beat.is === 'save' ? [beat.who] : []));
    expect([saves.sort(), foe.hp]).toEqual([['ally', 'me'], 500]);
    const off = cast(battle, me, 'ice-knife', 1, { targets: ['foe'] }, OFF);
    expect([off.some((beat) => beat.is === 'save' && beat.who === 'me'), foe.hp]).toEqual([false, 500]);
  });

  it('turns aside an orb that leaps to it as well', () => {
    const TWO: [number, number][] = [
      [3, 8],
      [3, 8],
      [5, 8],
    ];
    const { battle, me, foe, foe2 } = against('5.2.1', 'tarrasque');
    const orb = (die: [number, number]) =>
      cast(battle, me, 'chromatic-orb', 1, { targets: ['foe2', 'foe'] }, [19, 20], ...TWO, die, [19, 20]);
    expect([struckIn(orb(OFF)), foe.hp, me.hp]).toEqual([['foe2'], 500, 200]);
    const back = orb(BACK);
    expect([struckIn(back), unmovedIn(back, 'foe').length, me.hp < 200, foe2.hp < 200]).toEqual([
      ['foe2', 'me'],
      1,
      true,
      true,
    ]);
  });
});

describe('what a golem or a thing that moves by magic makes of a spell', () => {
  it('is no other shape than its own', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, me, foe } = against(edition, 'stone-golem');
      const shaped = cast(battle, me, 'polymorph', 4, { targets: ['foe'] }, [1, 20]);
      expect([unmovedIn(shaped, 'foe').length, foe.creature.type]).toEqual([1, 'construct']);
      const { shape } = rulesShelf(edition).spells.find(({ id }) => id === 'polymorph')!;
      expect([formFor(battle, me, shape!, foe), formFor(battle, me, shape!, me)?.type]).toEqual([undefined, 'beast']);
    }
  });

  it('is to fall senseless where magic is dispelled on it, unless it saves', () => {
    const { battle, me, foe } = against('5.1', 'animated-armor');
    const key = 'action/spell/dispel-magic/3';
    battle.turn = 'me';
    expect(prospectsOf(battle, me, key, handReach(battle, me)).map(({ who }) => who)).toContain('foe');
    const use = usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === 'dispel-magic')!;
    expect(bestAim(battle, me, use, temperOf(me))).toMatchObject({ aim: { targets: ['foe'] } });
    cast(battle, me, 'dispel-magic', 3, { targets: ['foe'] }, [19, 20]);
    expect(hasCondition(foe, 'unconscious')).toBe(false);
    const beats = cast(battle, me, 'dispel-magic', 3, { targets: ['foe'] }, [2, 20]);
    expect(beats.find((beat) => beat.is === 'save')).toMatchObject({ who: 'foe', ability: 'con', dc: 13, made: false });
    expect(foe.effects[0]).toMatchObject({ condition: 'unconscious', until: 'minute', turns: 10 });
    expect(bestAim(battle, me, use, temperOf(me)).worth).toBeLessThanOrEqual(0);
  });
});
