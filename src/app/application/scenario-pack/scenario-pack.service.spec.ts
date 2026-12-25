import { TestBed } from '@angular/core/testing';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ScenarioPackExportService } from '@axe/application/scenario-pack/scenario-pack-export.service';
import { ScenarioPackImportService } from '@axe/application/scenario-pack/scenario-pack-import.service';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { CutIn } from '@axe/domain/media/cut-in';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ScenarioText } from '@axe/domain/scenario-text/scenario-text';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { sceneCastOf, writeSceneCast } from '@axe/domain/scene/scene-cast';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('taking parts of a scenario from one room to another', () => {
  let exporting: ScenarioPackExportService;
  let importing: ScenarioPackImportService;
  let saved: string;

  /** An entry as a zip gives it. happy-dom reads no attribute with a dot in its name, which a browser does. */
  const entry = (name: string, text: string): ZipEntry =>
    ({ name, type: 'text/xml', blob: new Blob([text.replace(/ [\w-]+\.[\w.-]+="[^"]*"/g, '')]) }) as ZipEntry;

  const all = <T extends object>(type: abstract new (...args: never[]) => T): T[] =>
    ObjectStore.instance.getObjects().filter((object): object is never => (object as object) instanceof type);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    beMyself('master');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    exporting = TestBed.inject(ScenarioPackExportService);
    importing = TestBed.inject(ScenarioPackImportService);
    vi.spyOn(TestBed.inject(SaveDataService), 'saveScenarioPackAsync').mockImplementation(async (xml) => {
      saved = xml;
    });
    vi.spyOn(TestBed.inject(FileArchiver), 'loadAssets').mockResolvedValue({
      dataRead: false,
      images: [],
      audios: [],
      models: [],
      tooLarge: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  /** The second episode: a scene on a table of its own, with a piece in it, a cut-in it plays and a switch to it. */
  function secondEpisode() {
    const table = new GameTable();
    table.name = '地下水路';
    table.selected = false;
    table.initialize();
    const boss = GameCharacter.create('水路の主', 1, '');
    boss.sceneKey = 'boss-key';
    const cutIn = new CutIn();
    cutIn.name = '主の登場';
    cutIn.initialize();
    const scene = new BoardScene();
    scene.name = '水路の入口';
    scene.folderName = '第2話';
    scene.tableIdentifier = table.identifier;
    scene.tableName = table.name;
    scene.castMembers = writeSceneCast([{ key: 'boss-key', place: null }]);
    scene.cutInIdentifiers = cutIn.identifier;
    scene.initialize();
    const lever = Terrain.create('レバー', 1, 1, 1, '', '');
    table.appendChild(lever);
    const toScene = new BoardSwitch();
    toScene.initialize();
    toScene.definition = JSON.stringify({ note: scene.identifier });
    lever.appendChild(toScene);
    return { table, boss, cutIn, scene, lever };
  }

  it('lists what there is, and brings with a scene all it uses, down to what a switch on its table points at', () => {
    const { table, boss, cutIn, scene } = secondEpisode();
    const other = GameCharacter.create('ミナ', 1, '');
    const source = exporting.open();

    expect(source.candidates.map(({ kind, name }) => `${kind}:${name}`)).toEqual([
      'scene:水路の入口',
      'table:地下水路',
      'character:水路の主',
      'character:ミナ',
      'cutIn:主の登場',
    ]);
    expect([...source.usedIn(scene.identifier)].sort()).toEqual(
      [table.identifier, boss.identifier, cutIn.identifier].sort()
    );
    expect(source.usedIn(table.identifier)).toEqual([scene.identifier]);
    expect(source.usedIn(other.identifier)).toEqual([]);
  });

  it('adds them to a room beside what is there, tied to one another, as often as asked', async () => {
    const first = new GameTable();
    first.name = '地下水路';
    first.initialize();
    TableSelecter.instance.viewTableIdentifier = first.identifier;
    const { table, boss, cutIn, scene } = secondEpisode();
    const source = exporting.open();
    await source.save(
      [scene, table, boss, cutIn].map(({ identifier }) => identifier),
      [],
      '第2話'
    );
    const before = ObjectStore.instance.getObjects().map((object) => [object.identifier, object.toXml()]);

    for (let time = 1; time <= 2; time++) {
      const contents = (await importing.open([entry('scenario.xml', saved)], '第2話.zip'))!;
      const added = await importing.add(contents, new Set(contents.items.map(({ identifier }) => identifier)));

      expect(Object.fromEntries(added)).toEqual({ scene: 1, table: 1, character: 1, cutIn: 1 });
      expect(all(BoardScene)).toHaveLength(1 + time);
    }

    for (const [identifier, xml] of before) expect(ObjectStore.instance.get(identifier)?.toXml()).toBe(xml);
    expect(TableSelecter.instance.viewTableIdentifier).toBe(first.identifier);
    const news = all(BoardScene).filter((one) => one !== scene);
    expect(new Set(news.map((one) => one.tableIdentifier)).size).toBe(2);
    for (const one of news) {
      const itsTable = ObjectStore.instance.get<GameTable>(one.tableIdentifier)!;
      expect([table, first]).not.toContain(itsTable);
      expect(itsTable.name).toBe('地下水路');
      const [member] = sceneCastOf(one.castMembers)!;
      const cast = all(GameCharacter).filter((piece) => piece.sceneKey === member.key);
      expect(cast).toHaveLength(1);
      expect(cast[0]).not.toBe(boss);
      expect(cast[0].location.name).toBe('common');
      expect(ObjectStore.instance.get(one.cutInIdentifiers)).toBeInstanceOf(CutIn);
      const lever = itsTable.children.find((child): child is Terrain => child instanceof Terrain)!;
      const itsSwitch = lever.children.find((child): child is BoardSwitch => child instanceof BoardSwitch)!;
      expect(itsSwitch.definition).toContain(one.identifier);
    }
  });

  it('brings along, and adds again, what goes by a set name, as the table the first room is laid out with', async () => {
    const table = new GameTable('gameTable');
    table.name = '最初のテーブル';
    table.initialize();
    const scene = new BoardScene();
    scene.name = '開始';
    scene.tableIdentifier = 'gameTable';
    scene.initialize();
    const source = exporting.open();
    expect(source.usedIn(scene.identifier)).toEqual(['gameTable']);

    await source.save([scene.identifier, 'gameTable'], [], '開始');
    const contents = (await importing.open([entry('scenario.xml', saved)], '開始.zip'))!;
    await importing.add(contents, new Set(contents.items.map(({ identifier }) => identifier)));

    const [added] = all(GameTable).filter((one) => one !== table);
    expect(added.name).toBe('最初のテーブル');
    expect(all(BoardScene).find((one) => one !== scene)!.tableIdentifier).toBe(added.identifier);
  });

  it('adds only what was picked, files a scene after those there, and puts a note out of the players’ sight', async () => {
    const { scene } = secondEpisode();
    scene.order = 7;
    const note = TextNote.create('手紙', '…', 16, 4, 3);
    const text = new ScenarioText();
    text.title = '描写';
    text.initialize();
    const source = exporting.open();
    await source.save([scene.identifier, note.identifier, text.identifier], [], '抜粋');
    const contents = (await importing.open([entry('第2話/scenario.xml', saved)], '抜粋.zip'))!;
    const wanted = contents.items.filter(({ kind }) => kind !== 'scenarioText').map(({ identifier }) => identifier);
    expect(contents.items.every((item) => importing.isNameTaken(item))).toBe(true);

    await importing.add(contents, new Set(wanted));

    expect(all(ScenarioText)).toEqual([text]);
    const [added] = all(BoardScene).filter((one) => one !== scene);
    expect(added.order).toBe(8);
    const [paper] = all(TextNote).filter((one) => one !== note);
    expect(paper.location.name).toBe('concealed');
  });

  it('picks from a whole room, a scene of which is tied to its table by name alone', async () => {
    const xml =
      '<room><game-table name="地下水路"></game-table><party name="一行"></party>' +
      '<board-scene identifier="0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a" name="入口" tableIdentifier="x" tableName="地下水路"></board-scene></room>';
    const contents = (await importing.open([entry('data.xml', xml), entry('chat.xml', '<chat/>')], '部屋.zip'))!;
    expect(contents.isRoom).toBe(true);
    expect(contents.items.map(({ kind }) => kind)).toEqual(['scene', 'table']);

    await importing.add(contents, new Set(contents.items.map(({ identifier }) => identifier)));

    const [scene] = all(BoardScene);
    expect(ObjectStore.instance.get(scene.tableIdentifier)).toBeInstanceOf(GameTable);
  });

  it('finds nothing to add in a zip of anything else, and adds nothing for a seat that may bring in no room', async () => {
    expect(await importing.open([entry('data.xml', '<character></character>')], 'コマ.zip')).toBeNull();
    expect(await importing.open([entry('scenario.xml', '<scenario-pack></scenario-pack>')], '空.zip')).toBeNull();

    vi.spyOn(TestBed.inject(RolePermissionService), 'canBringInRoom').mockReturnValue(false);
    const contents = (await importing.open(
      [entry('scenario.xml', '<scenario-pack><cut-in carried-id="c" name="x"></cut-in></scenario-pack>')],
      'x.zip'
    ))!;
    await importing.add(contents, new Set(['c']));
    expect(all(CutIn)).toEqual([]);
  });

  it('is written out by the game master alone', () => {
    expect(exporting.mayExport()).toBe(true);
    PeerCursor.myCursor.role = PeerRole.Player;
    expect(exporting.mayExport()).toBe(false);
  });
});
