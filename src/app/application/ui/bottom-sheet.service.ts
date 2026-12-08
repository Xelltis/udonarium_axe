import { ComponentRef, inject, Injectable, InjectionToken, Injector, Type, ViewContainerRef } from '@angular/core';
import { withdrawWhenOutOfSight } from '@axe/application/ui/out-of-sight-windows';
import { BOTTOM_SHEET_FRAME_COMPONENT, ContentFrame } from '@axe/application/ui/overlay-components';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { injectorHoldingDialogs } from '@axe/application/ui/window-dialogs';
import { GameObject } from '@axe/core/sync/game-object';

/** How a sheet opens: what it is called, how tall it is, and what opened it. */
export interface BottomSheetOptions {
  /** The heading over the sheet, already translated. */
  title: string;
  /** `auto` fits the content, up to most of the screen; `full` takes the height whatever it holds. */
  size?: 'auto' | 'full';
  /**
   * The element the sheet was opened from. The sheet opens in that element's window, and above the
   * panel it stands in.
   */
  host?: Element | null;
  /**
   * Inputs set on the content component as it is made. A sheet handed something of the room is about
   * it, and is withdrawn once this seat may no longer know of it, as a panel about it is.
   */
  inputs?: Record<string, unknown>;
  /** The injector the content resolves its services from, such as the opener's own. */
  injector?: Injector;
  /** Where the sheet is drawn; the host's window, or the app's overlay layer, when left out. */
  layer?: ViewContainerRef;
}

/** The options a sheet's frame reads, with the host's stacking already worked out. */
export interface BottomSheetFrameOptions {
  title: string;
  size: 'auto' | 'full';
  /** The z-index the sheet stands at. */
  zIndex: number;
}

export const BOTTOM_SHEET_FRAME_OPTIONS = new InjectionToken<BottomSheetFrameOptions>('BOTTOM_SHEET_FRAME_OPTIONS');

/** Where a sheet stands, above the panels and below the menus and dialogs it may open. */
export const Z_BOTTOM_SHEET = 1000;

/**
 * The z-index for a sheet opened from a panel at the given z-index: its usual place, or just above
 * a panel that stands higher, such as one opened from a pinned bar.
 */
export function bottomSheetLayer(hostLayer: number | null): number {
  return hostLayer !== null && hostLayer >= Z_BOTTOM_SHEET ? hostLayer + 1 : Z_BOTTOM_SHEET;
}

/** The z-index of the panel an element stands in, or null outside one that has its own. */
export function hostPanelLayer(host: Element | null | undefined): number | null {
  const layered = host?.closest('[data-z-layer]');
  const layer = Number(layered?.getAttribute('data-z-layer'));
  return Number.isFinite(layer) && layer > 0 ? layer : null;
}

/**
 * A sheet that is open, for whoever opened it and for the content inside it.
 *
 * The content injects it to close the sheet, with an answer or without one.
 */
export class BottomSheetRef<R = unknown> {
  private settle!: (result: R | null) => void;
  private dispose: (() => void) | null = null;
  private isClosed = false;
  private withdrawnOutOfSight = false;

  /** Resolves once the sheet is gone: with what the content answered, or null when it was dismissed. */
  readonly closed: Promise<R | null> = new Promise<R | null>((resolve) => (this.settle = resolve));

  /** Closes the sheet. Only the first answer counts. */
  close(result: R | null = null): void {
    if (this.isClosed) return;
    this.isClosed = true;
    this.settle(result);
    const dispose = this.dispose;
    this.dispose = null;
    dispose?.();
  }

  /** Whether the sheet has closed. */
  get isOpen(): boolean {
    return !this.isClosed;
  }

  /**
   * Whether the sheet was withdrawn because this seat may no longer know of what it was handed. What
   * the content left half typed is then let go of as it goes, rather than written.
   */
  get isWithdrawn(): boolean {
    return this.withdrawnOutOfSight;
  }

  /** Closes the sheet unanswered and unwritten, as one about something this seat may no longer know of. */
  withdraw(): void {
    if (this.isClosed) return;
    this.withdrawnOutOfSight = true;
    this.close(null);
  }

  /** Hands the ref the way to take the sheet down, once it is drawn. */
  attach(dispose: () => void): void {
    this.dispose = dispose;
  }
}

/**
 * Opens a component in a sheet that rises from the bottom of the screen.
 *
 * On a phone a sheet is where a row's settings and actions are worked on, out of the narrow row
 * itself; on a wider screen the same sheet stands in the middle as a dialog. It opens in the
 * overlay layer like menus and dialogs do, because a sheet drawn inside the panel would be held by
 * the panel's own layout.
 */
@Injectable({ providedIn: 'root' })
export class BottomSheetService {
  private readonly overlays = inject(OverlayLayers);

  private readonly open$: BottomSheetRef[] = [];

  /** Opens a component in a sheet, and returns the open sheet. */
  open<R = unknown>(component: Type<unknown>, options: BottomSheetOptions): BottomSheetRef<R> {
    const ref = new BottomSheetRef<R>();
    const layer =
      options.layer ??
      this.overlays.layerFor(options.host?.ownerDocument) ??
      this.overlays.current() ??
      this.overlays.main;
    // The frame is handed in by the app, so this layer does not import it.
    const frameClass = layer?.injector.get(BOTTOM_SHEET_FRAME_COMPONENT);
    if (!frameClass || !layer) {
      ref.close(null);
      return ref;
    }

    const frameOptions: BottomSheetFrameOptions = {
      title: options.title,
      size: options.size ?? 'auto',
      zIndex: bottomSheetLayer(hostPanelLayer(options.host)),
    };
    const ended = new AbortController();
    const injector = injectorHoldingDialogs(options.injector ?? layer.injector, ended.signal, [
      { provide: BottomSheetRef, useValue: ref },
      { provide: BOTTOM_SHEET_FRAME_OPTIONS, useValue: frameOptions },
    ]);

    const frame: ComponentRef<ContentFrame> = layer.createComponent(frameClass, {
      index: layer.length,
      injector,
    });
    frame.changeDetectorRef.detectChanges();
    const content = frame.instance.content().createComponent(component, { injector });
    for (const [name, value] of Object.entries(options.inputs ?? {})) content.setInput(name, value);
    const about = Object.values(options.inputs ?? {}).filter((value) => value instanceof GameObject);
    if (about.length > 0) {
      const stopWatching = withdrawWhenOutOfSight(
        content.injector,
        () => about,
        () => ref.withdraw()
      );
      content.onDestroy(stopWatching);
    }

    this.open$.push(ref as BottomSheetRef);
    ref.attach(() => frame.destroy());
    frame.onDestroy(() => {
      ended.abort();
      const index = this.open$.indexOf(ref as BottomSheetRef);
      if (index >= 0) this.open$.splice(index, 1);
      ref.close(null);
    });
    return ref;
  }

  /** Whether any sheet is open. */
  get isOpen(): boolean {
    return this.open$.length > 0;
  }

  /** Closes every open sheet unanswered, as leaving the sheet's panel does. */
  closeAll(): void {
    for (const ref of [...this.open$]) ref.close(null);
  }
}
