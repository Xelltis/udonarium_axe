import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { HotbarOfferService } from '@axe/application/hotbar/hotbar-offer.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { FreeMovePlanService } from '@axe/application/tabletop/free-move-plan.service';
import { GameTableService } from '@axe/application/tabletop/game-table.service';
import { MovePlanService } from '@axe/application/tabletop/move-plan.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import { WhiteBoardService } from '@axe/application/tabletop/white-board.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { MovableLike, MultiMovableService } from '@axe/application/ui/multi-movable.service';
import { PieceContextMenuService } from '@axe/application/ui/piece-context-menu.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { buildCopyAction, buildDeleteAction } from '@axe/application/ui/tabletop-context-menu-actions';
import type { TabletopOverlapRegistryEntry } from '@axe/application/ui/tabletop-overlap.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { HotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { GameCharacterMenuService } from '@axe/features/character/game-character/game-character-menu.service';
import {
  type GameCharacterMenuHost,
  GameCharacterMenuOpenerService,
} from '@axe/features/character/game-character/game-character-menu-opener.service';
import { PieceSelectionGroupsService } from '@axe/features/character/game-character/piece-selection-groups.service';
import { HotbarRunnerService } from '@axe/features/hotbar/hotbar-runner.service';
import { handCanvasPressesOn } from '@axe/features/tabletop/game-table/canvas-presses';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { MovableDirective } from '@axe/ui/directives/movable.directive';
import { RotableDirective } from '@axe/ui/directives/rotable.directive';

/** A piece drawn on the table to be pressed: where it is taken up, and the ring it is turned by. */
@Component({
  selector: 'handled-piece-host',
  template: `
    <div data-e2e="piece" appMovable [movable.option]="{ tabletopObject: piece() }"></div>
    <div
      appRotable
      [rotable.option]="{ tabletopObject: piece(), turnsOnScreenAbout: middle }"
      (rotable.onstart)="turned = true"
    >
      <div class="rotate-grab" data-e2e="ring"></div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [MovableDirective, RotableDirective],
})
class HandledPieceHostComponent {
  readonly piece = signal<GameCharacter | undefined>(undefined);
  readonly middle = () => ({ x: 0, y: 0 });
  turned = false;
}

/** One way a reader takes a piece in hand: what sets it off, and whether it went ahead with the piece. */
interface WayToHandle {
  readonly name: string;
  readonly handle: (piece: GameCharacter) => boolean | Promise<boolean>;
}

/** Whether each way went ahead with the piece. */
type Handled = Record<string, boolean>;

describe('every way the table handles a piece, where the room keeps a player to their own pieces', () => {
  const made: { destroy(): void }[] = [];
  const at = { x: 10, y: 10, z: 0 };
  const t = (key: string) => key;
  let cursor: PeerCursor;

  const permissions = () => TestBed.inject(RolePermissionService);

  function piece(owner: string, isNpc = false): GameCharacter {
    const held = pieceHeldBy(owner);
    held.isNpc = isNpc;
    held.location.name = 'table';
    made.push(held);
    return held;
  }

  /** The piece drawn on the table, once its drag and its ring listen for presses. */
  async function drawn(held: GameCharacter): Promise<{
    host: HandledPieceHostComponent;
    movable: MovableDirective;
    rotable: RotableDirective;
    element: HTMLElement;
    ring: HTMLElement;
    done: () => void;
  }> {
    const fixture = TestBed.createComponent(HandledPieceHostComponent);
    fixture.componentInstance.piece.set(held);
    fixture.detectChanges();
    const movable = fixture.debugElement.query(By.directive(MovableDirective)).injector.get(MovableDirective);
    const rotable = fixture.debugElement.query(By.directive(RotableDirective)).injector.get(RotableDirective);
    await vi.waitFor(() => expect(movable.input && (rotable as unknown as { input: unknown }).input).toBeTruthy());
    const element = fixture.nativeElement.querySelector('[data-e2e="piece"]') as HTMLElement;
    const ring = fixture.nativeElement.querySelector('[data-e2e="ring"]') as HTMLElement;
    return {
      host: fixture.componentInstance,
      movable,
      rotable,
      element,
      ring,
      done: () => {
        movable.cancel();
        rotable.cancel();
        fixture.destroy();
      },
    };
  }

  const press = () => new MouseEvent('mousedown', { bubbles: true, button: 0 });

  function movableOf(held: GameCharacter): MovableLike {
    return { identifier: held.identifier, tabletopObject: held, posX: 0, posY: 0 };
  }

  /** A place for the menu service to open a menu in, which only keeps what the menu was opened with. */
  function menuOpenedWith(actions: ContextMenuAction[]): ContextMenuAction[] {
    const shown = { position: { x: 0, y: 0 }, actions: [] as ContextMenuAction[] };
    const place = {
      length: 0,
      injector: {},
      createComponent: () => ({ injector: { get: () => shown }, onDestroy: () => undefined }),
    };
    (TestBed.inject(ContextMenuService) as unknown as { openComponent: (...args: unknown[]) => void }).openComponent(
      class {},
      at,
      actions,
      [],
      0,
      true,
      1,
      1,
      0,
      0,
      undefined,
      undefined,
      place
    );
    return shown.actions;
  }

  function menuHost(): GameCharacterMenuHost {
    return {
      buffViewMode: () => 'icon',
      setBuffViewMode: () => undefined,
      bounds: () => undefined,
      clearanceRadius: () => 0,
    };
  }

  /**
   * Sets the piece on a board of its own, has `takeOff` do what takes things off that board, and
   * answers whether the piece came off it; the piece goes back where it was either way.
   */
  function cameOffBoard(held: GameCharacter, takeOff: (board: WhiteBoard) => void): boolean {
    const board = WhiteBoard.create('board', 4, 3, 1);
    board.location = { name: 'table', x: 100, y: 200 };
    made.push(board);
    const was = { ...held.location };
    held.location = { name: 'table', x: 10, y: 20, surface: board.identifier };
    takeOff(board);
    const cameOff = held.location.surface === undefined;
    held.location = was;
    return cameOff;
  }

  /** A table of its own, kept for the spec to take away. */
  function table(): GameTable {
    const laid = new GameTable();
    laid.initialize();
    made.push(laid);
    return laid;
  }

  /**
   * Every way a reader takes a piece in hand on the table: pressed to be dragged, there or on the
   * canvas that draws it, turned by its ring, carried along in a drag of the selection it is in, a
   * move worked out for it, its turn taken, its menu and what its detail offers of it, the menu of the
   * selection it is in, the copy and delete entries the menu of every kind shares, and taken off the
   * board it is set on, alone, with everything on it, or as the board or its table is taken away. A way
   * added to move, turn, write, copy or take away a piece on the table belongs here.
   */
  const WAYS_OF_HANDLING: readonly WayToHandle[] = [
    {
      name: 'a press on the piece',
      handle: async (held) => {
        const { movable, element, done } = await drawn(held);
        element.dispatchEvent(press());
        const taken = movable.input?.isGrabbing === true;
        done();
        return taken;
      },
    },
    {
      name: 'a press on the canvas handed to the piece',
      handle: async (held) => {
        const { movable, element, done } = await drawn(held);
        const root = document.createElement('div');
        document.body.appendChild(root);
        const stop = handCanvasPressesOn(root, {
          pickAt: () => held.identifier,
          entryOf: () => ({ object: held, element }) as TabletopOverlapRegistryEntry,
          aimedAtTarget: () => false,
        });
        root.dispatchEvent(press());
        const taken = movable.input?.isGrabbing === true;
        stop();
        root.remove();
        done();
        return taken;
      },
    },
    {
      name: 'a press on its turning ring',
      handle: async (held) => {
        const { host, ring, done } = await drawn(held);
        ring.dispatchEvent(press());
        const turned = host.turned;
        done();
        return turned;
      },
    },
    {
      name: 'a drag of the selection it is in',
      handle: (held) => {
        const multi = TestBed.inject(MultiMovableService);
        const selection = TestBed.inject(SelectionSignalService);
        const leader = movableOf(piece('me'));
        const follower = movableOf(held);
        multi.register(leader);
        multi.register(follower);
        selection.replaceSelection([leader.identifier, follower.identifier]);
        multi.beginDrag(leader);
        const carried = multi.followerTabletopObjectsFor(leader.identifier).includes(held);
        multi.endDrag(leader);
        multi.unregister(leader);
        multi.unregister(follower);
        selection.clearSelection();
        return carried;
      },
    },
    {
      name: 'a move worked out for it',
      handle: (held) => TestBed.inject(MovePlannerService).begin(held),
    },
    {
      name: 'its turn taken',
      handle: (held) => {
        vi.spyOn(TestBed.inject(TurnOrderService), 'orderedCharacters').mockReturnValue([held]);
        TestBed.inject(TurnOrderService).setCurrent(held.identifier);
        return TurnState.instance.currentIdentifier === held.identifier;
      },
    },
    {
      name: 'its menu',
      handle: (held) => {
        const menus = TestBed.inject(ContextMenuService);
        const open = vi.spyOn(menus, 'open').mockImplementation(() => undefined);
        const openRadial = vi.spyOn(menus, 'openRadial').mockImplementation(() => undefined);
        TestBed.inject(GameCharacterMenuService).open(held, menuHost(), at);
        const entries = [...open.mock.calls, ...openRadial.mock.calls].flatMap((call) => call[1]);
        open.mockRestore();
        openRadial.mockRestore();
        return entries.some((entry) => entry.name === 'feature.character.contextMenu.showChatPalette');
      },
    },
    {
      name: 'what its detail offers of its menu',
      handle: (held) => TestBed.inject(GameCharacterMenuOpenerService).offered(held).includes('palette'),
    },
    {
      name: 'the menu of the selection it is in',
      handle: (held) => {
        const selection = TestBed.inject(SelectionSignalService);
        selection.replaceSelection([held.identifier, piece('me').identifier]);
        const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
        TestBed.inject(PieceContextMenuService).openForSelection(held, 50, at);
        const putAway = (open.mock.calls.at(-1)?.[1] ?? []).find(
          (entry) => entry.name === 'feature.character.contextMenu.putAwayGroup'
        );
        const graveyard = putAway?.subActions?.find(
          (entry) => entry.name === 'feature.character.contextMenu.moveGraveyard'
        );
        open.mockRestore();
        graveyard?.action?.();
        const buried = held.location.name === 'graveyard';
        held.setLocation('table');
        selection.clearSelection();
        return buried;
      },
    },
    {
      name: 'the settings the menu of the selection it is in sets for all',
      handle: (held) => {
        const handling = TestBed.inject(PieceSelectionGroupsService)
          .groupsFor([held, piece('me')], held)
          .find((group) => group.name === 'feature.character.contextMenu.handlingGroup');
        handling?.subActions?.find((entry) => entry.name.endsWith('hideBuffOff'))?.action?.();
        const hidden = held.hideBuff;
        held.hideBuff = false;
        return hidden;
      },
    },
    {
      name: 'the copy and delete entries every menu shares',
      handle: (held) =>
        menuOpenedWith([buildCopyAction(held, 50, t), buildDeleteAction(held, t)]).length === 2 &&
        menuOpenedWith([buildDeleteAction(held, t)]).length === 1,
    },
    {
      name: 'taken off the board it is set on',
      handle: (held) => cameOffBoard(held, (board) => TestBed.inject(WhiteBoardService).takeOff(board, held)),
    },
    {
      name: 'everything taken off the board it is set on',
      handle: (held) => cameOffBoard(held, (board) => TestBed.inject(WhiteBoardService).clear(board)),
    },
    {
      name: 'the board it is set on taken away',
      handle: (held) => cameOffBoard(held, (board) => TestBed.inject(WhiteBoardService).takeDown(board)),
    },
    {
      name: 'the table its board stands on taken away',
      handle: (held) =>
        cameOffBoard(held, (board) => {
          const its = table();
          table();
          its.appendChild(board);
          TestBed.inject(GameTableService).remove(its);
        }),
    },
  ];

  /**
   * Every way a reader takes a piece up to work as theirs: a slot of a page handed round the chat, a
   * step of a hotbar group, and walking it in first person. A way added to work a piece as one's own
   * belongs here.
   */
  const WAYS_OF_TAKING_UP: readonly WayToHandle[] = [
    {
      name: 'a slot of a page handed round the chat',
      handle: (held) =>
        TestBed.inject(HotbarOfferService).actorFor({
          characterIdentifier: held.identifier,
          characterName: held.name,
        } as HotbarSlotDraft) === held,
    },
    {
      name: 'a step of a hotbar group',
      handle: (held) =>
        (
          TestBed.inject(HotbarRunnerService) as unknown as {
            actorFor(slot: { characterIdentifier: string; characterName: string }): GameCharacter | null;
          }
        ).actorFor({ characterIdentifier: held.identifier, characterName: held.name }) === held,
    },
    {
      name: 'walking it in first person',
      handle: (held) => TestBed.inject(FirstPersonService).mayWalk(held),
    },
  ];

  /**
   * Whether each way went ahead with the piece, and the ways that went ahead without asking the one
   * place that answers whether the reader may (`question`) of the piece.
   */
  async function handledBy(
    ways: readonly WayToHandle[],
    held: GameCharacter,
    question: 'canHandle' | 'canTakeUp'
  ): Promise<{ handled: Handled; unasked: string[] }> {
    const handled: Handled = {};
    const unasked: string[] = [];
    const asked: unknown[] = [];
    const ask = permissions()[question].bind(permissions()) as (object: GameCharacter) => boolean;
    const spy = vi.spyOn(permissions(), question).mockImplementation((object: unknown) => {
      asked.push(object);
      return ask(object as GameCharacter);
    });
    for (const way of ways) {
      asked.length = 0;
      handled[way.name] = await way.handle(held);
      if (handled[way.name] && !asked.includes(held)) unasked.push(way.name);
      TurnState.instance.currentIdentifier = '';
      TurnState.instance.phase = 'idle';
      TurnState.instance.round = 0;
      TurnState.instance.history = '[]';
    }
    spy.mockRestore();
    return { handled, unasked };
  }

  function each(ways: readonly WayToHandle[], handled: boolean): Handled {
    return Object.fromEntries(ways.map((way) => [way.name, handled]));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HandledPieceHostComponent],
      providers: [...TEST_PROVIDERS, { provide: TRANSLATE_FN, useValue: (key: string) => key }],
    });
    cursor = sitAsPlayerInRoom('me');
    made.push(cursor);
    Config.forget();
    Config.instance.turnOrderMode = 'initiative';
    TurnState.instance.currentIdentifier = '';
    TurnState.instance.phase = 'idle';
    TurnState.instance.round = 0;
    TurnState.instance.history = '[]';
    vi.spyOn(TestBed.inject(MovePlanService), 'begin').mockReturnValue(true);
    vi.spyOn(TestBed.inject(FreeMovePlanService), 'begin').mockReturnValue(true);
    vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(undefined as never);
  });

  afterEach(() => {
    keepPlayersToOwnPieces(false);
    for (const object of made.splice(0)) object.destroy();
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  it('handles another’s piece no way, nor one of the game master’s that nobody holds', async () => {
    keepPlayersToOwnPieces(true);

    const theirs = await handledBy(WAYS_OF_HANDLING, piece('someone'), 'canHandle');
    const masters = await handledBy(WAYS_OF_HANDLING, piece('', true), 'canHandle');

    expect(theirs.handled).toEqual(each(WAYS_OF_HANDLING, false));
    expect(masters.handled).toEqual(each(WAYS_OF_HANDLING, false));
  });

  it('handles every way the reader’s own piece and one everyone may use', async () => {
    keepPlayersToOwnPieces(true);

    const own = await handledBy(WAYS_OF_HANDLING, piece('me'), 'canHandle');
    const everyones = await handledBy(WAYS_OF_HANDLING, piece(''), 'canHandle');

    expect(own.handled).toEqual(each(WAYS_OF_HANDLING, true));
    expect(everyones.handled).toEqual(each(WAYS_OF_HANDLING, true));
  });

  it('handles anyone’s piece every way where the room keeps nobody back, each asking first', async () => {
    keepPlayersToOwnPieces(false);

    const { handled, unasked } = await handledBy(WAYS_OF_HANDLING, piece('someone'), 'canHandle');

    expect(handled).toEqual(each(WAYS_OF_HANDLING, true));
    expect(unasked).toEqual([]);
  });

  it('takes up only the reader’s own piece and one everyone may use, every way', async () => {
    keepPlayersToOwnPieces(true);

    const results: Handled[] = [];
    for (const held of [piece('me'), piece(''), piece('', true), piece('someone')]) {
      results.push((await handledBy(WAYS_OF_TAKING_UP, held, 'canTakeUp')).handled);
    }

    expect(results).toEqual([
      each(WAYS_OF_TAKING_UP, true),
      each(WAYS_OF_TAKING_UP, true),
      each(WAYS_OF_TAKING_UP, false),
      each(WAYS_OF_TAKING_UP, false),
    ]);
  });

  it('takes up one of the game master’s that nobody holds, as before, where the room keeps nobody back', async () => {
    keepPlayersToOwnPieces(false);

    const { handled, unasked } = await handledBy(WAYS_OF_TAKING_UP, piece('', true), 'canTakeUp');

    expect(handled).toEqual(each(WAYS_OF_TAKING_UP, true));
    expect(unasked).toEqual([]);
  });

  it('opens on another’s piece a menu that reads it, with no palette, remote controller or write', () => {
    keepPlayersToOwnPieces(true);
    const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);

    TestBed.inject(GameCharacterMenuService).open(piece('someone'), menuHost(), at);

    const names = (open.mock.calls.at(-1)?.[1] ?? []).map((entry) => entry.name).filter((name) => name !== '');
    expect(names).toEqual([
      'feature.character.contextMenu.showDetail',
      'feature.character.contextMenu.memo',
      'feature.character.contextMenu.measureFrom',
      'feature.character.contextMenu.target',
    ]);
    expect(TestBed.inject(GameCharacterMenuOpenerService).offered(piece('someone'))).toEqual(['detail', 'target']);
  });

  it('lets go of a piece held as it comes to be another’s, and puts it back where it was taken up', async () => {
    keepPlayersToOwnPieces(true);
    const held = piece('me');
    held.location.x = 100;
    held.location.y = 100;
    const { movable, element, done } = await drawn(held);
    element.dispatchEvent(press());
    movable.posX = 300;
    movable.posY = 260;
    movable.commitPosition();
    expect([held.location.x, held.location.y]).toEqual([300, 260]);

    held.owner = 'someone';
    movable.onInputMove(new MouseEvent('mousemove', { buttons: 1 }));

    expect(movable.input?.isGrabbing).toBe(false);
    expect([held.location.x, held.location.y]).toEqual([100, 100]);
    done();
  });

  it('lets go of a piece turned as it comes to be another’s, and turns it back to the angle it was taken up at', async () => {
    keepPlayersToOwnPieces(true);
    const held = piece('me');
    held.rotate = 30;
    const { rotable, ring, done } = await drawn(held);
    const written = () => (rotable as unknown as { settlePendingUpdate(): void }).settlePendingUpdate();
    ring.dispatchEvent(press());
    rotable.rotate = 130;
    written();
    expect(held.rotate).toBe(130);

    held.owner = 'someone';
    rotable.onInputMove(new MouseEvent('mousemove', { buttons: 1 }));
    written();

    expect(rotable.turning()).toBe(false);
    expect(held.rotate).toBe(30);
    done();
  });
});
