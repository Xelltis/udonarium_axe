import { type Asked, AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, openGround } from '@axe/domain/rules5e/battle-ground';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { takeStep } from '@axe/domain/rules5e/choose';
import { doesByNature } from '@axe/domain/rules5e/drawn-through';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { letDown } from '@axe/domain/rules5e/standing-settle';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 40;
const cell = (col: number, row: number): number => row * COLS + col;
/** One of each bent the books have on other planes: evil, good and neither. */
const EVIL = 'balor';
const GOOD = 'planetar';
const NEITHER = 'fire-elemental';

/** A caster of the gate in a wide hall with a foe far off. */
function hall(edition: RulesEdition): Battle {
  return battleOf(
    [
      ['a', casterOf({ gate: 9 }, { hp: 200, scores: [10, 10, 10, 10, 20, 10] }), 5, 10],
      ['foe', dummy({ hp: 400 }), 35, 10],
    ],
    { edition, ground: openGround(COLS, 20) }
  );
}

const usesOfGate = (battle: Battle) =>
  handUsesOf(battle, fighterIn(battle, 'a')).filter(({ name, isReady }) => isReady && name === 'gate');

/** Opens the gate down a column with its front to the caster, naming a creature or nobody. */
function open(battle: Battle, form?: string): Beat[] {
  const use = usesOfGate(battle).find((one) => one.form === form)!;
  const wall = { points: [cell(10, 8), cell(10, 11)], side: 'right' as const };
  return doByHand(battle, fighterIn(battle, 'a'), { key: use.key, wall }, rolls()) ?? [];
}

const drawnOf = (battle: Battle): Fighter | undefined => battle.fighters.find(({ drawn }) => drawn);
const settledIn = (beats: readonly Beat[]) => beats.filter((beat) => beat.is === 'gated');

/** Does something somebody is asked about in the middle, with what they pick, on the same fight as it stood before. */
function askedAs(battle: Battle, doing: () => readonly Beat[], pick: string) {
  const [drawn] = battle.fighters.filter((one) => one.drawn);
  const was = { ...drawn, spent: { ...drawn.spent } };
  battle.asking = askingWith(() => false, []);
  let asked: Asked | undefined;
  try {
    doing();
  } catch (error) {
    if (!(error instanceof AskedNow)) throw error;
    asked = error.asked;
  }
  Object.assign(drawn, was);
  battle.asking = askingWith(() => true, [{ key: asked!.key, pick }]);
  return { asked: asked!, settled: settledIn(doing()) };
}

describe.each(['5.1', '5.2.1'] as const)('a gate opened by %s in the name of a creature', (edition) => {
  it('is opened alone, or names any one of another plane there is', () => {
    const uses = usesOfGate(hall(edition));
    expect(uses.filter(({ way }) => way === 'opens').map(({ form }) => form)).toEqual([undefined]);
    const forms = uses.filter(({ how }) => how === 'names').map(({ form }) => form);
    expect(forms).toEqual(expect.arrayContaining([EVIL, GOOD, NEITHER]));
    expect([forms.includes('goblin'), forms.includes('adult-red-dragon')]).toEqual([false, false]);
    const battle = hall(edition);
    open(battle);
    expect(battle.standing).toHaveLength(1);
    expect(drawnOf(battle)).toBeUndefined();
  });

  it('draws that one to the free space nearest to it, before the side it faces, with no power over it', () => {
    const battle = hall(edition);
    battle.fighters.push({ ...fighterIn(battle, 'foe'), id: 'by', at: cell(9, 9) });
    const beats = open(battle, GOOD);
    const drawn = drawnOf(battle)!;
    const { grid } = battle.ground;
    const [gate] = battle.standing;
    const off = Math.min(...gate.wall!.cells.map((at) => feetBetween(grid, drawn, { at, span: 1 })));
    const under = footprintOf(grid, drawn);
    expect([off, under.some((at) => gate.wall!.side!.includes(at))]).toEqual([5, true]);
    expect(under.some((at) => at === cell(9, 9) || gate.wall!.cells.includes(at))).toBe(false);
    expect([drawn.calledBy, drawn.effects]).toEqual([undefined, []]);
    expect(beats.find((beat) => beat.is === 'summon')).toMatchObject({ who: 'a', as: drawn.id, drawn: true });
  });

  it('has an evil one turn on whoever named it at once, and nobody of its side command it', () => {
    const battle = hall(edition);
    const beats = open(battle, EVIL);
    const drawn = drawnOf(battle)!;
    expect(settledIn(beats)).toEqual([{ is: 'gated', who: drawn.id, by: 'a', does: 'attacks', turns: true }]);
    expect(drawn.side).toBe('foes');
    expect(settledIn(beginTurn(battle, drawn, rolls()))).toEqual([]);
    expect(drawn.side).toBe('foes');
  });

  it('has a good one help, and one that is neither leave as its first turn begins', () => {
    const helped = hall(edition);
    expect(settledIn(open(helped, GOOD))).toEqual([]);
    const friend = drawnOf(helped)!;
    expect(settledIn(beginTurn(helped, friend, rolls()))).toEqual([
      { is: 'gated', who: friend.id, by: 'a', does: 'helps' },
    ]);
    expect(friend.side).toBe('party');
    expect(settledIn(beginTurn(helped, friend, rolls()))).toEqual([]);

    const left = hall(edition);
    open(left, NEITHER);
    const one = drawnOf(left)!;
    expect(settledIn(beginTurn(left, one, rolls()))).toEqual([{ is: 'gated', who: one.id, by: 'a', does: 'leaves' }]);
    expect(one.dead).toBe(true);
  });

  it('asks whoever plays that one what it does as its first turn begins', () => {
    const playing = (form: string, pick: string) => {
      const battle = hall(edition);
      open(battle, form);
      const drawn = drawnOf(battle)!;
      const asked = askedAs(battle, () => beginTurn(battle, drawn, rolls()), pick);
      return { ...asked, side: drawn.side, isGone: drawn.dead === true };
    };
    const helps = playing(EVIL, 'helps');
    expect(helps.asked).toMatchObject({ about: { is: 'drawn', who: 'a', name: 'gate' } });
    expect(helps.asked.options.map(({ id }) => id)).toEqual(['attacks', 'helps']);
    expect(helps).toMatchObject({ settled: [{ does: 'helps', turns: true }], side: 'party', isGone: false });
    expect(playing(GOOD, 'attacks')).toMatchObject({ settled: [{ does: 'attacks', turns: true }], side: 'foes' });
    expect(playing(EVIL, PASS)).toMatchObject({ settled: [{ does: 'leaves' }], isGone: true });
  });

  it('keeps that one here once the gate is shut in a fight, and has one that helped leave once there is neither', () => {
    const battle = hall(edition);
    open(battle, GOOD);
    const friend = drawnOf(battle)!;
    beginTurn(battle, friend, rolls());
    expect(settledIn(wearBetweenFights(battle, 1, rolls()))).toEqual([]);
    letDown(battle, fighterIn(battle, 'a'), rolls());
    expect([battle.standing.length, friend.dead === true]).toEqual([0, false]);
    expect(settledIn(wearBetweenFights(battle, 1, rolls()))).toEqual([
      { is: 'gated', who: friend.id, by: 'a', does: 'leaves' },
    ]);
  });

  it('has nobody come where the gate does not get to stand', () => {
    const battle = hall(edition);
    battle.fighters.push({ ...fighterIn(battle, 'foe'), id: 'in-it', at: cell(10, 9) });
    open(battle, GOOD);
    expect([battle.standing.length, drawnOf(battle)]).toEqual([0, undefined]);
  });

  it('is never opened so by one left to itself', () => {
    const battle = hall(edition);
    fighterIn(battle, 'foe').at = cell(8, 10);
    beginTurn(battle, fighterIn(battle, 'a'), rolls());
    takeStep(battle, fighterIn(battle, 'a'), rolls());
    expect(drawnOf(battle)).toBeUndefined();
  });
});

describe('what a creature does of its own nature about being named', () => {
  it.each([
    ['chaotic evil', 'neutral good', 'attacks'],
    ['chaotic evil', 'neutral', 'attacks'],
    ['chaotic evil', 'lawful evil', 'helps'],
    ['lawful good', 'neutral good', 'helps'],
    ['lawful good', 'neutral', 'helps'],
    ['lawful good', 'neutral evil', 'attacks'],
    ['neutral', 'neutral good', 'leaves'],
    ['chaotic neutral', 'neutral evil', 'leaves'],
  ])('has one that is %s named by one that is %s do as follows: %s', (own, theirs, does) => {
    expect(doesByNature({ alignment: own }, { alignment: theirs })).toBe(does);
  });
});
