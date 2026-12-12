import { TestBed } from '@angular/core/testing';
import { ChohanService } from '@axe/application/chohan/chohan.service';
import { MinigamePurseService } from '@axe/application/minigame/minigame-purse.service';
import { MinigameTableShowService } from '@axe/application/minigame/minigame-table-show.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CHOHAN_TABLE_IDENTIFIER, ChohanTable } from '@axe/domain/chohan/chohan-table';
import { Config } from '@axe/domain/peer/config';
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

    await waitFor(() => TestBed.inject(MinigamePurseService).points() === 1100);
  });

  it('settles a throw this seat called itself', async () => {
    const chohan = TestBed.inject(ChohanService);
    chohan.shake();
    chohan.bet('cho', 100, { kind: 'points' });
    chohan.call(() => new Uint8Array([0, 0, 255, 255, 255, 255, 255, 255]));

    await waitFor(() => TestBed.inject(MinigamePurseService).points() === 1100);
  });

  describe('the table floated over the play table', () => {
    function roomPlaysDice(stage: 'off' | 'frame' | 'table' | 'both'): void {
      const config = new Config('Config');
      config.initialize();
      config.diceStage = stage;
    }

    it('floats as the cup is lifted off a round this screen saw go down, where the room plays dice on the table', async () => {
      roomPlaysDice('both');
      const show = TestBed.inject(MinigameTableShowService);
      table.open('r1', 'dealer-peer', 1);
      await waitFor(() => table.currentPhase === 'open');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(show.shown()).toBeNull();

      table.show([1, 4], 2);
      await waitFor(() => show.roundOf('chohan') === 'r1');
      show.hide();
    });

    it('stays off the play table where the room plays its dice in the frames alone', async () => {
      roomPlaysDice('frame');
      const show = TestBed.inject(MinigameTableShowService);
      table.open('r1', 'dealer-peer', 1);
      await new Promise((resolve) => setTimeout(resolve, 0));
      table.show([1, 4], 2);
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(show.shown()).toBeNull();
    });

    it('floats a throw once, not again as the table changes while it lies shown', async () => {
      roomPlaysDice('table');
      const show = TestBed.inject(MinigameTableShowService);
      table.open('r1', 'dealer-peer', 1);
      await new Promise((resolve) => setTimeout(resolve, 0));
      table.show([1, 4], 2);
      await waitFor(() => show.shown() !== null);
      show.hide();

      table.changedAt = 3;
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(show.shown()).toBeNull();
    });
  });
});
