import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { SEND_AWAY } from '@axe/domain/rules5e/called-out-of';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { stopHolding } from '@axe/domain/rules5e/conditions';
import { cellsToPutAt, doByHand, type HandUse, handUsesOf } from '@axe/domain/rules5e/hand';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { letDown } from '@axe/domain/rules5e/standing-settle';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 30;
/** The rounds of an hour. */
const HOUR = 600;

/** A caster with a fire of ten feet by ten burning five feet from where it stands, and a foe far off. */
function hall(edition: RulesEdition, spells: Record<string, number>): Battle {
  const battle = battleOf(
    [
      ['a', casterOf(spells, { hp: 200, scores: [10, 10, 10, 10, 18, 10] }), 5, 10],
      ['foe', dummy({ hp: 400 }), 25, 10],
    ],
    { edition, ground: openGround(COLS, 20) }
  );
  battle.ground = { ...battle.ground, fires: new Set([10, 11].flatMap((row) => [row * COLS + 7, row * COLS + 8])) };
  return battle;
}

const calledIn = (battle: Battle): Fighter[] => battle.fighters.filter(({ called, dead }) => called && !dead);
const useOf = (battle: Battle, name: string, isIt: (use: HandUse) => boolean = () => true): HandUse =>
  handUsesOf(battle, fighterIn(battle, 'a')).find((use) => use.isReady && use.name === name && isIt(use))!;

/** Calls the elemental of the fire up by hand beside that. */
function callElemental(battle: Battle): Fighter {
  const use = useOf(battle, 'conjure-elemental', ({ way }) => way?.startsWith('from-fire') === true);
  doAside(battle, fighterIn(battle, 'a'), { key: use.key, at: 10 * COLS + 10 }, rolls());
  return calledIn(battle)[0];
}

describe('an elemental conjured by the older rules', () => {
  const cellsBy = (battle: Battle): number[] =>
    asideUsesOf(battle, fighterIn(battle, 'a'))
      .filter(({ name, way, isReady }) => isReady && name === 'conjure-elemental' && way?.startsWith('from-fire'))
      .slice(0, 1)
      .flatMap(({ key }) => cellsToPutAt(battle, fighterIn(battle, 'a'), key));

  it('comes out of a fire of ten feet by ten that its caster has a clear line to, ten feet from it at the most', () => {
    const battle = hall('5.1', { 'conjure-elemental': 5 });
    const row = cellsBy(battle).filter((cell) => Math.floor(cell / COLS) === 10);
    expect(row.map((cell) => cell % COLS)).toEqual([6, 7, 8, 9, 10]);
    const walled = hall('5.1', { 'conjure-elemental': 5 });
    for (let one = 0; one < 20; one++) walled.ground.cells[one * COLS + 6] |= GROUND.solid | GROUND.opaque;
    expect(cellsBy(walled)).toEqual([]);
    battle.ground = { ...battle.ground, fires: new Set([10 * COLS + 7, 10 * COLS + 8, 11 * COLS + 7]) };
    expect(cellsBy(battle)).toEqual([]);
  });

  it('turns on its caster as the concentration is broken, and is gone an hour after it came all the same', () => {
    const battle = hall('5.1', { 'conjure-elemental': 5 });
    const elemental = callElemental(battle);
    wearBetweenFights(battle, 100, rolls());
    const beats = stopHolding(battle, fighterIn(battle, 'a'));
    expect(beats).toContainEqual({ is: 'turnOn', who: elemental.id });
    expect([elemental.side, elemental.calledBy]).toEqual(['foes', undefined]);
    expect(wearBetweenFights(battle, HOUR - 101, rolls())).not.toContainEqual({ is: 'vanish', who: elemental.id });
    expect(wearBetweenFights(battle, 1, rolls())).toContainEqual({ is: 'vanish', who: elemental.id });
  });

  it('goes as any other does where its caster lets it go of its own will', () => {
    const battle = hall('5.1', { 'conjure-elemental': 5 });
    const elemental = callElemental(battle);
    const beats = letDown(battle, fighterIn(battle, 'a'), rolls());
    expect(beats).toContainEqual({ is: 'vanish', who: elemental.id });
    expect(beats.some(({ is }) => is === 'turnOn')).toBe(false);
  });
});

describe('the insects made giant by the older rules', () => {
  it('are sent away by an action of their caster, one of them at a time, the rest staying as they are', () => {
    const battle = hall('5.1', { 'giant-insect': 4 });
    const a = fighterIn(battle, 'a');
    const spiders = useOf(battle, 'giant-insect', ({ way }) => way === 'spider');
    expect(spiders.calls).toBe(3);
    doByHand(battle, a, { key: spiders.key, points: [6, 8, 10].map((col) => 8 * COLS + col) }, rolls());
    const [one, ...rest] = calledIn(battle);
    expect([one, ...rest].map(({ creature }) => creature.id)).toEqual(Array(3).fill('giant-spider'));
    a.spent = freshTurn();
    const beats = doByHand(battle, a, { key: useOf(battle, SEND_AWAY).key, targets: [one.id] }, rolls()) as Beat[];
    expect(beats.filter(({ is }) => is === 'vanish')).toEqual([{ is: 'vanish', who: one.id }]);
    expect(calledIn(battle)).toEqual(rest);
    expect([a.spent.action, a.holding]).toEqual([true, 'giant-insect']);
  });

  it('are one of the three kinds the newer rules have, by a block of its own', () => {
    const battle = hall('5.2.1', { 'giant-insect': 4 });
    const uses = handUsesOf(battle, fighterIn(battle, 'a'));
    const ways = uses.filter(({ name, isReady }) => isReady && name === 'giant-insect').map(({ way }) => way);
    expect([...new Set(ways)].sort()).toEqual(['centipede', 'spider', 'wasp']);
  });
});
