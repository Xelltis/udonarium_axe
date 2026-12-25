import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ShelfService } from '@axe/application/shelf/shelf.service';
import { HeldPieceService } from '@axe/application/tabletop/held-piece.service';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { emitShelfDropped } from '@axe/core/event/domain-events';
import type { ShelfEntry } from '@axe/core/storage/shelf-store';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { ShelfEventHandlerService } from '@axe/features/shelf/shelf-event-handler.service';
import { ShelfHandsService } from '@axe/features/shelf/shelf-hands.service';
import { ShelfPanelComponent } from '@axe/features/shelf/shelf-panel.component';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function entry(name: string, extra: Partial<ShelfEntry> = {}): ShelfEntry {
  return {
    id: name,
    kind: 'piece',
    name,
    folder: '',
    tag: 'character',
    savedAt: 1,
    textBytes: 512,
    assets: [],
    ...extra,
  };
}

describe('ShelfPanelComponent', () => {
  let fixture: ComponentFixture<ShelfPanelComponent>;
  let shelf: ShelfService;
  let hands: ShelfHandsService;
  const entries = signal<readonly ShelfEntry[]>([]);
  const usable = signal<boolean | null>(true);
  const root = () => fixture.nativeElement as HTMLElement;
  const find = <T extends HTMLElement>(testId: string) => root().querySelector<T>(`[data-testid="${testId}"]`);
  const cards = () => Array.from(root().querySelectorAll<HTMLElement>('[data-testid="shelf-card"]'));

  async function press(element: HTMLElement | null, type = 'click'): Promise<void> {
    element!.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    await fixture.whenStable();
  }

  beforeEach(async () => {
    entries.set([]);
    usable.set(true);
    TestBed.configureTestingModule({ imports: [ShelfPanelComponent], providers: [...TEST_PROVIDERS] });
    beMyself('me');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    shelf = TestBed.inject(ShelfService);
    hands = TestBed.inject(ShelfHandsService);
    vi.spyOn(shelf, 'load').mockResolvedValue();
    Object.assign(shelf, { entries, isUsable: usable });
    fixture = TestBed.createComponent(ShelfPanelComponent);
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.inject(SelectionSignalService).clearSelection();
    TestBed.inject(SelectionSignalService).selectedObject.set(null);
    TestBed.inject(PlacingService).disarm();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('lists each kind under its own heading, by folder, finds by words, and says how much is used', async () => {
    entries.set([
      entry('ミナ', { folder: '自分のPC' }),
      entry('ゴブリン'),
      entry('岩', { kind: 'thing', tag: 'terrain' }),
    ]);
    await fixture.whenStable();
    expect(cards().map((card) => card.textContent)).toEqual([
      expect.stringContaining('ゴブリン'),
      expect.stringContaining('ミナ'),
    ]);
    expect(find('shelf-list')?.textContent).toContain('自分のPC');
    expect(find('shelf-usage')?.textContent).toContain('3点・1.5 KB');

    const words = root().querySelector<HTMLInputElement>('input[name="shelf-words"]')!;
    words.value = 'みなし';
    words.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(cards()).toHaveLength(0);
    expect(find('shelf-list')?.textContent).toContain('見つかりませんでした');

    words.value = '';
    words.dispatchEvent(new Event('input'));
    await press(find('shelf-tab-thing'));
    expect(cards()[0].textContent).toContain('地形');
  });

  it('holds the piece picked ready for the next press on the table, which lays it there', async () => {
    entries.set([entry('ミナ')]);
    await fixture.whenStable();
    await press(cards()[0]);
    await press(find('shelf-bring-out'));

    const armed = TestBed.inject(PlacingService).armed()!;
    expect(armed.name).toBe('ミナ');
    const bringOut = vi.spyOn(hands, 'bringOut').mockResolvedValue();
    armed.make({ x: 1, y: 2, z: 0 });
    expect(bringOut).toHaveBeenCalledWith(entries()[0], { x: 1, y: 2, z: 0 });
  });

  it('goes out of the way of the press on the table on a small screen alone', async () => {
    const close = vi
      .spyOn(fixture.debugElement.injector.get(PanelService), 'close')
      .mockImplementation(() => undefined);
    const small = signal(false);
    Object.assign(TestBed.inject(MobileLayoutService), { isActive: small });
    entries.set([entry('ミナ')]);
    await fixture.whenStable();
    await press(cards()[0]);
    await press(find('shelf-bring-out'));
    expect(close).not.toHaveBeenCalled();

    TestBed.inject(PlacingService).disarm();
    small.set(true);
    await press(find('shelf-bring-out'));
    expect(close).toHaveBeenCalledOnce();
  });

  it('takes the place of the picked piece with the one piece picked out on the table, and with none of several', async () => {
    entries.set([entry('ミナ')]);
    const mina = GameCharacter.create('ミナ改', 1, '');
    const akira = GameCharacter.create('アキラ', 1, '');
    const selection = TestBed.inject(SelectionSignalService);
    selection.replaceSelection([mina.identifier]);
    await fixture.whenStable();
    await press(cards()[0]);
    const update = vi.spyOn(hands, 'update').mockResolvedValue();
    expect(find('shelf-update')?.textContent).toContain('卓の「ミナ改」で更新');
    await press(find('shelf-update'));
    expect(update).toHaveBeenCalledWith(entries()[0], mina);

    selection.replaceSelection([mina.identifier, akira.identifier]);
    await fixture.whenStable();
    expect(find<HTMLButtonElement>('shelf-update')?.disabled).toBe(true);
  });

  it('renames and files the thing picked, and takes it off with a way to put it back', async () => {
    entries.set([entry('ミナ')]);
    await fixture.whenStable();
    await press(cards()[0]);
    const change = vi.spyOn(shelf, 'change').mockResolvedValue(true);
    const write = async (name: string, value: string) => {
      const field = root().querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
      field.value = value;
      field.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    await write('shelf-name', ' ミナ Lv2 ');
    await write('shelf-folder', '自分のPC');
    expect(change.mock.calls.map(([, to]) => to)).toEqual([{ name: 'ミナ Lv2' }, { folder: '自分のPC' }]);

    const show = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => undefined);
    vi.spyOn(shelf, 'takeOff').mockResolvedValue(true);
    const putBack = vi.spyOn(shelf, 'putBack').mockResolvedValue(true);
    await press(find('shelf-remove'));
    await vi.waitFor(() => expect(show).toHaveBeenCalled());
    show.mock.lastCall![1]!.action!.run();
    expect(putBack).toHaveBeenCalledWith(entries()[0]);
  });

  it('puts the sheet of the piece picked out by, and the room under the name given', async () => {
    const mina = GameCharacter.create('ミナ', 1, '');
    TestBed.inject(SelectionSignalService).replaceSelection([mina.identifier]);
    const keepSheet = vi.spyOn(hands, 'keepSheet').mockResolvedValue();
    const keepRoom = vi.spyOn(hands, 'keepRoom').mockResolvedValue();

    await press(find('shelf-tab-sheet'));
    await press(find('shelf-keep-chosen'));
    expect(keepSheet).toHaveBeenCalledWith(mina.detailDataElement, 'ミナ', true);

    await press(find('shelf-tab-room'));
    const name = root().querySelector<HTMLInputElement>('input[name="shelf-room-name"]')!;
    name.value = '金曜の卓';
    name.dispatchEvent(new Event('input'));
    await press(find('shelf-keep-room'));
    expect(keepRoom).toHaveBeenCalledWith('金曜の卓', undefined);
  });

  it('shows where to let go of a thing while one is carried on the table', async () => {
    expect(find('shelf-drop-hint')).toBeNull();
    const held = { identifier: 'x', x: 0, y: 0, widthPx: 1, heightPx: 1, altitude: 0, gridSize: 50, liftable: true };
    TestBed.inject(HeldPieceService).take(held);
    await fixture.whenStable();
    expect(find('shelf-drop-hint')).not.toBeNull();
    TestBed.inject(HeldPieceService).letGo();
  });

  it('says what to do instead where the browser keeps nothing', async () => {
    usable.set(false);
    await fixture.whenStable();
    expect(find('shelf-unusable')?.textContent).toContain('ファイルに書き出してください');
    expect(find('shelf-list')).toBeNull();
  });

  it('opens on a zip of a whole shelf dropped on the page, and says how much of it went on', async () => {
    TestBed.inject(ShelfEventHandlerService);
    const show = vi.spyOn(TestBed.inject(RoomPanelService), 'show').mockImplementation(() => undefined as never);
    const said = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => undefined);
    const readIn = vi.spyOn(shelf, 'readIn').mockResolvedValue(3);
    const zip = [{ name: 'shelf.json', type: '', blob: new Blob() }];
    emitShelfDropped({ entries: zip });
    await fixture.whenStable();

    expect(show).toHaveBeenCalledWith('shelf');
    expect(readIn).toHaveBeenCalledWith(zip);
    await vi.waitFor(() => expect(said).toHaveBeenCalledWith('3点を棚に読み込みました'));
  });
});
