import { TestBed } from '@angular/core/testing';
import { MinigamePurseService } from '@axe/application/minigame/minigame-purse.service';
import { SicboService } from '@axe/application/sicbo/sicbo.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { POINTS_STAKE } from '@axe/domain/minigame/minigame-stake';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { SICBO_TABLE_IDENTIFIER, SicboTable } from '@axe/domain/sicbo/sicbo-table';
import { SicboEventHandlerService } from '@axe/features/sicbo/sicbo-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

describe('SicboEventHandlerService', () => {
  let table: SicboTable;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.role = PeerRole.Player;
    table = new SicboTable(SICBO_TABLE_IDENTIFIER);
    table.initialize();
    TestBed.inject(SicboEventHandlerService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
    localStorage.clear();
  });

  it('settles this seat’s bet once the throw is shown, with no panel open', async () => {
    table.open('r1', 'dealer-peer', 1);
    TestBed.inject(SicboService).bet(
      [
        { spot: 'big', amount: 100 },
        { spot: 'triple-6', amount: 10 },
      ],
      POINTS_STAKE
    );
    table.show([4, 5, 6], 2);

    await waitFor(() => TestBed.inject(MinigamePurseService).points() === 1090);
  });

  it('settles a throw this seat called itself', async () => {
    const sicbo = TestBed.inject(SicboService);
    sicbo.shake();
    sicbo.bet([{ spot: 'small', amount: 100 }], POINTS_STAKE);
    sicbo.call(() => new Uint8Array(12).fill(0));

    await waitFor(() => TestBed.inject(MinigamePurseService).points() === 900);
  });
});
