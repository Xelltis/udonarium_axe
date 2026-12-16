import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { buildWhiteBoardContextMenu } from '@axe/features/tabletop/white-board/white-board-context-menu';

const t = (key: string) => key;

function names(menu: ContextMenuAction[]): string[] {
  return menu.map((item) => item.name ?? '');
}

function handlers() {
  return {
    onDraw: vi.fn(),
    onCastPlace: vi.fn(),
    onDetachAll: vi.fn(),
    onCopy: vi.fn(),
    onSave: vi.fn(),
    onDelete: vi.fn(),
    onPutAwayTutorial: vi.fn(),
    onClearToBlankTable: vi.fn(),
  };
}

/** A board nothing is set on, which this seat may take away, as may it put the tutorial away. */
const BARE = { takesOff: false, takesDown: true, putsAwayTutorial: true };
/** A board something this seat may take off is set on. */
const HOLDING = { ...BARE, takesOff: true };

describe('buildWhiteBoardContextMenu()', () => {
  let board: WhiteBoard;

  beforeEach(() => {
    board = WhiteBoard.create('board', 6, 4, 1);
  });

  afterEach(() => {
    ObjectStore.instance.remove(board);
  });

  it('offers the drawing, the angle and the lock, and nothing the panel already covers', () => {
    const menu = names(buildWhiteBoardContextMenu(board, BARE, t, handlers()));

    expect(menu).toContain('feature.whiteBoard.contextMenu.draw');
    // Everything a board is set to now lives in the one panel it is drawn on.
    expect(menu).not.toContain('feature.whiteBoard.contextMenu.settings');
    expect(menu).not.toContain('feature.whiteBoard.contextMenu.gather');
    expect(menu).toContain('feature.whiteBoard.contextMenu.pitch');
    expect(menu).toContain('feature.tabletop.contextMenu.lock');
  });

  it('ticks the angle the board is already at, and moves it when another is picked', () => {
    board.pitch = 90;
    const menu = buildWhiteBoardContextMenu(board, BARE, t, handlers());
    const angles = menu.find((item) => item.name === 'feature.whiteBoard.contextMenu.pitch')!.subActions!;

    expect(angles.find((item) => item.name?.startsWith('✔'))!.name).toContain('feature.whiteBoard.pitch.90');

    angles[0].action!();

    expect(board.pitch).toBe(0);
  });

  it('only offers to clear the board when something set on it is this seat’s to take off', () => {
    expect(names(buildWhiteBoardContextMenu(board, BARE, t, handlers()))).not.toContain(
      'feature.whiteBoard.contextMenu.detachAll'
    );
    expect(names(buildWhiteBoardContextMenu(board, HOLDING, t, handlers()))).toContain(
      'feature.whiteBoard.contextMenu.detachAll'
    );
  });

  it('offers to delete the board only to a seat that may take off everything set on it', () => {
    expect(names(buildWhiteBoardContextMenu(board, HOLDING, t, handlers()))).toContain(
      'feature.whiteBoard.contextMenu.delete'
    );
    expect(names(buildWhiteBoardContextMenu(board, { ...HOLDING, takesDown: false }, t, handlers()))).not.toContain(
      'feature.whiteBoard.contextMenu.delete'
    );
  });

  it('hands each choice to the caller that knows how to do it', () => {
    const spies = handlers();
    const menu = buildWhiteBoardContextMenu(board, HOLDING, t, spies);

    for (const key of ['draw', 'detachAll', 'copy', 'delete']) {
      menu.find((item) => item.name === `feature.whiteBoard.contextMenu.${key}`)!.action!();
    }

    expect(spies.onDraw).toHaveBeenCalledWith(board);
    expect(spies.onDetachAll).toHaveBeenCalledWith(board);
    expect(spies.onCopy).toHaveBeenCalledWith(board);
    expect(spies.onDelete).toHaveBeenCalledWith(board);
  });

  it('offers to draw on the board, since a board is for drawing on', () => {
    const spies = handlers();
    const menu = buildWhiteBoardContextMenu(board, BARE, t, spies);

    menu.find((item) => item.name === 'feature.whiteBoard.contextMenu.draw')!.action!();

    expect(spies.onDraw).toHaveBeenCalledWith(board);
  });

  it('offers a place for characters its settings first, and no angle, since it lies flat', () => {
    const acted = handlers();
    board.place = 'bench';

    const menu = buildWhiteBoardContextMenu(board, BARE, t, acted);

    expect(names(menu).slice(0, 2)).toEqual(['feature.castPlace.menu.settings', 'feature.whiteBoard.contextMenu.draw']);
    expect(names(menu)).not.toContain('feature.whiteBoard.contextMenu.pitch');
    menu[0].action!();
    expect(acted.onCastPlace).toHaveBeenCalledWith(board);
  });

  it('offers no settings of a place for characters on a board like any other', () => {
    expect(names(buildWhiteBoardContextMenu(board, BARE, t, handlers()))).not.toContain(
      'feature.castPlace.menu.settings'
    );
  });

  it('offers to save the board on its own', () => {
    const acted = handlers();

    const menu = buildWhiteBoardContextMenu(board, BARE, t, acted);
    expect(names(menu)).toContain('feature.whiteBoard.contextMenu.save');

    menu.find((item) => item.name === 'feature.whiteBoard.contextMenu.save')?.action?.();
    expect(acted.onSave).toHaveBeenCalledWith(board);
  });

  it('offers to put the tutorial away, leaving the pieces or a blank table, only on the first table’s tutorial boards', () => {
    const tutorial = WhiteBoard.create('tutorial', 32, 15, 1, 'tutorialBoard');
    const acted = handlers();
    try {
      const plain = names(buildWhiteBoardContextMenu(board, BARE, t, acted));
      expect(plain).not.toContain('feature.tabletop.tutorial.putAway');
      expect(plain).not.toContain('feature.tabletop.tutorial.clearToBlank');
      const menu = buildWhiteBoardContextMenu(tutorial, BARE, t, acted);
      menu.find((item) => item.name === 'feature.tabletop.tutorial.putAway')!.action!();
      menu.find((item) => item.name === 'feature.tabletop.tutorial.clearToBlank')!.action!();

      expect(acted.onPutAwayTutorial).toHaveBeenCalled();
      expect(acted.onClearToBlankTable).toHaveBeenCalled();
      const kept = names(buildWhiteBoardContextMenu(tutorial, { ...BARE, putsAwayTutorial: false }, t, acted));
      expect(kept).not.toContain('feature.tabletop.tutorial.putAway');
      expect(kept).not.toContain('feature.tabletop.tutorial.clearToBlank');
    } finally {
      ObjectStore.instance.remove(tutorial);
    }
  });

  it('offers the entries for its switches before saving, set apart by a line', () => {
    const press: ContextMenuAction = { name: 'press', action: () => undefined };
    const menu = names(buildWhiteBoardContextMenu(board, { ...BARE, switchEntries: [press] }, t, handlers()));

    const at = menu.indexOf('press');
    expect(menu.slice(at - 1, at + 3)).toEqual(['', 'press', '', 'feature.whiteBoard.contextMenu.save']);
  });
});
