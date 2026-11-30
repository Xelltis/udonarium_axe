import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ToolbarSceneService } from '@axe/application/ui/toolbar-scene.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { TurnPhase } from '@axe/domain/tabletop/turn-state';
import { ToolbarSceneEventHandlerService } from '@axe/features/menu/toolbar-scene-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ToolbarSceneEventHandlerService', () => {
  let scenes: ToolbarSceneService;
  let phase: TurnPhase;

  /** Has the turn order stand at a phase, and the table say it has changed. */
  function turnOrderAt(next: TurnPhase): void {
    phase = next;
    TestBed.inject(ObjectChangeService).notifyChanged('TurnState');
    TestBed.tick();
  }

  function start(at: TurnPhase): void {
    phase = at;
    vi.spyOn(TestBed.inject(TurnOrderService), 'phase', 'get').mockImplementation(() => phase);
    TestBed.inject(ToolbarSceneEventHandlerService);
    TestBed.tick();
  }

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.toolbarScene);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    scenes = TestBed.inject(ToolbarSceneService);
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.toolbarScene);
    vi.restoreAllMocks();
  });

  it('turns the toolbar to the fight as a turn order begins, and back as it ends', () => {
    start('idle');
    scenes.choose('play');

    turnOrderAt('roundStart');
    expect(scenes.scene()).toBe('battle');
    turnOrderAt('acting');
    expect(scenes.scene()).toBe('battle');

    turnOrderAt('idle');
    expect(scenes.scene()).toBe('play');
  });

  it('takes how the table stands as the page opens for where it starts, and turns nothing for it', () => {
    scenes.choose('stage');
    start('acting');

    expect(scenes.scene()).toBe('stage');

    turnOrderAt('idle');
    expect(scenes.scene()).toBe('stage');
  });

  it('turns nothing for a change of the turn order that neither begins nor ends it', () => {
    start('acting');
    scenes.choose('prepare');

    turnOrderAt('roundEnd');
    turnOrderAt('roundStart');

    expect(scenes.scene()).toBe('prepare');
  });
});
