import { TestBed } from '@angular/core/testing';
import { EngagementZoneService } from '@axe/application/tabletop/engagement-zone.service';
import { LineOfFireService } from '@axe/application/tabletop/line-of-fire.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Config } from '@axe/domain/peer/config';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const GRID = 50;

describe('LineOfFireService', () => {
  let fire: LineOfFireService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    Config.instance.zoneEnabled = true;
    const table = new GameTable();
    table.width = 30;
    table.height = 30;
    table.gridSize = GRID;
    table.initialize();
    fire = TestBed.inject(LineOfFireService);
  });

  afterEach(() => {
    Config.instance.zoneEnabled = null;
    Config.instance.zoneClearName = null;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function pieceAt(col: number, row: number, npc = false): GameCharacter {
    const piece = GameCharacter.create(npc ? '敵' : '味方', 1, '');
    piece.location = { name: 'table', x: col * GRID, y: row * GRID };
    piece.isNpc = npc;
    return piece;
  }

  it('measures a line of fire, counts an enemy standing in it, and lets a shooter with the name fire past it', () => {
    const shooter = pieceAt(0, 0);
    const target = pieceAt(10, 0, true);
    const blocker = pieceAt(5, 0, true);

    const report = fire.between(shooter, target)!;
    expect(report.distanceM).toBe(10);
    expect(report.pieces).toEqual([blocker.identifier]);

    Config.instance.zoneClearName = '精密';
    shooter.buffs.addRound('精密', '', 3);
    expect(fire.between(shooter, target)!.pieces).toEqual([]);
  });

  it('lets a shot fired into a zone from outside land on anybody in it', () => {
    const hero = pieceAt(10, 10);
    const foe = pieceAt(10, 10, true);
    TestBed.inject(EngagementZoneService).declare(hero, foe);

    expect([...fire.between(pieceAt(0, 10), foe)!.candidates].sort()).toEqual([hero.identifier, foe.identifier].sort());
  });

  it('tells nothing where the room does not play zones', () => {
    const [shooter, target] = [pieceAt(0, 0), pieceAt(10, 0, true)];
    Config.instance.zoneEnabled = false;
    expect(fire.between(shooter, target)).toBeNull();
  });
});
