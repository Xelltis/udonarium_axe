import { TestBed } from '@angular/core/testing';
import { ReplayStateService } from '@axe/application/replay/replay-state.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { FaintConcealedService } from '@axe/application/tabletop/faint-concealed.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('FaintConcealedService', () => {
  let table: GameTable;
  let other: GameTable;
  let concealment: ConcealmentService;
  let faint: FaintConcealedService;

  function newTable(): GameTable {
    const made = new GameTable();
    made.width = 10;
    made.height = 10;
    made.gridSize = 50;
    made.initialize();
    return made;
  }

  function wallOn(on: GameTable, name: string): Terrain {
    const wall = Terrain.create(name, 1, 1, 2, '', '');
    wall.location = { name: 'table', x: 100, y: 150 } as never;
    on.appendChild(wall);
    return wall;
  }

  function goblin(owner = ''): GameCharacter {
    const piece = GameCharacter.create('ゴブリン', 1, '');
    piece.location = { name: 'table', x: 200, y: 250 } as never;
    piece.owner = owner;
    return piece;
  }

  function seatAs(role: PeerRole, userId: string): void {
    const me = PeerCursor.createMyCursor();
    me.role = role;
    me.userId = userId;
  }

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.pieceOverlay);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    seatAs(PeerRole.GameMaster, 'master');
    table = newTable();
    other = newTable();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    concealment = TestBed.inject(ConcealmentService);
    faint = TestBed.inject(FaintConcealedService);
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.pieceOverlay);
    PeerCursor.myCursor = null!;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('draws faint for the master what was put out of sight on the table in view, and every piece put out of sight', () => {
    const wall = wallOn(table, '隠し扉');
    const elsewhere = wallOn(other, '別の卓の扉');
    const piece = goblin();
    const shown = goblin();
    for (const thing of [wall, elsewhere, piece]) concealment.conceal(thing);

    expect(faint.things()).toEqual(expect.arrayContaining([wall, piece]));
    expect(faint.things()).not.toContain(elsewhere);
    expect(faint.things()).not.toContain(shown);
    expect(faint.terrains()).toEqual([wall]);
    expect(faint.characters()).toEqual([piece]);
    expect(faint.isFaint(wall.identifier)).toBe(true);
    expect(faint.isFaint(shown.identifier)).toBe(false);
  });

  it('draws faint for a player only what of theirs was put out of sight', () => {
    const own = goblin('player');
    const others = goblin('someone');
    const wall = wallOn(table, '隠し扉');
    for (const thing of [own, others, wall]) concealment.conceal(thing);

    seatAs(PeerRole.Player, 'player');

    expect(faint.things()).toEqual([own]);
  });

  it('draws nothing faint while the seat hides it, while the master looks as a player would, or while a recording’s board is shown', () => {
    const wall = wallOn(table, '隠し扉');
    concealment.conceal(wall);
    const vision = TestBed.inject(VisionService);
    const overlay = TestBed.inject(PieceOverlayPreferenceService);
    const boardMode = TestBed.inject(ReplayStateService).playbackSignals().boardMode;
    expect(faint.things()).toEqual([wall]);

    overlay.toggleFaintConcealed();
    expect(faint.things()).toEqual([]);
    overlay.toggleFaintConcealed();

    vision.previewAsUserId.set('player');
    expect(faint.things()).toEqual([]);
    vision.previewAsUserId.set(null);

    boardMode.set(true);
    expect(faint.things()).toEqual([]);
    boardMode.set(false);

    expect(faint.things()).toEqual([wall]);
  });

  it('follows what is put out of sight and brought back, and the table in view', async () => {
    const wall = wallOn(table, '隠し扉');
    const elsewhere = wallOn(other, '別の卓の扉');
    concealment.conceal(elsewhere);
    await Promise.resolve();
    expect(faint.things()).toEqual([]);

    concealment.conceal(wall);
    await Promise.resolve();
    expect(faint.things()).toEqual([wall]);

    TableSelecter.instance.viewTableIdentifier = other.identifier;
    await Promise.resolve();
    expect(faint.things()).toEqual([elsewhere]);

    concealment.reveal(elsewhere);
    await Promise.resolve();
    expect(faint.things()).toEqual([]);
  });
});
