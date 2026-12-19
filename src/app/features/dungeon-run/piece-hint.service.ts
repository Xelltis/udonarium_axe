import { computed, DestroyRef, inject, Injectable } from '@angular/core';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { POINTED_PIECE_COLOUR, PointedPieceService } from '@axe/application/tabletop/pointed-piece.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TableToolInHandService } from '@axe/application/tabletop/table-tool-in-hand.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { isElementNode } from '@axe/core/util/dom-node';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import { isOnTable, TABLE_LAYER } from '@axe/features/dungeon-run/table-press';
import { type FloorMark, type FloorMarkLayer, layFloorMarks } from '@axe/ui/tabletop/floor-marks';

/** A handle that turns a piece, which a press on turns the piece it is a handle of. */
const PIECE_HANDLE = '.rotate-grab';
/** How far past the edge of a piece's pedestal the ring round it runs, in table pixels. */
const RING_ROOM_PX = 4;
/** How far over the ground the piece stands on the ring lies, in table pixels. */
const RING_LIFT_PX = 4;
/** How wide the ring's edge is, in table pixels, and how opaque what it rings round is. */
const RING_PX = 3;
const RING_FILL = 0.16;

/**
 * Points out, while the room is on an adventure, the piece a press where the mouse rests over the table would
 * take up, as the table says a press there is for (`TablePickService.pressedAt`), or the piece whose handle
 * the mouse is on, which a press there turns: its picture glows at its edge (`PointedPieceService`) and a
 * ring is laid on the floor round its pedestal, and its detail and handles come out for it alone (see
 * `PointedPieceService.followsPress`). Nothing is pointed out while something is carried, while a press is
 * the turn's for whom or what something taken up is for, or a walk is asked about, while a tool has the
 * presses on the table, nor for a piece locked in place, which no press takes up. A finger, which rests
 * nowhere, points out nothing.
 */
@Injectable({ providedIn: 'root' })
export class PieceHintService {
  private readonly hand = inject(HandTurnService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly pick = inject(TablePickService);
  private readonly places = inject(PiecePlaceService);
  private readonly pointed = inject(PointedPieceService);
  private readonly pointer = inject(PointerDeviceService);
  private readonly store = inject(ObjectStore);
  private readonly tabletop = inject(TabletopService);
  private readonly tools = inject(TableToolInHandService);
  private readonly wardens = inject(MoveWardenService);

  private frame: number | null = null;
  private passed: PointerEvent | null = null;

  private readonly ring = computed<readonly FloorMarkLayer[]>(() => {
    const piece = this.pointed.piece();
    if (!piece) return [];
    this.objectChange.versionOf(piece.identifier)();
    const at = this.places.standingCentreOf(piece);
    const r = pieceCentreOffsetPx(piece, this.tabletop.gridSize()) + RING_ROOM_PX;
    const ring: FloorMark = {
      kind: 'circle',
      x: at.x,
      y: at.y,
      r,
      fill: { colour: POINTED_PIECE_COLOUR, opacity: RING_FILL },
      stroke: { colour: POINTED_PIECE_COLOUR, widthPx: RING_PX },
    };
    return [{ heightPx: at.z + RING_LIFT_PX, marks: [ring] }];
  });

  constructor() {
    layFloorMarks('pointed-piece', this.ring);
    const unfollow = this.pointed.follow();
    document.addEventListener('pointermove', this.onPointerMove, true);
    document.addEventListener('pointerout', this.onPointerOut, true);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('pointermove', this.onPointerMove, true);
      document.removeEventListener('pointerout', this.onPointerOut, true);
      if (this.frame !== null) cancelAnimationFrame(this.frame);
      unfollow();
    });
  }

  /** Follows the mouse over the table, once a frame however often it tells of itself. */
  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    this.passed = event;
    this.frame ??= requestAnimationFrame(() => {
      this.frame = null;
      const { passed } = this;
      this.passed = null;
      if (passed) this.pointed.point(this.pieceAt(passed));
    });
  };

  /** Points out nothing once the mouse has left the page. */
  private readonly onPointerOut = (event: PointerEvent): void => {
    if (event.relatedTarget === null) this.pointed.point(null);
  };

  /**
   * The piece a press where the mouse is would take up, or turn by its handle the mouse is on, or null where
   * it would do neither.
   */
  private pieceAt(event: PointerEvent): GameCharacter | null {
    if (!this.wardens.current || event.buttons !== 0 || this.pointer.isDragging || this.tools.isInHand()) return null;
    if (this.hand.armed() !== null || this.hand.offered() !== null) return null;
    const { clientX: x, clientY: y, target } = event;
    const handle = isElementNode(target) ? target.closest(`${TABLE_LAYER} ${PIECE_HANDLE}`) : null;
    const handled = handle?.closest('[data-object-id]')?.getAttribute('data-object-id');
    const hit = handle ? null : isOnTable(this.pick, target, x, y) ? this.pick.pressedAt(x, y) : null;
    const id = handled ?? hit?.target.id;
    const thing = id ? this.store.get(id) : null;
    return thing instanceof GameCharacter && !thing.isLock ? thing : null;
  }
}
