import { TestBed } from '@angular/core/testing';
import { GroundService } from '@axe/application/tabletop/ground.service';
import { GroundBrushService } from '@axe/application/tabletop/ground-brush.service';
import { GroundStrokeService } from '@axe/application/tabletop/ground-stroke.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { TableHistoryEngine } from '@axe/application/tabletop/history/table-history-engine';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

describe('GroundStrokeService', () => {
  let brush: GroundBrushService;
  let strokes: GroundStrokeService;
  let ground: GroundService;
  let history: TableHistoryService;
  let hand: TableHistoryEngine;
  const wasMe = PeerCursor.myCursor;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.myCursor = { userId: 'me', role: PeerRole.GameMaster, isGameMaster: true } as PeerCursor;
    const table = new GameTable();
    table.width = 20;
    table.height = 20;
    table.gridSize = 50;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    brush = TestBed.inject(GroundBrushService);
    strokes = TestBed.inject(GroundStrokeService);
    ground = TestBed.inject(GroundService);
    history = TestBed.inject(TableHistoryService);
    await history.start();
    hand = TestBed.inject(TableHistoryEngine);
  });

  afterEach(() => {
    TestBed.inject(SnackbarService).dismiss();
    PeerCursor.myCursor = wasMe;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  /** Lays a stroke, and waits for the changes it made to be told of. */
  async function stroke(points: [number, number][]): Promise<void> {
    hand.press();
    strokes.begin(...points[0]);
    for (const point of points.slice(1)) strokes.dab(...point);
    strokes.end();
    hand.letGo();
    await settle();
  }

  /** Waits for the changes made to the ground to be told of. */
  function settle(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  it('raises the ground along a stroke, and takes the stroke back to the ground before it', async () => {
    brush.settings.set({ kind: 'raise', radius: 1, strength: 0.5, layer: 'grass' });
    await stroke([
      [4, 4],
      [5, 4],
    ]);

    expect(ground.surface().heightAt(4, 4)).toBeGreaterThan(0);
    await vi.waitFor(() => expect(history.nextUndo()).toContain('地面'));

    history.undo();
    await settle();

    expect(ground.surface().heightAt(4, 4)).toBe(0);
    expect(history.nextUndo()).toBeNull();
  });

  it('takes back one stroke at a time, the last first', async () => {
    brush.settings.set({ kind: 'raise', radius: 1, strength: 0.5, layer: 'grass' });
    await stroke([[4, 4]]);
    await stroke([[4, 4]]);

    history.undo();
    await settle();

    expect(ground.surface().heightAt(4, 4)).toBe(0.5);
  });

  it('takes back the stroke under way as though it had not been laid, leaving the earlier one to take back', async () => {
    brush.settings.set({ kind: 'raise', radius: 1, strength: 0.5, layer: 'grass' });
    await stroke([[4, 4]]);
    hand.press();
    strokes.begin(4, 4);
    strokes.dab(5, 4);
    await settle();
    expect(ground.surface().heightAt(4, 4)).toBe(1);

    strokes.cancel();
    await settle();
    expect(ground.surface().heightAt(4, 4)).toBe(0.5);

    history.undo();
    await settle();
    expect([ground.surface().heightAt(4, 4), history.nextUndo()]).toEqual([0, null]);
  });

  it('flattens towards the height the stroke started at', async () => {
    brush.settings.set({ kind: 'raise', radius: 1, strength: 1, layer: 'grass' });
    await stroke([[4, 4]]);
    brush.settings.set({ kind: 'flatten', radius: 2, strength: 1, layer: 'grass' });

    await stroke([
      [8, 4],
      [4, 4],
    ]);

    expect(ground.surface().heightAt(4, 4)).toBe(0);
  });
});
