import { TestBed } from '@angular/core/testing';
import { ArrangeablePiecesService } from '@axe/application/tabletop/arrangeable-pieces.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { ArrangeOutcome, PieceArrangeService } from '@axe/application/tabletop/piece-arrange.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ArrangePiecesMenuService } from '@axe/features/tabletop/arrange/arrange-pieces-menu.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ArrangePiecesMenuService', () => {
  const chosen = [{ identifier: 'a' }, { identifier: 'b' }] as GameCharacter[];
  let arrangeable: {
    canArrange: () => boolean;
    canArrangeAll: () => boolean;
    among: ReturnType<typeof vi.fn>;
    overlapping: () => GameCharacter[];
  };
  let arrange: {
    arrangeAt: ReturnType<typeof vi.fn<() => ArrangeOutcome>>;
    arrangeAllAt: ReturnType<typeof vi.fn<() => ArrangeOutcome>>;
    shiftApart: ReturnType<typeof vi.fn<() => ArrangeOutcome>>;
  };
  let takeBack: ReturnType<typeof vi.fn<() => void>>;
  let service: ArrangePiecesMenuService;
  let snackbar: SnackbarService;
  const at = { x: 75, y: 75, z: 0 };

  beforeEach(() => {
    arrangeable = {
      canArrange: () => true,
      canArrangeAll: () => true,
      among: vi.fn(() => chosen),
      overlapping: () => [chosen[0]],
    };
    arrange = {
      arrangeAt: vi.fn(() => ({ moved: 2, left: 0 })),
      arrangeAllAt: vi.fn(() => ({ moved: 5, left: 2 })),
      shiftApart: vi.fn(() => ({ moved: 0, left: 0 })),
    };
    takeBack = vi.fn<() => void>();
    const history = { record: (work: () => unknown) => work(), takingBack: () => takeBack };
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(TableHistoryService, { useValue: history });
    TestBed.overrideProvider(ArrangeablePiecesService, { useValue: arrangeable });
    TestBed.overrideProvider(PieceArrangeService, { useValue: arrange });
    service = TestBed.inject(ArrangePiecesMenuService);
    snackbar = TestBed.inject(SnackbarService);
    TestBed.inject(SelectionSignalService).replaceSelection(['a', 'b', 'note']);
  });

  afterEach(() => {
    snackbar.dismiss();
  });

  it('lines up the pieces chosen when the menu opened, and offers to put them back', async () => {
    const [selected] = service.menuAt(at);
    TestBed.inject(SelectionSignalService).clearSelection();
    selected.action!();
    await vi.waitFor(() => expect(snackbar.current()).not.toBeNull());

    expect(arrangeable.among).toHaveBeenCalledWith(new Set(['a', 'b', 'note']));
    expect(arrange.arrangeAt).toHaveBeenCalledWith(at, chosen);
    expect(snackbar.current()?.message).toBe('2体を並べました');
    expect(snackbar.current()?.action?.label).toBe('元に戻す');

    snackbar.runAction();
    expect(takeBack).toHaveBeenCalledOnce();
  });

  it('says how many found no room after how many were lined up', async () => {
    service.menuAt(at)[1].action!();
    await vi.waitFor(() => expect(snackbar.current()).not.toBeNull());

    expect(arrange.arrangeAllAt).toHaveBeenCalledWith(at);
    expect(snackbar.current()?.message).toBe('5体を並べました。2体は場所がなく、そのままです');
  });

  it('says nothing and offers nothing where nothing moved', async () => {
    service.menuAt(at)[2].action!();

    await vi.waitFor(() => expect(arrange.shiftApart).toHaveBeenCalledOnce());
    expect(snackbar.current()).toBeNull();
  });

  it('offers nothing to a guest', () => {
    arrangeable.canArrange = () => false;

    expect(service.menuAt(at)).toEqual([]);
  });
});
