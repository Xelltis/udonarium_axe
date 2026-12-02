import { DOCUMENT } from '@angular/common';
import {
  ApplicationRef,
  ComponentRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
  inject,
  Injectable,
  RendererFactory2,
  signal,
  ViewContainerRef,
} from '@angular/core';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { PanelFrame, PanelService } from '@axe/application/ui/panel.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';
import { PanelWindowLayerComponent } from '@axe/features/panels/panel-window-layer.component';
import { windowRendererFactory } from '@axe/features/panels/window-renderer';

/**
 * What a panel drawn in a window of its own has to be told, on top of the app's own sheet.
 *
 * The frame belongs to the operating system now, so the panel's own — its place on the
 * table, its size, the corner it is dragged by, the button that shuts it — has nothing left
 * to describe, and a second set of window controls inside a window is only confusing. What
 * the panel's content put in the bar is left alone: those work on what it is showing, not on
 * the frame, and are the same use here as anywhere.
 *
 * Only the window's own panel is told this. A panel opened from it stands in the window as it
 * would on the table, frame and all.
 */
const WINDOW_SHEET = `
  html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; background: var(--ui-bg); }
  body { display: flow-root; overflow: clip; }
  [data-panel-window-frame] [data-panel-frame-controls] { display: none !important; }
  [data-panel-window-frame] .draggable-panel {
    position: static !important;
    inset: auto !important;
    width: 100% !important;
    height: 100dvh !important;
    max-width: none !important;
    max-height: none !important;
    rotate: 0deg !important;
    border-radius: 0 !important;
    border: none !important;
  }
`;

/** How to put one panel in a window, and how to put it back. */
export interface PanelWindowRequest {
  /** What tells this panel from every other one out there. */
  key: string;
  width?: number;
  height?: number;
  /** Draws the panel into the layer belonging to the new window. */
  open: (host: ViewContainerRef) => void;
  /** Draws it on the table again, once the window has gone. */
  restore: () => void;
  /**
   * Called while the window is still standing, for panels that moved rather than reopened.
   *
   * A moved panel is the same view over there, so it has to be brought home before the
   * window's layer is taken down, or it goes down with it. Given one, `restore` is not used.
   */
  leaving?: () => void;
}

interface OpenWindow {
  request: PanelWindowRequest;
  window: Window;
  /** Held rather than read back off the window, which gives up its document once it is closed. */
  document: Document;
  layer: ComponentRef<PanelWindowLayerComponent>;
  /** What the window's own nodes are made with, let go once the window has. */
  injector: EnvironmentInjector;
  watchdog: ReturnType<typeof setInterval>;
  /** Set once the panel has arrived, so an empty layer afterwards means the panel has gone. */
  arrived: boolean;
}

/**
 * Panels taken out into windows of their own.
 *
 * The panel is not moved: it is closed here and opened there, into a layer belonging to that
 * window. That costs whatever the panel was holding on screen — a half-typed line, where it
 * was scrolled to — and buys the thing moving the nodes cannot: the panel goes on being the
 * same component, told about the same room, without a copy of the application behind it.
 *
 * The component itself stays in this application. Only its nodes are over there, so what it
 * is showing arrives the same way as in the main window. How a panel is opened is not known
 * here — the caller brings that, which is how a panel belonging to one piece on the table can
 * be taken out as readily as one belonging to the room.
 *
 * The window's layer is offered to `OverlayLayers` as well, so a menu, a dialogue or a
 * tooltip opened from the panel appears in the window the reader is looking at, and its
 * document to `FileArchiver`, so files dropped on the window are taken in as files dropped on
 * the page are, for as long as the window is out.
 */
/** How often a panel's window is looked at, for one shut from outside or left empty. */
const WINDOW_WATCH_MS = 500;

@Injectable({ providedIn: 'root' })
export class PanelWindowService {
  private readonly document = inject(DOCUMENT);
  private readonly appRef = inject(ApplicationRef);
  private readonly environmentInjector = inject(EnvironmentInjector);
  private readonly rendererFactory = inject(RendererFactory2);
  private readonly viewport = inject(ViewportService);
  private readonly overlays = inject(OverlayLayers);
  private readonly fileArchiver = inject(FileArchiver);

  private readonly windows = new Map<string, OpenWindow>();

  /** Watches the app's head for sheets added while a window is out, and is let go once none is. */
  private sheetWatch: MutationObserver | null = null;
  /** The copies made of each such sheet, so they can go when it does. */
  private sheetCopies = new WeakMap<Node, Element[]>();

  /** Which panels are currently in windows of their own. */
  readonly detached = signal<readonly string[]>([]);

  constructor() {
    this.document.defaultView?.addEventListener('pagehide', () => this.closeAll());
  }

  /**
   * Whether this browser will let a panel out at all.
   *
   * A phone or a tablet opens a window as one more tab, where a panel stands alone with no table
   * beside it to work with, so a screen with nothing but a finger to point with is not offered the
   * button. A PC keeps it however narrow its window, and with a touch screen as well, as it still
   * has its mouse or touchpad and opens a window of its own.
   */
  get isSupported(): boolean {
    if (this.viewport.touchOnly()) return false;
    return typeof this.document.defaultView?.open === 'function';
  }

  /** Whether the panel with this key is out in a window of its own right now. */
  isDetached(key: string): boolean {
    return this.windows.has(key);
  }

  /**
   * Opens a panel in a window of its own.
   *
   * Called from anywhere but a click this will be refused as a pop-up, which is answered
   * with `false` rather than swallowed: the reader pressed something and is owed an answer,
   * and the caller still has the panel it was about to close.
   */
  popOut(request: PanelWindowRequest): boolean {
    const already = this.windows.get(request.key);
    if (already) {
      already.window.focus();
      return true;
    }

    const features = `popup=yes,width=${request.width ?? 520},height=${request.height ?? 680}`;
    const opened = this.document.defaultView?.open('', `axe-panel-${request.key}`, features);
    if (!opened) return false;

    const target = opened.document;
    this.dress(target);
    this.watchSheets();
    AttachedDocuments.attach(target);

    // Everything drawn in the window is made by the window's own document. Angular would
    // otherwise make it with the document the application started in and hand it over on the
    // way in, which is enough for anything the browser draws itself and not enough for the
    // parts it hands to the operating system - a select's list among them.
    const injector = createEnvironmentInjector(
      [{ provide: RendererFactory2, useValue: windowRendererFactory(this.rendererFactory, target) }],
      this.environmentInjector
    );
    const layer = createComponent(PanelWindowLayerComponent, {
      environmentInjector: injector,
      hostElement: target.body,
    });
    this.appRef.attachView(layer.hostView);
    layer.changeDetectorRef.detectChanges();
    this.overlays.attach(target, layer.instance.overlay());
    request.open(layer.instance.layer());

    const watchdog = setInterval(() => this.look(request.key), WINDOW_WATCH_MS);
    opened.addEventListener('pagehide', () => this.bringBack(request.key));
    this.fileArchiver.addDropTarget(target, { onTablePage: false });

    this.windows.set(request.key, {
      request,
      window: opened,
      document: target,
      layer,
      injector,
      watchdog,
      arrived: false,
    });
    this.detached.set([...this.windows.keys()]);
    return true;
  }

  /**
   * Takes a whole group of panels out into one window, and brings them back as one.
   *
   * The panels are not opened again over there: their views are moved into a frame belonging
   * to that window, so a half-typed line and the place a log was read to go with them, and
   * come home the same way when the window is shut. A group docked at a side leaves its column,
   * and comes home floating, at the box it stood at before it was docked.
   */
  popOutGroup(frame: PanelFrame, panels: PanelService): boolean {
    let abroad: PanelFrame | null = null;
    const home = frame.docking()?.before ?? { ...frame.framePlace(), ...frame.frameSize() };
    const box = { width: home.width, height: home.height };
    return this.popOut({
      key: `group:${frame.frameKey}`,
      width: box.width,
      height: box.height,
      open: (host) => {
        abroad = panels.openFrame(undefined, host);
        for (const handoff of frame.handOverAll()) {
          handoff.panel.windowed.set(true);
          abroad.takeIn(handoff);
        }
        frame.dismissFrame();
      },
      leaving: () => {
        const gone = abroad;
        if (!gone) return;
        const back = panels.openFrame(home);
        for (const handoff of gone.handOverAll()) {
          handoff.panel.windowed.set(false);
          back.takeIn(handoff);
        }
        gone.dismissFrame();
      },
      restore: () => undefined,
    });
  }

  /**
   * Notices a window shut from outside, and a panel that closed itself while in one.
   *
   * A panel can go without the window going: a piece deleted takes its sheet with it, and a
   * panel that only one of may stand is closed when its name is asked for again. What is left
   * is an empty window, and putting the panel back when that is shut would open it over the
   * very thing it was closed for.
   */
  private look(key: string): void {
    const held = this.windows.get(key);
    if (!held) return;
    if (held.window.closed) {
      this.bringBack(key);
      return;
    }
    if (this.holds(held)) held.arrived = true;
    else if (held.arrived) this.bringBack(key, false);
  }

  private holds(held: OpenWindow): boolean {
    return held.layer.instance.layer().length > 0;
  }

  /** Brings a panel back to the table, whether the reader asked or just shut the window. */
  bringBack(key: string, restore = true): void {
    const held = this.windows.get(key);
    if (!held) return;

    const wentOnItsOwn = held.arrived && !this.holds(held);
    const comingHome = restore && !wentOnItsOwn;

    this.windows.delete(key);
    this.detached.set([...this.windows.keys()]);
    clearInterval(held.watchdog);
    if (this.windows.size === 0) {
      this.sheetWatch?.disconnect();
      this.sheetWatch = null;
      this.sheetCopies = new WeakMap();
    }

    if (comingHome && held.request.leaving) held.request.leaving();
    AttachedDocuments.detach(held.document);
    this.overlays.detach(held.document);
    this.fileArchiver.removeDropTarget(held.document);
    held.layer.destroy();
    this.appRef.detachView(held.layer.hostView);
    held.injector.destroy();
    if (!held.window.closed) held.window.close();

    if (comingHome && !held.request.leaving) held.request.restore();
  }

  /**
   * Shuts every panel window without putting the panels back on the table.
   *
   * Called as the app's page goes away, when there is no table left to put them on.
   */
  closeAll(): void {
    for (const key of [...this.windows.keys()]) this.bringBack(key, false);
  }

  /**
   * Gives the new window the app's own stylesheet, and the corrections a framed panel needs.
   *
   * The theme's classes and a skin's colours are not written here: the window is announced to
   * `AttachedDocuments`, and whatever paints the document paints this one along with it.
   */
  private dress(target: Document): void {
    target.title = this.document.title;
    for (const node of this.document.querySelectorAll('link[rel="stylesheet"], style')) {
      target.head.appendChild(node.cloneNode(true));
    }
    const sheet = target.createElement('style');
    sheet.textContent = WINDOW_SHEET;
    target.head.appendChild(sheet);
  }

  /**
   * Carries a sheet the app adds to its head while a window is out over to every window.
   *
   * A window is given the app's sheets as they stand when it opens, and some come later: the
   * rules a select's list is laid out by are put in the first time a list is opened, which can
   * be over in a window. Without them that list is laid out as if it were part of the page.
   */
  private watchSheets(): void {
    if (this.sheetWatch) return;
    const Observer = this.document.defaultView?.MutationObserver;
    if (!Observer) return;
    this.sheetWatch = new Observer((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) if (PanelWindowService.isSheet(node)) this.copySheet(node);
        for (const node of record.removedNodes) {
          for (const copy of this.sheetCopies.get(node) ?? []) copy.remove();
          this.sheetCopies.delete(node);
        }
      }
    });
    this.sheetWatch.observe(this.document.head, { childList: true });
  }

  private copySheet(sheet: Element): void {
    const copies = this.sheetCopies.get(sheet) ?? [];
    for (const held of this.windows.values()) {
      const copy = held.document.importNode(sheet, true);
      held.document.head.appendChild(copy);
      copies.push(copy);
    }
    this.sheetCopies.set(sheet, copies);
  }

  private static isSheet(node: Node): node is Element {
    if (node.nodeName === 'STYLE') return true;
    return node.nodeName === 'LINK' && (node as Element).getAttribute('rel') === 'stylesheet';
  }
}
