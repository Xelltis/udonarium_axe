import { TestBed } from '@angular/core/testing';
import { SCENE_IMAGE_EXPORTER } from '@axe/application/file/scene-image-exporter';
import { PartyService } from '@axe/application/party/party.service';
import { DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { MapGenerationService } from '@axe/application/tabletop/map-generation/map-generation.service';
import {
  DEFAULT_MAP_SETTINGS,
  mapFloorOf,
  mapPlanOf,
  type MapSettings,
  mapWallOf,
} from '@axe/application/tabletop/map-generation/map-settings';
import { selectGameTable$ } from '@axe/core/event/domain-events';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { CellLayer, MapScene } from '@axe/domain/map-editor/scene';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BATTLEFIELD_SIDE_COLORS } from '@axe/domain/tabletop/battlefield/battlefield-blocks';
import { BATTLEFIELD_COMPOSITIONS } from '@axe/domain/tabletop/battlefield/battlefield-request';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { groundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import type { exportSceneToBlob } from '@axe/infrastructure/map-editor/export-image';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MapGenerationService', () => {
  let maps: MapGenerationService;
  let deleted: ReturnType<typeof vi.spyOn>;
  let standing: GameTable;
  const exportScene = vi.fn<typeof exportSceneToBlob>();

  /** A table in the room, wearing a floor picture. */
  function table(floor = ''): GameTable {
    const made = new GameTable();
    made.initialize();
    made.imageIdentifier = floor;
    return made;
  }

  /** A map built on a table of its own, its floor painted as the picture named. */
  function map(floor = 'painted'): { table: GameTable; floorImage: string; summary: string } {
    return { table: table(floor), floorImage: floor, summary: '' };
  }

  beforeEach(() => {
    exportScene.mockReset().mockRejectedValue(new Error('nothing to draw on'));
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: SCENE_IMAGE_EXPORTER, useValue: exportScene }],
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    maps = TestBed.inject(MapGenerationService);
    deleted = vi.spyOn(TestBed.inject(ImageStorage), 'delete').mockImplementation(() => true);
    standing = table();
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    vi.restoreAllMocks();
  });

  it('takes a map away as any table is taken away, with its painted floor where nothing else uses it', () => {
    const made = map();

    expect(maps.discard(made)).toBe(true);
    expect(maps.discard(null)).toBe(false);

    expect(ObjectStore.instance.get(made.table.identifier)).toBeNull();
    expect(deleted).toHaveBeenCalledWith('painted');
  });

  it('keeps the painted floor a table left in the room wears, as one made again from the same seed does', () => {
    const before = map();
    map();

    maps.discard(before);

    expect(ObjectStore.instance.get(before.table.identifier)).toBeNull();
    expect(deleted).not.toHaveBeenCalled();
  });

  it("takes away no table the room no longer holds as it was made, nor the room's last, keeping the floor worn", () => {
    const made = map();
    ObjectStore.instance.remove(made.table);
    const loaded = new GameTable(made.table.identifier);
    loaded.initialize();
    loaded.imageIdentifier = 'painted';

    expect(maps.discard(made)).toBe(false);
    expect(ObjectStore.instance.get(made.table.identifier)).toBe(loaded);

    standing.destroy();
    expect(maps.discard({ table: loaded, floorImage: 'painted', summary: '' })).toBe(false);
    expect(ObjectStore.instance.get(loaded.identifier)).toBe(loaded);
    expect(deleted).not.toHaveBeenCalled();
  });

  it('shows everyone the map made in place of one they were looking at, and leaves the view where it was otherwise', () => {
    const shown: string[] = [];
    const off = selectGameTable$.subscribe((event) => shown.push(event.identifier));
    const looked = map('looked');
    const aside = map('aside');
    TableSelecter.instance.viewTableIdentifier = looked.table.identifier;

    const first = map('first');
    expect(maps.replace(aside, first)).toBe(false);
    const second = map('second');
    expect(maps.replace(looked, second)).toBe(true);
    expect(maps.replace(null, map('third'))).toBe(false);
    off();

    expect(shown).toEqual([second.table.identifier]);
  });

  it('stands the party at the way in of a dungeon but for a member the master has put out of sight', async () => {
    const heroes = TestBed.inject(PartyService).create('英雄');
    const member = (name: string, place: string): GameCharacter => {
      const character = GameCharacter.create(name, 1, '');
      character.partyIdentifier = heroes.identifier;
      character.setLocation(place);
      return character;
    };
    const here = member('花子', 'table');
    member('伏兵', CONCEALED_LOCATION);
    const away = member('太郎', 'graveyard');
    vi.spyOn(maps as unknown as { paintFloor: () => Promise<string> }, 'paintFloor').mockResolvedValue('painted');
    const build = vi
      .spyOn(TestBed.inject(DungeonBuildService), 'build')
      .mockResolvedValue({ table: standing, terrainCount: 0, summary: '' });

    await maps.build(
      { ...DEFAULT_MAP_SETTINGS, seed: 1 },
      { name: '', fogEnabled: false, musterParty: heroes.identifier, lightMotion: '' }
    );

    expect(build.mock.calls[0][3].muster?.map((stand) => stand.piece)).toEqual([here, away]);
  });

  it('lays a dungeon in the dark, and one under the open sky beneath the sky of the clock', async () => {
    vi.spyOn(maps as unknown as { paintFloor: () => Promise<string> }, 'paintFloor').mockResolvedValue('painted');
    const build = vi
      .spyOn(TestBed.inject(DungeonBuildService), 'build')
      .mockResolvedValue({ table: standing, terrainCount: 0, summary: '' });
    const options = { name: '', fogEnabled: false, musterParty: '', lightMotion: '' } as const;

    await maps.build({ ...DEFAULT_MAP_SETTINGS, atmosphere: 'cathedral', seed: 1 }, options);
    await maps.build({ ...DEFAULT_MAP_SETTINGS, atmosphere: 'ruins', seed: 1 }, options);

    expect(build.mock.calls.map((call) => call[3].skyKind)).toEqual(['dark', 'clock']);
  });

  describe('a map made flat', () => {
    const options = { name: 'flat', fogEnabled: false, musterParty: '', lightMotion: '' as const };

    /** Makes a map flat and as terrain, answering what was drawn for the first and the two tables. */
    async function bothWays(settings: Partial<MapSettings>) {
      exportScene.mockReset().mockResolvedValue(new Blob(['picture'], { type: 'image/webp' }));
      vi.spyOn(TestBed.inject(ImageStorage), 'addAsync').mockResolvedValue({ identifier: 'painted' } as never);
      const all = { ...DEFAULT_MAP_SETTINGS, seed: 3, ...settings };
      const flat = (await maps.build({ ...all, isFlat: true }, options))!;
      const [scene, , opts] = exportScene.mock.calls[0];
      const solid = (await maps.build(all, options))!;
      return { flat: flat.table, solid: solid.table, scene, opts: opts!, plan: mapPlanOf({ ...all, isFlat: true }) };
    }

    it('draws all that would stand on it into its floor, and builds none of it', async () => {
      for (const settings of [
        { atmosphere: 'stoneDungeon' as const },
        { kind: 'field' as const, fieldAtmosphere: 'city' as const },
        { atmosphere: 'sewer' as const, gridType: GridType.HEX_VERTICAL },
      ]) {
        const { flat, solid, scene, opts, plan } = await bothWays(settings);

        expect(flat.terrains).toHaveLength(0);
        expect(solid.terrains.length).toBeGreaterThan(0);
        expect(scene.things).toHaveLength(plan.blocks.blocks.length);
        expect(opts.asSeen).toBe(true);
        expect([flat.width, flat.height, flat.gridType]).toEqual([solid.width, solid.height, solid.gridType]);
        expect(groundFieldOn(flat)).toBeNull();
      }
    });

    it('leaves the picture of a map built as terrain as it was, its floor alone', async () => {
      await bothWays({});

      const [scene, , opts] = exportScene.mock.calls[1];
      expect(scene.things ?? []).toHaveLength(0);
      expect(opts?.asSeen).toBeFalsy();
    });

    it('makes one with more on it than a table may hold, and none at all where it cannot be drawn', async () => {
      const { plan, flat } = await bothWays({ kind: 'field', fieldAtmosphere: 'woodland', fieldSize: 60 });
      expect(plan.blocks.blocks.length).toBeGreaterThan(0);
      expect(flat.imageIdentifier).toBe('painted');

      exportScene.mockReset().mockRejectedValue(new Error('nothing to draw on'));
      expect(await maps.build({ ...DEFAULT_MAP_SETTINGS, seed: 3, isFlat: true }, options)).toBeNull();
    });
  });

  describe('a battlefield', () => {
    const settings = { ...DEFAULT_MAP_SETTINGS, kind: 'battlefield', fieldSize: 20, seed: 3 } as const;
    const options = { name: '国境の町', fogEnabled: false, musterParty: '', lightMotion: '' } as const;

    it('is called what it is made up of, and by its kind where it is none of the named ones', () => {
      const { fort } = BATTLEFIELD_COMPOSITIONS;

      expect(maps.nameOf(settings)).toBe('町・森・海岸');
      expect(maps.nameOf({ ...settings, makeup: fort })).toBe('山あいの砦');
      expect(maps.nameOf({ ...settings, makeup: { ...fort, river: 'few' } })).toBe('戦場');
      expect(maps.nameOf(settings, ' 国境の町 ')).toBe('国境の町');
    });

    it('is built under the sky that turns with the clock, with nobody walked in and notes to match', async () => {
      const heroes = TestBed.inject(PartyService).create('英雄');
      const hero = GameCharacter.create('花子', 1, '');
      hero.partyIdentifier = heroes.identifier;
      vi.spyOn(maps as unknown as { paintFloor: () => Promise<string> }, 'paintFloor').mockResolvedValue('painted');
      const build = vi
        .spyOn(TestBed.inject(DungeonBuildService), 'build')
        .mockResolvedValue({ table: standing, terrainCount: 0, summary: '' });

      await maps.build(settings, { ...options, musterParty: heroes.identifier });

      const [layout, , blocks, asked] = build.mock.calls[0];
      expect(layout).toMatchObject({ width: 20, height: 15 });
      expect(asked).toMatchObject({ name: '国境の町', skyKind: 'clock', muster: [] });
      expect(asked.ground).not.toBeNull();
      expect(blocks.slows?.length).toBeGreaterThan(0);
      expect(blocks.ambiences.length).toBeGreaterThan(0);
      expect(asked.summary).toMatch(/国境の町 \/ .* 3 \/ 20x15/);
      expect(asked.summary).toContain('出撃位置: 味方 12マス');
    });

    it('is painted with where the sides come up, over what the season lays on it', async () => {
      vi.spyOn(TestBed.inject(DungeonBuildService), 'build').mockResolvedValue({
        table: standing,
        terrainCount: 0,
        summary: '',
      });
      vi.spyOn(ImageStorage.instance, 'addAsync').mockResolvedValue(null);
      const scenes: MapScene[] = [];
      exportScene.mockImplementation(async (scene) => {
        scenes.push(scene);
        return new Blob(['floor']);
      });
      const tints = () => scenes.at(-1)!.layers.filter((layer) => layer.name === 'tint') as CellLayer[];
      const colors = () => tints().map(({ cells }) => (Object.values(cells)[0] as { color: string }).color);

      await maps.build(settings, options);
      expect(colors()).toEqual(Object.values(BATTLEFIELD_SIDE_COLORS));
      expect(tints().map(({ cells }) => Object.keys(cells).length)).toEqual([12, 12]);

      await maps.build({ ...settings, sideZones: false }, options);
      expect(tints()).toEqual([]);

      await maps.build({ ...settings, fieldSeason: 'winter' }, options);
      expect(colors().slice(-2)).toEqual(Object.values(BATTLEFIELD_SIDE_COLORS));
      expect(colors().length).toBeGreaterThan(2);
    });

    it('stands and paints what each of its grounds is, whatever materials are chosen for the other kinds', () => {
      const chosen = { kind: 'texture', id: 'wall_metal' } as const;
      const asIs = mapPlanOf(settings);

      expect(mapPlanOf({ ...settings, wall: chosen, floor: chosen })).toEqual(asIs);
      expect(mapWallOf({ ...settings, wall: chosen })).toEqual(mapWallOf(settings));
      expect(mapFloorOf({ ...settings, floor: chosen })).toEqual(mapFloorOf(settings));
      expect(mapPlanOf({ ...settings, slowGround: false }).blocks.slows).toBeUndefined();
    });
  });

  it.each([
    ['open country', { kind: 'field', fieldAtmosphere: 'woodland' }],
    ['a city', { kind: 'field', fieldAtmosphere: 'city' }],
    ['a castle town', { kind: 'field', fieldAtmosphere: 'castleTown' }],
    ['a battlefield', { kind: 'battlefield' }],
  ] as const)('has pieces get up on all or none of what stands on %s, and lays it out the same', (_, kind) => {
    for (const models of [true, false]) {
      const settings = { ...DEFAULT_MAP_SETTINGS, ...kind, models, seed: 7 };
      const own = mapPlanOf(settings).blocks;
      const [all, none] = (['all', 'none'] as const).map((climb) => mapPlanOf({ ...settings, climb }).blocks);
      const laid = (map: typeof own) =>
        map.blocks.map((block) => ({ ...block, blocksClimb: undefined, passage: undefined }));
      expect(own.blocks.length).toBeGreaterThan(0);
      expect(laid(all)).toEqual(laid(own));
      expect(laid(none)).toEqual(laid(own));

      expect(all.blocks.some((block) => block.blocksClimb)).toBe(false);
      const stoodOn = none.blocks.filter((block) => !block.blocksClimb && block.passage !== 'open');
      expect(stoodOn.every((block) => block.floorOnly)).toBe(true);
    }
  });

  it('builds the walls of a cathedral out of its kit until a wall is chosen for them', () => {
    const asIs = mapPlanOf({ ...DEFAULT_MAP_SETTINGS, atmosphere: 'cathedral', seed: 1 });
    const chosen = mapPlanOf({
      ...DEFAULT_MAP_SETTINGS,
      atmosphere: 'cathedral',
      seed: 1,
      wall: { kind: 'texture', id: 'wall_ashlar' },
    });

    expect(asIs.blocks.blocks.some((block) => block.model === 'wall_cathedral')).toBe(true);
    expect(chosen.blocks.blocks.some((block) => block.model === 'wall_cathedral')).toBe(false);
  });
});
