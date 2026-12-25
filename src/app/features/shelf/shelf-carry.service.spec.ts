import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ShelfService } from '@axe/application/shelf/shelf.service';
import { HeldPieceService } from '@axe/application/tabletop/held-piece.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import type { ShelfEntry } from '@axe/core/storage/shelf-store';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { SHELF_DRAG_TYPE, ShelfCarryService } from '@axe/features/shelf/shelf-carry.service';
import { ShelfHandsService } from '@axe/features/shelf/shelf-hands.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function entry(id: string, kind: ShelfEntry['kind']): ShelfEntry {
  return { id, kind, name: id, folder: '', tag: '', savedAt: 1, textBytes: 1, assets: [] };
}

describe('ShelfCarryService', () => {
  let hands: ShelfHandsService;
  let page: HTMLElement;
  let under: Element | null;
  const entries = [entry('piece', 'piece'), entry('sheet', 'sheet'), entry('room', 'room')];

  function drop(id: string, target: Element | null): Event {
    under = target;
    const event = new Event('drop', { cancelable: true });
    const dataTransfer = { getData: (type: string) => (type === SHELF_DRAG_TYPE ? id : '') };
    document.dispatchEvent(Object.assign(event, { dataTransfer, clientX: 10, clientY: 20 }));
    return event;
  }

  beforeEach(() => {
    page = document.createElement('div');
    page.innerHTML = '<div id="app-table-layer"><i></i></div><div data-shelf-catch><b></b></div><p></p>';
    document.body.append(page);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS, ShelfCarryService] });
    Object.assign(TestBed.inject(ShelfService), { entries: signal(entries) });
    hands = TestBed.inject(ShelfHandsService);
    for (const method of ['bringOut', 'fillIn', 'openRoom', 'keep'] as const) {
      vi.spyOn(hands, method).mockResolvedValue();
    }
    vi.spyOn(document, 'elementFromPoint').mockImplementation(() => under);
    vi.spyOn(TestBed.inject(TablePickService), 'landingAt').mockReturnValue({ x: 100, y: 200, z: 0 });
    TestBed.inject(ShelfCarryService);
  });

  afterEach(() => {
    TestBed.inject(HeldPieceService).letGo();
    TestBed.inject(SelectionSignalService).clearSelection();
    vi.useRealTimers();
    vi.restoreAllMocks();
    page.remove();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  const table = () => page.querySelector('i');

  it('lays a card dropped on the table where it is let go of, and nothing dropped elsewhere', () => {
    expect(drop('piece', page.querySelector('p')).defaultPrevented).toBe(false);
    expect(hands.bringOut).not.toHaveBeenCalled();

    expect(drop('piece', table()).defaultPrevented).toBe(true);
    expect(hands.bringOut).toHaveBeenCalledWith(entries[0], expect.objectContaining({ z: 0 }));
    expect(drop('gone', table())).toBeTruthy();
    expect(hands.bringOut).toHaveBeenCalledOnce();
  });

  it('adds a sheet to the piece it is dropped on, makes a piece of it on the bare table, and opens a room', () => {
    const mina = GameCharacter.create('ミナ', 1, '');
    const pressed = vi.spyOn(TestBed.inject(TablePickService), 'pressedAt');
    pressed.mockReturnValue({ target: { id: mina.identifier } } as never);
    drop('sheet', table());
    expect(hands.fillIn).toHaveBeenCalledWith(entries[1], [mina]);

    pressed.mockReturnValue(null);
    drop('sheet', table());
    expect(hands.bringOut).toHaveBeenCalledWith(entries[1], expect.anything());

    drop('room', table());
    expect(hands.openRoom).toHaveBeenCalledWith(entries[2]);
  });

  it('puts what is carried off the table and let go of over the shelf on it, back where it stood first', () => {
    vi.useFakeTimers();
    const mina = GameCharacter.create('ミナ', 1, '');
    const akira = GameCharacter.create('アキラ', 1, '');
    const putBack = vi.fn<() => void>();
    vi.spyOn(TestBed.inject(TableHistoryService), 'takingBack').mockReturnValue(putBack);
    const release = (target: Element | null) => {
      under = target;
      window.dispatchEvent(new Event('pointerup'));
      vi.advanceTimersByTime(1000);
    };
    release(page.querySelector('b'));
    expect(hands.keep).not.toHaveBeenCalled();

    const held = { x: 0, y: 0, widthPx: 1, heightPx: 1, altitude: 0, gridSize: 50, liftable: true };
    TestBed.inject(HeldPieceService).take({ identifier: mina.identifier, ...held });
    release(table());
    expect(hands.keep).not.toHaveBeenCalled();

    release(page.querySelector('b'));
    expect(putBack).toHaveBeenCalledOnce();
    expect(hands.keep).toHaveBeenCalledWith([mina]);

    TestBed.inject(SelectionSignalService).replaceSelection([mina.identifier, akira.identifier]);
    release(page.querySelector('b'));
    expect(hands.keep).toHaveBeenLastCalledWith([mina, akira]);
  });
});
