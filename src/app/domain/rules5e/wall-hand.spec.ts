import { type Battle, type Fighter, freshTurn, wallStandsOn } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, groundIs, hasLine, openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside, mayDoAside } from '@axe/domain/rules5e/casting-aside';
import { stopHolding } from '@axe/domain/rules5e/conditions';
import { doByHand, type HandUse, handUsesOf, mayDo, takenIn } from '@axe/domain/rules5e/hand';
import type { RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { groundAfter, type Snare } from '@axe/domain/rules5e/snares';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { reachFor } from '@axe/domain/rules5e/walking';
import { drawWall, offersOf, wallChoicesOf, wallStartsOf } from '@axe/domain/rules5e/wall-hand';
import { sparedBy } from '@axe/domain/rules5e/wall-layers';
import type { WallLaid } from '@axe/domain/rules5e/walls';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 24;
const at = (col: number, row = 0): number => row * COLS + col;

const SLOTS: Readonly<Record<string, number>> = {
  'wind-wall': 3,
  'wall-of-fire': 4,
  'wall-of-force': 5,
  'wall-of-stone': 5,
  'wall-of-ice': 6,
  'wall-of-thorns': 6,
  'blade-barrier': 6,
  'prismatic-wall': 9,
  gate: 9,
};

type Other = readonly [id: string, col: number, row: number, hidden?: true];

/** Somebody about to lay a wall, with others about, some of them hidden. */
function met(name: string, others: readonly Other[] = [], edition: RulesEdition = '5.2.1') {
  const battle = battleOf(
    [
      ['a', casterOf({ [name]: SLOTS[name] }, { hp: 200 }), 2, 10],
      ...others.map(([id, col, row]) => [id, dummy({ hp: 500, name: id }), col, row] as const),
    ],
    { edition, ground: openGround(COLS, 20) }
  );
  const caster = fighterIn(battle, 'a');
  for (const [id, , , hidden] of others) {
    if (hidden) fighterIn(battle, id).hidden = 30;
  }
  battle.turn = 'a';
  caster.spent = freshTurn();
  return { battle, caster };
}

/** A way of a spell that raises a wall. */
function wayOf(battle: Battle, name: string, way?: string): Spell {
  const spell = battle.spellOf(name)!;
  const wall = spell.ways?.find(({ id }) => id === way)?.wall ?? spell.wall;
  return { ...spell, wall };
}

/** What a hand offers of a spell, by its way. */
function offeredOf(battle: Battle, caster: Fighter, name: string, way?: string): HandUse {
  const found = handUsesOf(battle, caster).find((use) => use.name === name && (way === undefined || use.way === way));
  if (!found) throw new Error(`no ${name} ${way ?? ''}`);
  return found;
}

describe('what a hand settles as it lays a wall', () => {
  it('is what the wall of each spell leaves to its caster', () => {
    for (const edition of EDITIONS) {
      const told = (name: string, way?: string) => {
        const { battle } = met(name, [], edition);
        const { sides, lies, spares, isRound, turns, hangs } = wallChoicesOf(wayOf(battle, name, way))!;
        return [sides.join('/'), lies, spares, isRound, turns, ...(hangs ? ['hangs'] : [])];
      };
      expect(told('wind-wall')).toEqual(['', false, false, false, true]);
      expect(told('wall-of-fire', 'straight')).toEqual(['left/right', false, false, false, false]);
      expect(told('wall-of-fire', 'ring')).toEqual(['inside/outside', false, false, true, false]);
      expect(told('wall-of-force', 'panels')).toEqual(['', true, false, false, true]);
      expect(told('wall-of-force', 'dome')).toEqual(['', false, false, true, false]);
      expect(told('wall-of-force', 'globe')).toEqual(['', false, false, true, false, 'hangs']);
      expect(told('wall-of-ice', 'globe')).toEqual(['', false, false, true, false]);
      expect(told('gate')).toEqual(['left/right', true, false, false, false]);
      expect(told('wall-of-stone', 'thick')).toEqual(['', true, false, false, true]);
      expect(told('wall-of-stone', 'thin')).toEqual(['', true, false, false, true]);
      expect(told('wall-of-ice', 'panels')).toEqual(['', false, false, false, true]);
      expect(told('wall-of-thorns', 'ring')).toEqual(['', false, false, true, false]);
      expect(told('blade-barrier', 'straight')).toEqual(['', false, false, false, false]);
      expect(told('prismatic-wall', 'straight')).toEqual(['', false, true, false, false]);
      expect(told('prismatic-wall', 'globe')).toEqual(['', false, true, true, false]);
    }
    expect(wallChoicesOf(met('wind-wall').battle.spellOf('fireball')!)).toBeNull();
  });

  it('lets what floats go as high as its spell reaches, and no higher than the ceiling over its caster', () => {
    const { battle, caster } = met('wall-of-force');
    const highestOf = (name: string, way?: string, ground: Partial<BattleGround> = {}): number =>
      wallChoicesOf(wayOf(battle, name, way), ground, caster)!.highest;
    expect(['panels', 'dome', 'globe'].map((way) => highestOf('wall-of-force', way))).toEqual([120, 120, 120]);
    expect(highestOf('wall-of-stone', 'thick')).toBe(0);
    const ceiling = (over: number) => ({ ceiling: { high: 18, cells: { get: (cell: number) => cell === over } } });
    expect(highestOf('wall-of-force', 'panels', ceiling(caster.at))).toBe(15);
    expect(highestOf('wall-of-force', 'panels', ceiling(caster.at + 1))).toBe(120);
  });

  it('draws one hung up off the ground from where it hangs, with those it cuts there', () => {
    const { battle, caster } = met('wall-of-force', [['foe', 10, 8]]);
    fighterIn(battle, 'foe').span = 2;
    const spell = wayOf(battle, 'wall-of-force', 'panels');
    const laid: WallLaid = { points: [at(9, 8)], flat: true, up: 5 };
    const drawn = drawWall(battle, caster, spell, laid, at(10, 8));
    expect(drawn).toMatchObject({ up: 5, isReady: true, lifted: [{ who: 'foe', offers: ['over'] }] });
    expect(drawWall(battle, caster, spell, { ...laid, up: undefined }, at(10, 8)).lifted).toEqual([]);
    expect(drawWall(battle, caster, spell, { ...laid, up: undefined }, at(10, 8)).up).toBeUndefined();
    expect(wallStartsOf(battle, caster, spell, { up: 120 })).not.toEqual([]);
    expect(wallStartsOf(battle, caster, spell, { up: 125 })).toEqual([]);
    fighterIn(battle, 'foe').hidden = 30;
    expect(drawWall(battle, caster, spell, laid, at(10, 8)).lifted).toEqual([]);
  });

  it('offers every wall of either book as something to be laid, and casts it where it is laid', () => {
    for (const edition of EDITIONS) {
      for (const name of Object.keys(SLOTS)) {
        const ways = (met(name, [], edition).battle.spellOf(name)!.ways ?? []).filter(({ summon }) => !summon);
        for (const way of [undefined, ...ways.map(({ id }) => id)].slice(ways.length > 0 ? 1 : 0)) {
          const { battle, caster } = met(name, [], edition);
          const use = offeredOf(battle, caster, name, way);
          expect([name, way, use.asks]).toEqual([name, way, 'wall']);
          const spell = wayOf(battle, name, way);
          const drawn = drawWall(battle, caster, spell, { points: [at(8, 8)] }, at(11, 8));
          expect([name, way, drawn.isReady, drawn.stop]).toEqual([name, way, true, undefined]);
          expect(mayDo(battle, caster, { key: use.key })).toBe(false);
          const beats = doByHand(battle, caster, { key: use.key, wall: drawn.laid }, rolls());
          expect(beats).not.toBeNull();
          expect(battle.standing.map(({ wall }) => wall?.cells)).toEqual([drawn.cells]);
        }
      }
    }
  });
});

describe('a wall drawn by a hand', () => {
  it('runs from where it starts to the cell pointed at, with what is left of it told a cell at a time', () => {
    const { battle, caster } = met('wind-wall');
    const spell = wayOf(battle, 'wind-wall');
    const drawn = [0, 1, 4, 9].map((far) => drawWall(battle, caster, spell, { points: [at(6, 4)] }, at(6 + far, 4)));
    expect(drawn.map(({ left, cells, isSpent }) => [left, cells.length, isSpent])).toEqual([
      [45, 1, false],
      [40, 2, false],
      [25, 5, false],
      [0, 10, true],
    ]);
    const past = drawWall(battle, caster, spell, { points: [at(6, 4)] }, at(18, 4));
    expect(past).toMatchObject({ left: 0, isSpent: true, stop: 'long', isReady: true });
    expect(past.cells.at(-1)).toBe(at(15, 4));
  });

  it('counts what it ran before a corner, and turns only where it may', () => {
    const { battle, caster } = met('wind-wall');
    const spell = wayOf(battle, 'wind-wall');
    const bent = drawWall(battle, caster, spell, { points: [at(6, 4), at(9, 4)] }, at(9, 7));
    expect(bent).toMatchObject({ left: 15, laid: { points: [at(6, 4), at(9, 4), at(9, 7)] }, isOfPanels: false });
    expect(bent.cells).toHaveLength(7);
  });

  it('takes in the cell pointed at with a whole panel', () => {
    const { battle, caster } = met('wall-of-stone');
    const thick = wayOf(battle, 'wall-of-stone', 'thick');
    const thin = wayOf(battle, 'wall-of-stone', 'thin');
    const one = drawWall(battle, caster, thick, { points: [at(6, 4)] }, at(8, 4));
    expect(one).toMatchObject({ left: 8, isOfPanels: true, isReady: true });
    expect(one.cells).toEqual([6, 7, 8, 9].map((col) => at(col, 4)));
    expect(drawWall(battle, caster, thin, { points: [at(6, 4)] }, at(7, 4))).toMatchObject({ left: 9, isReady: true });
    const corner = drawWall(battle, caster, thick, one.laid, at(9, 5));
    expect(corner.cells).toEqual([...one.cells, at(9, 5), at(9, 6)]);
    const start = drawWall(battle, caster, thick, { points: [at(6, 4)] });
    expect(start).toMatchObject({ isReady: false, stop: 'bent' });
  });

  it('stops short of what it may not stand on, and says why', () => {
    const { battle, caster } = met('blade-barrier');
    const spell = wayOf(battle, 'blade-barrier', 'straight');
    battle.ground.cells[at(12, 4)] = GROUND.solid | GROUND.opaque;
    const short = drawWall(battle, caster, spell, { points: [at(8, 4)] }, at(14, 4));
    expect(short).toMatchObject({ stop: 'ground', isReady: true });
    expect(short.cells.at(-1)).toBe(at(11, 4));
    const far = drawWall(battle, caster, spell, { points: [at(18, 10)] }, at(23, 10));
    expect(far).toMatchObject({ stop: 'far', isReady: true });
    expect(far.cells.at(-1)).toBe(at(20, 10));
    const near = drawWall(battle, caster, spell, { points: [at(8, 4)] }, at(11, 4));
    expect(near.stop).toBeUndefined();
  });

  it('goes round its middle through the cell pointed at, as far out as it may', () => {
    const { battle, caster } = met('blade-barrier');
    const ring = wayOf(battle, 'blade-barrier', 'ring');
    const across = (to?: number) => drawWall(battle, caster, ring, { points: [at(10, 10)] }, to).across;
    expect([across(at(12, 10)), across(at(14, 10)), across(at(19, 10))]).toEqual([20, 40, 60]);
    expect(across()).toBe(60);
    expect(across(at(10, 10))).toBe(60);
    battle.ground.cells[at(10, 15)] = GROUND.solid | GROUND.opaque;
    const held = drawWall(battle, caster, ring, { points: [at(10, 10)] }, at(16, 10));
    expect(held).toMatchObject({ across: 60, isReady: true });
    const shut = drawWall(battle, caster, ring, { points: [at(10, 10)] }, at(15, 10));
    expect(shut).toMatchObject({ across: 40, stop: 'ground', isReady: true });
  });

  it('may not go narrower than a ring of just one size', () => {
    const { battle, caster } = met('wall-of-thorns');
    const ring = wayOf(battle, 'wall-of-thorns', 'ring');
    expect(drawWall(battle, caster, ring, { points: [at(10, 10)] }, at(11, 10))).toMatchObject({
      across: 20,
      isReady: true,
    });
    battle.ground.cells[at(10, 12)] = GROUND.solid;
    expect(drawWall(battle, caster, ring, { points: [at(10, 10)] }, at(11, 10))).toMatchObject({
      stop: 'ground',
      isReady: false,
    });
  });

  it('shows the side it burns on, and whom it burns', () => {
    const { battle, caster } = met('wall-of-fire', [
      ['foe', 8, 4],
      ['friend', 9, 3],
      ['fay', 10, 4],
    ]);
    const spell = wayOf(battle, 'wall-of-fire', 'straight');
    const side = (told?: WallLaid['side']) =>
      drawWall(battle, caster, spell, { points: [at(6, 4)], ...(told ? { side: told } : {}) }, at(11, 4));

    expect(side('left').band).toContain(at(8, 3));
    expect(side('left').band).not.toContain(at(8, 5));
    expect(side('right').band).toContain(at(8, 6));
    expect(side('right').band).not.toContain(at(8, 7));
    expect(side().band).toEqual(side('left').band);
    expect(side().caught).toEqual(['foe', 'fay']);
  });

  it('tells where those it cuts may be pushed, but of nobody its caster does not see', () => {
    const { battle, caster } = met('wall-of-ice', [
      ['foe', 8, 4],
      ['foe-hidden', 10, 4, true],
    ]);
    const spell = wayOf(battle, 'wall-of-ice', 'panels');
    const drawn = drawWall(battle, caster, spell, { points: [at(6, 4)] }, at(11, 4));
    expect(drawn.pushed).toEqual([{ who: 'foe', offers: [at(8, 3), at(8, 5)], to: at(8, 3) }]);
    expect(drawn.caught).toEqual(['foe']);
    const told = drawWall(battle, caster, spell, { points: [at(6, 4)], pushes: { foe: at(8, 5) } }, at(11, 4));
    expect(told.pushed[0].to).toBe(at(8, 5));
  });

  it('offers the nearest of every stretch of room there is, the nearest of all of them first', () => {
    const { battle } = met('wall-of-fire', [['foe', 6, 4]]);
    const sides = [[at(6, 3), at(9, 4), at(10, 4)], [at(4, 4)]];
    expect(offersOf(battle, fighterIn(battle, 'foe'), { who: 'foe', sides, to: at(6, 3) })).toEqual([
      at(6, 3),
      at(4, 4),
      at(9, 4),
    ]);
  });

  it('offers every way straight out of the end of a wall', () => {
    const { battle, caster } = met('wall-of-force', [['foe', 6, 4]]);
    const drawn = drawWall(battle, caster, wayOf(battle, 'wall-of-force', 'panels'), { points: [at(6, 4)] }, at(9, 4));
    expect(drawn.pushed[0].offers).toEqual([at(6, 3), at(5, 4), at(6, 5)]);
  });

  it('keeps one that must stand clear off those its caster sees, and lets it come to nothing on one it does not', () => {
    for (const edition of EDITIONS) {
      const { battle, caster } = met(
        'prismatic-wall',
        [
          ['foe', 8, 4],
          ['foe-hidden', 8, 7, true],
        ],
        edition
      );
      const { key } = offeredOf(battle, caster, 'prismatic-wall', 'straight');
      const spell = wayOf(battle, 'prismatic-wall', 'straight');
      const short = drawWall(battle, caster, spell, { points: [at(5, 4)] }, at(10, 4));
      expect(short).toMatchObject({ stop: 'taken', isReady: true });
      expect(short.cells).toHaveLength(3);
      const onFoe: WallLaid = { points: [at(5, 4), at(10, 4)] };
      expect(mayDo(battle, caster, { key, wall: onFoe })).toBe(false);
      const onLurker: WallLaid = { points: [at(5, 7), at(10, 7)] };
      expect(mayDo(battle, caster, { key, wall: onLurker })).toBe(true);
      const beats = doByHand(battle, caster, { key, wall: onLurker }, rolls())!;
      expect(beats.some(({ is }) => is === 'fade')).toBe(true);
      expect(battle.standing).toEqual([]);
    }
  });

  it('begins on open ground in range and in sight, and one told by its middle half its length beyond', () => {
    const { battle, caster } = met('blade-barrier');
    battle.ground.cells[at(6, 10)] = GROUND.solid | GROUND.opaque;
    battle.ground.cells[at(5, 4)] = GROUND.gap;
    const starts = new Set(wallStartsOf(battle, caster, wayOf(battle, 'blade-barrier', 'straight'), {}));
    expect([at(5, 10), at(6, 10), at(9, 10), at(5, 4), at(20, 10), at(21, 10)].map((cell) => starts.has(cell))).toEqual(
      [true, false, false, false, false, false]
    );
    expect(starts.has(at(20, 4))).toBe(true);
    const light = met('prismatic-wall');
    const far = new Set(
      wallStartsOf(light.battle, light.caster, wayOf(light.battle, 'prismatic-wall', 'straight'), {})
    );
    expect([at(14, 10), at(23, 10)].map((cell) => far.has(cell))).toEqual([true, true]);
    const globe = new Set(wallStartsOf(light.battle, light.caster, wayOf(light.battle, 'prismatic-wall', 'globe'), {}));
    expect([at(14, 10), at(15, 10)].map((cell) => globe.has(cell))).toEqual([true, false]);
  });

  it('is not cast where it may not be laid, nor with nothing laid', () => {
    const { battle, caster } = met('wall-of-fire', [['foe', 8, 4]]);
    const { key } = offeredOf(battle, caster, 'wall-of-fire', 'straight');
    expect(mayDo(battle, caster, { key, wall: { points: [at(6, 4), at(9, 4)] } })).toBe(true);
    expect(mayDo(battle, caster, { key, wall: { points: [at(6, 4), at(6, 19)] } })).toBe(false);
    expect(mayDo(battle, caster, { key, at: at(6, 4) })).toBe(false);
    expect(doByHand(battle, caster, { key, wall: { points: [] } }, rolls())).toBeNull();
    expect(caster.spent.action).toBeUndefined();
    expect(takenIn(battle, caster, { key, wall: { points: [at(6, 4), at(9, 4)] } }, -1)).toEqual(['foe']);
  });
});

describe('whom a wall of layers lets by', () => {
  it('is its caster and those told as it was cast, or all of the side of its caster then', () => {
    const cast = (spares?: string[]) => {
      const { battle, caster } = met('prismatic-wall', [
        ['fay', 4, 12],
        ['friend', 5, 12],
      ]);
      const { key } = offeredOf(battle, caster, 'prismatic-wall', 'globe');
      const wall: WallLaid = { points: [at(10, 6), at(12, 6)], ...(spares ? { spares } : {}) };
      doByHand(battle, caster, { key, wall }, rolls());
      return battle;
    };
    const spared = (battle: Battle) =>
      ['a', 'fay', 'friend'].filter((id) => sparedBy(battle, battle.standing[0], fighterIn(battle, id)));
    expect(spared(cast(['fay']))).toEqual(['a', 'fay']);
    expect(spared(cast())).toEqual(['a', 'fay', 'friend']);
    expect(spared(cast([]))).toEqual(['a']);
    const old = cast([]);
    old.standing[0].wall!.spares = undefined;
    expect(spared(old)).toEqual(['a', 'fay', 'friend']);
  });
});

describe('a wall laid flat', () => {
  /** A drop so many cells wide across the board, twenty feet deep, right of the caster. */
  function byChasm(name: string, wide: number, others: readonly Other[] = [], rows = 20) {
    const { battle, caster } = met(name, others);
    const cells = Array.from({ length: rows }, (_, row) => Array.from({ length: wide }, (__, nth) => at(6 + nth, row)));
    const snare: Snare = { id: 'p', kind: 'pit', cells: cells.flat(), tier: 0, deep: 20, sprung: 1, known: true };
    battle.snares = [snare];
    battle.ground = groundAfter(battle.ground, [snare]);
    return { battle, caster };
  }

  const cast = (battle: Battle, caster: Fighter, name: string, way: string, wall: WallLaid) =>
    doByHand(battle, caster, { key: offeredOf(battle, caster, name, way).key, wall }, rolls());

  it('is a floor two cells wide over a drop, to the right of the way it runs, and in nobody’s way', () => {
    for (const [name, way] of [
      ['wall-of-force', 'panels'],
      ['wall-of-stone', 'thick'],
    ] as const) {
      const { battle, caster } = byChasm(name, 3);
      const across = () => reachFor(battle, caster, 60, 0).feet[at(10, 10)];
      expect(across()).toBe(Infinity);
      const laid: WallLaid = { points: [at(5, 10), at(8, 10)], flat: true };
      expect(drawWall(battle, caster, wayOf(battle, name, way), laid)).toMatchObject({ left: 8, isReady: true });
      cast(battle, caster, name, way, laid);
      const [{ wall }] = battle.standing;
      expect(wall).toMatchObject({ flat: true, high: 0 });
      expect([...wall!.cells].sort((a, b) => a - b)).toEqual(
        [10, 11].flatMap((row) => [5, 6, 7, 8].map((col) => at(col, row)))
      );
      expect(across()).toBe(40);
      expect(groundIs(battle.ground, at(6, 9), GROUND.gap)).toBe(true);
      expect(groundIs(battle.ground, at(6, 10), GROUND.gap | GROUND.solid)).toBe(false);
    }
  });

  it('may not be laid upright over a drop but by force, nor flat where it only stands', () => {
    const { battle, caster } = byChasm('wall-of-stone', 3);
    const panels = wayOf(battle, 'wall-of-stone', 'thick');
    expect(drawWall(battle, caster, panels, { points: [at(5, 10)] }, at(8, 10))).toMatchObject({
      stop: 'ground',
      isReady: false,
    });
    const force = byChasm('wall-of-force', 3);
    const free = wayOf(force.battle, 'wall-of-force', 'panels');
    expect(drawWall(force.battle, force.caster, free, { points: [at(5, 10)] }, at(8, 10)).isReady).toBe(true);
    const ice = byChasm('wall-of-ice', 3);
    const icy = wayOf(ice.battle, 'wall-of-ice', 'panels');
    expect(drawWall(ice.battle, ice.caster, icy, { points: [at(5, 10)], flat: true }, at(8, 10)).isReady).toBe(false);
  });

  it('pushes nobody who stands where it lies', () => {
    const { battle, caster } = byChasm('wall-of-force', 3, [['foe', 9, 10]]);
    const drawn = drawWall(battle, caster, wayOf(battle, 'wall-of-force', 'panels'), {
      points: [at(5, 10), at(10, 10)],
      flat: true,
    });
    expect(drawn).toMatchObject({ pushed: [], isReady: true });
  });

  it('lets those on it fall as it ends, and opens the drop again', () => {
    const { battle, caster } = byChasm('wall-of-force', 3, [['foe', 12, 2]]);
    cast(battle, caster, 'wall-of-force', 'panels', { points: [at(5, 10), at(8, 10)], flat: true });
    const foe = fighterIn(battle, 'foe');
    foe.at = at(7, 10);
    expect(settleStanding(battle, rolls())).toEqual([]);
    expect(foe.up).toBeUndefined();
    stopHolding(battle, caster);
    expect(groundIs(battle.ground, at(7, 10), GROUND.gap)).toBe(true);
    const beats = settleStanding(battle, rolls());
    expect(beats.some((beat) => beat.is === 'fall' && beat.who === 'foe')).toBe(true);
    expect(foe.up).toBe(-20);
  });

  it('opens the drop under a panel of it that is broken', () => {
    const { battle, caster } = byChasm('wall-of-stone', 3);
    cast(battle, caster, 'wall-of-stone', 'thick', { points: [at(5, 10), at(8, 10)], flat: true });
    const [{ wall }] = battle.standing;
    expect(wall!.sections!.map(({ cells }) => cells.length)).toEqual([4, 4]);
    wall!.sections![0].hp = 0;
    expect(wallStandsOn(wall!)).not.toContain(at(6, 10));
  });

  it('is of panels half as large for what holds it up over more than twenty feet, each as hard to break', () => {
    const { battle, caster } = byChasm('wall-of-stone', 8);
    cast(battle, caster, 'wall-of-stone', 'thick', { points: [at(5, 10), at(14, 10)], flat: true });
    const { sections } = battle.standing[0].wall!;
    expect(sections!.map(({ cells, hp }) => [cells.length, hp])).toEqual(Array(10).fill([2, 180]));
  });

  it('shuts in whoever is down in the drop under it', () => {
    const { battle, caster } = byChasm('wall-of-force', 2, [['foe', 6, 10]], 11);
    const foe = fighterIn(battle, 'foe');
    foe.up = -20;
    foe.creature = { ...foe.creature, speed: { walk: 30, climb: 30 } };
    const out = () => reachFor(battle, foe, 200, 0).feet[at(9, 10)];
    expect(out()).toBeLessThan(Infinity);
    battle.ground.cells.fill(0);
    battle.snares = [
      {
        id: 'p',
        kind: 'pit',
        cells: [at(6, 10), at(7, 10), at(6, 11), at(7, 11)],
        tier: 0,
        deep: 20,
        sprung: 1,
        known: true,
      },
    ];
    battle.ground = groundAfter({ ...battle.ground, pits: undefined }, battle.snares);
    expect(out()).toBeLessThan(Infinity);
    expect(hasLine(battle.ground, foe, { at: at(8, 10), span: 1 })).toBe(true);
    cast(battle, caster, 'wall-of-force', 'panels', { points: [at(6, 10), at(7, 10)], flat: true });
    expect(foe.up).toBe(-20);
    expect(out()).toBe(Infinity);
    expect(hasLine(battle.ground, foe, { at: at(8, 10), span: 1 })).toBe(false);
  });

  it('is of stone only from firm ground on, and of panels half as large over more than twenty feet', () => {
    const { battle, caster } = byChasm('wall-of-stone', 8);
    const thick = wayOf(battle, 'wall-of-stone', 'thick');
    const flat = (points: number[]) => drawWall(battle, caster, thick, { points, flat: true });
    expect(flat([at(5, 10), at(8, 10)])).toMatchObject({ left: 8, isReady: true });
    expect(flat([at(6, 10), at(9, 10)])).toMatchObject({ left: 8, isReady: true });
    expect(flat([at(8, 10), at(9, 10)])).toMatchObject({ stop: 'loose', isReady: false });
    expect(flat([at(5, 10), at(9, 10)])).toMatchObject({ stop: 'bent' });
    expect(flat([at(5, 10), at(14, 10)])).toMatchObject({ left: 0, isReady: true });
    expect(flat([at(5, 10), at(15, 10)])).toMatchObject({ stop: 'long' });
    const force = byChasm('wall-of-force', 8);
    const panels = wayOf(force.battle, 'wall-of-force', 'panels');
    expect(drawWall(force.battle, force.caster, panels, { points: [at(8, 10), at(17, 10)], flat: true })).toMatchObject(
      { left: 5, isReady: true }
    );
  });
});

describe('a wall laid with no fight on', () => {
  it('is offered and stands as it is drawn, the turn left as it was', () => {
    const { battle, caster } = met('wall-of-fire');
    const use = asideUsesOf(battle, caster).find(({ name, way }) => name === 'wall-of-fire' && way === 'straight')!;
    const wall: WallLaid = { points: [at(5, 6), at(5, 12)], side: 'left' };
    expect(use.isReady).toBe(true);
    expect(
      mayDoAside(battle, caster, { key: use.key, targets: [], wall: { ...wall, points: [at(5, 6), at(23, 6)] } })
    ).toBe(false);
    expect(doAside(battle, caster, { key: use.key, targets: [], wall }, rolls())).not.toBeNull();
    expect(battle.standing[0].wall?.cells).toHaveLength(7);
    expect(battle.standing[0].wall?.side?.length).toBeGreaterThan(0);
    expect(caster.spent.action).toBeUndefined();
  });
});
