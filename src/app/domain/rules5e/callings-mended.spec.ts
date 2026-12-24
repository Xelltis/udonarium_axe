import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { castAhead } from '@axe/domain/rules5e/blows';
import type { FloorThing } from '@axe/domain/rules5e/floor-facts';
import { inflict } from '@axe/domain/rules5e/harm';
import { neededFor } from '@axe/domain/rules5e/leisurely';
import type { RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { feelMore } from '@axe/domain/rules5e/trades';
import { facing, handDoes, heroOf, knowing, offered } from '@axe/testing/rules5e-adventurers';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const NEWER = '5.2.1';
const OLDER = '5.1';
const EDITIONS: readonly RulesEdition[] = [NEWER, OLDER];
const HIT = [15, 20] as const;

const strikes = (battle: Battle, me: Fighter, name: string): Beat[] => {
  me.spent = freshTurn();
  return handDoes(battle, me, name, { targets: ['foe'] }, rolls(HIT, HIT));
};

describe('a paladin', () => {
  it.each(EDITIONS)('has an aura that goes round no wall by the newer rules alone, %s', (edition) => {
    const battle = battleOf(
      [
        ['me', dummy(), 5, 5],
        ['pal', heroOf('paladin', 6, edition), 7, 5],
      ],
      { edition }
    );
    const me = fighterIn(battle, 'me');
    const lent = (): number => saveOddsOf(battle, me, 'wis', { name: 'x', by: undefined }).bonus;
    const open = lent();
    expect(open).toBeGreaterThan(0);
    const cells = new Uint16Array(battle.ground.cells);
    for (let row = 0; row < 20; row++) cells[row * 20 + 6] |= GROUND.solid | GROUND.opaque;
    battle.ground = { ...battle.ground, cells };
    expect(lent()).toBe(edition === OLDER ? open : 0);
  });

  it.each(EDITIONS)('strikes with light with its weapons, and by the newer rules with its fists, %s', (edition) => {
    const { battle, me } = facing(heroOf('paladin', 11, edition), edition);
    battle.turn = 'me';
    const lit = (name: string): boolean => dealtTo(strikes(battle, me, name), 'foe')['radiant'] !== undefined;
    const armed = me.creature.actions!.find((one) => one.kind === 'attack' && one.arm !== undefined)!.name;
    expect([lit(armed), lit('Unarmed Strike')]).toEqual([true, edition === NEWER]);
  });

  it.each(EDITIONS)('knows of what is hallowed near it with its divine sense, %s', (edition) => {
    const { battle, me } = facing(heroOf('paladin', 3, edition), edition);
    battle.turn = 'me';
    const shrine = (at: number, hallowed?: true): FloorThing => ({
      id: `t${at}`,
      kind: 'shrine',
      cells: [at],
      hallowed,
    });
    const things = [shrine(me.at + 3, true), shrine(me.at + 5), shrine(me.at + 14, true)];
    battle.floor = { things: () => things, doors: new Set(), natural: false, isKnown: () => true };
    const beats = handDoes(battle, me, 'Divine Sense');
    expect(beats).toContainEqual({ is: 'works', who: 'me', name: 'Divine Sense', wrought: { is: 'holy', many: 1 } });
  });
});

describe('a ranger', () => {
  it('has whatever of its harms the one under its mark deal what that adds to another', () => {
    const battle = battleOf([
      ['me', knowing(heroOf('ranger', 11, NEWER), []), 5, 5],
      ['foe', dummy({ hp: 100 }), 9, 5],
      ['foe2', dummy({ hp: 50 }), 11, 5],
    ]);
    const [me, foe] = ['me', 'foe'].map((id) => fighterIn(battle, id));
    foe.effects.push({ name: 'hunters-mark', from: 'me', boon: { marked: [{ dice: '1d6', type: 'force' }] } });
    const thorns = () =>
      inflict(
        battle,
        me,
        foe,
        { damage: [{ dice: '2d4', type: 'piercing' }] },
        { name: 'spike-growth', by: 'me' },
        {},
        rolls()
      );
    expect(dealtTo(thorns(), 'foe2')['force']).toBeGreaterThan(0);
    expect(dealtTo(thorns(), 'foe2')['force']).toBeUndefined();
  });

  it('goes on feeling for some kinds of creature for a minute for each level of the slot, by the older rules', () => {
    const { battle, me, foe } = facing(heroOf('ranger', 5, OLDER), OLDER, { type: 'undead' });
    battle.turn = 'me';
    const aware = me.creature.actions!.find(({ name }) => name === 'Primeval Awareness')!;
    const beats = handDoes(battle, me, aware.name);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'feels', found: ['undead'] }));
    expect(feelMore(battle, me)).toEqual([]);
    battle.fighters.push({ ...foe, id: 'foe9', creature: dummy({ type: 'dragon' }) });
    expect(feelMore(battle, me)).toMatchObject([{ is: 'feels', found: ['dragon'], later: true }]);
    expect([feelMore(battle, me), me.effects.find(({ feels }) => feels)?.turns]).toEqual([[], 10]);
  });

  it('leaves no trail but for magic from level 14 on, by the older rules', () => {
    const isHard = (level: number): boolean =>
      heroOf('ranger', level, OLDER).traits!.some(({ boon }) => boon?.trackless === 'magic');
    expect([isHard(13), isHard(14)]).toEqual([false, true]);
  });
});

it.each(EDITIONS)('has the cantrips of a sculptor hurt those they miss by the newer rules alone, %s', (edition) => {
  const { traits } = heroOf('wizard', 6, edition);
  const { battle, me } = facing(casterOf({ 'fire-bolt': 0 }, { traits }), edition, { ac: 25 });
  battle.turn = 'me';
  const beats = handDoes(battle, me, 'fire-bolt', { targets: ['foe'] }, rolls([2, 20]));
  expect(dealtTo(beats, 'foe')['fire'] !== undefined).toBe(edition === NEWER);
});

it('has a warlock taken by surprise have cast nothing on itself beforehand', () => {
  const me = heroOf('warlock', 5, OLDER, { 'invocation@2.1': 'fiendish-vigor' });
  const cast = (isCaught: boolean): number => {
    const { battle, me: one } = facing(me, OLDER);
    return castAhead(battle, one, rolls(), isCaught).length;
  };
  expect([cast(false) > 0, cast(true)]).toEqual([true, 0]);
});

it('has a rogue poison nobody without the kit for that', () => {
  const poisons = (goods: Record<string, number>): boolean => {
    const { battle, me, foe, friend } = facing(heroOf('rogue', 5, NEWER), NEWER);
    battle.turn = 'me';
    battle.goods = goods;
    friend.at = foe.at + 1;
    const asked = me.creature.traits!.flatMap(({ cunning }) => cunning?.strikes ?? []);
    expect(asked).toContain('poison');
    const beats = handDoes(battle, me, 'Shortsword', { targets: ['foe'] }, rolls(HIT));
    return beats.some((beat) => beat.is === 'save' && beat.ability === 'con');
  };
  expect([poisons({ 'poisoners-kit': 1 }), poisons({})]).toEqual([true, false]);
});

it('has a sorcerer of the blood of dragons call one up with nothing to hand for it, from level 18 on', () => {
  const needs = (level: number): number => {
    const { battle, me } = facing(heroOf('sorcerer', level, NEWER), NEWER);
    battle.goods = {};
    const action = me.creature.actions!.find((one): one is SpellsAction => one.kind === 'spells')!;
    const known = action.spells.find(({ spell }) => spell === 'summon-dragon')!;
    return neededFor(battle, me, action, { ...battle.spellOf('summon-dragon')!, ...known.as }).length;
  };
  expect([needs(17), needs(18)]).toEqual([1, 0]);
});

describe('going through somebody’s pockets', () => {
  const POCKET = 'pick-a-pocket';
  const thief = (level: number, edition: RulesEdition, type: 'humanoid' | 'ooze' = 'humanoid') => {
    const { battle, me } = facing(heroOf('rogue', level, edition), edition, {
      type,
      actions: [],
      passivePerception: 15,
    });
    battle.turn = 'me';
    return { battle, me };
  };
  const ways = ({ battle, me }: { battle: Battle; me: Fighter }): string[] =>
    offered(battle, me, POCKET).map(({ as }) => as);

  it.each(EDITIONS)('takes an action, or a bonus action of a thief, beside one that has any, %s', (edition) => {
    expect([ways(thief(1, edition)), ways(thief(3, edition)), ways(thief(3, edition, 'ooze'))]).toEqual([
      ['action'],
      ['action', 'bonus'],
      [],
    ]);
  });

  it('is done by sleight of hand against how much the other notices', () => {
    const tried = (face: number) => {
      const { battle, me } = thief(3, NEWER);
      return handDoes(battle, me, POCKET, { targets: ['foe'] }, rolls([face, 20]))[0];
    };
    expect(tried(20)).toMatchObject({ is: 'picksPocket', who: 'me', whom: 'foe', dc: 15, made: true });
    expect(tried(2)).toMatchObject({ made: false });
  });
});
