import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import {
  type DockColumns,
  fitDockColumns,
  hasDockColumns,
  NO_DOCK_COLUMNS,
  sameDockColumns,
  type TableRange,
  tableRangeOf,
} from '@axe/domain/ui/panel-dock';

/** The style property the width of the left column is written to on the page's root, for styles to read. */
export const TABLE_LEFT_PROPERTY = '--axe-table-left';

/** The same for the right column. */
export const TABLE_RIGHT_PROPERTY = '--axe-table-right';

/**
 * The columns of panels docked at the left and the right of the screen, and the part of the screen
 * they leave the table: the one place that says where the table is drawn across the page.
 *
 * What is drawn over the table, or kept to it, reads its range here rather than from the window,
 * from script through `tableRange` and from styles through the two properties written on the
 * page's root. With nothing docked the range is the whole window, and nothing is written.
 *
 * Panels are docked only on a screen wide enough for it, and never on the screen laid over a
 * stream. Columns asked for while they are not are kept, and drawn again once they are.
 */
@Injectable({ providedIn: 'root' })
export class PanelDockService {
  private readonly document = inject(DOCUMENT);
  private readonly viewport = inject(ViewportService);
  private readonly overlayMode = inject(OverlayModeService);
  private readonly asked = signal<DockColumns>(NO_DOCK_COLUMNS, { equal: sameDockColumns });
  private readonly screenWidth = signal(this.windowSize().width);

  /** Whether panels may be docked on this screen. */
  readonly allowed = computed(() => !this.viewport.isCompact() && !this.overlayMode.active());

  /** How wide the columns are drawn now, fitted to the screen; none where docking is not allowed. */
  readonly columns = computed(() => this.columnsOn(this.screenWidth()), { equal: sameDockColumns });

  /** Whether any column is drawn now. */
  readonly docked = computed(() => hasDockColumns(this.columns()));

  constructor() {
    const destroyRef = inject(DestroyRef);
    const view = this.document.defaultView;
    if (view) {
      const resized = () => this.screenWidth.set(view.innerWidth);
      view.addEventListener('resize', resized);
      destroyRef.onDestroy(() => view.removeEventListener('resize', resized));
    }
    this.writeColumns();
    effect(() => this.writeColumns());
    destroyRef.onDestroy(() => this.writeColumns(NO_DOCK_COLUMNS));
  }

  /** Asks for columns of these widths at the two sides, each drawn as the screen leaves room for it. */
  setColumns(asked: DockColumns): void {
    this.asked.set(asked);
  }

  /**
   * The part of the screen the table is drawn in, worked out against the window as it is at this
   * moment, so a caller answering the window being resized never reads it as it was. Called from a
   * reactive context, it is followed again as columns come and go.
   */
  tableRange(): TableRange {
    const screen = this.windowSize();
    return tableRangeOf(screen, this.columnsOn(screen.width));
  }

  private columnsOn(screenWidth: number): DockColumns {
    return this.allowed() ? fitDockColumns(this.asked(), screenWidth) : NO_DOCK_COLUMNS;
  }

  private windowSize(): { width: number; height: number } {
    const view = this.document.defaultView;
    return { width: view?.innerWidth ?? 0, height: view?.innerHeight ?? 0 };
  }

  private writeColumns({ left, right }: DockColumns = this.columns()): void {
    const style = this.document.documentElement.style;
    writeWidth(style, TABLE_LEFT_PROPERTY, left);
    writeWidth(style, TABLE_RIGHT_PROPERTY, right);
  }
}

function writeWidth(style: CSSStyleDeclaration, property: string, width: number): void {
  if (width > 0) style.setProperty(property, `${width}px`);
  else style.removeProperty(property);
}
