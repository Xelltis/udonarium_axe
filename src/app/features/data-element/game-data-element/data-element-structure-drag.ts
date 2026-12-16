import { DestroyRef, inject, signal } from '@angular/core';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { DataElementDragService } from '@axe/application/ui/data-element-drag.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { isDomNode } from '@axe/core/util/dom-node';
import { DataElement } from '@axe/domain/data/data-element';
import { DataElementEditService } from '@axe/features/data-element/game-data-element/data-element-edit.service';
import { DataElementTouchDrag } from '@axe/features/data-element/game-data-element/data-element-touch-drag';
import {
  canDropStructureElement,
  type DataElementDropPosition,
  resolveDropPosition,
} from '@axe/features/data-element/game-data-element/game-data-element-structure-drop';
import { moveStructureElement } from '@axe/features/data-element/game-data-element/game-data-element-structure-ops';

/** What a row is carried by to put its sheet in another order. */
export interface DataElementStructureDragHost {
  /** The element the row draws, read as a signal. */
  element(): DataElement;
  /** Whether the row is being edited, which a sheet is put in order in. */
  isEdit(): boolean;
  /** Whether the row is a picture in an image list, which is never carried. */
  isImage(): boolean;
  /** Whether this reader may only read the row. */
  isReadOnly(): boolean;
  /** How deep in the sheet the row stands. */
  depth(): number;
  /** The row's own element. */
  hostElement(): HTMLElement;
}

/**
 * Puts a sheet in another order by carrying its rows by their handles: with the browser's own drag
 * under a mouse, and with a finger or a pen on a touch screen, marking where a row carried over this
 * one would land. Made where services can be injected, as the row's component makes its fields.
 */
export class DataElementStructureDrag {
  private readonly dataElementDrag = inject(DataElementDragService);
  private readonly objectStore = inject(ObjectStore);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly edit = inject(DataElementEditService);
  private touchDrag: DataElementTouchDrag | null = null;

  /** Where a row carried over this one would land: before it, after it, inside it, or nowhere. */
  readonly dropPosition = signal<DataElementDropPosition | null>(null);

  constructor(private readonly host: DataElementStructureDragHost) {
    inject(DestroyRef).onDestroy(() => this.touchDrag?.cancel());
  }

  /**
   * Starts dragging this element by its handle to put the sheet in another order. Only in edit
   * mode, and never for a picture in an image list.
   */
  start(event: DragEvent): void {
    if (!this.host.isEdit() || this.host.isImage()) return;
    this.dataElementDrag.start(event, this.host.element().identifier);
    event.stopPropagation();
  }

  /**
   * Ends a drag started from this element's handle, whether it was dropped or not, and clears the
   * drop marker.
   */
  end(event?: DragEvent): void {
    this.dataElementDrag.end();
    this.dropPosition.set(null);
    event?.stopPropagation();
  }

  /**
   * Marks where the dragged element would land over this row, before, after or inside it, and lets
   * the drop happen there.
   *
   * A position the element may not take is left unmarked, so the browser refuses the drop.
   */
  over(event: DragEvent): void {
    const draggedElement = this.draggedElementOf(event);
    if (!draggedElement) return;

    const targetElement = this.host.element();
    const position = this.positionOver(event, targetElement);
    if (!this.canDropHere(draggedElement, targetElement, position)) return;

    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    this.dropPosition.set(position);
  }

  /**
   * Clears the drop marker once the pointer leaves this row, but not when it only moves onto
   * something inside the row.
   */
  leave(event: DragEvent): void {
    // dragleave also comes when the pointer only moves onto a child element.
    const host = event.currentTarget as HTMLElement | null;
    if (host && isDomNode(event.relatedTarget) && host.contains(event.relatedTarget)) return;
    this.dropPosition.set(null);
    event.stopPropagation();
  }

  /**
   * Moves the dragged element to where the marker showed, when that move is allowed, and clears the
   * marker and the drag either way.
   */
  drop(event: DragEvent): void {
    const draggedElement = this.draggedElementOf(event);
    const targetElement = this.host.element();
    const position = this.dropPosition() ?? this.positionOver(event, targetElement);

    this.dropPosition.set(null);
    this.dataElementDrag.end();
    if (!draggedElement || !this.canDropHere(draggedElement, targetElement, position)) return;

    event.preventDefault();
    event.stopPropagation();
    const moved = moveStructureElement(draggedElement, targetElement, position);
    if (!moved) return;
    this.edit.notify(moved.newParent, draggedElement, moved.oldParent ?? undefined);
  }

  /**
   * Starts carrying this row by its handle with a finger or a pen, among the rows beside it. The
   * browser's own drag, which a mouse uses, does not start from a touch.
   */
  pointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' || !this.host.isEdit() || this.host.isImage() || this.host.isReadOnly()) return;
    this.touchDrag?.cancel();
    this.touchDrag = new DataElementTouchDrag(
      this.host.element().identifier,
      event.currentTarget as HTMLElement,
      this.host.hostElement(),
      event,
      {
        onStart: () => this.pointerDeviceService.cancelPendingContextMenu(),
        onDrop: (targetId, side) => {
          const target = this.objectStore.get<DataElement>(targetId);
          if (target) this.edit.moveBeside(this.host.element(), target, side);
        },
      }
    );
  }

  private draggedElementOf(event: DragEvent): DataElement | null {
    const draggedId = this.dataElementDrag.getDraggedId(event);
    if (!draggedId) return null;
    return this.objectStore.get<DataElement>(draggedId) ?? null;
  }

  private positionOver(event: DragEvent, targetElement: DataElement): DataElementDropPosition {
    const currentTarget = event.currentTarget as HTMLElement | null;
    const rect = currentTarget?.getBoundingClientRect();
    return resolveDropPosition(rect ?? null, event.clientY, targetElement);
  }

  private canDropHere(
    draggedElement: DataElement,
    targetElement: DataElement,
    position: DataElementDropPosition
  ): boolean {
    if (!this.host.isEdit() || this.host.isImage()) return false;
    return canDropStructureElement(draggedElement, targetElement, position, this.host.depth());
  }
}
