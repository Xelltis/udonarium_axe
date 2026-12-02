import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ApplicationRef,
  ComponentRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
  inject,
  Injectable,
  Injector,
  RendererFactory2,
  signal,
  ViewContainerRef,
} from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { PanelFrame, PanelFrameControl, PanelPose, PanelService } from '@axe/application/ui/panel.service';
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
  /**
   * How the frame the panel left on the table stood. A panel opened again by `restore` opens turned
   * as that frame was turned; where it stands is left to `restore`, as for a panel opened anew.
   */
  pose?: PanelPose;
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
  /** The panels put into the window after it opened, in the order they came (see `PanelWindowService.join`). */
  guests: WindowGuest[];
  /**
   * The panels the window held as the first of those came, which are the window's own and come home
   * as they would have alone; null while none has come.
   */
  own: readonly PanelService[] | null;
}

/** Panels put into a window after it opened, all from one frame on the table. */
interface WindowGuest {
  readonly panels: readonly PanelService[];
  /** How their frame stood on the table (see `PanelFrame.pose`). */
  readonly pose: PanelPose;
}

/** A window out now that panels on the table can be put into, named by the panel it is showing. */
export interface JoinableWindow {
  readonly key: string;
  readonly title: string;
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
 *
 * A window is not held to the panels it was opened with: the panels of a frame on the table can be
 * put into it afterwards, as tabs of the frame it draws its panels in (see `join`).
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
  private readonly panelService = inject(PanelService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly injector = inject(Injector);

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
      guests: [],
      own: null,
    });
    this.detached.set([...this.windows.keys()]);
    return true;
  }

  /**
   * Takes a whole group of panels out into one window, and brings them back as one.
   *
   * The panels are not opened again over there: their views are moved into a frame belonging
   * to that window, so a half-typed line and the place a log was read to go with them, and
   * come home the same way when the window is shut, standing as their frame stood (see
   * `frameHome`). A group docked at a side leaves its column, and comes home floating, at the box
   * it stood at before it was docked.
   */
  popOutGroup(frame: PanelFrame, panels: PanelService): boolean {
    let abroad: PanelFrame | null = null;
    const pose = frame.pose();
    return this.popOut({
      key: `group:${frame.frameKey}`,
      width: pose.box.width,
      height: pose.box.height,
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
        const back = this.frameHome(pose, panels);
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
   * The windows out now that the panels of a frame on the table can be put into, each named by the
   * panel it is showing. A window whose panel has not arrived yet is not one of them.
   */
  joinable(): JoinableWindow[] {
    const found: JoinableWindow[] = [];
    for (const [key, held] of this.windows) {
      const front = this.homeOf(held)?.frontPanel();
      if (front) found.push({ key, title: front.title });
    }
    return found;
  }

  /**
   * Puts the panels of a frame on the table into the frame of a window already out, as tabs after
   * those there, and brings that window to the front. They are moved rather than opened again, as a
   * group taken out together is, so a half-typed line and the place a log was read to go with them. A
   * frame docked at a side leaves its column. Once the window is shut they come home together,
   * floating as their frame stood (see `frameHome`), at the box it floated at for one that was
   * docked, and apart from the panels the window was opened with, which come home as they would
   * have alone.
   *
   * Answers false, leaving them where they stand, for a window that is not out or whose panel has not
   * arrived yet, and for a frame that is not on the table.
   */
  join(frame: PanelFrame, key: string): boolean {
    const held = this.windows.get(key);
    const home = held ? this.homeOf(held) : null;
    if (!held || !home || frame === home || frame.frameDocument() !== this.document) return false;
    held.own ??= home.heldPanels();
    const pose = frame.pose();
    const panels: PanelService[] = [];
    for (const handoff of frame.handOverAll()) {
      handoff.panel.windowed.set(true);
      home.takeIn(handoff);
      panels.push(handoff.panel);
    }
    frame.dismissFrame();
    held.guests.push({ panels, pose });
    held.window.focus();
    return true;
  }

  /**
   * The button on the bar of a panel on the table that puts the panels of its frame into a window
   * already out (see `join`). It is drawn while a window is out and every panel of the frame may share
   * a frame, which is what being a tab there asks. With several windows out, it asks which one in a
   * menu where it was pressed.
   */
  joinControl(): PanelFrameControl {
    return {
      icon: 'add_to_queue',
      label: this.t('common.panel.joinWindow'),
      shown: (panel) => this.isSupported && this.detached().length > 0 && this.mayJoin(panel),
      press: (panel) => this.offerToJoin(panel),
    };
  }

  /** Whether the frame a panel stands in on the table may be put into a window: every panel it holds may share a frame. */
  private mayJoin(panel: PanelService): boolean {
    const frame = panel.standingFrame;
    if (!frame || panel.windowed()) return false;
    return frame.heldPanels().every((held) => held.isTabbable);
  }

  /**
   * Puts a panel's frame into the one window out, or asks which where there are several. The frame is
   * read again as the reader picks, since the panel may have moved or gone while the menu stood.
   */
  private offerToJoin(panel: PanelService): void {
    const frame = panel.standingFrame;
    if (!frame || !this.mayJoin(panel)) return;
    const windows = this.joinable();
    if (windows.length === 1) {
      this.join(frame, windows[0].key);
      return;
    }
    if (windows.length < 2) return;
    const into = (key: string) => {
      const standing = panel.standingFrame;
      if (standing && this.mayJoin(panel)) this.join(standing, key);
    };
    this.injector.get(ContextMenuService).open(
      this.injector.get(PointerDeviceService).pointers[0],
      windows.map(({ key, title }) => ({ name: title, action: () => into(key) })),
      this.t('common.panel.joinWindowChoose'),
      { forGuests: true }
    );
  }

  /**
   * Puts up a frame on the table for panels coming home from a window to stand in as the frame they
   * left stood (see `PanelFrame.pose`): at the box it floated at and turned as it was turned at once,
   * and folded to its bar where it was once it is drawn, as a frame folds by what it measures of
   * itself. The one place panels moved out to a window are stood again on the table.
   */
  private frameHome(pose: PanelPose, panels: PanelService = this.panelService): PanelFrame {
    const frame = panels.openFrame({ ...pose.box, rotationDegrees: pose.rotation });
    afterNextRender(
      {
        write: () => {
          if (frame.panelCount() > 0) frame.standAt(pose.box, pose.folded);
        },
      },
      { injector: this.injector }
    );
    return frame;
  }

  /** The frame a window draws its panels in: the one frame of the window's own layer, or null before its panel has arrived. */
  private homeOf(held: OpenWindow): PanelFrame | null {
    return this.panelService.framesIn(held.layer.instance.layer())[0] ?? null;
  }

  /**
   * Sends the panels put into a window after it opened home to the table, while the window still
   * stands: each lot that came from one frame in a frame of its own, standing as that frame stood,
   * without those closed in the window meanwhile. Answers whether any of the window's own panels is
   * still there to come home as it would have alone; true for a window nothing was put into.
   */
  private sendGuestsHome(held: OpenWindow): boolean {
    const home = this.homeOf(held);
    if (!home || held.own === null) return true;
    for (const guest of held.guests) {
      const back = guest.panels.flatMap((panel) => home.handOver(panel) ?? []);
      if (back.length < 1) continue;
      const frame = this.frameHome(guest.pose);
      for (const handoff of back) {
        handoff.panel.windowed.set(false);
        frame.takeIn(handoff);
      }
    }
    return held.own.some((panel) => home.heldPanels().includes(panel));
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

  /**
   * Brings a panel back to the table, whether the reader asked or just shut the window. Panels put
   * into the window afterwards come home first, each lot as its frame stood (see `join`), and the
   * window's own panels come home after them where any of those is still there: a group as its frame
   * stood, and a panel opened again by `restore` turned as its frame was (see `PanelWindowRequest.pose`).
   */
  bringBack(key: string, restore = true): void {
    const held = this.windows.get(key);
    if (!held) return;

    const wentOnItsOwn = held.arrived && !this.holds(held);
    const comingHome = restore && !wentOnItsOwn && this.sendGuestsHome(held);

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

    if (comingHome && !held.request.leaving) {
      this.panelService.runWithInitialRotation(held.request.pose?.rotation ?? 0, () => held.request.restore());
    }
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
