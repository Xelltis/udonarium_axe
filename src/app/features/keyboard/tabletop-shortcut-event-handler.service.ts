import { DestroyRef, inject, Injectable, Injector } from '@angular/core';
import { ActiveCharacterService } from '@axe/application/character/active-character.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ReplayStateService } from '@axe/application/replay/replay-state.service';
import { SHELF_HANDS } from '@axe/application/shelf/shelf-hands';
import { goesOnShelf } from '@axe/application/shelf/shelf-menu.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import type { PieceKeyWalkService } from '@axe/application/tabletop/piece-key-walk.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { TargetSetsService } from '@axe/application/tabletop/target-sets.service';
import { ThirdPersonService } from '@axe/application/tabletop/third-person.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { VisualNovelModeService } from '@axe/application/ui/visual-novel-mode.service';
import { isTypingTarget } from '@axe/core/input/typing-target';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { isElementNode } from '@axe/core/util/dom-node';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { DisclosureMode, switchedDisclosureMode } from '@axe/domain/disclosure/disclosure';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { FirstPersonMove } from '@axe/domain/tabletop/first-person/first-person-lattice';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { screenBearingOf } from '@axe/domain/ui/compass';
import {
  tabletopKeyDown,
  TabletopKeyFocus,
  TabletopShortcutCommand,
  walkOfCommand,
} from '@axe/features/keyboard/tabletop-shortcut';
import { isTabletopDropTarget } from '@axe/ui/tabletop/table-drop-target';

type DisclosablePiece = GameCharacter | Card | DiceSymbol | TextNote;

function isDisclosablePiece(object: GameObject): object is DisclosablePiece {
  return (
    object instanceof GameCharacter ||
    object instanceof Card ||
    object instanceof DiceSymbol ||
    object instanceof TextNote
  );
}

/**
 * The keys that act on the pieces picked out on the table: T to aim at them, Shift+T to take every
 * aim away, Alt+T to aim at every piece on the table and Alt+Shift+T at every piece on the side of
 * the first picked, or else of the one the player tools act for, and G to switch who they are
 * disclosed to; M, which takes the ruler up or puts it away;
 * Tab and Shift+Tab, which aim at the pieces of the other side one at a time, nearest first; and
 * Ctrl+C and Ctrl+V, which copy them and lay what was copied, in this room or another; and W, A, S and D,
 * with Z and C on hexes, which walk them a step (`PieceKeyWalkService`).
 *
 * The picked pieces are the ones gathered with Ctrl+click or a dragged box, or else the one piece
 * clicked last. Keys are only taken while nothing else holds the keyboard: not while typing, not
 * while a panel has the focus (the white board and the map editor use letters of their own), and
 * not in the first-person view, which answers T itself. Novel mode, the small-screen layout, the
 * streaming overlay and a replay on the board leave the table alone as well.
 */
@Injectable({ providedIn: 'root' })
export class TabletopShortcutEventHandlerService {
  private readonly selection = inject(SelectionSignalService);
  private readonly objectStore = inject(ObjectStore);
  private readonly targets = inject(PieceTargetService);
  private readonly targetSets = inject(TargetSetsService);
  private readonly effectTargeting = inject(EffectTargetingService);
  private readonly disclosure = inject(DisclosureService);
  private readonly snackbar = inject(SnackbarService);
  private readonly firstPerson = inject(FirstPersonService);
  private readonly visualNovel = inject(VisualNovelModeService);
  private readonly mobile = inject(MobileLayoutService);
  private readonly overlayMode = inject(OverlayModeService);
  private readonly replay = inject(ReplayStateService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly ruler = inject(RulerService);
  private readonly permission = inject(RolePermissionService);
  private readonly turnOrder = inject(TurnOrderService);
  private readonly activeCharacter = inject(ActiveCharacterService);
  private readonly names = inject(PieceNameService);
  private readonly modal = inject(ModalService);
  private readonly shelfHands = inject(SHELF_HANDS);
  private readonly injector = inject(Injector);
  private readonly thirdPerson = inject(ThirdPersonService);
  private readonly movePlanner = inject(MovePlannerService);
  private readonly uiSignal = inject(UiSignalService);

  /** What walks the pieces by keys, once it has been fetched (`fetchWalkAhead`). */
  private keyWalk: PieceKeyWalkService | null = null;
  /** Whether the keyboard has moved the focus since the pointer last pressed anything. */
  private keyboardMoved = false;
  /** Whether what the pointer last pressed was the table. */
  private pressedTable = false;
  /** What the reader last used, the keyboard or the pointer, heard everywhere on the page, whatever is showing. */
  private lastInput: 'keyboard' | 'pointer' = 'pointer';
  /** What had the focus last, which it comes back to as the reader comes back to the window. */
  private lastFocused: EventTarget | null = null;

  constructor() {
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keydown', this.onAnyKey, true);
    document.addEventListener('pointerdown', this.onPointerDown, true);
    document.addEventListener('focusin', this.onFocusIn, true);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('keydown', this.onKeyDown);
      document.removeEventListener('keydown', this.onAnyKey, true);
      document.removeEventListener('pointerdown', this.onPointerDown, true);
      document.removeEventListener('focusin', this.onFocusIn, true);
    });
  }

  private readonly onAnyKey = (): void => {
    this.lastInput = 'keyboard';
  };

  private readonly onPointerDown = (event: Event): void => {
    this.lastInput = 'pointer';
    this.keyboardMoved = false;
    this.pressedTable = isElementNode(event.target) && isTabletopDropTarget(event.target);
  };

  /**
   * A focus moved while the keyboard was what the reader last used was moved by the keyboard, by Tab
   * or any other key; a focus given back to what had it, as the reader comes back to the window from
   * another, moved nowhere.
   */
  private readonly onFocusIn = (event: FocusEvent): void => {
    const cameBack = event.relatedTarget === null && event.target === this.lastFocused;
    this.lastFocused = event.target;
    if (this.lastInput === 'keyboard' && !cameBack) this.keyboardMoved = true;
  };

  /**
   * Where the focus is, as the keys on the table read it: on nothing where it is on the page itself;
   * where the pointer left it, or a dialog gave it back after a press, while the keyboard has not
   * moved it since; else where the keyboard moved it.
   */
  private focusOf(focused: Element | null): TabletopKeyFocus {
    if (!focused || focused === document.body || focused === document.documentElement) return 'none';
    return this.keyboardMoved ? 'keyboard' : 'pressed';
  }

  /** Does what a command asks of the picked pieces, telling the user how many it touched. */
  run(command: TabletopShortcutCommand): void {
    this.keyWalk?.settle();
    if (command === 'target') this.aimAtPicked();
    else if (command === 'clearTargets') this.takeAimsAway();
    else if (command === 'targetAll') this.targetSets.aimAtAll();
    else if (command === 'targetSide') this.targetSets.aimAtSideOf(this.sideBase());
    else if (command === 'nextTarget') this.aimOnward(1);
    else if (command === 'previousTarget') this.aimOnward(-1);
    else if (command === 'toggleRuler') this.takeRuler();
    else if (command === 'copy') this.copyPicked();
    else if (command === 'paste') this.paste();
    else this.switchDisclosure();
  }

  private blocked(): boolean {
    return (
      this.visualNovel.active() ||
      this.mobile.isActive() ||
      this.overlayMode.active() ||
      this.firstPerson.showing() ||
      this.replay.isBoardMode()
    );
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || this.blocked()) return;
    const command = tabletopKeyDown(event.key, {
      focus: this.focusOf(document.activeElement),
      onTable: this.pressedTable,
      wordsPicked: document.getSelection()?.isCollapsed === false,
      modal: this.modal.isShow || document.querySelector('[aria-modal="true"]') !== null,
      typing: isTypingTarget(event.target),
      composing: event.isComposing,
      chord: event.ctrlKey || event.metaKey,
      alt: event.altKey,
      shift: event.shiftKey,
      code: event.code,
    });
    if (!command) return;
    if (
      (command === 'nextTarget' || command === 'previousTarget') &&
      this.targets.aimOrderFrom(this.aimedFrom()).length < 1
    ) {
      return;
    }
    if (command === 'copy' && !this.pickedPieces().some(goesOnShelf)) return;
    const move = walkOfCommand(command);
    if (move) {
      if (this.walkPicked(move, event.repeat)) event.preventDefault();
      return;
    }
    event.preventDefault();
    this.run(command);
  };

  /**
   * Walks the pieces picked a step the way given from the top of the screen, however the table is turned, the
   * one clicked last first among them. Answers whether the key was for that: while a piece is followed from
   * behind, the keys walk that one instead, unless a move is being worked out.
   */
  private walkPicked(move: FirstPersonMove, held: boolean): boolean {
    if (this.thirdPerson.following() && !this.movePlanner.isPlanning()) return false;
    const last = this.selection.selectedObject()?.identifier;
    const pieces = this.pickedPieces().filter((piece) => piece instanceof GameCharacter);
    pieces.sort((a, b) => Number(b.identifier === last) - Number(a.identifier === last));
    const step = { bearing: screenBearingOf(this.uiSignal.tableViewRotationZ()), move, held };
    if (this.keyWalk) return this.keyWalk.press(pieces, step);
    if (pieces.length < 1 && !this.movePlanner.isPlanning()) return false;
    if (!held) void this.fetchWalkAhead().then(() => this.keyWalk?.press(pieces, step));
    return true;
  }

  /** Fetches what walks the pieces by keys ahead of the first key pressed for it, as the table does once it stands. */
  fetchWalkAhead(): Promise<void> {
    return trackLazyLoad(import('@axe/application/tabletop/piece-key-walk.service')).then(
      ({ PieceKeyWalkService }) => {
        this.keyWalk ??= this.injector.get(PieceKeyWalkService);
      },
      () => undefined
    );
  }

  /** Copies the things picked, to be pasted in this room or another. */
  private copyPicked(): void {
    const things = this.pickedPieces().filter(goesOnShelf);
    void this.shelfHands?.().then((shelf) => shelf.copy(things));
  }

  /** Lays what was last copied under the pointer. */
  private paste(): void {
    void this.shelfHands?.().then((shelf) => shelf.paste());
  }

  /** Takes the ruler up or puts it away, for a seat playing at the table; one watching has none. */
  private takeRuler(): void {
    if (!this.permission.canEditTabletop()) return;
    this.ruler.toggle();
  }

  private pickedPieces(): GameObject[] {
    const identifiers = [...this.selection.selectedObjects()];
    const last = this.selection.selectedObject();
    if (identifiers.length < 1 && last) identifiers.push(last.identifier);
    return identifiers
      .map((identifier) => this.objectStore.get(identifier))
      .filter((object): object is GameObject => object != null);
  }

  /** The piece whose side Alt+Shift+T aims at: the first character picked, else the one the player tools act for. */
  private sideBase(): GameCharacter | null {
    const picked = this.pickedPieces().find((piece) => piece instanceof GameCharacter);
    if (picked instanceof GameCharacter) return picked;
    const playing = this.objectStore.get(this.activeCharacter.identifier() ?? '');
    return playing instanceof GameCharacter ? playing : null;
  }

  private aimAtPicked(): void {
    const characters = this.pickedPieces().filter((piece) => piece instanceof GameCharacter);
    if (characters.length < 1) {
      this.snackbar.show(this.t('feature.keyboard.tabletop.nothingToTarget'));
      return;
    }
    this.targets.setOnly(characters);
    this.snackbar.show(this.t('feature.keyboard.tabletop.targeted', { count: characters.length }));
  }

  /**
   * Aims at the next piece of the other side, or the one before, from the piece the aim is taken from:
   * the first this seat sees of the piece whose turn it is, the piece picked last, the piece this seat
   * plays and the first piece of its own it may aim at (see `PieceTargetService.aimNext`). The key is
   * read only where there is a piece to aim at, and moves the focus on as anywhere else where there is
   * none.
   */
  private aimOnward(step: 1 | -1): void {
    const next = this.targets.aimNext(this.aimedFrom(), step);
    if (next) this.snackbar.show(this.t('feature.keyboard.tabletop.targetedOne', { name: this.names.shown(next) }));
  }

  private aimedFrom(): GameCharacter | null {
    const piece = (identifier: string | null | undefined) => {
      const found = identifier ? this.objectStore.get(identifier) : null;
      return found instanceof GameCharacter ? found : null;
    };
    const me = PeerCursor.myCursor?.userId ?? '';
    return this.targets.aimedFromOf([
      piece(this.turnOrder.currentIdentifier),
      piece(this.selection.selectedObject()?.identifier),
      piece(this.activeCharacter.identifier()),
      this.targets.aimable().find((one) => me.length > 0 && one.owner === me),
    ]);
  }

  private takeAimsAway(): void {
    if (!this.targets.anything() && !this.effectTargeting.isPicking()) return;
    this.targets.clear();
    this.snackbar.show(this.t('feature.keyboard.tabletop.targetsCleared'));
  }

  private switchDisclosure(): void {
    const pieces = this.pickedPieces()
      .filter(isDisclosablePiece)
      .filter((piece) => this.disclosure.canEdit(piece));
    if (pieces.length < 1) {
      this.snackbar.show(this.t('feature.keyboard.tabletop.nothingToDisclose'));
      return;
    }
    const next = switchedDisclosureMode(pieces.map((piece) => piece.disclosureMode));
    for (const piece of pieces) {
      if (piece.disclosureMode === next) continue;
      piece.disclosureMode = next;
      piece.update();
    }
    const key = next === DisclosureMode.All ? 'disclosedToAll' : 'disclosedToGm';
    this.snackbar.show(this.t(`feature.keyboard.tabletop.${key}`, { count: pieces.length }));
  }
}
