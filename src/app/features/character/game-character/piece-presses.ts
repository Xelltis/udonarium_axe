import { effect } from '@angular/core';
import { CardTargetService } from '@axe/application/card/card-target.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { PiecePartPickService } from '@axe/application/tabletop/piece-part-pick.service';
import { PiecePartsService } from '@axe/application/tabletop/piece-parts.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { isMouseEvent } from '@axe/core/util/dom-node';
import { type BuffViewMode } from '@axe/domain/character/buff-view-mode';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  GameCharacterMenuHost,
  GameCharacterMenuOpenerService,
  screenCentreOf,
} from '@axe/features/character/game-character/game-character-menu-opener.service';
import { landsOnPiece, opensDetailOnDoubleClick } from '@axe/features/character/game-character/piece-double-click';
import { PieceRightDrag } from '@axe/features/character/game-character/piece-right-drag';

/** What the presses on a piece reach: its menu, its aim, its parts and the pointer. */
export interface PiecePressesSources {
  readonly menu: GameCharacterMenuOpenerService;
  readonly contextMenu: ContextMenuService;
  readonly pointer: PointerDeviceService;
  readonly selection: SelectionSignalService;
  readonly effectTargeting: EffectTargetingService;
  readonly cardTarget: CardTargetService;
  readonly pieceTarget: PieceTargetService;
  readonly store: ObjectStore;
  readonly parts: PiecePartsService;
  readonly partPick: PiecePartPickService;
  /** The piece pressed, or null while none is bound. */
  readonly character: () => GameCharacter | null;
  /** The piece's own element, once the view is up. */
  readonly root: () => HTMLElement | undefined;
  /** Whether the piece is seen flat, where a right drag turns the view rather than opening the menu. */
  readonly flat: () => boolean;
  /** How the buffs over the piece are drawn, which its menu switches. */
  readonly buffViewMode: () => BuffViewMode;
  readonly setBuffViewMode: (mode: BuffViewMode) => void;
  /** How far from the piece's middle, on screen, a radial menu keeps clear of what is drawn round it. */
  readonly clearanceRadius: (bounds: DOMRect) => number;
}

/**
 * The presses on a piece that are not a move: its menu, from a right click, a right drag or a part of
 * it; its detail, from a double click; and the aim at it or at one of its parts, from an Alt press.
 */
export class PiecePresses {
  /** The piece's menu, which a right-click or a right-drag on it opens. */
  private readonly menuHost: GameCharacterMenuHost = {
    buffViewMode: () => this.from.buffViewMode(),
    setBuffViewMode: (mode) => this.from.setBuffViewMode(mode),
    bounds: () => this.from.root()?.getBoundingClientRect(),
    clearanceRadius: (bounds) => this.from.clearanceRadius(bounds),
  };

  /** Says to the menu what draws this piece, for as long as it does, so its detail can open the menu too. */
  private readonly menuAttached = effect((onCleanup) => {
    const identifier = this.from.character()?.identifier;
    if (!identifier) return;
    onCleanup(this.from.menu.attach(identifier, this.menuHost));
  });

  private readonly rightDrag = new PieceRightDrag({
    flat: () => this.from.flat(),
    cancelTableGesture: () => this.from.selection.cancelTableGesture(),
    closeMenu: () => this.from.contextMenu.close(),
    openMenu: (at) => {
      const char = this.from.character();
      if (char) this.from.menu.open(char, this.menuHost, at, at, screenCentreOf(this.menuHost.bounds(), at));
    },
  });

  /** The kind of pointer that last pressed the piece, which tells a double click from a finger's double tap. */
  private pressedBy = '';

  constructor(private readonly from: PiecePressesSources) {}

  /** A press on the piece: remembered for a double click, read for Alt, and followed for a right drag. */
  pointerDown(event: PointerEvent): void {
    this.pressedBy = event.pointerType;
    this.checkKey(event);
    this.rightDrag.down(event);
  }

  pointerMove(event: PointerEvent): void {
    this.rightDrag.move(event);
  }

  pointerUp(event: PointerEvent): void {
    this.rightDrag.up(event);
  }

  pointerCancel(event: PointerEvent): void {
    this.rightDrag.cancel(event);
  }

  /** Lets go of what a right drag left on the page, as the piece goes. */
  dispose(): void {
    this.rightDrag.dispose();
  }

  /**
   * Opens the character's context menu at the pointer, if the reader may view the piece.
   *
   * When several pieces are selected the shared selection menu opens instead. Seen from above with
   * a radial menu style chosen, the menu opens as a radial menu around the piece.
   */
  contextMenu(e: Event): void {
    e.stopPropagation();
    e.preventDefault();

    const char = this.from.character();
    if (!char) return;

    if (!this.from.pointer.isAllowedToOpenContextMenu) return;

    const part = this.partPressed(e);
    if (part) {
      this.from.menu.open(part, this.menuHost, this.from.pointer.pointers[0]);
      return;
    }
    this.from.menu.open(char, this.menuHost, this.from.pointer.pointers[0]);
  }

  /**
   * Opens the piece's detail on a double click, through what the entry of its menu calls, so a seat
   * and a piece the menu would not open it for are not opened it for here either. A part drawn on the
   * picture opens its own, as its menu would. Only a plain double click of a pointer that can hover,
   * on the piece itself and not at the end of a drag, opens it (see {@link opensDetailOnDoubleClick}).
   */
  doubleClick(event: MouseEvent): void {
    const char = this.from.character();
    if (!char) return;
    const opens = opensDetailOnDoubleClick({
      pressedBy: this.pressedBy,
      withKey: event.altKey || event.ctrlKey || event.metaKey || event.shiftKey,
      onPiece: landsOnPiece(event.target, this.from.root() ?? null),
      moved: !this.from.pointer.isAllowedToOpenContextMenu,
      picking: this.from.effectTargeting.isPicking() || this.from.cardTarget.isPicking(),
    });
    if (!opens) return;
    event.stopPropagation();
    this.from.menu.run(this.partPressed(event) ?? char, 'detail', this.from.pointer.pointers[0]);
  }

  /** Aims at a part listed in the piece's card, or lets go of it, from a press on its row. */
  aimAtPart(identifier: string, event: Event): void {
    event.stopPropagation();
    const part = this.from.store.get<GameCharacter>(identifier);
    if (part instanceof GameCharacter && this.from.parts.bodyOf(part) === this.from.character()) this.aimAtPiece(part);
  }

  /** Opens the menu of a part listed in the piece's card, as a right-click on the part would. */
  openPartMenu(identifier: string, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const part = this.from.store.get<GameCharacter>(identifier);
    if (!(part instanceof GameCharacter) || this.from.parts.bodyOf(part) !== this.from.character()) return;
    this.from.menu.open(part, this.menuHost, { x: event.clientX, y: event.clientY, z: 0 });
  }

  /**
   * Aims at the piece on an Alt press, or clears every aim on Shift+Alt, swallowing the press so it
   * does not also start a drag.
   */
  checkKey(event: KeyboardEvent | MouseEvent): void {
    const keyEvent = (event || window.event) as KeyboardEvent | MouseEvent;
    if (keyEvent.shiftKey && keyEvent.altKey) {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      this.from.pieceTarget.clear();
      return;
    }

    if (keyEvent.altKey) {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      const part = this.partPressed(keyEvent);
      if (part) this.aimAtPiece(part);
      else this.toggleTarget();
    }
  }

  /**
   * Aims at a part, or lets go of it; while an effect's targets are being picked, picks it among them
   * instead, as a press on a piece drawn as itself does.
   */
  private aimAtPiece(part: GameCharacter): void {
    if (this.from.effectTargeting.isPicking()) {
      this.from.selection.selectObject(part.identifier, part.aliasName);
      return;
    }
    this.from.pieceTarget.toggle(part);
  }

  /** Marks the piece as one an effect is aimed at, or takes the mark off it. */
  private toggleTarget(): void {
    const char = this.from.character();
    if (!char) return;
    this.from.pieceTarget.toggle(char);
  }

  /** The part of the piece a press lands on, where its parts are drawn as pieces of its picture; null otherwise. */
  private partPressed(event: Event): GameCharacter | null {
    const char = this.from.character();
    if (!char || !isMouseEvent(event)) return null;
    return this.from.partPick.partAt(char, event.clientX, event.clientY);
  }
}
