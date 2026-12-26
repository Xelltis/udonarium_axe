import { TestBed } from '@angular/core/testing';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ShelfService } from '@axe/application/shelf/shelf.service';
import { ShelfPlaceService } from '@axe/application/shelf/shelf-place.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { Network } from '@axe/core/network/network';
import type { ShelfEntry } from '@axe/core/storage/shelf-store';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { DataElement } from '@axe/domain/data/data-element';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { DisclosureMode } from '@axe/domain/disclosure/disclosure';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { ShelfHandsService, type TwinWay } from '@axe/features/shelf/shelf-hands.service';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function entryOf(name: string, extra: Partial<ShelfEntry> = {}): ShelfEntry {
  return {
    id: name,
    kind: 'piece',
    name,
    folder: '',
    tag: 'character',
    savedAt: 1,
    textBytes: 1,
    assets: [],
    ...extra,
  };
}

describe('ShelfHandsService', () => {
  let hands: ShelfHandsService;
  let shelf: ShelfService;
  let place: ShelfPlaceService;
  let twins: Map<string, ShelfEntry>;
  let answer: TwinWay | null;
  const told = () => vi.mocked(TestBed.inject(SnackbarService).show).mock.calls.at(-1)?.[0];

  function piece(name: string): GameCharacter {
    const one = GameCharacter.create(name, 1, '');
    one.setLocation('table');
    return one;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    beMyself('me');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    shelf = TestBed.inject(ShelfService);
    place = TestBed.inject(ShelfPlaceService);
    twins = new Map();
    answer = null;
    shelf.isUsable.set(true);
    vi.spyOn(shelf, 'load').mockResolvedValue();
    vi.spyOn(shelf, 'twinOf').mockImplementation((object) => twins.get(object.name) ?? null);
    vi.spyOn(shelf, 'keep').mockImplementation(async (objects) => objects.map(({ name }) => entryOf(name)));
    vi.spyOn(shelf, 'copy').mockResolvedValue();
    vi.spyOn(shelf, 'filesOf').mockResolvedValue([new File(['<x/>'], 'data.xml')]);
    vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => undefined);
    vi.spyOn(TestBed.inject(ModalService), 'openLazy').mockImplementation(async () => answer);
    hands = TestBed.inject(ShelfHandsService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('puts a piece by, and tells of it by name', async () => {
    const mina = piece('ミナ');
    await hands.keep([mina]);

    expect(shelf.keep).toHaveBeenCalledWith([mina], undefined);
    expect(told()).toBe('「ミナ」を棚に入れました');
  });

  it('asks what becomes of a piece the shelf has by that name, and does as it is told', async () => {
    const mina = piece('ミナ');
    const twin = entryOf('ミナ', { id: 'there' });
    twins.set('ミナ', twin);

    await hands.keep([mina]);
    expect(shelf.keep).not.toHaveBeenCalled();

    answer = 'update';
    await hands.keep([mina]);
    expect(vi.mocked(shelf.keep).mock.lastCall?.[1]).toEqual(new Map([[mina, twin]]));
    expect(told()).toBe('棚の「ミナ」を更新しました');

    answer = 'add';
    await hands.keep([mina]);
    expect(vi.mocked(shelf.keep).mock.lastCall?.[1]).toBeUndefined();
  });

  it('lets one of several of a name take the place of the one there, and puts the rest beside it', async () => {
    twins.set('スライム', entryOf('スライム'));
    answer = 'update';
    const slimes = [piece('スライム'), piece('スライム')];
    await hands.keep(slimes);

    expect([...vi.mocked(shelf.keep).mock.lastCall![1]!.keys()]).toEqual([slimes[0]]);
  });

  it('says why a piece kept from this seat does not go, and how many of several did not', async () => {
    const goblin = piece('ゴブリン');
    goblin.disclosureMode = DisclosureMode.GameMaster;
    await hands.keep([goblin]);
    expect(shelf.keep).not.toHaveBeenCalled();
    expect(told()).toBe('中身が公開されていないので、棚に入れられません');

    await hands.keep([goblin, piece('ミナ')]);
    expect(vi.mocked(shelf.keep).mock.lastCall?.[0].map(({ name }) => name)).toEqual(['ミナ']);
    expect(told()).toBe('「ミナ」を棚に入れました（1点は入れられませんでした）');
  });

  it('keeps the sheet of a piece kept from this seat off the shelf too, whole or in part', async () => {
    const keepSheet = vi.spyOn(shelf, 'keepSheet').mockResolvedValue(entryOf('ゴブリン', { kind: 'sheet' }));
    vi.spyOn(shelf, 'sheetTwinOf').mockReturnValue(null);
    const goblin = piece('ゴブリン');
    const detail = goblin.detailDataElement!;
    goblin.disclosureMode = DisclosureMode.GameMaster;

    for (const [element, isWhole] of [
      [detail, true],
      [detail.children[0] as DataElement, false],
    ] as const) {
      await hands.keepSheet(element, 'ゴブリン', isWhole);
      expect(keepSheet).not.toHaveBeenCalled();
      expect(told()).toBe('中身が公開されていないので、棚に入れられません');
    }

    PeerCursor.myCursor.role = PeerRole.GameMaster;
    await hands.keepSheet(detail, 'ゴブリン', true);
    expect(keepSheet).toHaveBeenCalledWith(detail, 'ゴブリン', true, undefined);
  });

  it('neither keeps nor copies a sealed die, whose face is in this browser alone', async () => {
    const die = DiceSymbol.create('出目', DiceType.D6, 1);
    die.setLocation('table');
    die.owner = 'me';
    die.seal();

    for (const take of [() => hands.keep([die]), () => hands.copy([die])]) {
      await take();
      expect(shelf.keep).not.toHaveBeenCalled();
      expect(shelf.copy).not.toHaveBeenCalled();
      expect(told()).toContain('公開してから');
    }

    die.unseal();
    await hands.keep([die]);
    expect(shelf.keep).toHaveBeenCalled();
  });

  it('leaves a part to go with its body where both are picked', async () => {
    const dragon = piece('竜');
    const head = piece('頭');
    head.ridingOn = dragon.identifier;
    head.rideSeat = 'part';
    await hands.keep([head, dragon]);

    expect(vi.mocked(shelf.keep).mock.lastCall?.[0]).toEqual([dragon]);
  });

  it('points to saving to a file where the browser keeps nothing', async () => {
    shelf.isUsable.set(false);
    await hands.keep([piece('ミナ')]);

    expect(shelf.keep).not.toHaveBeenCalled();
    expect(told()).toContain('ファイルに書き出してください');
  });

  it('says a thing is copied once it is kept, and pastes it and picks it out only then', async () => {
    let done!: () => void;
    vi.mocked(shelf.copy).mockReturnValue(new Promise((resolve) => (done = resolve)));
    const things = [[new File(['<x/>'], 'data.xml')]];
    vi.spyOn(shelf, 'lastCopied').mockResolvedValue(things);
    const laid = piece('写し');
    const lay = vi.spyOn(place, 'lay').mockResolvedValue([laid as TabletopObject]);

    const copying = hands.copy([piece('ミナ')]);
    const pasting = hands.paste();
    await Promise.resolve();
    expect(lay).not.toHaveBeenCalled();
    expect(told()).toBeUndefined();

    done();
    await copying;
    expect(told()).toBe('「ミナ」をコピーしました。Ctrl+Vで貼れます');
    await pasting;
    expect(lay.mock.lastCall?.[0]).toBe(things);
    expect([...TestBed.inject(SelectionSignalService).selectedObjects()]).toEqual([laid.identifier]);
  });

  it('lays nothing for a seat only watching', async () => {
    PeerCursor.myCursor.role = PeerRole.Guest;
    const read = vi.spyOn(shelf, 'lastCopied');
    const lay = vi.spyOn(place, 'lay');

    await hands.paste();
    await hands.bringOut(entryOf('ミナ'));

    expect(read).not.toHaveBeenCalled();
    expect(lay).not.toHaveBeenCalled();
    expect(told()).toBe('見学中は卓に物を置けません');
  });

  it('opens a room only once the reader has agreed, and for a seat that may bring one in', async () => {
    const room = entryOf('金曜の卓', { kind: 'room' });
    const open = vi.spyOn(place, 'openRoom').mockResolvedValue(true);
    const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(false);
    vi.spyOn(Network, 'peerContext', 'get').mockReturnValue({ roomName: '' } as never);
    await hands.openRoom(room);
    expect(open).not.toHaveBeenCalled();

    ask.mockResolvedValue(true);
    await hands.openRoom(room);
    expect(open).toHaveBeenCalledOnce();

    PeerCursor.myCursor.role = PeerRole.Guest;
    await hands.openRoom(room);
    expect(open).toHaveBeenCalledOnce();
  });

  it('adds a sheet only to pieces this seat may change, and makes a piece of it only where it may make one', async () => {
    const sheet = entryOf('盗賊', { kind: 'sheet' });
    const mine = piece('ミナ');
    const kept = piece('黒幕');
    kept.disclosureMode = DisclosureMode.GameMaster;
    const fillIn = vi.spyOn(place, 'fillIn').mockResolvedValue(true);
    const make = vi.spyOn(place, 'makeWith').mockResolvedValue(null);

    await hands.fillIn(sheet, [mine, kept]);
    expect(fillIn.mock.lastCall?.[2]).toEqual([mine]);
    expect(told()).toBe('「盗賊」を「ミナ」のシートに足しました');

    vi.spyOn(TestBed.inject(RolePermissionService), 'canMake').mockReturnValue(false);
    await hands.bringOut(sheet, { x: 0, y: 0, z: 0 });
    expect(make).not.toHaveBeenCalled();
  });
});
