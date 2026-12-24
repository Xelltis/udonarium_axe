import { TestBed } from '@angular/core/testing';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { PieceContextMenuService } from '@axe/application/ui/piece-context-menu.service';
import { SELECTION_MENU_GROUPS, type SelectionMenuGroups } from '@axe/application/ui/selection-menu-groups';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { StartupLoadingService } from '@axe/application/ui/startup-loading.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { lazyLoadsSettled } from '@axe/core/util/lazy-loads';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { castPlaceRoom } from '@axe/testing/cast-place-room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PieceContextMenuService', () => {
  let service: PieceContextMenuService;
  let contextMenu: ContextMenuService;
  let selection: SelectionSignalService;

  const position = { x: 10, y: 20, z: 0 };

  function character(name: string): GameCharacter {
    return GameCharacter.create(name, 1, '');
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(PieceContextMenuService);
    contextMenu = TestBed.inject(ContextMenuService);
    selection = TestBed.inject(SelectionSignalService);
  });

  afterEach(() => {
    selection.clearSelection();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    ObjectStore.instance.clearDeleteHistory();
  });

  it('offers nothing when only one thing is selected', () => {
    const open = vi.spyOn(contextMenu, 'open').mockReturnValue(undefined as never);
    const alone = character('斥候');
    selection.addSelection(alone.identifier, alone.aliasName);

    expect(service.openForSelection(alone, 50, position)).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });

  it('offers the bulk actions for a group selection', () => {
    const open = vi.spyOn(contextMenu, 'open').mockReturnValue(undefined as never);
    const first = character('斥候');
    const second = character('斥候の相棒');
    selection.addSelection(first.identifier, first.aliasName);
    selection.addSelection(second.identifier, second.aliasName);

    expect(service.openForSelection(first, 50, position)).toBe(true);
    expect(open).toHaveBeenCalledOnce();
  });

  it('makes the others chosen parts of the piece clicked, those that may be, wherever they stand', () => {
    const open = vi.spyOn(contextMenu, 'open').mockReturnValue(undefined as never);
    const table = new GameTable();
    table.initialize();
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    const [body, head, arm, horse] = ['竜', '頭', '腕', '馬'].map(character);
    character('騎士').ridingOn = horse.identifier;
    horse.mountable = '1';
    for (const piece of [head, body, arm, horse]) selection.addSelection(piece.identifier, piece.aliasName);

    service.openForSelection(body, 50, position);
    open.mock.lastCall![1].find((action) => action.name === '選んだ2体を竜の部位にする')!.action!();

    expect(body.partsAlong()).toEqual([head, arm]);
    expect(selection.selectionSize()).toBe(0);
  });

  it('says nothing of parts where none of the others chosen may be one', () => {
    const open = vi.spyOn(contextMenu, 'open').mockReturnValue(undefined as never);
    const [horse, rider] = ['馬', '騎士'].map(character);
    [horse.mountable, rider.ridingOn] = ['1', horse.identifier];
    for (const piece of [horse, rider]) selection.addSelection(piece.identifier, piece.aliasName);

    service.openForSelection(horse, 50, position);

    expect(open.mock.lastCall![1].some((action) => action.name.includes('部位にする'))).toBe(false);
  });

  it('offers a group its way into the scene and back to a bench where the table has one', () => {
    const open = vi.spyOn(contextMenu, 'open').mockReturnValue(undefined as never);
    const room = castPlaceRoom();
    const bench = room.place('bench', 0, 21, 6);
    const pieces = [room.piece('waiting', 0, 21, 1, bench), room.piece('playing', 4, 4)];
    for (const piece of pieces) selection.addSelection(piece.identifier, piece.aliasName);

    service.openForSelection(pieces[0], 50, position);
    room.leave();

    const names = open.mock.calls[0][1].map((action) => action.name);
    expect(names).toEqual(expect.arrayContaining(['1体を登場させる', '1体を控えに戻す']));
  });

  it('does not go bulk for an object outside the selection', () => {
    // A right-click outside the selection asks about that object, not the group.
    const open = vi.spyOn(contextMenu, 'open').mockReturnValue(undefined as never);
    const first = character('斥候');
    const second = character('斥候の相棒');
    const outsider = character('通りすがり');
    selection.addSelection(first.identifier, first.aliasName);
    selection.addSelection(second.identifier, second.aliasName);

    expect(service.openForSelection(outsider, 50, position)).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });

  describe('the groups the bulk menu offers for the things selected', () => {
    const groups: SelectionMenuGroups = { groupsFor: () => [{ name: '公開とオーナー', subActions: [] }] };
    let fetchGroups: ReturnType<typeof vi.fn<() => Promise<SelectionMenuGroups>>>;

    function withGroups(): void {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [...TEST_PROVIDERS, { provide: SELECTION_MENU_GROUPS, useValue: () => fetchGroups() }],
      });
      service = TestBed.inject(PieceContextMenuService);
      contextMenu = TestBed.inject(ContextMenuService);
      selection = TestBed.inject(SelectionSignalService);
    }

    function selectTwo(): GameCharacter {
      const first = character('斥候');
      const second = character('斥候の相棒');
      selection.addSelection(first.identifier, first.aliasName);
      selection.addSelection(second.identifier, second.aliasName);
      return first;
    }

    const namesOf = (open: ReturnType<typeof vi.spyOn>, call = 0) =>
      (open.mock.calls[call][1] as { name: string }[]).map((action) => action.name);

    beforeEach(() => {
      fetchGroups = vi.fn(() => Promise.resolve(groups));
    });

    it('opens a menu asked for before the groups have come once they have, with them', async () => {
      withGroups();
      const open = vi.spyOn(contextMenu, 'open').mockReturnValue(undefined as never);

      expect(service.openForSelection(selectTwo(), 50, position)).toBe(true);
      expect(open).not.toHaveBeenCalled();
      await lazyLoadsSettled();

      expect(open).toHaveBeenCalledOnce();
      expect(namesOf(open)).toContain('公開とオーナー');
    });

    it('fetches the groups ahead once the loading screen has gone, so the first press opens the menu at once', async () => {
      withGroups();
      const open = vi.spyOn(contextMenu, 'open').mockReturnValue(undefined as never);

      TestBed.inject(StartupLoadingService).finish();
      TestBed.tick();
      await lazyLoadsSettled();
      service.openForSelection(selectTwo(), 50, position);

      expect(fetchGroups).toHaveBeenCalledOnce();
      expect(namesOf(open)).toContain('公開とオーナー');
    });

    it('opens the menu without the groups where they cannot be fetched, and asks for them again next time', async () => {
      fetchGroups = vi.fn(() => Promise.reject(new Error('offline')));
      withGroups();
      const open = vi.spyOn(contextMenu, 'open').mockReturnValue(undefined as never);
      const first = selectTwo();

      service.openForSelection(first, 50, position);
      await lazyLoadsSettled();
      expect(namesOf(open)).not.toContain('公開とオーナー');

      fetchGroups = vi.fn(() => Promise.resolve(groups));
      service.openForSelection(first, 50, position);
      await lazyLoadsSettled();

      expect(namesOf(open, 1)).toContain('公開とオーナー');
    });

    it('opens at once with no groups where none are offered', () => {
      const open = vi.spyOn(contextMenu, 'open').mockReturnValue(undefined as never);

      service.openForSelection(selectTwo(), 50, position);

      expect(open).toHaveBeenCalledOnce();
    });
  });

  describe('openPieceMenu', () => {
    const menu = { actions: [{ name: 'one', action: () => undefined }], radialGroups: [] };
    let table: GameTable;

    beforeEach(() => {
      table = new GameTable();
      table.initialize();
    });

    it('opens the plain list on a table that is not laid flat', () => {
      table.mode2d = false;
      table.tabletopMenuStyle = 'radial';
      const open = vi.spyOn(contextMenu, 'open').mockReturnValue(undefined as never);
      const openRadial = vi.spyOn(contextMenu, 'openRadial').mockReturnValue(undefined as never);

      service.openPieceMenu(position, menu, '斥候');

      expect(open).toHaveBeenCalledWith(position, menu.actions, '斥候');
      expect(openRadial).not.toHaveBeenCalled();
    });

    it('opens the rotating menu the seat asked for on a flat table, with its speed and the font scale', () => {
      table.mode2d = true;
      table.tabletopMenuStyle = 'radial';
      table.radialMenuRotationSpeed = 8;
      const open = vi.spyOn(contextMenu, 'open').mockReturnValue(undefined as never);
      const openRadial = vi.spyOn(contextMenu, 'openRadial').mockReturnValue(undefined as never);

      service.openPieceMenu(position, menu, '斥候');

      expect(openRadial).toHaveBeenCalledWith(position, menu.actions, menu.radialGroups, '斥候', true, 8, 1);
      expect(open).not.toHaveBeenCalled();
    });

    it('opens the four-way launcher as the rotating menu switched off', () => {
      table.mode2d = true;
      table.tabletopMenuStyle = 'four-way';
      table.radialMenuRotationSpeed = 6;
      const openRadial = vi.spyOn(contextMenu, 'openRadial').mockReturnValue(undefined as never);

      service.openPieceMenu(position, menu, '斥候');

      expect(openRadial).toHaveBeenCalledWith(position, menu.actions, menu.radialGroups, '斥候', false, 6, 1);
    });

    it('opens the plain list on a flat table whose seat wants it plain', () => {
      table.mode2d = true;
      table.tabletopMenuStyle = 'standard';
      const open = vi.spyOn(contextMenu, 'open').mockReturnValue(undefined as never);
      const openRadial = vi.spyOn(contextMenu, 'openRadial').mockReturnValue(undefined as never);

      service.openPieceMenu(position, menu, '斥候');

      expect(open).toHaveBeenCalledWith(position, menu.actions, '斥候');
      expect(openRadial).not.toHaveBeenCalled();
    });
  });
});
