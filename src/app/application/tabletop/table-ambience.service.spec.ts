import { TestBed } from '@angular/core/testing';
import { TableAmbienceService } from '@axe/application/tabletop/table-ambience.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { VisionType } from '@axe/domain/tabletop/vision-types';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const GRID = 50;

function sitAs(userId: string, role: PeerRole): void {
  const cursor = new PeerCursor();
  cursor.userId = userId;
  cursor.role = role;
  cursor.initialize();
  PeerCursor.myCursor = cursor;
}

describe('the looks laid over the ground, as a seat is allowed to see them', () => {
  let service: TableAmbienceService;
  let table: GameTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 20;
    table.height = 20;
    table.gridSize = GRID;
    table.darknessEnabled = true;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    service = TestBed.inject(TableAmbienceService);
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function lookAt(col: number, row: number, width: number, shownTo: string): TableAmbience {
    const look = TableAmbience.create('lava', 'lava', width, 1);
    look.shownTo = shownTo;
    look.location = { name: 'table', x: col * GRID, y: row * GRID };
    table.appendChild(look);
    return look;
  }

  /** A piece of this reader's with eyes that reach a few cells into the dark. */
  function heroAt(col: number, row: number): GameCharacter {
    const hero = GameCharacter.create('英雄', 1, '');
    hero.owner = 'p1';
    hero.visionType = VisionType.DARKVISION;
    hero.visionRange = 4;
    hero.location = { name: 'table', x: col * GRID, y: row * GRID };
    return hero;
  }

  it('shows a look laid for the room wherever it lies while there is no fog', () => {
    sitAs('p1', PeerRole.Player);
    heroAt(2, 2);
    const far = lookAt(15, 15, 1, 'room');

    expect(service.shown()).toEqual([far]);
  });

  it('keeps a look from a reader while the fog lies over all of it, and shows it whole once any of it is reached', () => {
    table.fogEnabled = true;
    sitAs('p1', PeerRole.Player);
    heroAt(2, 2);
    const far = lookAt(15, 15, 1, 'room');
    const edge = lookAt(5, 2, 6, 'room');
    const ahead = lookAt(15, 12, 1, 'sight');

    expect(service.shown()).toEqual([edge]);

    sitAs('gm', PeerRole.GameMaster);
    expect(service.shown()).toEqual([far, edge, ahead]);
  });

  it('keeps a look laid for those whose eyes reach it from a reader whose eyes do not, and for the master alone from everybody else', () => {
    sitAs('p1', PeerRole.Player);
    heroAt(2, 2);
    const near = lookAt(3, 2, 1, 'sight');
    lookAt(15, 15, 1, 'sight');
    lookAt(2, 3, 1, 'master');

    expect(service.shown()).toEqual([near]);
  });
});
