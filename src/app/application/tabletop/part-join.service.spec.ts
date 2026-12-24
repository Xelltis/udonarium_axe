import { TestBed } from '@angular/core/testing';
import { PartJoinService } from '@axe/application/tabletop/part-join.service';
import { PiecePartsService } from '@axe/application/tabletop/piece-parts.service';
import { RideService } from '@axe/application/tabletop/ride.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { lazyLoadsSettled } from '@axe/core/util/lazy-loads';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const GRID = 50;

describe('PartJoinService', () => {
  let join: PartJoinService;
  let parts: PiecePartsService;
  let ride: RideService;
  let snackbar: SnackbarService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const table = new GameTable();
    table.gridSize = GRID;
    table.initialize();
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    join = TestBed.inject(PartJoinService);
    parts = TestBed.inject(PiecePartsService);
    ride = TestBed.inject(RideService);
    snackbar = TestBed.inject(SnackbarService);
  });

  afterEach(() => {
    snackbar.dismiss();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function pieceAt(name: string, col: number, row: number): GameCharacter {
    const piece = GameCharacter.create(name, 1, '');
    piece.location = { name: 'table', x: col * GRID, y: row * GRID };
    return piece;
  }

  it('makes every piece given that may be one a part of the body, and gives those', () => {
    const [body, head, arm, horse] = [
      pieceAt('竜', 5, 5),
      pieceAt('頭', 1, 1),
      pieceAt('腕', 2, 2),
      pieceAt('馬', 3, 3),
    ];
    pieceAt('騎士', 3, 3).ridingOn = horse.identifier;
    horse.mountable = '1';

    expect(join.join([head, arm, horse], body)).toEqual([head, arm]);
    expect(parts.partsOf(body)).toEqual([head, arm]);
    expect(snackbar.current()).toBeNull();
  });

  it('says whose look it let go of, and puts them all back at the press', () => {
    const [body, head, arm] = [pieceAt('竜', 5, 5), pieceAt('頭', 1, 1), pieceAt('腕', 2, 2)];
    head.partLayer = 'laid';
    arm.partMask = 'painted';

    join.join([head, arm], body);
    expect([head.partLayer, arm.partMask]).toEqual(['', '']);
    expect(snackbar.current()?.action).toBeDefined();

    snackbar.runAction();
    expect([head.partLayer, arm.partMask]).toEqual(['laid', 'painted']);
  });

  describe('a piece put down on another', () => {
    it('is offered to be made a part where that one has parts already, and is made one at the press', async () => {
      const [body, head, tail] = [pieceAt('竜', 5, 5), pieceAt('頭', 1, 1), pieceAt('尾', 5, 5)];
      join.join([head], body);

      ride.offerStoodOn(tail);
      await lazyLoadsSettled();
      expect(snackbar.current()?.action).toBeDefined();
      expect(parts.partsOf(body)).toEqual([head]);

      snackbar.runAction();
      expect(parts.partsOf(body)).toEqual([head, tail]);
    });

    it('is offered nothing on a piece with no parts, nor beside one that has some', async () => {
      const [body, head] = [pieceAt('竜', 5, 5), pieceAt('頭', 1, 1)];
      ride.offerStoodOn(pieceAt('村人', 5, 5));
      join.join([head], body);
      ride.offerStoodOn(pieceAt('盗賊', 9, 9));
      await lazyLoadsSettled();

      expect(snackbar.current()).toBeNull();
    });

    it('is offered the seat rather than being a part, on a mount that has parts', async () => {
      const [mount, saddle, rider] = [pieceAt('竜', 5, 5), pieceAt('鞍', 1, 1), pieceAt('騎士', 5, 5)];
      mount.mountable = '1';
      join.join([saddle], mount);

      ride.offerStoodOn(rider);
      await lazyLoadsSettled();
      snackbar.runAction();

      expect(ride.mountOf(rider)).toBe(mount);
    });
  });
});
