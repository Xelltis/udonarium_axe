import { TestBed } from '@angular/core/testing';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { localDispatch } from '@axe/core/network/network-messaging';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { SafetyLinesEventHandlerService } from '@axe/features/safety/safety-lines-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SafetyLinesEventHandlerService', () => {
  let shown: ReturnType<typeof vi.spyOn>;
  let opened: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    vi.spyOn(PeerCursor, 'findByPeerId').mockImplementation(
      (peerId) => ({ peerId, isGameMaster: peerId === 'gm-peer' }) as unknown as PeerCursor
    );
    shown = vi.spyOn(TestBed.inject(SnackbarService), 'show');
    opened = vi.spyOn(TestBed.inject(RoomPanelService), 'show').mockImplementation(() => undefined as never);
    TestBed.inject(SafetyLinesEventHandlerService);
  });

  afterEach(() => vi.restoreAllMocks());

  it('tells the reader to read the lines, and opens them only once they press', () => {
    localDispatch('SAFETY_LINES_ASKED', {}, 'gm-peer');

    expect(opened).not.toHaveBeenCalled();
    TestBed.inject(SnackbarService).runAction();
    expect(opened).toHaveBeenCalledWith('safety');
  });

  it('passes over the word of anybody but the game master', () => {
    localDispatch('SAFETY_LINES_ASKED', {}, 'player-peer');

    expect(shown).not.toHaveBeenCalled();
  });
});
