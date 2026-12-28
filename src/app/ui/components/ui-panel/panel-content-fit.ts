import { afterNextRender, DestroyRef, inject, Injector } from '@angular/core';
import { PanelRotationDegrees, PanelService, PanelSize } from '@axe/application/ui/panel.service';
import { viewSizeOf } from '@axe/core/util/dom-node';
import { observeSize } from '@axe/core/util/observe-size';
import { grownCorner, leastSizeCorrection } from '@axe/ui/components/ui-panel/panel-geometry';

/** What a frame is grown to fit its content by, and kept at the least size its content names. */
export interface PanelContentFitHost {
  /** Whether the frame stands where its content may not resize it: filling the screen, on a narrow screen, or docked. */
  standsApart(): boolean;
  /** Whether the frame is docked at a side, where its column gives it its size. */
  isDocked(): boolean;
  /** Where the frame's corner stands, by its own numbers. */
  corner(): { left: number; top: number };
  /** Stands the frame's corner here, by its own numbers. */
  setCorner(left: number, top: number): void;
  /** How wide and how tall the frame stands, by its own numbers. */
  width(): number;
  height(): number;
  /** Sizes the frame, by its own numbers. */
  setSize(width: number, height: number): void;
  /** How narrow and how short the reader may resize the frame to. */
  minWidth(): number;
  minHeight(): number;
  /** Has the frame drawn again at the size its own numbers give, written from code. */
  redraw(): void;
  /** The quarter-turn the frame is drawn at. */
  rotation(): PanelRotationDegrees;
  /** The frame's own panel, which keeps its place and size. */
  panel(): PanelService;
  /** The least size the frame's content names, or nothing where it names none. */
  leastSize(): PanelSize | null | undefined;
  /** Draws the frame in to the table's part of the screen. */
  keepToTable(): void;
  /** The frame's element. */
  element(): HTMLElement;
}

/**
 * Grows a frame to a size its content asks for and gives back the one it had, and keeps a frame whose
 * content names a least size at it. Made where services can be injected, as the frame's component
 * makes its fields.
 */
export class PanelContentFit {
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  /** The size the frame stood at before its content had it grow, to give back; null while it has not grown. */
  private sizeBeforeFit: { width: number; height: number } | null = null;
  /** Where the frame stood before its content had it grow, to stand there again as it gives the size back. */
  private placeBeforeFit: { left: number; top: number } | null = null;
  /** Where the frame was left standing once it grew, so that one moved since is not stood back. */
  private fittedAt: { left: number; top: number } | null = null;

  constructor(private readonly host: PanelContentFitHost) {}

  /** The size the frame stood at before its content had it grow, to give back; null while it has not grown. */
  get sizeBefore(): { width: number; height: number } | null {
    return this.sizeBeforeFit;
  }

  /** Forgets the size the frame grew from, which the reader's own size takes the place of. */
  forgetSizeBefore(): void {
    this.sizeBeforeFit = null;
  }

  /**
   * Grows the panel to a size its content asked for, or gives back the one it had.
   *
   * The size it had is put aside on the way out and given back on the way in, so a panel that
   * grew to show everything returns to whatever the reader had set it to. A docked panel keeps the
   * size its column gives it. It grows toward the side with more room (see `grownCorner`), and one the
   * new size still takes past the edge of the screen, or of the table's part of it (see `keepToTable`),
   * is drawn in; given its size back, it stands where it stood before, unless something has moved it
   * in between.
   */
  resizeTo(size: { width: number; height: number } | null): void {
    if (this.host.standsApart()) return;

    if (size) {
      if (!this.sizeBeforeFit) {
        this.sizeBeforeFit = { width: this.host.width(), height: this.host.height() };
        this.placeBeforeFit = this.host.corner();
      }
      const screen = viewSizeOf(this.host.element());
      const grown = {
        width: Math.max(this.host.minWidth(), Math.min(size.width, screen.width)),
        height: Math.max(this.host.minHeight(), Math.min(size.height, screen.height)),
      };
      const corner = grownCorner(
        { ...this.host.corner(), width: this.host.width(), height: this.host.height() },
        grown,
        screen
      );
      this.host.setSize(grown.width, grown.height);
      this.standCornerAt(corner);
    } else {
      if (!this.sizeBeforeFit) return;
      this.host.setSize(this.sizeBeforeFit.width, this.sizeBeforeFit.height);
      this.sizeBeforeFit = null;
      const fitted = this.fittedAt;
      const now = this.host.corner();
      if (this.placeBeforeFit && fitted?.left === now.left && fitted.top === now.top) {
        this.standCornerAt(this.placeBeforeFit);
      }
    }
    this.host.redraw();
    const at = this.host.corner();
    const onScreen = PanelService.clampPanelOptionToViewport(
      { ...at, width: this.host.width(), height: this.host.height(), rotationDegrees: this.host.rotation() },
      this.host.panel()
    );
    this.standCornerAt({ left: onScreen.left ?? at.left, top: onScreen.top ?? at.top });
    afterNextRender(
      {
        write: () => {
          this.host.keepToTable();
          this.fittedAt = this.sizeBeforeFit ? this.host.corner() : null;
        },
      },
      { injector: this.injector }
    );
  }

  /**
   * Widens the panel to a width its content asked for, keeping its height, where it stands narrower;
   * given null, gives back the size it had before (see {@link resizeTo}). In a window of its own, the
   * window is what is widened.
   */
  widenTo(width: number | null): void {
    if (this.host.panel().windowed()) this.widenWindow(width);
    else if (width === null) this.resizeTo(null);
    else if (this.host.width() < width) this.resizeTo({ width, height: this.host.height() });
  }

  /** How wide the window of its own was before its content had it wider, and how wide it was made, in px. */
  private windowWidened: { readonly from: number; readonly to: number } | null = null;

  /**
   * Widens the window the panel has to itself, moved to the left where it would run off the screen, or
   * gives back the width it had: only to one still as wide as it was made, so that one its reader has
   * resized since, or that had no room to grow so far, is not left narrower than it was.
   */
  private widenWindow(width: number | null): void {
    const view = this.host.element().ownerDocument.defaultView;
    if (!view) return;
    if (width === null) {
      const widened = this.windowWidened;
      this.windowWidened = null;
      if (widened && Math.abs(view.innerWidth - widened.to) <= 1) view.resizeBy(widened.from - widened.to, 0);
      return;
    }
    const by = width - view.innerWidth;
    if (by <= 0) return;
    this.windowWidened = { from: this.windowWidened?.from ?? view.innerWidth, to: width };
    const past = view.screenX + view.outerWidth + by - view.screen.availWidth;
    if (past > 0) view.moveBy(-Math.min(past, view.screenX), 0);
    view.resizeBy(by, 0);
  }

  /** Stands the frame's corner here, by its own numbers and on its element alike. */
  private standCornerAt(corner: { left: number; top: number }): void {
    this.host.setCorner(corner.left, corner.top);
    const panel = this.host.element();
    panel.style.left = `${corner.left}px`;
    panel.style.top = `${corner.top}px`;
  }

  /**
   * Keeps a panel whose content names a least size at it, as the panel or the window it stands
   * in is resized, until the frame goes.
   */
  watchLeastSize(): void {
    const panel = this.host.element();
    const view = panel.ownerDocument.defaultView ?? window;
    const keep = () => this.keepLeastSize();
    const stopWatching = observeSize(panel, keep);
    view.addEventListener('resize', keep);
    this.destroyRef.onDestroy(() => {
      stopWatching();
      view.removeEventListener('resize', keep);
    });
    keep();
  }

  /**
   * Keeps the panel at least as large as its content needs, and pulls it back inside the window.
   *
   * Called as the panel or the window is resized for a panel whose content names a least size;
   * does nothing while it needs none.
   */
  private keepLeastSize(): void {
    const least = this.host.leastSize();
    if (!least || this.host.isDocked()) return;

    const panel = this.host.element();
    const now = {
      left: panel.offsetLeft,
      top: panel.offsetTop,
      width: parseInt(panel.style.width),
      height: parseInt(panel.style.height),
    };
    const fix = leastSizeCorrection(now, least, viewSizeOf(panel));
    if (fix.width !== undefined) panel.style.width = `${fix.width}px`;
    if (fix.height !== undefined) panel.style.height = `${fix.height}px`;
    if (fix.left !== undefined) panel.style.left = `${fix.left}px`;
    if (fix.top !== undefined) panel.style.top = `${fix.top}px`;
  }
}
