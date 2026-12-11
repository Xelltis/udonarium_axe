import { TestBed } from '@angular/core/testing';
import { ChohanService } from '@axe/application/chohan/chohan.service';
import { ChohanPurseService } from '@axe/application/chohan/chohan-purse.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CHOHAN_TABLE_IDENTIFIER, ChohanTable } from '@axe/domain/chohan/chohan-table';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ChohanEventHandlerService } from '@axe/features/chohan/chohan-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

describe('ChohanEventHandlerService', () => {
  let table: ChohanTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.role = PeerRole.Player;
    table = new ChohanTable(CHOHAN_TABLE_IDENTIFIER);
    table.initialize();
    TestBed.inject(ChohanEventHandlerService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  it('settles this seat’s bet once the throw is shown, with no panel open', async () => {
    const chohan = TestBed.inject(ChohanService);
    table.open('r1', 'dealer-peer', 1);
    chohan.bet('han', 100, { kind: 'points' });
    table.show([1, 4], 2);

    await waitFor(() => TestBed.inject(ChohanPurseService).points() === 1100);
  });

  it('settles a throw this seat called itself', async () => {
    const chohan = TestBed.inject(ChohanService);
    chohan.shake();
    chohan.bet('cho', 100, { kind: 'points' });
    chohan.call(() => new Uint8Array([0, 0, 255, 255, 255, 255, 255, 255]));

    await waitFor(() => TestBed.inject(ChohanPurseService).points() === 1100);
  });
});
