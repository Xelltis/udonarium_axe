import { TestBed } from '@angular/core/testing';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { ShelfService, WHOLE_SHEET_TAG } from '@axe/application/shelf/shelf.service';
import { ShelfPlaceService } from '@axe/application/shelf/shelf-place.service';
import { Logger } from '@axe/core/logging/logger';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { ShelfStore } from '@axe/core/storage/shelf-store';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PIECE_SETTING_SECTIONS } from '@axe/domain/character/piece-setting';
import { DataElement, DataElementAttribute, DataElementRole } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import type { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { MemoryDatabases } from '@axe/testing/memory-database';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const HERE = { x: 100, y: 100, z: 0 };

describe('this browser’s own shelf', () => {
  let shelf: ShelfService;
  let place: ShelfPlaceService;
  let databases: MemoryDatabases;

  /** A piece with a name, hit points and a line in its palette. */
  function hero(name: string, hp = 12): GameCharacter {
    const piece = GameCharacter.create(name, 1, '');
    piece.setLocation('table');
    piece.partyIdentifier = 'the-party';
    const group = DataElement.create('流派', '', { [DataElementAttribute.ROLE]: DataElementRole.SECTION });
    group.appendChild(DataElement.create('気力', hp));
    piece.detailDataElement!.appendChild(group);
    return piece;
  }

  const hpOf = (piece: TabletopObject) => piece.detailDataElement?.getFirstElementByName('気力')?.value;
  const pieces = () => ObjectStore.instance.getObjects(GameCharacter);
  const entry = () => shelf.entries()[0];

  beforeEach(() => {
    databases = new MemoryDatabases();
    vi.stubGlobal('indexedDB', databases);
    ShelfStore.instance.reset();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    beMyself('me');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.role = PeerRole.Player;
    const table = new GameTable();
    table.initialize();
    vi.spyOn(TableSelecter.instance, 'viewTable', 'get').mockReturnValue(table);
    const saveData = TestBed.inject(SaveDataService);
    const written = saveData.objectFiles.bind(saveData);
    // happy-dom reads no attribute with a dot in its name, which a browser does.
    vi.spyOn(saveData, 'objectFiles').mockImplementation((object) =>
      written(object).map((file) => {
        const plain = new File([file], file.name, { type: file.type });
        const text = plain.text.bind(plain);
        plain.text = async () => (await text()).replace(/ [\w-]+\.[\w.-]+="[^"]*"/g, '');
        return plain;
      })
    );
    shelf = TestBed.inject(ShelfService);
    place = TestBed.inject(ShelfPlaceService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    ShelfStore.instance.reset();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('brings a piece out as it was put by, the piece of whoever laid it and in no party', async () => {
    const mina = hero('ミナ', 7);
    const palette = mina.chatPalette;
    if (palette) palette.setPalette('2d6 攻撃');
    await shelf.keep([mina]);
    mina.destroy();

    expect(entry()).toMatchObject({ kind: 'piece', tag: 'character', name: 'ミナ', folder: '' });
    const [laid] = await place.lay([(await shelf.filesOf(entry()))!], HERE);

    expect(laid.name).toBe('ミナ');
    expect(hpOf(laid)).toBe('7');
    expect((laid as GameCharacter).chatPalette?.getPalette()).toEqual(palette?.getPalette());
    expect(laid).toMatchObject({ owner: 'me', partyIdentifier: '' });
    expect(laid.location).toMatchObject({ name: 'table', x: 75, y: 75 });
    expect(shelf.entries()).toHaveLength(1);
  });

  it('brings a piece out with the parts it was put by with', async () => {
    const dragon = hero('竜');
    const head = hero('頭');
    head.ridingOn = dragon.identifier;
    head.rideSeat = 'part';
    await shelf.keep([dragon]);
    for (const piece of pieces()) ObjectStore.instance.remove(piece);

    const [laid] = await place.lay([(await shelf.filesOf(entry()))!], HERE);

    expect((laid as GameCharacter).partsAlong().map(({ name }) => name)).toEqual(['頭']);
  });

  it('lists anything else off the table by the kind of thing it is', async () => {
    const rock = Terrain.create('岩', 1, 1, 1, '', '');
    await shelf.keep([rock, hero('ミナ'), TextNote.create('合言葉', '開けゴマ')]);

    expect(shelf.entries().map(({ kind, tag, name }) => [kind, tag, name])).toEqual(
      expect.arrayContaining([
        ['thing', 'terrain', '岩'],
        ['thing', 'text-note', '合言葉'],
        ['piece', 'character', 'ミナ'],
      ])
    );
  });

  it('puts a piece in the place of the one there, under the name and in the folder that has', async () => {
    const mina = hero('ミナ', 12);
    await shelf.keep([mina]);
    await shelf.change(entry(), { name: 'ミナ Lv1', folder: '自分のPC' });
    expect(shelf.twinOf(mina)).toBeNull();

    mina.detailDataElement!.getFirstElementByName('気力')!.value = 3;
    await shelf.keep([mina], new Map([[mina as TabletopObject, entry()]]));

    expect(shelf.entries()).toHaveLength(1);
    expect(entry()).toMatchObject({ name: 'ミナ Lv1', folder: '自分のPC' });
    const [laid] = await place.lay([(await shelf.filesOf(entry()))!], HERE);
    expect(hpOf(laid)).toBe('3');
  });

  it('finds the thing of the same name there already, and puts back what was taken off', async () => {
    const mina = hero('ミナ');
    await shelf.keep([mina]);
    const kept = entry();
    expect(shelf.twinOf(mina)?.id).toBe(kept.id);

    await shelf.takeOff(kept);
    expect(shelf.entries()).toEqual([]);
    expect(shelf.twinOf(mina)).toBeNull();

    await shelf.load();
    await shelf.putBack(kept);
    expect(shelf.entries().map(({ id }) => id)).toEqual([kept.id]);
    expect(await shelf.filesOf(kept)).not.toBeNull();
  });

  it('adds a kept sheet to the end of another’s, and makes a new piece with nothing but it', async () => {
    const mina = hero('ミナ', 7);
    await shelf.keepSheet(mina.detailDataElement!, 'ミナ', true);
    const kept = entry();
    expect(kept).toMatchObject({ kind: 'sheet', tag: WHOLE_SHEET_TAG, name: 'ミナ' });
    const files = (await shelf.filesOf(kept))!;
    const akira = hero('アキラ', 9);
    const before = akira.detailDataElement!.children.length;

    expect(await place.fillIn(files, kept, [akira])).toBe(true);
    const names = akira.detailDataElement!.children.map((child) => (child as DataElement).name);
    expect(names).toContain('流派 2');
    expect(names.length).toBe(before + mina.detailDataElement!.children.length - PIECE_SETTING_SECTIONS.size);
    expect(new Set(names).size).toBe(names.length);
    expect(hpOf(akira)).toBe(9);

    const made = (await place.makeWith(files, kept, HERE))!;
    expect(made.name).toBe('ミナ');
    expect(made.detailDataElement!.children.map((child) => (child as DataElement).name).sort()).toEqual(
      mina.detailDataElement!.children.map((child) => (child as DataElement).name).sort()
    );
  });

  it('keeps one section of a sheet to be added alone', async () => {
    const mina = hero('ミナ', 7);
    const section = mina.detailDataElement!.children.at(-1) as DataElement;
    await shelf.keepSheet(section, section.name, false);
    const akira = GameCharacter.create('アキラ', 1, '');

    await place.fillIn((await shelf.filesOf(entry()))!, entry(), [akira]);

    expect((akira.detailDataElement!.children.at(-1) as DataElement).name).toBe('流派');
    expect(hpOf(akira)).toBe('7');
  });

  it('hands what was copied to another page, the last copied alone, and lists it nowhere', async () => {
    await shelf.copy([hero('ミナ'), hero('アキラ')]);
    await shelf.copy([hero('ハル')]);
    await shelf.load();
    expect(shelf.entries()).toEqual([]);

    const another = TestBed.runInInjectionContext(() => new ShelfService());
    const things = await another.lastCopied();

    expect(things).toHaveLength(1);
    expect((await place.lay(things, HERE)).map(({ name }) => name)).toEqual(['ハル']);
  });

  it('still pastes in the page it was copied in where the browser keeps nothing', async () => {
    vi.stubGlobal('indexedDB', undefined);
    ShelfStore.instance.reset();
    await shelf.load();
    expect(shelf.isUsable()).toBe(false);
    expect(await shelf.keep([hero('ミナ')])).toBeNull();

    await shelf.copy([hero('ハル')]);
    expect((await place.lay(await shelf.lastCopied(), HERE)).map(({ name }) => name)).toEqual(['ハル']);
  });

  it('makes room by dropping what was taken off, and says so where there is still none', async () => {
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    await shelf.keep([hero('ミナ')]);
    await shelf.takeOff(entry());
    databases.full = true;

    expect(await shelf.keep([hero('アキラ')])).toBeNull();
    expect(databases.rowsOf('axe-shelf', 'entries').size).toBe(0);
  });

  it('moves to another browser whole, leaving what is newer there as it is', async () => {
    let packed: File[] = [];
    vi.spyOn(TestBed.inject(FileArchiver), 'createZipBlobAsync').mockImplementation(async (files) => {
      packed = files as File[];
      return new Blob();
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await shelf.keep([hero('ミナ', 7), hero('アキラ')]);
    await shelf.writeOut('自分の棚');
    const zip = packed.map((file): ZipEntry => ({ name: file.name, type: file.type, blob: file }));

    vi.stubGlobal('indexedDB', new MemoryDatabases());
    ShelfStore.instance.reset();
    expect(await shelf.readIn(zip)).toBe(2);
    const mina = shelf.entries().find(({ name }) => name === 'ミナ')!;
    await shelf.change(mina, { folder: '自分のPC' });

    expect(await shelf.readIn(zip)).toBe(0);
    expect(shelf.entries().find(({ name }) => name === 'ミナ')?.folder).toBe('自分のPC');
    expect(await shelf.readIn([{ name: 'data.xml', type: '', blob: new Blob(['<room/>']) }])).toBeNull();
  });

  it('puts the room by under a name as the files it is saved as', async () => {
    const files = [new File(['<room/>'], 'data.xml', { type: 'text/plain' })];
    vi.spyOn(TestBed.inject(SaveDataService), 'roomFilesAsync').mockResolvedValue(files);

    await shelf.keepRoom('金曜の卓');

    expect(entry()).toMatchObject({ kind: 'room', name: '金曜の卓' });
    expect((await shelf.filesOf(entry()))!.map(({ name }) => name)).toEqual(['data.xml']);
  });
});
