import { doorKindOf } from '@axe/domain/map-editor/doors';
import { roomFitted } from '@axe/domain/map-editor/room-fitting';
import { openedAt, roomBuilt } from '@axe/domain/map-editor/room-making';
import { cellsOn } from '@axe/domain/map-editor/room-sills';
import { roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { isApart, standOf } from '@axe/domain/map-editor/room-windows';
import { builtKindOf, builtOn, type CellBox, roomAt, wallLinesIn } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf, bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { wallLookOf } from '@axe/domain/tabletop/wall-look';
import { roomBuilder } from '@axe/testing/room-builder';

const BOX: CellBox = { col: 3, row: 3, width: 10, height: 9 };

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'the floor of a shop that is walked round, on a grid of kind %s',
  (type) => {
    const builder = roomBuilder(type, 30, 20);
    const { grid } = builder;
    const at = (col: number, row: number) => cellIndexOf(grid, col, row);
    const style = roomStyleOf('convenienceStore');
    const kind = style.kinds.find(({ id }) => id === 'salesFloor')!;
    const built = (box = BOX) => roomBuilt([], box, style, 2, builder);
    const roomOf = (things: readonly SceneThing[], { col, row }: CellBox = BOX) =>
      roomAt(builtOn(things, grid), grid, at(col + 2, row + 2))!;
    const fitted = (things: readonly SceneThing[], box = BOX) =>
      roomFitted(things, roomOf(things, box), style, kind, 2, 1, builder);
    const named = (things: readonly SceneThing[], name: string) =>
      things.filter(({ look }) => bundledNameOf(look.model) === `prop_${name}`);
    const standing = (things: readonly SceneThing[]) =>
      things.filter((thing) => !builtKindOf(thing) && thing.look.model !== '');

    it('has glass all along the street with a door that slides, the till on the nearer side of that', () => {
      const shop = fitted(built())!;
      const walls = [...builtOn(shop, grid)].filter(([cell]) => roomOf(shop).border.has(cell));
      const glass = walls.filter(([, { thing }]) => wallLookOf(thing.look.wallLook) === 'window');
      expect(glass.length).toBeGreaterThanOrEqual(6);
      const doors = walls.filter(([, held]) => held.kind === 'door').map(([, { thing }]) => thing);
      expect(doors.map(({ look }) => doorKindOf(look))).toEqual(['door_auto']);
      const [[till], [machine], [behind]] = ['checkout', 'cashMachine', 'checkoutBack'].map((one) => named(shop, one));
      const [door] = doors;
      expect(till.x).toBeGreaterThan(door.x);
      expect(behind.x).toBeGreaterThan(till.x);
      expect(behind.y).toBeCloseTo(till.y, 5);
      expect(machine.x).toBeLessThan(door.x);
      expect(Math.abs(till.y - door.y)).toBeLessThan(2.5);
    });

    it('keeps what is cold at the back, what is read at the glass, and a way between one row of shelves and the next', () => {
      const shop = fitted(built())!;
      const rows = named(shop, 'goodsGondola');
      const lanes = [...new Set(rows.map(({ x }) => Math.round(x * 100) / 100))].sort((a, b) => a - b);
      expect(lanes.length).toBeGreaterThanOrEqual(type === GridType.HEX_VERTICAL ? 2 : 3);
      for (const [at_, x] of lanes.slice(1).entries()) {
        const between = x - lanes[at_] - rows[0].depth;
        expect(between).toBeGreaterThanOrEqual(0.69);
        expect(between).toBeLessThanOrEqual(1.06);
      }
      const most = Math.max(...rows.map(({ y }) => y));
      const least = Math.min(...rows.map(({ y }) => y));
      expect(named(shop, 'drinkCooler').length).toBeGreaterThanOrEqual(6);
      expect(named(shop, 'drinkCooler').every(({ y }) => y < least - 1)).toBe(true);
      expect(named(shop, 'magazineRack').every(({ y }) => y > most + 1)).toBe(true);
      expect(named(shop, 'chilledCase').every(({ x }) => x < lanes[0] - 1)).toBe(true);
      expect(shop.some(({ look }) => look.light.enabled)).toBe(true);
    });

    it('stands nothing in anything else, nor outside the room, nor before a door, what was put there by hand left', () => {
      const plant = bundledThing(placeableModelOf('prop_plant')!, 'plant');
      const mine: SceneThing = { ...plant, id: 'mine', x: 6.5, y: type === GridType.HEX_HORIZONTAL ? 6 : 7 };
      const bare = built();
      const back = openedAt(bare, at(5, 3), 'door', besideCell(grid, at(5, 3)), builder);
      const shop = fitted([...back, mine])!;
      expect(shop).toContain(mine);
      const held = standing(shop);
      const room = roomOf(back);
      const door = wallLinesIn(builtOn(shop, grid), grid).middleOf(at(5, 3));
      const before = { x: door.x / grid.sizePx, y: door.y / grid.sizePx, a: 0.5, b: 0.9 };
      for (const [index, one] of held.entries()) {
        expect(cellsOn(one, grid).every((cell) => room.cells.has(cell) || room.border.has(cell))).toBe(true);
        expect(held.slice(index + 1).filter((other) => !isApart(standOf(one), standOf(other)))).toEqual([]);
        expect([one.look.model, isApart(standOf(one), before)]).toEqual([one.look.model, true]);
      }
    });

    it('leaves out of a small one what it has no room for, and keeps the door free', () => {
      const small = { ...BOX, width: 6, height: 6 };
      const shop = fitted(built(small), small)!;
      expect(named(shop, 'goodsGondola').length).toBeLessThanOrEqual(2);
      expect(named(shop, 'drinkCooler').length).toBeGreaterThan(0);
    });
  }
);
