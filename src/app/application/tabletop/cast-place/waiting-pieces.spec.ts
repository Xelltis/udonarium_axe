import { TestBed } from '@angular/core/testing';
import { BattleLaunchService } from '@axe/application/battle/battle-launch.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { WhiteBoardService } from '@axe/application/tabletop/white-board.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION, waitsOutOfSight } from '@axe/domain/tabletop/board-switch/concealed-place';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { moveGridOf } from '@axe/domain/tabletop/move/move-grid';
import { occupiedCells } from '@axe/domain/tabletop/move/occupied-cells';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { CAST_CELL, type CastPlaceRoom, castPlaceRoom } from '@axe/testing/cast-place-room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('a piece waiting on a bench', () => {
  let room: CastPlaceRoom;

  /** A piece on a bench only the master sees, kept out of sight of the rest there. */
  const hiddenOn = (bench: WhiteBoard): GameCharacter => {
    bench.benchSeenBy = 'gm';
    const piece = room.piece('hidden', 0, 21, 1, bench);
    piece.location = { ...piece.location, name: CONCEALED_LOCATION };
    return piece;
  };

  const becomePlayer = () => room.seat(PeerRole.Player);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    room = castPlaceRoom();
  });

  afterEach(() => room.leave());

  it('takes up no ground of the map', () => {
    const bench = room.place('bench', 0, 10, 6);
    const [stands, waits] = [room.piece('stands', 3, 3), room.piece('waits', 0, 10, 1, bench)];
    const grid = moveGridOf(room.table);

    const taken = occupiedCells(grid, [stands, waits], '');

    expect(Array.from({ length: taken.count }, (_, cell) => cell).filter((cell) => taken.get(cell))).toEqual([
      3 * 20 + 3,
    ]);
  });

  it('is brought onto the bench and off it with what it goes with', () => {
    const bench = room.place('bench', 0, 21, 6);
    const mount = room.piece('mount', 0, 21, 2, bench);
    mount.mountable = '1';
    const rider = room.piece('rider', 5, 5);
    rider.ridingOn = mount.identifier;
    const links = TestBed.inject(PieceLinksService);

    links.carryBound(mount);
    expect(rider.location.bench).toBe(bench.identifier);

    mount.location = { name: CONCEALED_LOCATION, x: 0, y: 0, bench: bench.identifier };
    links.carryBound(mount);
    expect(waitsOutOfSight(rider)).toBe(true);

    mount.location = { name: 'table', x: 0, y: 0 };
    links.carryBound(mount);
    expect(rider.location).toEqual({ name: 'table', x: CAST_CELL / 2, y: CAST_CELL / 2 });
  });

  it('is among the things on the board, and stays where it is as it is taken off it', () => {
    const bench = room.place('bench', 0, 21, 6);
    const [waits, hidden] = [room.piece('waits', 1, 21, 1, bench), hiddenOn(bench)];
    const boards = TestBed.inject(WhiteBoardService);

    expect(boards.standingOn(bench)).toEqual([waits, hidden]);
    boards.takeOff(bench, waits);
    boards.takeOff(bench, hidden);

    expect(waits.location).toEqual({ name: 'table', x: CAST_CELL, y: 21 * CAST_CELL });
    expect(hidden.location).toEqual({ name: CONCEALED_LOCATION, x: 0, y: 21 * CAST_CELL });
  });

  it('takes no turn, and takes its place in the round again as it comes into the scene', () => {
    const bench = room.place('bench', 0, 21, 6);
    const [stands, waits] = [room.piece('stands', 3, 3), room.piece('waits', 0, 21, 1, bench)];
    const taking = () => {
      TestBed.tick();
      return new Set(TestBed.inject(TurnOrderService).orderedCharacters());
    };
    expect(taking()).toEqual(new Set([stands]));

    waits.location = { name: 'table', x: 4 * CAST_CELL, y: 3 * CAST_CELL };
    TestBed.inject(ObjectChangeService).notifyChanged(waits.identifier);

    expect(taking()).toEqual(new Set([stands, waits]));
  });

  it('stands in no lineup of the fight', () => {
    const bench = room.place('bench', 0, 21, 6);
    const [stands, waits] = [room.piece('stands', 3, 3), room.piece('waits', 0, 21, 1, bench)];
    stands.battleSide = 'left';
    waits.battleSide = 'right';

    const lineup = TestBed.inject(BattleLaunchService).lineup();

    expect(lineup.map(({ identifier }) => identifier)).toEqual([stands.identifier]);
  });

  it('takes no aim and no effect', () => {
    const bench = room.place('bench', 0, 21, 6);
    const [stands, waits] = [room.piece('stands', 3, 3), room.piece('waits', 0, 21, 1, bench)];
    const targets = TestBed.inject(PieceTargetService);
    targets.toggle(stands);
    targets.toggle(waits);
    expect([stands.targeted, waits.targeted]).toEqual([true, false]);

    const preset = new EffectPreset();
    preset.initialize();
    const casting = TestBed.inject(EffectTargetingService);
    casting.begin(preset);
    const picks = [casting.canPick(stands.identifier), casting.canPick(waits.identifier)];
    casting.cancel();
    preset.destroy();

    expect(picks).toEqual([true, false]);
  });

  describe('on a bench only the master sees', () => {
    it('is on the table for the master, as the bench is, and for nobody else', () => {
      const bench = room.place('bench', 0, 21, 6);
      const open = room.place('bench', 0, 24, 6);
      const hidden = hiddenOn(bench);
      const tabletop = TestBed.inject(TabletopService);
      expect(tabletop.characters).toContain(hidden);
      expect(tabletop.whiteBoards).toEqual([bench, open]);

      becomePlayer();

      expect(tabletop.characters).not.toContain(hidden);
      expect(tabletop.whiteBoards).toEqual([open]);
    });

    it('is seen by the master alone', () => {
      const bench = room.place('bench', 0, 21, 6);
      const hidden = hiddenOn(bench);
      const vision = TestBed.inject(VisionService);
      const seen = () => [vision.isTokenVisible(hidden), vision.isBoardShown(bench)];
      expect(seen()).toEqual([true, true]);

      becomePlayer();
      expect(seen()).toEqual([false, false]);
    });

    it('is not listed among what the master put out of sight by hand, and is once it is', () => {
      const bench = room.place('bench', 0, 21, 6);
      const hidden = hiddenOn(bench);
      const concealment = TestBed.inject(ConcealmentService);
      expect(concealment.concealed()).not.toContain(hidden);

      const waits = room.piece('waits', 1, 21, 1, bench);
      concealment.conceal(waits);

      expect(waits.location).toEqual({ name: CONCEALED_LOCATION, x: CAST_CELL, y: 21 * CAST_CELL });
      expect(concealment.concealed()).toContain(waits);
    });
  });

  describe('with another table in view', () => {
    let other: GameTable;

    beforeEach(() => {
      other = new GameTable();
      other.width = 10;
      other.height = 10;
      other.gridSize = CAST_CELL;
      other.initialize();
    });

    afterEach(() => other.destroy());

    it('is not on that one', () => {
      const bench = room.place('bench', 0, 21, 6);
      const [waits, stands] = [room.piece('waits', 0, 21, 1, bench), room.piece('stands', 3, 3)];
      TableSelecter.instance.viewTableIdentifier = other.identifier;

      const { characters } = TestBed.inject(TabletopService);

      expect([characters.includes(waits), characters.includes(stands)]).toEqual([false, true]);
    });

    it('keeps its cell as the table its bench is of is ruled anew, and not as the other is', () => {
      const bench = room.place('bench', 0, 21, 6);
      const [waits, stands] = [room.piece('waits', 2, 21, 1, bench), room.piece('stands', 3, 3)];
      TableSelecter.instance.viewTableIdentifier = other.identifier;
      const tabletop = TestBed.inject(TabletopService);

      tabletop.changeCellSize(other, 100);
      expect([waits.location.x, stands.location.x]).toEqual([2 * CAST_CELL, 3 * 100]);

      tabletop.changeCellSize(room.table, 100);
      expect([waits.location.x, waits.location.y, stands.location.x]).toEqual([200, 2100, 300]);
    });
  });
});
