import { TestBed } from '@angular/core/testing';
import { MinigamePurseService } from '@axe/application/minigame/minigame-purse.service';
import { MinigameTableShowService } from '@axe/application/minigame/minigame-table-show.service';
import { SicboService } from '@axe/application/sicbo/sicbo.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { POINTS_STAKE } from '@axe/domain/minigame/minigame-stake';
import { Config } from '@axe/domain/peer/config';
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

  describe('the table floated over the play table', () => {
    function roomPlaysDice(stage: 'off' | 'frame' | 'table' | 'both'): void {
      const config = new Config('Config');
      config.initialize();
      config.diceStage = stage;
    }

    it('floats as the cover is lifted off a round this screen saw go down, where the room plays dice on the table', async () => {
      roomPlaysDice('table');
      const show = TestBed.inject(MinigameTableShowService);
      table.open('r1', 'dealer-peer', 1);
      await waitFor(() => table.currentPhase === 'open');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(show.shown()).toBeNull();

      table.show([2, 3, 4], 2);
      await waitFor(() => show.roundOf('sicbo') === 'r1');
      show.hide();
    });

    it('stays off the play table where the room plays its dice in the frames alone', async () => {
      roomPlaysDice('frame');
      const show = TestBed.inject(MinigameTableShowService);
      table.open('r1', 'dealer-peer', 1);
      await new Promise((resolve) => setTimeout(resolve, 0));
      table.show([2, 3, 4], 2);
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(show.shown()).toBeNull();
    });
  });
});
