import { TestBed } from '@angular/core/testing';
import { objectChanged$ } from '@axe/core/sync/object-event-extension';
import { lazyLoadsSettled } from '@axe/core/util/lazy-loads';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { CastPlaceEventHandlerService } from '@axe/features/tabletop/cast-place/cast-place-event-handler.service';
import { type CastPlaceRoom, castPlaceRoom } from '@axe/testing/cast-place-room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('CastPlaceEventHandlerService', () => {
  let room: CastPlaceRoom;

  const tell = (board: WhiteBoard) =>
    objectChanged$.emit({ identifier: board.identifier, aliasName: board.aliasName, isSendFromSelf: true });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    room = castPlaceRoom();
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor!]);
  });

  afterEach(() => room.leave());

  it('has a bench already in the room looked after', async () => {
    const bench = room.place('bench', 0, 21, 6);
    const [a, b] = [room.piece('a', 0, 21, 1, bench), room.piece('b', 1, 21, 1, bench)];
    TestBed.inject(CastPlaceEventHandlerService);
    await lazyLoadsSettled();

    a.setLocation('common');
    objectChanged$.emit({ identifier: a.identifier, aliasName: a.aliasName, isSendFromSelf: true });

    await vi.waitFor(() => expect(room.cellOf(b)).toEqual([0, 21]));
  });

  it('waits for the first place in a room with none, whatever other boards there are', async () => {
    const get = vi.spyOn(TestBed.inject(CastPlaceEventHandlerService) as unknown as { watch(): void }, 'watch');
    const board = WhiteBoard.create('notes', 4, 3, 0.8);
    room.table.appendChild(board);

    tell(board);
    expect(get).not.toHaveBeenCalled();

    const bench = room.place('bench', 0, 21, 6);
    tell(bench);
    tell(bench);
    expect(get).toHaveBeenCalledTimes(1);
    await lazyLoadsSettled();
  });
});
