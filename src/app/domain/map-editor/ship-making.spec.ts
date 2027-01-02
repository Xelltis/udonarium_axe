import { builtOn, roomAt } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { ShipHull } from '@axe/domain/map-editor/ship-hull';
import {
  bowToward,
  DECK_CELLS,
  isRoomForShip,
  shipLaid,
  type ShipPlan,
  type Shipwright,
} from '@axe/domain/map-editor/ship-making';
import { floorLaidOver, outlineOfSlab } from '@axe/domain/map-editor/storeys';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import type { Side } from '@axe/domain/tabletop/cell-steps';
import { isWithin } from '@axe/domain/tabletop/convex-outline';
import { cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { roomBuilder } from '@axe/testing/room-builder';

const GRIDS = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];
const named = (things: readonly SceneThing[], name: string) =>
  things.filter(({ look }) => bundledNameOf(look.model) === name);

describe.each(GRIDS)('a ship built on a grid of kind %s', (type) => {
  const wright: Shipwright = {
    ...roomBuilder(type, 40, 40),
    nameOfModel: ({ id }) => id,
    stairs: { name: 'stairs', picture: 'boards', tileCells: 8 },
  };
  const { grid } = wright;
  const planOf = (told: Partial<ShipPlan> = {}): ShipPlan => ({
    ...{ box: { col: 4, row: 6, width: 22, height: 7 }, bow: 'e', hasHold: true, isFitted: true, seed: 7 },
    ...told,
  });

  it('has a deck for the guns, the open deck and the two over its cabins, or the last two alone', () => {
    expect(shipLaid(planOf(), wright).decks).toHaveLength(3);
    expect(shipLaid(planOf({ hasHold: false }), wright).decks).toHaveLength(2);
  });

  it('is closed off at the stern and the bow on its open deck, with a door into either, and open to the sky between', () => {
    const { decks, cells } = shipLaid(planOf(), wright);
    const [, main, high] = decks;
    const built = builtOn(main.things, grid);
    const rooms = new Set(
      [...cells].flatMap((cell) => {
        const room = roomAt(built, grid, cell);
        return room ? [Math.min(...room.cells)] : [];
      })
    );
    expect(rooms.size).toBe(3);
    expect([...built.values()].filter(({ kind }) => kind === 'door').length).toBeGreaterThanOrEqual(2);
    // The floor over the cabins does not reach over the open deck.
    expect(high.floors.size).toBeLessThan(main.floors.size);
    expect([...high.floors.keys()].every((cell) => cells.has(cell))).toBe(true);
  });

  it('runs a gun out of every port of its bulwark, and keeps the stairs clear of them', () => {
    const [, main] = shipLaid(planOf(), wright).decks;
    const ports = main.things.filter(({ look }) => look.wallLook === 'port');
    const cells = ports.reduce((count, { width, depth }) => count + Math.round(width) * Math.round(depth), 0);
    const guns = named(main.things, 'prop_cannon');
    expect(guns.length).toBeGreaterThan(0);
    expect(guns).toHaveLength(cells);
    const steps = main.things.filter(({ step }) => step);
    for (const gun of guns)
      // Half a step, and half as wide as a gun with its tackle is.
      for (const step of steps) expect(Math.hypot(gun.x - step.x, gun.y - step.y)).toBeGreaterThan(0.25 + 0.55);
  });

  it('has stairs up to either of the high decks that end at them', () => {
    const [, main, high] = shipLaid(planOf(), wright).decks;
    const laid = floorLaidOver(new Set(high.floors.keys()), [], [...high.things, ...main.things], grid);
    const flights = new Map<string, SceneThing[]>();
    for (const step of main.things.filter(({ step: is }) => is)) {
      flights.set(step.group!, [...(flights.get(step.group!) ?? []), step]);
    }
    expect(flights.size).toBe(3);
    for (const steps of flights.values()) {
      const top = steps.reduce((best, one) => (one.look.height > best.look.height ? one : best));
      const way = { x: top.x - steps[0].x, y: top.y - steps[0].y };
      const long = Math.hypot(way.x, way.y);
      const past = cellIndexAt(
        grid,
        (top.x + (way.x / long) * 0.6) * grid.sizePx,
        (top.y + (way.y / long) * 0.6) * grid.sizePx
      );
      expect(high.floors.has(past)).toBe(true);
      expect(builtOn(high.things, grid).has(past)).toBe(false);
      // The deck comes as near to the head of it as the wall it goes up is thick.
      const going = long / (steps.length - 1);
      const head = { x: top.x + (way.x / long) * (going / 2 + 0.15), y: top.y + (way.y / long) * (going / 2 + 0.15) };
      expect(laid.slabs.some((slab) => isWithin(outlineOfSlab(slab, grid), head))).toBe(true);
    }
  });

  it('has the same aboard whichever way its bow looks', () => {
    const count = (bow: Side) => {
      const isLevel = bow === 'e' || bow === 'w';
      const box = isLevel ? { col: 4, row: 6, width: 22, height: 7 } : { col: 6, row: 4, width: 7, height: 22 };
      const things = shipLaid(planOf({ box, bow }), wright).decks.flatMap((deck) => deck.things);
      return ['prop_mastFurled', 'prop_helm', 'prop_bowsprit', 'prop_sternLantern', 'prop_belfry'].map(
        (name) => named(things, name).length
      );
    };
    for (const bow of ['n', 'e', 's', 'w'] as const) expect(count(bow)).toEqual([3, 1, 1, 2, 1]);
  });

  it('is smaller and plainer where it is short, and bare where nothing is asked to be set out', () => {
    const short = shipLaid(planOf({ box: { col: 4, row: 6, width: 13, height: 5 } }), wright).decks.flatMap(
      (deck) => deck.things
    );
    expect(named(short, 'prop_mastFurled')).toHaveLength(1);
    expect(named(short, 'prop_belfry')).toHaveLength(0);
    expect(named(short, 'prop_bowsprit')).toHaveLength(1);
    const bare = shipLaid(planOf({ isFitted: false }), wright).decks.flatMap((deck) => deck.things);
    expect(named(bare, 'prop_cannon')).toHaveLength(0);
    expect(named(bare, 'prop_mastFurled')).toHaveLength(3);
  });

  it('lays its high decks within its sides, aslant at the bow as they are', () => {
    const [, main, high] = shipLaid(planOf(), wright).decks;
    const hull = new ShipHull(planOf().box, 'e', grid);
    const laid = floorLaidOver(new Set(high.floors.keys()), [], [...high.things, ...main.things], grid);
    const sides = [...hull.side].map((cell) => hull.sideAt(cell));
    const bow = Math.max(...sides.map(({ u }) => u));
    for (const slab of laid.slabs) {
      for (const { x, y } of outlineOfSlab(slab, grid)) {
        const at = { u: x, v: y };
        expect(at.u).toBeLessThan(bow + 0.05);
        if (at.u < hull.onShip(hull.acrossAt(hull.shoulder)[0]).u) continue;
        // Drawn in to the bow, it is no further out than the side is there.
        const near = sides.filter(({ u }) => Math.abs(u - at.u) < 0.8).map(({ v }) => v);
        expect(at.v).toBeGreaterThan(Math.min(...near) - 0.1);
        expect(at.v).toBeLessThan(Math.max(...near) + 0.1);
      }
    }
  });

  it('builds its walls as tall as it is told its decks are', () => {
    const [main] = shipLaid(planOf({ hasHold: false }), wright, [2.5]).decks;
    const tall = named(main.things, 'ship_wall').map(({ look }) => look.height);
    expect(new Set(tall)).toEqual(new Set([2.5]));
    expect(DECK_CELLS).toBe(1.5);
  });

  it('keeps all that stands on its decks over its own cells, but for what hangs out past its side', () => {
    const { decks } = shipLaid(planOf(), wright);
    const hull = new ShipHull(planOf().box, 'e', grid);
    const out = new Set(['prop_bowsprit', 'prop_anchor']);
    for (const thing of decks.flatMap((deck) => deck.things)) {
      if (out.has(bundledNameOf(thing.look.model))) continue;
      const cell = cellIndexAt(grid, thing.x * grid.sizePx, thing.y * grid.sizePx);
      expect(hull.side.has(cell) || hull.within.has(cell)).toBe(true);
    }
  });
});

describe('where a ship is drawn', () => {
  it('has its bow to where the hand went, along the longer way of the box', () => {
    const box = { col: 2, row: 2, width: 20, height: 7 };
    expect(bowToward({ x: 2, y: 2 }, { x: 22, y: 9 }, box)).toBe('e');
    expect(bowToward({ x: 22, y: 2 }, { x: 2, y: 9 }, box)).toBe('w');
    expect(bowToward({ x: 2, y: 22 }, { x: 9, y: 2 }, { ...box, width: 7, height: 20 })).toBe('n');
  });

  it('has room for one from so long and so wide', () => {
    expect(isRoomForShip({ col: 0, row: 0, width: 13, height: 5 }, 'e')).toBe(true);
    expect(isRoomForShip({ col: 0, row: 0, width: 12, height: 5 }, 'e')).toBe(false);
    expect(isRoomForShip({ col: 0, row: 0, width: 13, height: 5 }, 's')).toBe(false);
  });
});
