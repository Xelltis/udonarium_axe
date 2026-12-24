import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { bestAim, takeLegendary, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { canSee, hasCondition, stopHolding } from '@axe/domain/rules5e/conditions';
import { cellsToPutAt, handUsesOf } from '@axe/domain/rules5e/hand';
import { grant } from '@axe/domain/rules5e/harm';
import { isInWater, isUnderwater } from '@axe/domain/rules5e/immersion';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { cellsOfStanding } from '@axe/domain/rules5e/standing-spells';
import { beginTurn, endTurn, wearOff } from '@axe/domain/rules5e/turn-bounds';
import { doPlain, perform, startUsesOf, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { wallGround } from '@axe/domain/rules5e/walls';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 40;
const ROWS = 24;
const cell = (col: number, row: number) => row * COLS + col;

/** Open ground with water so many feet deep all over it. */
function lake(deep: number): BattleGround {
  const ground = openGround(COLS, ROWS);
  return { ...ground, waters: new Map([...ground.cells.keys()].map((at) => [at, deep])) };
}

/** A creature of the books against a foe and beside a friend of its own. */
function fight(
  edition: RulesEdition,
  who: string,
  { foe = {}, ground = openGround(COLS, ROWS) }: { foe?: Partial<Creature>; ground?: BattleGround } = {}
): Battle {
  const beast = rulesShelf(edition).monster(who);
  return battleOf(
    [
      ['foe', beast, 10, 10],
      ['foe2', dummy({ hp: 100 }), 9, 10],
      ['a', dummy({ hp: 100, ...foe }), 20, 10],
      ['b', dummy({ hp: 100 }), 34, 10],
    ],
    { edition, ground }
  );
}

function useOf(battle: Battle, who: Fighter, spell: string, as: 'action' | 'legendary' = 'action'): Use | undefined {
  return usesOf(battle, who, as).find(({ cast, standing }) => cast?.spell.id === spell && !standing);
}

/** Has the creature do what leaves its area, with its middle at a cell where that is put somewhere. */
function lay(battle: Battle, spell: string, at?: number, draw = rolls()): Beat[] {
  const who = fighterIn(battle, 'foe');
  battle.turn = who.id;
  return perform(battle, who, useOf(battle, who, spell)!, at === undefined ? {} : { at }, draw);
}

/** Has the creature move what it left to a cell, on a turn of its own. */
function shift(battle: Battle, at: number, draw = rolls()): Beat[] {
  const who = fighterIn(battle, 'foe');
  battle.turn = who.id;
  who.spent = freshTurn();
  const use = [...usesOf(battle, who, 'action'), ...usesOf(battle, who, 'bonus')].find(
    (one) => one.action.kind === 'shift'
  );
  return perform(battle, who, use!, { at }, draw);
}

function step(battle: Battle, id: string, way: number[], draw = rolls()): Beat[] {
  battle.turn = id;
  fighterIn(battle, id).spent = freshTurn();
  return walk(battle, fighterIn(battle, id), way, 100, draw);
}

/** Everything one no hand plays does on its turn. */
function playOut(battle: Battle, who: Fighter): Beat[] {
  const beats: Beat[] = [];
  for (let at = 0; at < 10; at++) beats.push(...(takeStep(battle, who, rolls()) ?? []));
  return beats;
}

const isHeld = (battle: Battle, id: string) => hasCondition(fighterIn(battle, id), 'restrained');
const FAILS = [1, 20] as const;
const MAKES = [20, 20] as const;

describe('the gas about a dretch, by the older rules', () => {
  it('stays where it was let out for a minute, lightly hiding what is in it', () => {
    const battle = fight('5.1', 'dretch');
    lay(battle, 'fetid-cloud');
    const [cloud] = battle.standing;
    expect([cloud.turns, cloud.cells!.includes(cell(10, 10)), cloud.cells!.includes(cell(12, 10))]).toEqual([
      10,
      true,
      true,
    ]);
    step(battle, 'foe', [cell(10, 10), cell(10, 11), cell(10, 12)]);
    expect(cellsOfStanding(battle, cloud)).toEqual(new Set(cloud.cells));
    expect(battle.spellOf('fetid-cloud')?.obscures).toBe('light');
    for (let turn = 0; turn < 10; turn++) wearOff(battle, 'foe', rolls());
    expect(battle.standing).toEqual([]);
  });

  it('asks nothing as it comes out, and poisons whoever starts a turn in it, friend or foe', () => {
    const battle = fight('5.1', 'dretch');
    expect(lay(battle, 'fetid-cloud').some(({ is }) => is === 'save')).toBe(false);
    const friend = fighterIn(battle, 'foe2');
    const beats = beginTurn(battle, friend, rolls([...FAILS]));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'foe2', dc: 11, ability: 'con' }));
    expect(hasCondition(friend, 'poisoned')).toBe(true);
    expect(friend.effects.some(({ boon }) => boon?.noReactions && boon.oneOf === 'actionOrBonus')).toBe(true);
    const away = [cell(9, 10), cell(8, 10), cell(7, 10), cell(6, 10)];
    walk(battle, friend, away, 30, rolls());
    endTurn(battle, friend, rolls());
    expect(hasCondition(friend, 'poisoned')).toBe(true);
    beginTurn(battle, friend, rolls());
    expect(hasCondition(friend, 'poisoned')).toBe(false);
  });

  it('is no magic, so that one who resists spells makes the save no better', () => {
    const battle = fight('5.1', 'dretch');
    lay(battle, 'fetid-cloud');
    const friend = fighterIn(battle, 'foe2');
    friend.creature = { ...friend.creature, traits: [{ name: 'Magic Resistance', text: '', does: 'magicResistance' }] };
    const save = beginTurn(battle, friend, rolls()).find((beat) => beat.is === 'save');
    expect(save).toMatchObject({ roll: { mode: 'plain' } });
  });

  it('is let out once a day', () => {
    const battle = fight('5.1', 'dretch');
    lay(battle, 'fetid-cloud');
    const dretch = fighterIn(battle, 'foe');
    dretch.spent = freshTurn();
    expect(useOf(battle, dretch, 'fetid-cloud')).toBeUndefined();
  });
});

describe('ink let out under water, by the older rules', () => {
  it('is let out under water alone', () => {
    const beasts = [
      ['kraken', 'ink-cloud-kraken', 'legendary'],
      ['octopus', 'ink-cloud-5', 'action'],
      ['giant-octopus', 'ink-cloud-20', 'action'],
    ] as const;
    for (const [id, spell, as] of beasts) {
      const dry = fight('5.1', id);
      const shallow = fight('5.1', id, { ground: lake(2) });
      const wet = fight('5.1', id, { ground: lake(60) });
      const has = (battle: Battle) => useOf(battle, fighterIn(battle, 'foe'), spell, as) !== undefined;
      expect([id, has(dry), has(shallow), has(wet)]).toEqual([id, false, false, true]);
    }
  });

  it('hides everybody from everybody in it for a minute, the octopus dashing as a bonus action after it', () => {
    const battle = fight('5.1', 'giant-octopus', { ground: lake(60) });
    const octopus = fighterIn(battle, 'foe');
    octopus.creature = { ...octopus.creature, senses: {} };
    expect(usesOf(battle, octopus, 'bonus').some(({ action }) => action.kind === 'move')).toBe(false);
    expect(canSee(battle, fighterIn(battle, 'foe2'), octopus)).toBe(true);
    lay(battle, 'ink-cloud-20');
    expect(battle.standing[0].turns).toBe(10);
    expect(canSee(battle, fighterIn(battle, 'foe2'), octopus)).toBe(false);
    expect(canSee(battle, octopus, fighterIn(battle, 'a'))).toBe(false);
    expect(usesOf(battle, octopus, 'bonus').some(({ action }) => action.kind === 'move')).toBe(true);
    endTurn(battle, octopus, rolls());
    octopus.spent = freshTurn();
    expect(usesOf(battle, octopus, 'bonus').some(({ action }) => action.kind === 'move')).toBe(false);
  });

  it('is seen through by the kraken alone, harms those who end a turn in it, and goes as its next turn ends', () => {
    const battle = fight('5.1', 'kraken', { ground: lake(60) });
    const kraken = fighterIn(battle, 'foe');
    const a = fighterIn(battle, 'a');
    kraken.creature = { ...kraken.creature, senses: {} };
    battle.turn = 'a';
    const beats = perform(battle, kraken, useOf(battle, kraken, 'ink-cloud-kraken', 'legendary')!, {}, rolls());
    expect([beats.some(({ is }) => is === 'save'), kraken.legendaryUsed]).toEqual([false, 3]);
    expect([canSee(battle, kraken, a), canSee(battle, a, kraken)]).toEqual([true, false]);
    const ended = endTurn(battle, a, rolls([10, 10], [10, 10], [10, 10], [...FAILS]));
    expect(ended).toContainEqual(expect.objectContaining({ is: 'save', who: 'a', dc: 23, ability: 'con' }));
    expect(dealtTo(ended, 'a')).toEqual({ poison: 30 });
    beginTurn(battle, kraken, rolls());
    expect(battle.standing).toHaveLength(1);
    expect(endTurn(battle, kraken, rolls()).some(({ is }) => is === 'save')).toBe(false);
    expect(battle.standing).toEqual([]);
  });
});

describe('ink let out where water runs', () => {
  /** Water sixty feet deep all over, running over some columns of it. */
  function river(from: number, to: number): BattleGround {
    const ground = lake(60);
    const running = new Set([...ground.cells.keys()].filter((at) => at % COLS >= from && at % COLS <= to));
    return { ...ground, running };
  }

  const hasInk = (battle: Battle) => battle.standing.length > 0;
  const washed = (battle: Battle) => settleStanding(battle, rolls()).filter(({ is }) => is === 'washed');

  it.each([
    ['kraken', 'ink-cloud-kraken', 'legendary'],
    ['octopus', 'ink-cloud-5', 'action'],
    ['giant-octopus', 'ink-cloud-20', 'action'],
  ] as const)('of the %s is dispersed by a current it lies in any of, and by none beside it', (id, spell, as) => {
    const reach = { kraken: 12, octopus: 1, 'giant-octopus': 4 }[id];
    for (const [col, stays] of [
      [10 + reach, false],
      [10 + reach + 6, true],
    ] as const) {
      const battle = fight('5.1', id, { ground: river(col, COLS - 1) });
      const one = fighterIn(battle, 'foe');
      battle.turn = one.id;
      const beats = perform(battle, one, useOf(battle, one, spell, as)!, {}, rolls());
      beats.push(...washed(battle));
      const told = beats.filter(({ is }) => is === 'washed');
      expect([id, col, hasInk(battle), told]).toEqual([
        id,
        col,
        stays,
        stays ? [] : [{ is: 'washed', who: 'foe', spell }],
      ]);
    }
  });

  it('is alone in that, a fog over the same water staying where it is', () => {
    const battle = fight('5.1', 'octopus', { ground: river(0, COLS - 1) });
    const fog = { centre: 100, level: 1, dc: 13, bonus: 5, plus: 3, turns: 90, round: 0 };
    battle.standing.push({ ...fog, spell: 'fog-cloud', from: 'foe', cells: [100, 101] });
    expect(washed(battle)).toEqual([]);
    expect(hasInk(battle)).toBe(true);
  });

  it('is let out by no kraken left to itself, that would let it out where the water is still', () => {
    const worth = (ground: BattleGround) => {
      const battle = fight('5.1', 'kraken', { ground, foe: casterOf({ fireball: 3 }) });
      battle.fighters = battle.fighters.filter(({ id }) => id !== 'foe2');
      const kraken = fighterIn(battle, 'foe');
      const use = useOf(battle, kraken, 'ink-cloud-kraken', 'legendary')!;
      return bestAim(battle, kraken, use, temperOf(kraken)).worth;
    };
    expect(worth(lake(60))).toBeGreaterThan(0);
    expect(worth(river(12, 13))).toBe(0);
  });
});

describe('where one is in the water', () => {
  it('is in it standing in any of it, and under it where it is as deep as that one is high all over its space', () => {
    const battle = fight('5.1', 'ogre', { ground: lake(5) });
    const [ogre, , a] = battle.fighters;
    expect([isInWater(battle, ogre), isUnderwater(battle, ogre)]).toEqual([true, false]);
    expect([isInWater(battle, a), isUnderwater(battle, a)]).toEqual([true, true]);
    a.up = 5;
    expect([isInWater(battle, a), isUnderwater(battle, a)]).toEqual([false, false]);
  });
});

describe('what is put down where whoever does it sees', () => {
  it('is put nowhere by one that sees nothing', () => {
    for (const [edition, who, spell] of [
      ['5.1', 'djinni', 'create-whirlwind'],
      ['5.2.1', 'djinni', 'create-whirlwind'],
    ] as const) {
      const battle = fight(edition, who);
      const one = fighterIn(battle, 'foe');
      battle.turn = one.id;
      const { key } = handUsesOf(battle, one).find(({ name }) => name === spell)!;
      const isPut = () => cellsToPutAt(battle, one, key).length > 0;
      expect([who, edition, isPut()]).toEqual([who, edition, true]);
      one.effects.push({ name: 'dark', from: 'a', condition: 'blinded' });
      one.creature = { ...one.creature, senses: {} };
      expect([who, edition, isPut()]).toEqual([who, edition, false]);
    }
  });

  it('is stood on no ice by a devil that sees nothing', () => {
    const battle = fight('5.1', 'ice-devil');
    const devil = fighterIn(battle, 'foe');
    const { spell } = useOf(battle, devil, 'ice-devil-wall')!.cast!;
    const isSeen = () => wallGround(battle, devil, spell, false).isSeen(cell(14, 10));
    expect(isSeen()).toBe(true);
    devil.effects.push({ name: 'dark', from: 'a', condition: 'blinded' });
    devil.creature = { ...devil.creature, senses: {} };
    expect(isSeen()).toBe(false);
  });
});

describe('the whirlwind of a djinni', () => {
  it('holds whoever comes into it, by the older rules asking nothing of those it is put over', () => {
    const battle = fight('5.1', 'djinni');
    expect(lay(battle, 'create-whirlwind', cell(20, 10)).some(({ is }) => is === 'save')).toBe(false);
    expect(fighterIn(battle, 'foe').holding).toBe('create-whirlwind');
    const beats = step(battle, 'b', [cell(34, 10), cell(33, 10)]);
    expect(beats.some(({ is }) => is === 'save')).toBe(false);
    fighterIn(battle, 'b').at = cell(22, 10);
    const into = step(battle, 'b', [cell(22, 10), cell(21, 10)], rolls([...FAILS]));
    expect(into).toContainEqual(expect.objectContaining({ is: 'save', who: 'b', dc: 18, ability: 'str' }));
    expect(isHeld(battle, 'b')).toBe(true);
  });

  it('asks its save of those it is put over by the newer rules, but once a turn, and never of the djinni', () => {
    const battle = fight('5.2.1', 'djinni');
    const djinni = fighterIn(battle, 'foe');
    djinni.at = cell(18, 8);
    const beats = lay(battle, 'create-whirlwind', cell(20, 10), rolls([...MAKES]));
    expect(beats.filter(({ is }) => is === 'save')).toEqual([
      expect.objectContaining({ who: 'a', dc: 17, ability: 'str', made: true }),
    ]);
    expect(isHeld(battle, 'a')).toBe(false);
  });

  it('takes those it holds along as it is moved, asking nothing more of them', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition, 'djinni');
      const a = fighterIn(battle, 'a');
      lay(battle, 'create-whirlwind', cell(24, 10), rolls([...FAILS]));
      if (edition === '5.1') {
        a.at = cell(26, 10);
        step(battle, 'a', [cell(26, 10), cell(25, 10)], rolls([...FAILS]));
      }
      expect([edition, isHeld(battle, 'a')]).toEqual([edition, true]);
      const was = a.at;
      const beats = shift(battle, cell(24, 13));
      expect(a.at).toBe(was + 3 * COLS);
      expect(beats).toContainEqual(expect.objectContaining({ is: 'walk', who: 'a', how: 'along' }));
      expect([edition, beats.some((beat) => beat.is === 'save' && beat.who === 'a')]).toEqual([edition, false]);
      expect([edition, isHeld(battle, 'a')]).toEqual([edition, true]);
    }
  });

  it('takes along each it has room for, those in front first, and leaves the rest where they were', () => {
    const battle = fight('5.2.1', 'djinni');
    const [a, b] = ['a', 'b'].map((id) => fighterIn(battle, id));
    a.at = cell(23, 10);
    b.at = cell(23, 11);
    const held = lay(battle, 'create-whirlwind', cell(23, 9), rolls([...FAILS], [...FAILS]));
    expect(held.filter((beat) => beat.is === 'save' && !beat.made)).toHaveLength(2);
    shift(battle, cell(23, 10));
    expect([a.at, b.at]).toEqual([cell(23, 11), cell(23, 12)]);
    battle.ground.cells[cell(23, 13)] |= GROUND.solid;
    shift(battle, cell(23, 11));
    expect([a.at, b.at]).toEqual([cell(23, 11), cell(23, 12)]);
  });

  it('is moved with an action sixty feet by the older rules, and twenty at no cost as a turn starts by the newer', () => {
    const [older, newer] = EDITIONS.map((edition) => {
      const battle = fight(edition, 'djinni');
      lay(battle, 'create-whirlwind', cell(24, 10), rolls([...MAKES]));
      const djinni = fighterIn(battle, 'foe');
      djinni.spent = freshTurn();
      const [first] = usesOf(battle, djinni, 'action').filter(({ action }) => action.kind === 'shift');
      const start = startUsesOf(battle, djinni);
      return { battle, djinni, first, start };
    });
    expect([older.first?.action, older.start.length]).toMatchObject([{ distance: 60 }, 0]);
    expect([newer.first, newer.start.length]).toMatchObject([undefined, 1]);
    perform(newer.battle, newer.djinni, newer.start[0], { at: cell(24, 12) }, rolls());
    expect([newer.djinni.spent.action, newer.djinni.spent.bonus]).toEqual([undefined, undefined]);
    expect(startUsesOf(newer.battle, newer.djinni)).toEqual([]);
    newer.djinni.spent = { ...freshTurn(), feet: 5 };
    expect(startUsesOf(newer.battle, newer.djinni)).toEqual([]);
  });

  it('is told a hand as a thing to do at no cost while the turn has just begun', () => {
    const battle = fight('5.2.1', 'djinni');
    const djinni = fighterIn(battle, 'foe');
    lay(battle, 'create-whirlwind', cell(24, 10), rolls([...MAKES]));
    djinni.spent = freshTurn();
    battle.turn = djinni.id;
    const free = () =>
      handUsesOf(battle, djinni).filter((one) => one.name === 'create-whirlwind' && one.isFree && one.isReady);
    expect(free()).toHaveLength(1);
    djinni.spent.action = true;
    expect(free()).toHaveLength(0);
  });

  it('harms those it holds as their turns start and lets go of one who makes the save as its turn ends, by the newer', () => {
    const battle = fight('5.2.1', 'djinni');
    const a = fighterIn(battle, 'a');
    lay(battle, 'create-whirlwind', cell(22, 10), rolls([...FAILS]));
    const six = Array.from({ length: 6 }, (): [number, number] => [3, 6]);
    const started = beginTurn(battle, a, rolls(...six));
    expect([dealtTo(started, 'a'), started.some(({ is }) => is === 'save')]).toEqual([{ thunder: 18 }, false]);
    endTurn(battle, a, rolls([...MAKES]));
    expect(isHeld(battle, 'a')).toBe(false);
    expect(dealtTo(beginTurn(battle, a, rolls()), 'a')).toEqual({});
  });

  it('goes on holding one by the older rules till a check with an action frees it, and puts it outside', () => {
    const battle = fight('5.1', 'djinni');
    lay(battle, 'create-whirlwind', cell(24, 10));
    const a = fighterIn(battle, 'a');
    a.at = cell(26, 10);
    step(battle, 'a', [cell(26, 10), cell(25, 10)], rolls([...FAILS]));
    endTurn(battle, a, rolls([...MAKES]));
    expect(isHeld(battle, 'a')).toBe(true);
    beginTurn(battle, a, rolls());
    const beats = doPlain(battle, a, 'escape', 'action', rolls([18, 20]));
    expect(beats).toContainEqual(
      expect.objectContaining({ is: 'save', who: 'a', dc: 18, ability: 'str', check: true })
    );
    expect([isHeld(battle, 'a'), battle.standing[0].cells!.includes(a.at)]).toEqual([false, false]);
  });

  it('may be freed by another beside it by the older rules alone', () => {
    const battle = fight('5.1', 'djinni');
    lay(battle, 'create-whirlwind', cell(24, 10));
    const a = fighterIn(battle, 'a');
    a.at = cell(26, 10);
    step(battle, 'a', [cell(26, 10), cell(25, 10)], rolls([...FAILS]));
    const b = fighterIn(battle, 'b');
    b.at = cell(26, 10);
    battle.turn = 'b';
    doPlain(battle, b, 'free', 'action', rolls([18, 20]), 'a');
    expect(isHeld(battle, 'a')).toBe(false);
  });

  it('ends as the djinni lets go of it, and by the older rules as the djinni sees no more of it', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition, 'djinni');
      const djinni = fighterIn(battle, 'foe');
      lay(battle, 'create-whirlwind', cell(24, 10), rolls([...MAKES]));
      grant(battle, djinni, { conditions: ['blinded'] }, { name: 'blindness', by: 'a' }, rolls());
      djinni.creature = { ...djinni.creature, senses: {} };
      beginTurn(battle, djinni, rolls());
      expect([edition, battle.standing.length]).toEqual([edition, edition === '5.1' ? 0 : 1]);
      stopHolding(battle, djinni);
      expect(battle.standing).toEqual([]);
    }
  });

  it('is moved over more of its foes by one no hand plays as its turn starts, before it does anything else', () => {
    const battle = fight('5.2.1', 'djinni');
    lay(battle, 'create-whirlwind', cell(30, 14), rolls([...MAKES], [...MAKES]));
    const djinni = fighterIn(battle, 'foe');
    beginTurn(battle, djinni, rolls());
    battle.standing[0].caught = undefined;
    const beats = takeStep(battle, djinni, rolls());
    expect(beats?.[0]).toMatchObject({ is: 'shift', who: 'foe', spell: 'create-whirlwind' });
    expect(djinni.spent.action).toBeUndefined();
  });

  it('is put over foes by one no hand plays only by the newer rules, where it asks something of them', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition, 'djinni');
      const djinni = fighterIn(battle, 'foe');
      djinni.creature = {
        ...djinni.creature,
        actions: djinni.creature.actions!.filter(({ name }) => name === 'Create Whirlwind'),
      };
      fighterIn(battle, 'b').at = cell(22, 12);
      beginTurn(battle, djinni, rolls());
      const beats = playOut(battle, djinni);
      const casts = beats.some((beat) => beat.is === 'use' && beat.spell === 'create-whirlwind');
      expect([edition, casts]).toEqual([edition, edition === '5.2.1']);
    }
  });

  it('is let out by a kraken no hand plays where foes are in the water about it', () => {
    const battle = fight('5.1', 'kraken', { ground: lake(60) });
    const kraken = fighterIn(battle, 'foe');
    kraken.creature = {
      ...kraken.creature,
      legendary: kraken.creature.legendary!.filter(({ name }) => name === 'Ink Cloud'),
    };
    battle.turn = 'a';
    fighterIn(battle, 'foe2').at = cell(36, 20);
    expect(takeLegendary(battle, kraken, rolls())[0]).toMatchObject({ is: 'use', name: 'Ink Cloud', as: 'legendary' });
    expect(battle.standing).toHaveLength(1);
  });
});
