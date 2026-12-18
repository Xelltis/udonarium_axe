import { TestBed } from '@angular/core/testing';
import { PartyService } from '@axe/application/party/party.service';
import { DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { MapGenerationService } from '@axe/application/tabletop/map-generation/map-generation.service';
import { DEFAULT_MAP_SETTINGS, mapPlanOf } from '@axe/application/tabletop/map-generation/map-settings';
import { selectGameTable$ } from '@axe/core/event/domain-events';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MapGenerationService', () => {
  let maps: MapGenerationService;
  let deleted: ReturnType<typeof vi.spyOn>;
  let standing: GameTable;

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
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    maps = TestBed.inject(MapGenerationService);
    deleted = vi.spyOn(TestBed.inject(ImageStorage), 'delete').mockImplementation(() => true);
    standing = table();
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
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

  it('lays a cathedral in the dark, and any other dungeon before the background picture', async () => {
    vi.spyOn(maps as unknown as { paintFloor: () => Promise<string> }, 'paintFloor').mockResolvedValue('painted');
    const build = vi
      .spyOn(TestBed.inject(DungeonBuildService), 'build')
      .mockResolvedValue({ table: standing, terrainCount: 0, summary: '' });
    const options = { name: '', fogEnabled: false, musterParty: '', lightMotion: '' } as const;

    await maps.build({ ...DEFAULT_MAP_SETTINGS, atmosphere: 'cathedral', seed: 1 }, options);
    await maps.build({ ...DEFAULT_MAP_SETTINGS, atmosphere: 'crypt', seed: 1 }, options);

    expect(build.mock.calls.map((call) => call[3].skyKind)).toEqual(['dark', '']);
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
