import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { bendIdOf, bendsBefore, bentUse } from '@axe/domain/rules5e/bending';
import { castsOf, type Use } from '@axe/domain/rules5e/blows';
import type { BendWay, Creature, CreatureTrait, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { BENDING_POOL, bendingTrait } from '@axe/testing/rules5e-bending';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const POINTS = BENDING_POOL;

/** A sorcerer that knows some spells, with slots of every level, and bends them some ways. */
const sorcerer = (spells: string[], ways: (BendWay | CreatureTrait)[], over: Partial<Creature> = {}): Creature =>
  dummy({
    hp: 60,
    scores: [8, 14, 14, 10, 10, 16],
    actions: [
      {
        kind: 'spells',
        name: 'Spellcasting',
        text: '',
        ability: 'cha',
        dc: 15,
        bonus: 7,
        slots: { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2 },
        spells: spells.map((spell) => {
          const slot = rulesShelf('5.2.1').spellOf(spell)?.level;
          return { spell, of: 'sorcerer', ...(slot ? { slot } : {}) };
        }),
      },
    ],
    traits: [
      { name: 'Font of Magic', text: '', pool: POINTS, perDay: 10 },
      ...ways.map((way) => (typeof way === 'string' ? bendingTrait(way) : way)),
    ],
    ...over,
  });

const useOf = (battle: Battle, me: Fighter, spell: string, slot?: number, as: Use['as'] = 'action'): Use => {
  const found = castsOf(battle, me, as).find(
    ({ cast }) => cast?.spell.id === spell && (slot === undefined || cast.slot === slot)
  );
  if (!found) throw new Error(`no ${spell}`);
  return found;
};

const waysOf = (battle: Battle, me: Fighter, spell: string): string[] => [
  ...new Set(bendsBefore(battle, me, useOf(battle, me, spell)).map(({ way }) => way)),
];

/** All the damage somebody is dealt. */
const harmTo = (beats: readonly Beat[], who: string): number =>
  Object.values(dealtTo(beats, who)).reduce((sum, amount) => sum + amount, 0);

const spent = (me: Fighter): number => me.used[POINTS] ?? 0;

const fight = (
  me: Creature,
  others: [string, Creature, number, number][] = [['foe', dummy(), 13, 10]],
  edition: RulesEdition = '5.2.1'
): { battle: Battle; hero: Fighter; foe: Fighter } => {
  const battle = battleOf([['me', me, 10, 10], ...others], { edition });
  return { battle, hero: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
};

/** Casts a spell bent some ways before it is cast. */
const cast = (
  battle: Battle,
  me: Fighter,
  use: Use,
  ids: string[],
  targets: string[],
  draw: Draw,
  at?: number
): Beat[] => {
  const bent = bentUse(battle, me, use, ids);
  if (!bent) throw new Error('not bent');
  return perform(battle, me, bent, { targets, ...(at === undefined ? {} : { at }) }, draw);
};

describe('bending a spell before it is cast', () => {
  it('offers only what a spell can be bent to do', () => {
    const all: BendWay[] = ['quickened', 'subtle', 'distant', 'extended', 'transmuted', 'twinned'];
    const { battle, hero } = fight(
      sorcerer(['fire-bolt', 'fireball', 'hold-person', 'burning-hands', 'misty-step'], all)
    );
    expect(waysOf(battle, hero, 'fire-bolt')).toEqual(['quickened', 'subtle', 'distant', 'transmuted']);
    expect(waysOf(battle, hero, 'fireball')).toEqual(['quickened', 'subtle', 'distant', 'transmuted']);
    expect(waysOf(battle, hero, 'hold-person')).toEqual(['quickened', 'subtle', 'distant', 'extended', 'twinned']);
    expect(waysOf(battle, hero, 'burning-hands')).toEqual(['quickened', 'subtle', 'transmuted']);
  });

  it('turns only a spell of one creature on a second by the older rules, for as many points as its level', () => {
    const twins = sorcerer(
      ['fire-bolt', 'fireball', 'hold-person', 'magic-missile', 'haste', 'scorching-ray'],
      [bendingTrait('twinned', 'level')]
    );
    const { battle, hero } = fight(twins, undefined, '5.1');
    const costOf = (spell: string, slot?: number): number | undefined =>
      bendsBefore(battle, hero, useOf(battle, hero, spell, slot))[0]?.uses;
    expect([costOf('fire-bolt'), costOf('hold-person', 2), costOf('haste', 3)]).toEqual([1, 2, 3]);
    expect([costOf('hold-person', 3), costOf('fireball'), costOf('magic-missile'), costOf('scorching-ray')]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('casts a spell of an action as a bonus action, and none of a level beside it', () => {
    const { battle, hero, foe } = fight(sorcerer(['fire-bolt', 'fireball', 'ray-of-sickness'], ['quickened'], {}), [
      ['foe', dummy({ hp: 200 }), 13, 10],
    ]);
    const quick = useOf(battle, hero, 'ray-of-sickness', 1, 'bonus');
    expect(quick.cast?.bends?.map(({ way }) => way)).toEqual(['quickened']);
    const beats = perform(battle, hero, quick, { targets: ['foe'] }, rolls([15, 20]));
    expect(harmTo(beats, 'foe')).toBeGreaterThan(0);
    expect([spent(hero), hero.spent.bonus, hero.spent.action]).toEqual([2, true, undefined]);
    expect([...new Set(castsOf(battle, hero, 'action').map((one) => one.cast?.spell.id))]).toEqual(['fire-bolt']);
    expect(foe.hp).toBeLessThan(200);
  });

  it('bends no spell to a bonus action once one of a level was cast in the turn, and no cantrip either', () => {
    const { battle, hero } = fight(sorcerer(['fire-bolt', 'fireball'], ['quickened']));
    perform(battle, hero, useOf(battle, hero, 'fireball', 3), { at: hero.at + 8 }, rolls());
    expect(castsOf(battle, hero, 'bonus')).toEqual([]);
  });

  it('has nothing but cantrips of an action beside a spell of a bonus action by the older rules', () => {
    const { battle, hero } = fight(sorcerer(['fire-bolt', 'fireball'], ['quickened']), undefined, '5.1');
    perform(battle, hero, useOf(battle, hero, 'fire-bolt', undefined, 'bonus'), { targets: ['foe'] }, rolls());
    expect([...new Set(castsOf(battle, hero, 'action').map((one) => one.cast?.spell.id))]).toEqual(['fire-bolt']);
  });

  it('casts farther, and what is cast by touch at thirty feet', () => {
    const { battle, hero } = fight(sorcerer(['shocking-grasp', 'fireball'], ['distant']), [['foe', dummy(), 16, 10]]);
    const far = bentUse(battle, hero, useOf(battle, hero, 'fireball'), ['distant']);
    expect(far?.cast?.spell.range).toBe(300);
    expect(bentUse(battle, hero, useOf(battle, hero, 'shocking-grasp'), ['distant'])?.cast?.spell.range).toBe(30);
    const beats = cast(battle, hero, useOf(battle, hero, 'shocking-grasp'), ['distant'], ['foe'], rolls([15, 20]));
    expect(harmTo(beats, 'foe')).toBeGreaterThan(0);
    expect(beats).toContainEqual({ is: 'bends', who: 'me', name: 'Distant Spell', spell: 'shocking-grasp' });
  });

  it('has a spell last twice as long, and its caster hold it the better by the newer rules', () => {
    const { battle, hero } = fight(sorcerer(['haste'], ['extended']));
    cast(battle, hero, useOf(battle, hero, 'haste'), ['extended'], ['me'], rolls());
    expect(hero.effects.find(({ name }) => name === 'haste')?.turns).toBe(20);
    expect([hero.holding, hero.holdsWell]).toEqual(['haste', 'haste']);
  });

  it('casts a spell without words where no sound is made, and past anybody who would break it off', () => {
    const { battle, hero } = fight(sorcerer(['fire-bolt'], ['subtle']));
    hero.effects.push({ name: 'silence', from: 'foe', until: 'leaves', boon: { noSpells: 'verbal' } } as never);
    const [hushed] = castsOf(battle, hero, 'action');
    expect(hushed?.cast?.bends?.map(({ way }) => way)).toEqual(['subtle']);
  });

  it('changes the kind of damage a spell deals', () => {
    const { battle, hero } = fight(sorcerer(['fireball'], ['transmuted']), [
      ['foe', dummy({ immune: ['fire'], hp: 90 }), 13, 10],
    ]);
    const beats = cast(
      battle,
      hero,
      useOf(battle, hero, 'fireball'),
      ['transmuted:fire:cold'],
      [],
      rolls(),
      hero.at + 6
    );
    const kinds = beats.flatMap((one) =>
      one.is === 'hurt' && one.who === 'foe' ? one.parts.map(({ type }) => type) : []
    );
    expect([kinds, harmTo(beats, 'foe') > 0]).toEqual([['cold'], true]);
  });

  it('casts a spell of more targets by a higher slot as though by one, with the slot it takes left as it is', () => {
    const { battle, hero } = fight(sorcerer(['charm-person'], ['twinned']));
    const use = useOf(battle, hero, 'charm-person', 1);
    const bent = bentUse(battle, hero, use, ['twinned']);
    expect([bent?.cast?.level, bent?.cast?.slot]).toEqual([2, 1]);
  });

  it('strikes at each of two with a spell of one attack by the older rules, and only once at one alone', () => {
    const { battle, hero } = fight(
      sorcerer(['fire-bolt'], [bendingTrait('twinned', 'level')]),
      [
        ['foe', dummy(), 13, 10],
        ['foe2', dummy(), 13, 12],
      ],
      '5.1'
    );
    const at = (targets: string[]): string[] =>
      cast(battle, hero, useOf(battle, hero, 'fire-bolt'), ['twinned'], targets, rolls()).flatMap((one) =>
        one.is === 'attack' ? [one.target] : []
      );
    expect(at(['foe', 'foe2'])).toEqual(['foe', 'foe2']);
    hero.spent = { ...hero.spent, action: undefined, casts: [] };
    expect(at(['foe'])).toEqual(['foe']);
  });

  it('bends one way alone, but two while what it was born with is let loose, one of them for nothing', () => {
    const well: CreatureTrait = { name: 'Incarnate', text: '', bendsWell: { while: 'Innate Sorcery', most: 2 } };
    const free: CreatureTrait = { name: 'Apotheosis', text: '', bendsWell: { while: 'Innate Sorcery', free: true } };
    const { battle, hero } = fight(sorcerer(['hold-person'], ['distant', 'subtle', well, free]));
    const use = useOf(battle, hero, 'hold-person', 2);
    expect(bentUse(battle, hero, use, ['subtle', 'distant'])).toBeNull();
    hero.effects.push({ name: 'Innate Sorcery', from: 'me', boon: {} } as never);
    cast(battle, hero, use, ['subtle', 'distant'], ['foe'], rolls());
    expect([spent(hero), hero.spent.bentFree]).toEqual([1, true]);
    expect(bendsBefore(battle, hero, { ...use }).map((one) => [bendIdOf(one), one.uses])).toEqual([
      ['subtle', 1],
      ['distant', 1],
    ]);
  });

  it('bends nothing it has no points left for', () => {
    const { battle, hero } = fight(sorcerer(['fire-bolt'], ['quickened', 'distant']));
    hero.used[POINTS] = 9;
    expect(waysOf(battle, hero, 'fire-bolt')).toEqual(['distant']);
  });
});

describe('bending a spell as it is cast', () => {
  const throughFire = (
    ways: BendWay[],
    picks: string[],
    edition: RulesEdition = '5.2.1',
    faces: Parameters<typeof rolls> = []
  ) =>
    askedThrough(
      () =>
        battleOf(
          [
            ['me', sorcerer(['fireball', 'hold-person', 'fire-bolt'], ways), 2, 10],
            ['pal', dummy({ hp: 90, ac: 12 }), 14, 10],
            ['foe', dummy({ hp: 90 }), 14, 11],
          ],
          { edition }
        ),
      (battle, draw) => {
        const hero = fighterIn(battle, 'me');
        return perform(battle, hero, useOf(battle, hero, 'fireball', 3), { at: fighterIn(battle, 'pal').at }, draw);
      },
      rolls(...faces),
      picks
    );

  it('spares those picked all harm by the newer rules, and half of it by the older', () => {
    const newer = throughFire(['careful'], ['careful', 'pal']);
    expect([harmTo(newer.done, 'pal'), harmTo(newer.done, 'foe') > 0]).toEqual([0, true]);
    expect(newer.done).toContainEqual({ is: 'bends', who: 'me', name: 'Careful Spell', spell: 'fireball' });
    expect(spent(fighterIn(newer.battle, 'me'))).toBe(1);
    const older = throughFire(['careful'], ['careful', 'pal'], '5.1');
    expect(harmTo(older.done, 'pal')).toBe(Math.floor(harmTo(older.done, 'foe') / 2));
  });

  it('spends nothing where nobody is picked for it, and leaves nothing on anybody after', () => {
    const none = throughFire(['careful'], ['careful']);
    expect([spent(fighterIn(none.battle, 'me')), harmTo(none.done, 'pal') > 0]).toEqual([0, true]);
    const some = throughFire(['careful'], ['careful', 'pal']);
    expect(some.battle.fighters.flatMap(({ effects }) => effects)).toEqual([]);
  });

  it('has one it picks roll its save at a disadvantage', () => {
    const { done, battle } = throughFire(['heightened'], ['heightened', 'foe']);
    const saves = done.flatMap((one) => (one.is === 'save' ? [[one.who, one.roll.mode]] : []));
    expect(saves).toEqual([
      ['pal', 'plain'],
      ['foe', 'disadvantage'],
    ]);
    expect(spent(fighterIn(battle, 'me'))).toBe(2);
  });

  it('has it save so against that spell as long as it is under it by the newer rules, and once by the older', () => {
    const modes = (edition: RulesEdition): string[] => {
      const { battle, done } = askedThrough(
        () => fight(sorcerer(['hold-person'], ['heightened']), [['foe', dummy({ hp: 90 }), 13, 10]], edition).battle,
        (fought, draw) => {
          const hero = fighterIn(fought, 'me');
          return perform(fought, hero, useOf(fought, hero, 'hold-person'), { targets: ['foe'] }, draw);
        },
        rolls([1, 20], [1, 20]),
        ['heightened', 'foe']
      );
      battle.asking = undefined;
      const later = endTurn(battle, fighterIn(battle, 'foe'), rolls([1, 20], [1, 20]));
      return [...done, ...later].flatMap((one) => (one.is === 'save' ? [one.roll.mode] : []));
    };
    expect(modes('5.2.1')).toEqual(['disadvantage', 'disadvantage']);
    expect(modes('5.1')).toEqual(['disadvantage', 'plain']);
  });

  it('rolls the worst of the dice again, no more of them than its charisma modifier', () => {
    const ones = Array.from({ length: 8 }, () => [1, 6] as const);
    const { done, battle } = throughFire(['empowered'], ['Empowered Spell'], '5.2.1', [
      ...ones,
      [6, 6],
      [6, 6],
      [6, 6],
    ]);
    const hurt = done.find((one) => one.is === 'hurt');
    expect(hurt?.is === 'hurt' ? hurt.thrown?.[0]?.faces : null).toEqual([6, 6, 6, 1, 1, 1, 1, 1]);
    expect(spent(fighterIn(battle, 'me'))).toBe(1);
  });

  it('rolls the attack of a spell that misses once more, and the attack of nothing else', () => {
    const through = (picks: string[]) =>
      askedThrough(
        () =>
          battleOf([
            ['me', sorcerer(['fire-bolt'], ['seeking']), 10, 10],
            ['foe', dummy({ hp: 90 }), 14, 11],
          ]),
        (battle, draw) => {
          const hero = fighterIn(battle, 'me');
          return perform(battle, hero, useOf(battle, hero, 'fire-bolt'), { targets: ['foe'] }, draw);
        },
        rolls([2, 20], [3, 20], [18, 20]),
        picks
      );
    const once = through(['seeking', 'seeking']);
    expect([once.asked.length, harmTo(once.done, 'foe')]).toEqual([1, 0]);
    expect(spent(fighterIn(once.battle, 'me'))).toBe(1);
  });
});
