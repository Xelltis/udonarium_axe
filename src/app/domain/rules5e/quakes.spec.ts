import { type Answer, AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs, openGround } from '@axe/domain/rules5e/battle-ground';
import { climbUp } from '@axe/domain/rules5e/climbing';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 60;
const cell = (col: number, row: number) => row * COLS + col;
const FAIL: [number, number] = [2, 20];
const MADE: [number, number] = [19, 20];

/** One who casts an earthquake far from it, two foes in the middle of it, and one of those up in the air. */
function shaken(edition: RulesEdition, over: Partial<Creature> = {}): Battle {
  return battleOf(
    [
      ['a', casterOf({ earthquake: 8, 'wall-of-stone': 5 }, { hp: 100 }), 2, 20],
      ['foe', dummy({ hp: 200, ...over }), 35, 20],
      ['foe2', dummy({ hp: 200, speed: { walk: 0, fly: 30 } }), 38, 20],
    ],
    { edition, ground: openGround(COLS, 40) }
  );
}

function quake(battle: Battle, draw: Draw = rolls()): Beat[] {
  const a = fighterIn(battle, 'a');
  battle.turn = 'a';
  a.spent = freshTurn();
  const use = usesOf(battle, a, 'action').find(({ cast }) => cast?.spell.id === 'earthquake')!;
  return perform(battle, a, use, { at: cell(35, 20) }, draw);
}

/** The answer that has the structures in the area of the quake shaken, given in its turn. */
const topples = (nth: number, pick = 'topples') => ({ key: `${nth}/topples/a/a//Earthquake`, pick });

const saves = (beats: readonly Beat[], ability: string) =>
  beats.flatMap((beat) => (beat.is === 'save' && beat.ability === ability ? [beat.who] : []));

describe('a quake', () => {
  it.each(EDITIONS)(
    'knocks down those on the ground as it is cast and as each turn of its caster ends (%s)',
    (edition) => {
      const battle = shaken(edition);
      const [a, foe] = battle.fighters;
      expect(saves(quake(battle, rolls(FAIL)), 'dex')).toEqual(['foe']);
      expect([hasCondition(foe, 'prone'), hasCondition(fighterIn(battle, 'foe2'), 'prone')]).toEqual([true, false]);
      battle.standing[0].opened = true;
      foe.effects = [];
      expect(saves(endTurn(battle, foe, rolls()), 'dex')).toEqual([]);
      expect(saves(endTurn(battle, a, rolls(FAIL)), 'dex')).toEqual(['foe']);
      expect(hasCondition(foe, 'prone')).toBe(true);
    }
  );

  it('has whoever concentrates hold on by its constitution by the older rules, and lose it with its footing by the newer', () => {
    const held = (edition: RulesEdition, ...faces: [number, number][]) => {
      const battle = shaken(edition);
      const foe = fighterIn(battle, 'foe');
      foe.holding = 'bless';
      foe.effects.push({ name: 'bless', from: 'foe', held: true, turns: 10, boon: { ac: 1 } });
      const beats = quake(battle, rolls(...faces));
      return [foe.holding, saves(beats, 'con'), saves(beats, 'dex')];
    };
    expect(held('5.1', MADE, MADE)).toEqual(['bless', ['foe'], ['foe']]);
    expect(held('5.1', MADE, FAIL)).toEqual([undefined, ['foe'], ['foe']]);
    expect(held('5.2.1', FAIL)).toEqual([undefined, [], ['foe']]);
    expect(held('5.2.1', MADE)).toEqual(['bless', [], ['foe']]);
  });

  it('splits the ground as the next turn of its caster starts by the older rules, and as this one ends by the newer', () => {
    for (const edition of EDITIONS) {
      const battle = shaken(edition);
      const a = fighterIn(battle, 'a');
      quake(battle, rolls(MADE));
      const told = (beats: readonly Beat[]) => beats.filter((beat) => beat.is === 'fissures').length;
      const ended = told(endTurn(battle, a, rolls()));
      const started = told(beginTurn(battle, a, rolls()));
      expect([edition, ended, started]).toEqual([edition, edition === '5.1' ? 0 : 1, edition === '5.1' ? 1 : 0]);
      expect([told(endTurn(battle, a, rolls())), told(beginTurn(battle, a, rolls()))]).toEqual([0, 0]);
    }
  });

  /**
   * Has one fissure open forty feet deep by the newer rules, where a caster would have it, and answers what came of it.
   */
  function split(battle: Battle, save: [number, number], others = 0): Beat[] {
    const made = Array.from({ length: 1 + others }, () => MADE);
    quake(battle, rolls(...made));
    return endTurn(
      battle,
      fighterIn(battle, 'a'),
      rolls(...made, [1, 6], [4, 10], save, [3, 6], [3, 6], [3, 6], [3, 6])
    );
  }

  it('drops whoever stands over a fissure to its floor, ten feet wide and right across the area', () => {
    const battle = shaken('5.2.1');
    const foe = fighterIn(battle, 'foe');
    const beats = split(battle, FAIL);
    expect(dealtTo(beats, 'foe')).toEqual({ bludgeoning: 12 });
    expect([foe.up, hasCondition(foe, 'prone')]).toEqual([-40, true]);
    const holes = battle.snares!.flatMap(({ cells }) => cells);
    const across = new Set(holes.map((at) => at % COLS));
    const down = new Set(holes.map((at) => Math.floor(at / COLS)));
    expect([Math.min(across.size, down.size), Math.max(across.size, down.size)]).toEqual([2, 40]);
    expect(holes.every((at) => groundIs(battle.ground, at, GROUND.gap))).toBe(true);
    expect(battle.snares!.every(({ kind, deep, known }) => kind === 'fissure' && deep === 40 && known)).toBe(true);
  });

  it('puts one who makes the save at the edge of a fissure', () => {
    const battle = shaken('5.2.1');
    const foe = fighterIn(battle, 'foe');
    expect(dealtTo(split(battle, MADE), 'foe')).toEqual({});
    expect([foe.up ?? 0, groundIs(battle.ground, foe.at, GROUND.gap)]).toEqual([0, false]);
  });

  it('has a fissure climbed out of by anybody, as its walls are not smooth', () => {
    const battle = shaken('5.2.1');
    const foe = fighterIn(battle, 'foe');
    split(battle, FAIL);
    foe.effects = [];
    foe.spent = freshTurn();
    battle.turn = 'foe';
    expect(climbUp(battle, foe, 30).length).toBeGreaterThan(0);
    expect(foe.up).toBeGreaterThan(-40);
  });

  it('is opened where it takes in no friend of its caster by the newer rules', () => {
    const battle = shaken('5.2.1');
    const friend = fighterIn(battle, 'foe2');
    friend.creature = { ...friend.creature, speed: { walk: 30 } };
    friend.side = 'party';
    friend.at = cell(35, 24);
    split(battle, FAIL, 1);
    expect([fighterIn(battle, 'foe').up, friend.up ?? 0]).toEqual([-40, 0]);
  });

  it('goes on for as long as it is kept up, over ground that is slow going, and leaves its fissures behind', () => {
    const battle = shaken('5.2.1');
    split(battle, MADE);
    const holes = battle.snares!.length;
    battle.standing[0].turns = 1;
    endTurn(battle, fighterIn(battle, 'a'), rolls());
    expect([battle.standing.length, battle.snares!.length]).toEqual([0, holes]);
    expect(groundIs(battle.ground, battle.snares![0].cells[0], GROUND.gap)).toBe(true);
  });

  it('is as wide at the edge of the area as anywhere', () => {
    const widths = Array.from({ length: 20 }, (_, nth) => {
      const battle = shaken('5.1');
      quake(battle, rolls(MADE));
      let thrown = 0;
      beginTurn(battle, fighterIn(battle, 'a'), () => (thrown++ === 0 ? 0 : nth / 20));
      const holes = battle.snares!.flatMap(({ cells }) => cells);
      const across = new Set(holes.map((one) => one % COLS)).size;
      return Math.min(across, new Set(holes.map((one) => Math.floor(one / COLS))).size);
    });
    expect(new Set(widths)).toEqual(new Set([2]));
  });

  /**
   * Has fissures open as some dice have them about a wall of stone, and answers whether any did under it, and what
   * fell.
   */
  function splitByAWall(edition: RulesEdition, seed: number): { isUnder: boolean; down: number; most: number } {
    const battle = shaken(edition);
    const a = fighterIn(battle, 'a');
    a.at = cell(12, 20);
    const wall = usesOf(battle, a, 'action').find(({ cast }) => cast?.spell.id === 'wall-of-stone')!;
    perform(battle, a, wall, { wall: { points: [cell(28, 19), cell(37, 19)] } }, rolls());
    a.holding = undefined;
    battle.standing[0].held = undefined;
    quake(battle, rolls(MADE));
    const sections = () => battle.standing.flatMap(({ wall: raised }) => raised?.sections ?? []);
    for (const section of sections()) section.hp = 1000;
    let nth = seed;
    const draw = () => (nth++ * 0.377) % 1;
    const beats = edition === '5.1' ? beginTurn(battle, a, draw) : endTurn(battle, a, draw);
    return {
      isUnder: battle.snares!.some(({ cells }) => cells.some((at) => at >= cell(28, 19) && at <= cell(37, 19))),
      down: sections().filter(({ hp }) => hp === 0).length,
      most: Math.max(0, ...beats.map((beat) => (beat.is === 'struck' ? beat.amount : 0))),
    };
  }

  it('opens under a structure by the older rules alone, and brings that down', () => {
    const [older, newer] = EDITIONS.map((edition) =>
      Array.from({ length: 12 }, (_, seed) => splitByAWall(edition, seed))
    );
    expect(older.some(({ isUnder, down, most }) => isUnder && down > 0 && most === 1000)).toBe(true);
    expect(newer.some(({ isUnder, down }) => isUnder || down > 0)).toBe(false);
  });

  it.each(EDITIONS)('brings a wall of stone down in time on whoever is by it, and buries them (%s)', (edition) => {
    const battle = shaken(edition);
    const [a, foe] = battle.fighters;
    const wall = usesOf(battle, a, 'action').find(({ cast }) => cast?.spell.id === 'wall-of-stone')!;
    a.at = cell(12, 20);
    perform(battle, a, wall, { wall: { points: [cell(28, 19), cell(37, 19)] } }, rolls());
    const sections = () => battle.standing.flatMap(({ wall: raised }) => raised?.sections ?? []);
    expect(sections().length).toBeGreaterThan(0);
    a.holding = undefined;
    battle.standing[0].held = undefined;
    const [{ hp }] = sections();
    if (edition === '5.2.1') battle.asking = askingWith(() => false, [topples(0)]);
    quake(battle, rolls(MADE));
    expect(sections()[0].hp).toBe(hp - 50);
    for (const section of sections()) section.hp = 50;
    battle.standing[1].opened = true;
    foe.effects = [];
    if (edition === '5.2.1') battle.asking = askingWith(() => false, [topples(0)]);
    const came = edition === '5.1' ? beginTurn(battle, a, () => 0) : endTurn(battle, a, () => 0);
    expect(sections().every((section) => section.hp === 0)).toBe(true);
    expect(dealtTo(came, 'foe')['bludgeoning']).toBeGreaterThanOrEqual(edition === '5.1' ? 5 : 12);
    expect([hasCondition(foe, 'prone'), hasCondition(foe, 'restrained')]).toEqual([true, true]);
  });

  it.each(EDITIONS)(
    'has what comes down fall on those within half its height, half of it on a save (%s)',
    (edition) => {
      const under = (face: [number, number], at: number, dead?: true): [asked: string[], dealt: number] => {
        const battle = shaken(edition);
        const [a, foe] = battle.fighters;
        const wall = usesOf(battle, a, 'action').find(({ cast }) => cast?.spell.id === 'wall-of-stone')!;
        a.at = cell(12, 20);
        perform(battle, a, wall, { wall: { points: [cell(35, 19), cell(36, 19)] } }, rolls());
        a.holding = undefined;
        battle.standing[0].held = undefined;
        quake(battle, rolls(MADE));
        for (const section of battle.standing[0].wall!.sections!) section.hp = 50;
        Object.assign(foe, { at, dead });
        battle.standing[1].opened = true;
        if (edition === '5.2.1') battle.asking = askingWith(() => false, [topples(0)]);
        const thrown = Array.from({ length: edition === '5.1' ? 5 : 12 }, (): [number, number] => [4, 6]);
        const draw = rolls(...(edition === '5.1' || dead ? [] : [MADE]), ...thrown, face);
        const came = edition === '5.1' ? beginTurn(battle, a, draw) : endTurn(battle, a, draw);
        const fallen = came.slice(came.findIndex(({ is }) => is === 'struck'));
        return [saves(fallen, 'dex'), dealtTo(came, 'foe')['bludgeoning'] ?? 0];
      };
      const near = cell(35, 20);
      const [[, whole], [, half]] = [under(FAIL, near), under(MADE, near)];
      expect(whole).toBeGreaterThan(0);
      expect(half).toBe(Math.floor(whole / 2));
      expect(under(FAIL, cell(35, 21))).toEqual([[], 0]);
      expect(under(FAIL, near, true)).toEqual([[], 0]);
    }
  );

  describe('by the newer rules, whose caster picks what comes of it', () => {
    const opens = (pick: string = 'fissures') => ({ key: '0/fissures/a/a//Earthquake', pick });
    const splits = (nth: number, pick: string) => ({ key: `${nth}/splits/a/a//Earthquake`, pick });
    /** Ends the turn the quake was cast in, with so many fissures to open and what whoever plays its caster answers. */
    const ended = (answers: readonly Answer[], count = 2) => {
      const battle = shaken('5.2.1');
      quake(battle, rolls(MADE));
      battle.asking = askingWith(() => false, answers);
      const beats = endTurn(battle, fighterIn(battle, 'a'), rolls(MADE, [count, 6], [1, 10], [1, 10], [1, 10]));
      return { battle, beats, open: new Set(battle.snares?.flatMap(({ cells }) => cells)) };
    };
    const askedFor = (answers: readonly Answer[], count?: number) => {
      try {
        ended(answers, count);
      } catch (error) {
        if (error instanceof AskedNow) return error.asked;
        throw error;
      }
      return undefined;
    };

    it('splits the ground nowhere unless its caster will have it', () => {
      expect(askedFor([])?.about).toMatchObject({ is: 'fissures' });
      const { battle, beats } = ended([opens(PASS)]);
      expect([battle.snares ?? [], beats.some(({ is }) => is === 'fissures')]).toEqual([[], false]);
    });

    it('splits it where the caster picks, a fissure at a time, down the board, across it or along a slant', () => {
      const first = askedFor([opens()])!;
      expect(first.about).toMatchObject({ is: 'splits', left: 2, cells: [] });
      expect(new Set(first.options.map(({ runs }) => runs))).toEqual(new Set(['ns', 'ew', 'nwse', 'nesw']));
      const [down, slant] = ['c30', first.options.find(({ runs }) => runs === 'nwse')!.id];
      const second = askedFor([opens(), splits(1, down)])!;
      expect(second.about.left).toBe(1);
      expect(second.about.cells).toContain(cell(31, 20));
      const ids = second.options.map(({ id }) => id);
      expect(['c29', 'c30', 'c31'].filter((id) => ids.includes(id))).toEqual([]);
      expect(['c28', 'c32', 'r20', slant].every((id) => ids.includes(id))).toBe(true);
      const { open, beats } = ended([opens(), splits(1, down), splits(2, slant)]);
      expect(beats).toContainEqual({ is: 'fissures', who: 'a', spell: 'earthquake', count: 2 });
      expect([open.has(cell(30, 20)), open.has(cell(31, 20)), open.has(cell(32, 20))]).toEqual([true, true, false]);
      const [ends, straight] = [slant, down].map((id) => first.options.find((one) => one.id === id)!);
      expect([open.has(ends.cell!), open.has(ends.to!)]).toEqual([true, true]);
      expect(Math.floor(straight.to! / COLS) - Math.floor(straight.cell! / COLS)).toBeGreaterThan(30);
    });

    it('opens the ground where two of them cross but once', () => {
      const { battle, open } = ended([opens(), splits(1, 'c30'), splits(2, 'r20')]);
      expect(open.has(cell(31, 21))).toBe(true);
      expect(battle.snares!.flatMap(({ cells }) => cells)).toHaveLength(open.size);
    });

    /**
     * Has fissures open where one left to itself would have them, two but for other dice, with foes and friends on the
     * ground at some places, and answers who fell in.
     */
    const leftToItself = (
      places: readonly (readonly [side: 'party' | 'foes', at: number, dead?: true])[],
      draw = rolls(...places.map(() => MADE), [2, 6], ...places.map(() => FAIL))
    ): string[] => {
      const battle = shaken('5.2.1');
      quake(battle, rolls(MADE));
      const [a, one] = battle.fighters;
      const others = places.map(([side, at, dead], nth) => ({
        ...structuredClone({ ...one, creature: undefined }),
        creature: one.creature,
        id: `${side}${nth}`,
        side,
        at,
        dead,
      }));
      battle.fighters = [a, ...others];
      endTurn(battle, a, draw);
      return others.filter(({ up }) => (up ?? 0) < 0).map(({ id }) => id);
    };

    it('has the second open for another foe, and not under one in the first already', () => {
      const friend = ['party', cell(41, 30)] as const;
      expect(leftToItself([['foes', cell(35, 20)], ['foes', cell(41, 23)], friend])).toEqual(['foes0', 'foes1']);
    });

    it('has them open rather under nobody than under a friend and a foe', () => {
      const pairs = Array.from({ length: 20 }, (_, nth) => cell(15 + 2 * nth, 2 * nth));
      const together = pairs.flatMap((at) => [['foes', at] as const, ['party', at] as const]);
      expect(leftToItself([['foes', cell(35, 10)], ...together], () => 0.05)).toEqual(['foes0']);
    });

    it('counts none who is dead', () => {
      expect(leftToItself([['foes', cell(35, 20), true]])).toEqual([]);
    });

    it('has the next open under the most of its foes where its caster leaves that to luck', () => {
      const { battle } = ended([opens(), splits(1, PASS)], 1);
      expect(battle.snares!.some(({ cells }) => cells.includes(cell(35, 20)))).toBe(true);
    });

    it('is not split by one left to itself where no foe would fall in', () => {
      const battle = shaken('5.2.1');
      quake(battle, rolls(MADE));
      for (const one of battle.fighters) if (one.id !== 'a') one.up = 30;
      endTurn(battle, fighterIn(battle, 'a'), rolls(MADE, [2, 6]));
      expect(battle.snares ?? []).toEqual([]);
    });
  });

  it('leaves the walls of its caster’s own side standing by the newer rules, but not those of the other', () => {
    const shakenBy = (owner: 'a' | 'foe', answer?: string): number => {
      const battle = shaken('5.2.1');
      const one = fighterIn(battle, owner);
      one.creature = fighterIn(battle, 'a').creature;
      one.at = cell(12, 20);
      battle.turn = owner;
      const wall = usesOf(battle, one, 'action').find(({ cast }) => cast?.spell.id === 'wall-of-stone')!;
      perform(battle, one, wall, { wall: { points: [cell(28, 19), cell(37, 19)] } }, rolls());
      one.holding = undefined;
      battle.standing[0].held = undefined;
      const hp = battle.standing[0].wall!.sections![0].hp;
      if (answer) battle.asking = askingWith(() => false, [topples(0, answer)]);
      quake(battle, rolls(MADE));
      return hp - battle.standing[0].wall!.sections![0].hp;
    };
    expect([shakenBy('a'), shakenBy('foe'), shakenBy('foe', PASS)]).toEqual([0, 50, 0]);
  });
});
