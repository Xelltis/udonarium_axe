import { roomFitted } from '@axe/domain/map-editor/room-fitting';
import { roomBuilt } from '@axe/domain/map-editor/room-making';
import { roomRuined } from '@axe/domain/map-editor/room-ruins';
import { livedStyleOf, ROOM_STYLES, roomStyleOf, ruinedStyleOf } from '@axe/domain/map-editor/room-styles';
import { builtKindOf, builtOn, roomAt } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { roomBuilder } from '@axe/testing/room-builder';

const modelOf = ({ look }: SceneThing) => bundledNameOf(look.model);
const DEBRIS = /^prop_(fallenCeiling|floorHole|leafDrift|glassShards|toppledShelf|wallIvy)$/;

describe('the styles that are ruins', () => {
  it('are each of a style known as it is lived in, with the same kinds of room, and that one of them', () => {
    const ruins = ROOM_STYLES.filter(({ ruinOf }) => ruinOf);
    expect(ruins.length).toBeGreaterThan(0);
    for (const ruin of ruins) {
      const lived = livedStyleOf(ruin);
      expect(lived.id).toBe(ruin.ruinOf);
      expect(ruinedStyleOf(lived)).toBe(ruin);
      expect(ruin.kinds.map(({ id }) => id)).toEqual(lived.kinds.map(({ id }) => id));
      expect(ruin.wall).not.toBe(lived.wall);
      expect(ruin.debris?.length).toBeGreaterThan(0);
    }
    expect(livedStyleOf(roomStyleOf('mudHouse')).id).toBe('mudHouse');
    expect(ruinedStyleOf(roomStyleOf('mudHouse'))).toBeNull();
  });
});

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'a room left to itself, on a grid of kind %s',
  (type) => {
    const builder = roomBuilder(type, 30, 22);
    const { grid } = builder;
    const lived = roomStyleOf('mansion');
    const ruin = ruinedStyleOf(lived)!;
    const roomOf = (things: readonly SceneThing[]) => roomAt(builtOn(things, grid), grid, cellIndexOf(grid, 8, 8))!;
    const fittedAs = (id: string) => {
      const built = roomBuilt([], { col: 4, row: 3, width: 12, height: 12 }, lived, 2, builder);
      return roomFitted(
        built,
        roomOf(built),
        lived,
        lived.kinds.find((kind) => kind.id === id)!,
        2,
        4,
        builder
      )!;
    };
    const furniture = (things: readonly SceneThing[]) =>
      things.filter((thing) => !builtKindOf(thing) && !DEBRIS.test(modelOf(thing)));
    const placesOf = (things: readonly SceneThing[]) =>
      furniture(things).map(({ id, x, y, turn, width, depth, lift }) => ({ id, x, y, turn, width, depth, lift }));

    it('has all it was fitted out with stand where it stood, long used and its lamps out, and what came down lying about', () => {
      const own = { ...fittedAs('diningRoom').find(({ look }) => look.model === 'prop_cupboard')!, id: 'own' };
      const house = [...fittedAs('diningRoom'), { ...own, fitting: undefined }];
      const ruined = roomRuined(house, roomOf(house), ruin, null, 2, 7, builder);
      expect(placesOf(ruined)).toEqual(placesOf(house));
      const models = new Set(ruined.map(modelOf));
      expect([models.has('mansion_ruin_wall'), models.has('mansion_wall')]).toEqual([true, false]);
      expect([models.has('aged_longTable'), models.has('prop_longTable')]).toEqual([true, false]);
      const aged = ruined.filter((thing) => modelOf(thing).startsWith('aged_'));
      expect(aged.length).toBeGreaterThan(1);
      expect(aged.every(({ look }) => !look.light.enabled)).toBe(true);
      const debris = ruined.filter((thing) => DEBRIS.test(modelOf(thing)));
      expect(debris.length).toBeGreaterThan(1);
      expect(debris.every(({ fitting }) => fitting)).toBe(true);
      const windows = (things: readonly SceneThing[]) =>
        things.filter(({ look }) => look.wallLook === 'window').map(({ x, y }) => `${x},${y}`);
      expect(windows(ruined).sort()).toEqual(windows(house).sort());
      expect(ruined.find(({ id }) => id === 'own')!.look.model).toBe('prop_cupboard');
    });

    it('has its lamps lit again in the colour a hand gave them, and leaves a light given to what burns nothing alone', () => {
      const house = fittedAs('diningRoom').map((thing): SceneThing => {
        const light = { ...thing.look.light, enabled: true, color: '#3366ff', brightRadius: 1, dimRadius: 2 };
        const isChanged = ['prop_longTable', 'prop_cupboard'].includes(modelOf(thing));
        return isChanged ? { ...thing, look: { ...thing.look, light } } : thing;
      });
      const lightOf = (things: readonly SceneThing[], piece: string) =>
        things.find((thing) => modelOf(thing).endsWith(`_${piece}`))!.look.light;
      const ruined = roomRuined(house, roomOf(house), ruin, null, 2, 7, builder);
      expect(lightOf(ruined, 'longTable').enabled).toBe(false);
      expect(lightOf(ruined, 'cupboard')).toEqual(lightOf(house, 'cupboard'));
      const back = roomRuined(ruined, roomOf(ruined), lived, null, 2, 8, builder);
      expect(lightOf(back, 'longTable')).toEqual(lightOf(house, 'longTable'));
      expect(lightOf(back, 'cupboard')).toEqual(lightOf(house, 'cupboard'));
    });

    it('comes back as it was, lit, with nothing lying about', () => {
      const house = fittedAs('diningRoom');
      const back = roomRuined(
        roomRuined(house, roomOf(house), ruin, null, 2, 7, builder),
        roomOf(house),
        lived,
        null,
        2,
        9,
        builder
      );
      const told = (things: readonly SceneThing[]) =>
        furniture(things).map((thing) => [thing.id, modelOf(thing), thing.look.light.enabled]);
      expect(told(back)).toEqual(told(house));
      expect(back.filter((thing) => DEBRIS.test(modelOf(thing)))).toEqual([]);
      expect(back.length).toBe(house.length);
    });
  }
);
