import { TestBed } from '@angular/core/testing';
import { GroundService } from '@axe/application/tabletop/ground.service';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { groundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import { FLAT_GROUND } from '@axe/domain/tabletop/ground/ground-surface';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { TableBackgroundLayer } from '@axe/domain/tabletop/table-background-layer';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { dabGroundInView } from '@axe/testing/dab-ground';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const GRID = 50;

describe('GroundService', () => {
  let ground: GroundService;
  let table: GameTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 20;
    table.height = 20;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    ground = TestBed.inject(GroundService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('reads a table that keeps no ground as flat, and lifts nothing on it', () => {
    expect(ground.surface()).toBe(FLAT_GROUND);
    expect(ground.heightPxAt(200, 200)).toBe(0);
    expect(ground.lowestPxIn(100, 100, 100, 100)).toBe(0);
    expect(groundFieldOn(table)).toBeNull();
  });

  it('keeps a dab of the brush on the table and reads the ground it raised, in table pixels', () => {
    dabGroundInView({ kind: 'raise', x: 4, y: 4, radius: 2, strength: 1 });

    expect(groundFieldOn(table)?.readChunks()).toHaveLength(1);
    expect(ground.surface().isFlat).toBe(false);
    expect(ground.heightPxAt(4 * GRID, 4 * GRID)).toBe(GRID);
  });

  describe('worked out again', () => {
    const settle = () => new Promise<void>((resolve) => queueMicrotask(resolve));

    it.each<[string, (table: GameTable) => void]>([
      [
        'a block on the table moved',
        (on) => {
          const block = Terrain.create('壁', 1, 1, 1, '', '');
          on.appendChild(block);
          block.location = { name: 'table', x: 100, y: 0 };
        },
      ],
      ['a light on the table put there', (on) => on.appendChild(LightSource.create('灯り'))],
      ['a mask on the table put there', (on) => on.appendChild(GameTableMask.create('マスク', 1, 1, 1))],
      [
        'a picture behind the table put there',
        (on) => {
          const layer = new TableBackgroundLayer();
          layer.initialize();
          on.appendChild(layer);
        },
      ],
      ['a setting of the table changed', (on) => (on.gridColor = '#ff0000')],
    ])('not for %s', async (_, change) => {
      dabGroundInView({ kind: 'raise', x: 4, y: 4, radius: 2, strength: 1 });
      await settle();
      const before = ground.surface();

      change(table);
      await settle();

      expect(ground.surface()).toBe(before);
    });

    it('as the ground is raised further, and as another table comes into view', async () => {
      dabGroundInView({ kind: 'raise', x: 4, y: 4, radius: 2, strength: 1 });
      await settle();
      const first = ground.surface();

      dabGroundInView({ kind: 'raise', x: 4, y: 4, radius: 2, strength: 1 });
      await settle();
      const raised = ground.surface();
      const other = new GameTable();
      other.initialize();
      TableSelecter.instance.viewTableIdentifier = other.identifier;
      await settle();

      expect(raised).not.toBe(first);
      expect(raised.heightAt(4, 4)).toBeGreaterThan(first.heightAt(4, 4));
      expect(ground.surface()).toBe(FLAT_GROUND);
    });
  });

  it('lifts a box by the lowest the ground stands anywhere in it', () => {
    dabGroundInView({ kind: 'raise', x: 4, y: 4, radius: 2, strength: 1 });

    expect(ground.lowestPxIn(3.5 * GRID, 3.5 * GRID, GRID, GRID)).toBeGreaterThan(0);
    expect(ground.lowestPxIn(3.5 * GRID, 3.5 * GRID, GRID, GRID)).toBeLessThan(GRID);
    expect(ground.lowestPxIn(1 * GRID, 1 * GRID, 6 * GRID, 6 * GRID)).toBe(0);
  });

  it('says on this peer’s cursor that it knows the ground, and names the others linked now who do not', () => {
    setPeerContextProvider({
      peerContext: { userId: 'ground-spec' } as IPeerContext,
      peerContexts: [],
      peerIds: ['peer-b', 'peer-c'],
      peerId: 'peer-a',
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'peer-a';
    const older = new PeerCursor('older-cursor');
    older.initialize();
    older.peerId = 'peer-b';
    const newer = new PeerCursor('newer-cursor');
    newer.initialize();
    newer.peerId = 'peer-c';
    newer.groundProtocol = '2';
    const gone = new PeerCursor('gone-cursor');
    gone.initialize();
    gone.peerId = 'peer-gone';

    TestBed.tick();

    expect(PeerCursor.myCursor.groundProtocol).toBe('2');
    expect(ground.unawarePeers()).toEqual([older]);
  });
});
