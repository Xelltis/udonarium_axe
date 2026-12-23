import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { GRAPPLE, SHOVE, TOPPLE } from '@axe/domain/rules5e/grappling';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { wayShoved } from '@axe/domain/rules5e/harm';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 40;
const ROW = 10;
const SHELL = 'antilife-shell';

/** A cell of the row everybody stands on. */
function on(col: number): number {
  return ROW * COLS + col;
}

/** A blow struck so many feet off. */
function blow(name: string, more: Partial<{ reach: number; to: 'melee' | 'ranged'; range: [number, number] }>) {
  const hit = { damage: [{ dice: '1d6', type: 'piercing' as const }] };
  return { kind: 'attack' as const, name, text: '', to: 'melee' as const, bonus: 4, hit, ...more };
}

/** One with a shell about it at the tenth cell of a row, a foe at another, and a friend beside it. */
function shelled(edition: RulesEdition, foeAt: number, foe: Partial<Creature> = {}): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ [SHELL]: 5 }, { hp: 100 }), 10, ROW],
      ['foe', dummy({ hp: 100, ...foe }), foeAt, ROW],
      ['b', dummy({ hp: 100 }), 9, ROW],
    ],
    { edition, ground: openGround(COLS, 20) }
  );
  const who = fighterIn(battle, 'a');
  const use = usesOf(battle, who, 'action').find(({ cast }) => cast?.spell.id === SHELL)!;
  perform(battle, who, use, {}, rolls());
  who.spent = freshTurn();
  return battle;
}

/** The cells of the row somebody may come to. */
function reached(battle: Battle, who: Fighter): number[] {
  const { feet } = reachFor(battle, who, 60);
  return Array.from({ length: COLS }, (_, col) => col).filter((col) => feet[on(col)] <= 60);
}

/** Whether somebody may strike another with a blow by its name. */
function strikes(battle: Battle, by: string, target: string, name: string): boolean {
  const who = fighterIn(battle, by);
  battle.turn = by;
  who.spent = freshTurn();
  const found = handUsesOf(battle, who).find((one) => one.name === name)!;
  return prospectsOf(battle, who, found.key, handReach(battle, who)).some((one) => one.who === target);
}

describe.each(EDITIONS)('an antilife shell, by the rules of %s', (edition) => {
  it('lets nobody living in from outside of it, and the unliving as they like', () => {
    const nearest = (['humanoid', 'fiend', 'undead', 'construct'] as const).map((type) => {
      const battle = shelled(edition, 16, { type });
      const cells = reached(battle, fighterIn(battle, 'foe'));
      return [Math.min(...cells.filter((col) => col > 10)), cells.includes(8)];
    });
    expect(nearest).toEqual([
      [13, false],
      [13, false],
      [11, true],
      [11, true],
    ]);
  });

  it('lets no large one in it with any of its space', () => {
    const battle = shelled(edition, 16, { size: 'large' });
    const cells = reached(battle, fighterIn(battle, 'foe'));
    expect(Math.min(...cells.filter((col) => col > 10))).toBe(13);
  });

  it('lets nobody living out that was in it as it came', () => {
    const battle = shelled(edition, 12);
    const cells = reached(battle, fighterIn(battle, 'foe'));
    expect([Math.min(...cells), Math.max(...cells)]).toEqual([8, 12]);
  });

  it('stops one shoved against its edge from either side', () => {
    const battle = shelled(edition, 14);
    const foe = fighterIn(battle, 'foe');
    const { way } = wayShoved(battle, { at: on(20), span: 1 }, foe, 30);
    expect(way).toEqual([on(14), on(13)]);
    foe.at = on(11);
    expect(wayShoved(battle, fighterIn(battle, 'a'), foe, 30).way).toEqual([on(11), on(12)]);
  });

  it('keeps a blow at arm’s length from reaching over its edge, and no longer one, no shot and no spell', () => {
    const actions = [
      blow('Fist', { reach: 5 }),
      blow('Pike', { reach: 10 }),
      blow('Bow', { to: 'ranged', range: [80, 320] }),
      ...casterOf({ 'chill-touch': 0 }).actions!,
    ];
    const battle = shelled(edition, 13, { actions });
    fighterIn(battle, 'b').at = on(12);
    expect(['Fist', 'Pike', 'Bow'].map((name) => strikes(battle, 'foe', 'b', name))).toEqual([false, true, true]);
    const undead = shelled(edition, 13, { actions, type: 'undead' });
    fighterIn(undead, 'b').at = on(12);
    expect(strikes(undead, 'foe', 'b', 'Fist')).toBe(true);
  });

  it('keeps a hand from taking hold of one or shoving one over its edge', () => {
    const near = (type: Creature['type']): boolean[] => {
      const battle = shelled(edition, 13, { type });
      fighterIn(battle, 'b').at = on(12);
      return [GRAPPLE, SHOVE, TOPPLE].map((name) => strikes(battle, 'foe', 'b', name));
    };
    expect([near('humanoid'), near('undead')]).toEqual([
      [false, false, false],
      [true, true, true],
    ]);
  });

  it('keeps those in it from reaching out of it, and not from one another', () => {
    const battle = shelled(edition, 13);
    fighterIn(battle, 'b').at = on(12);
    expect(strikes(battle, 'b', 'foe', 'Club')).toBe(false);
    fighterIn(battle, 'foe').at = on(11);
    expect(strikes(battle, 'b', 'foe', 'Club')).toBe(true);
  });

  it.each([
    ['toward one outside of it', 13, 11, false],
    ['toward one of the unliving', 13, 11, true, 'undead'],
    ['away from one inside of it', 12, 9, false],
    ['with nobody over whom its edge comes', 20, 11, true],
  ] as const)('goes about with its caster, who goes %s', (_, foeAt, to, stays, type: Creature['type'] = 'humanoid') => {
    const battle = shelled(edition, foeAt, { type });
    fighterIn(battle, 'b').dead = true;
    const who = fighterIn(battle, 'a');
    const beats: Beat[] = walk(battle, who, [who.at, on(to)], 30, rolls());
    expect(who.at).toBe(on(to));
    expect([battle.standing.length > 0, who.holding !== undefined]).toEqual([stays, stays]);
    expect(beats.some((beat) => beat.is === 'fade')).toBe(!stays);
  });

  it('is cast by hand upon no more than a word', () => {
    const battle = battleOf([['a', casterOf({ [SHELL]: 5 }), 5, 5]], { edition });
    const who = fighterIn(battle, 'a');
    const { key } = handUsesOf(battle, who).find(({ name }) => name === SHELL)!;
    expect(doByHand(battle, who, { key }, rolls())).not.toBeNull();
    expect(battle.standing.map(({ spell }) => spell)).toEqual([SHELL]);
  });

  it('is cast by one left to itself against those who strike up close, and not against who is unliving or shoots', () => {
    const foes: Partial<Creature>[] = [
      {},
      { type: 'undead' },
      { actions: [blow('Bow', { to: 'ranged', range: [80, 320] })] },
      { actions: [blow('Pike', { reach: 10 })] },
    ];
    const cast = foes.map((foe) => {
      const battle = battleOf(
        [
          ['a', casterOf({ [SHELL]: 5 }, { hp: 100 }), 10, ROW],
          ['foe', dummy({ hp: 200, ...foe }), 14, ROW],
        ],
        { edition, ground: openGround(COLS, 20) }
      );
      const who = fighterIn(battle, 'a');
      const use = usesOf(battle, who, 'action').find((one) => one.cast?.spell.id === SHELL)!;
      return bestAim(battle, who, use, temperOf(who)).worth > 0;
    });
    expect(cast).toEqual([true, false, false, false]);
  });

  it('keeps one left to itself from going where its shell ends', () => {
    const battle = shelled(edition, 13);
    const who = fighterIn(battle, 'a');
    const beats: Beat[] = [];
    for (let step = takeStep(battle, who, rolls()); step && beats.length < 60; step = takeStep(battle, who, rolls()))
      beats.push(...step);
    expect(battle.standing.map(({ spell }) => spell)).toEqual([SHELL]);
  });
});
