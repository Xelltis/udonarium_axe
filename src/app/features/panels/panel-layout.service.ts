import { DOCUMENT } from '@angular/common';
import { afterNextRender, computed, DestroyRef, inject, Injectable, Injector, signal } from '@angular/core';
import { PanelFrame, PanelService } from '@axe/application/ui/panel.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { generateUuid } from '@axe/core/util/uuid';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import {
  fitLayoutFrame,
  isPanelLayoutPanel,
  MAX_PANEL_LAYOUTS,
  mayOpenLayoutPanel,
  NO_FRONT,
  PanelLayout,
  PanelLayoutFrame,
  planPanelLayout,
  readPanelLayouts,
  StandingLayoutPanel,
  trimPanelLayoutName,
  writePanelLayouts,
} from '@axe/domain/ui/panel-layout';
import { StandingRoomPanelName } from '@axe/domain/ui/room-panel';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';

/** One frame of an arrangement being brought back: the frame its panels gather in, once there is one. */
interface FrameBeingLaid {
  readonly kept: PanelLayoutFrame;
  /** The panel standing for each place of the kept frame, null until the one opened for it arrives. */
  readonly places: (PanelService | null)[];
  home: PanelFrame | null;
}

/**
 * Keeps arrangements of the room's panels under names in this browser, and brings one back. What is
 * kept is shared by every tab of the browser, each following what the others keep.
 *
 * An arrangement holds the panels a menu entry opens, standing on the table: where each frame
 * stands, how large, whether it is folded, and the panels grouped in it as tabs. Panels about one
 * piece, panels in a window of their own, and the panel the arrangements are kept from are no part
 * of one, and bringing an arrangement back leaves them as they are.
 *
 * Bringing one back moves the panels already standing rather than opening them again, so whatever
 * they show stays; it opens the panels missing, those this seat's role may open, and closes the
 * panels the arrangement does not hold. A missing panel that stands one at a time and already stands
 * where an arrangement does not reach is left there rather than opened here. A frame kept in a larger window is moved back inside this
 * one. Nothing is brought back on a narrow screen, where every panel fills the window.
 */
@Injectable({ providedIn: 'root' })
export class PanelLayoutService {
  private readonly panels = inject(PanelService);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly viewport = inject(ViewportService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  private readonly kept = signal<readonly PanelLayout[]>(readPanelLayouts(readLocal(STORAGE_KEYS.panelLayouts)));
  /** The arrangements this browser keeps, in the order they were kept. */
  readonly layouts = this.kept.asReadonly();
  /** Whether this browser keeps as many arrangements as it may. */
  readonly isFull = computed(() => this.kept().length >= MAX_PANEL_LAYOUTS);
  /** Whether an arrangement can be brought back on this screen. */
  readonly canApply = computed(() => !this.viewport.isCompact());

  /**
   * The arrangement brought back last, with the panels that have taken its places so far. A panel
   * opened for an arrangement is held against this one when it arrives, whichever arrangement asked
   * for it. Kept until another is brought back.
   */
  private laying: { readonly frames: readonly FrameBeingLaid[]; readonly settled?: () => void } | null = null;

  constructor() {
    // Another tab of the same browser keeping or forgetting an arrangement is shown here as well.
    const view = this.document.defaultView;
    // A browser emptied as a whole says so with no key at all.
    const follow = (event: StorageEvent) => {
      if (event.key === null) this.kept.set(readPanelLayouts(readLocal(STORAGE_KEYS.panelLayouts)));
      else if (event.key === STORAGE_KEYS.panelLayouts) this.kept.set(readPanelLayouts(event.newValue));
    };
    view?.addEventListener('storage', follow);
    inject(DestroyRef).onDestroy(() => view?.removeEventListener('storage', follow));
  }

  /**
   * How many panels an arrangement kept now would hold. Read as a signal, it follows panels as
   * they are opened and closed.
   */
  standingCount(): number {
    return this.standing().length;
  }

  /**
   * Keeps the panels standing now under a name, and answers with the arrangement: null where the
   * name is empty or this browser already keeps as many as it may.
   */
  keep(name: string): PanelLayout | null {
    const trimmed = trimPanelLayoutName(name);
    if (trimmed.length < 1) return null;
    const layout: PanelLayout = { id: generateUuid(), name: trimmed, frames: this.capture() };
    const kept = this.change((layouts) => (layouts.length >= MAX_PANEL_LAYOUTS ? layouts : [...layouts, layout]));
    return kept.includes(layout) ? layout : null;
  }

  /** Keeps the panels standing now in place of what an arrangement held, under the name it has. */
  keepOver(id: string): void {
    const frames = this.capture();
    this.change((layouts) => layouts.map((layout) => (layout.id === id ? { ...layout, frames } : layout)));
  }

  /** Gives an arrangement another name, and answers whether it did: not for an empty name. */
  rename(id: string, name: string): boolean {
    const trimmed = trimPanelLayoutName(name);
    if (trimmed.length < 1) return false;
    this.change((layouts) => layouts.map((layout) => (layout.id === id ? { ...layout, name: trimmed } : layout)));
    return true;
  }

  /** Stops keeping an arrangement. */
  forget(id: string): void {
    this.change((layouts) => layouts.filter((layout) => layout.id !== id));
  }

  /**
   * Changes what this browser keeps, and answers with what it keeps then. The change is made to what
   * the browser holds at that moment, read again first, and not to what was read when the page
   * opened: another tab of the same browser may have kept or forgotten an arrangement since, and
   * writing this tab's list over it would lose that. Where the browser hands nothing back, as one
   * that refuses to keep anything, the change is made to what this page holds.
   */
  private change(update: (layouts: readonly PanelLayout[]) => readonly PanelLayout[]): readonly PanelLayout[] {
    const raw = readLocal(STORAGE_KEYS.panelLayouts);
    const next = update(raw === null ? this.kept() : readPanelLayouts(raw));
    this.kept.set(next);
    writeLocal(STORAGE_KEYS.panelLayouts, writePanelLayouts(next));
    return next;
  }

  /** The panels standing on the table that an arrangement may hold, in the order they were opened. */
  private standing(): StandingLayoutPanel<PanelService, PanelFrame>[] {
    const standing: StandingLayoutPanel<PanelService, PanelFrame>[] = [];
    for (const panel of this.panels.standingPanels()) {
      const frame = panel.standingFrame;
      if (!frame || panel.windowed() || frame.frameDocument() !== this.document) continue;
      if (!isPanelLayoutPanel(panel.reopenName)) continue;
      standing.push({ panel, name: panel.reopenName, frame });
    }
    return standing;
  }

  /** The panels standing now as the frames of an arrangement, from the frame furthest back to the one in front. */
  private capture(): PanelLayoutFrame[] {
    const names = new Map<PanelService, StandingRoomPanelName>();
    const frames: PanelFrame[] = [];
    for (const { panel, name, frame } of this.standing()) {
      names.set(panel, name);
      if (!frames.includes(frame)) frames.push(frame);
    }
    return frames
      .map((frame, opened) => ({ frame, opened, order: frame.stackOrder() }))
      .sort((a, b) => a.order - b.order || a.opened - b.opened)
      .map(({ frame }) => {
        const held = frame.heldPanels().filter((panel) => names.has(panel));
        const front = frame.frontPanel();
        return {
          ...frame.restingBox(),
          folded: frame.isFolded(),
          panels: held.map((panel) => names.get(panel)!),
          front: front ? held.indexOf(front) : NO_FRONT,
        };
      });
  }

  /**
   * Brings an arrangement back, as the class tells. `settled` is called each time a frame has been
   * stood in its place: at once, when all that stand are, and again as each panel opened for it
   * arrives and has been drawn, so whatever asked for the arrangement can come back in front of it.
   */
  apply(id: string, settled?: () => void): void {
    const layout = this.kept().find((kept) => kept.id === id);
    if (!layout || !this.canApply()) return;

    const plan = planPanelLayout(layout, this.standing());
    for (const panel of plan.closed) panel.close();

    const frames: FrameBeingLaid[] = layout.frames.map((kept, at) => ({
      kept,
      places: [...plan.frames[at]],
      home: null,
    }));
    const homes = new Set<PanelFrame>();
    for (const frame of frames) {
      const here = frame.places.filter((panel): panel is PanelService => panel !== null);
      if (here.length < 1) continue;
      frame.home = this.homeAmong(here, homes) ?? this.panels.openFrame(this.boxOf(frame.kept));
      homes.add(frame.home);
      for (const panel of here) this.gather(panel, frame);
    }
    this.laying = { frames, settled };
    for (const frame of frames) this.stand(frame);
    settled?.();

    const role = PeerCursor.myRole;
    for (const frame of frames) {
      frame.kept.panels.forEach((name, place) => {
        if (frame.places[place] !== null || !mayOpenLayoutPanel(name, role)) return;
        // A panel that stands one at a time and stands already, or is on its way, is not asked for
        // again: one on its way takes its place when it arrives, and one standing where an
        // arrangement does not reach, as in a window of its own, would be closed there by opening it.
        if (this.roomPanels.isOpen(name)) return;
        this.roomPanels.open(name, {
          ...this.boxOf(frame.kept),
          // Once the panel has been drawn where it opened: a frame takes in a panel that stands,
          // and folds by what it measures of itself.
          whenOpened: (panel) =>
            afterNextRender({ write: () => this.arrived(name, panel) }, { injector: this.injector }),
        });
      });
    }
  }

  /**
   * Takes a panel opened for an arrangement into a place of the arrangement brought back last,
   * whichever arrangement asked for it: the place it was already given, as where that arrangement
   * found it standing, or else the first place of its name still open. It then stands the frame it
   * joins again, that frame alone: the others are left wherever the reader has put them since, and
   * only keep their order in front of it. A panel that arrangement has no place for is closed, and
   * one the reader closed on its way is passed over.
   */
  private arrived(name: StandingRoomPanelName, panel: PanelService): void {
    if (panel.standingFrame === null) return;
    const laying = this.laying;
    const frame =
      laying?.frames.find((held) => held.places.includes(panel)) ??
      laying?.frames.find((held) =>
        held.kept.panels.some((kept, place) => kept === name && held.places[place] === null)
      );
    if (!laying || !frame) {
      panel.close();
      return;
    }
    if (!frame.places.includes(panel)) {
      frame.places[frame.kept.panels.findIndex((kept, place) => kept === name && frame.places[place] === null)] = panel;
    }
    if (frame.home === null || frame.home.heldPanels().length < 1) frame.home = panel.standingFrame;
    this.gather(panel, frame);
    this.stand(frame);
    // Stood, the frame is in front of them all: those kept in front of it come forward again, as
    // they are, so the order they were kept in holds.
    for (const ahead of laying.frames.slice(laying.frames.indexOf(frame) + 1)) {
      if (ahead.home && ahead.home.heldPanels().length > 0) ahead.home.raise();
    }
    laying.settled?.();
  }

  /**
   * The frame the panels of one frame of an arrangement gather in: the one that holds the most of
   * them already, so the fewest move, and no frame another frame of the arrangement has taken;
   * null where every frame they stand in is taken.
   */
  private homeAmong(panels: readonly PanelService[], taken: ReadonlySet<PanelFrame>): PanelFrame | null {
    const held = new Map<PanelFrame, number>();
    for (const panel of panels) {
      const frame = panel.standingFrame;
      if (frame && !taken.has(frame)) held.set(frame, (held.get(frame) ?? 0) + 1);
    }
    return [...held.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  private boxOf(kept: PanelLayoutFrame): { left: number; top: number; width: number; height: number } {
    const view = this.document.defaultView;
    return fitLayoutFrame(kept, { width: view?.innerWidth ?? kept.width, height: view?.innerHeight ?? kept.height });
  }

  /** Moves a panel into the frame its arrangement gathers it in, taking down the frame it leaves empty. */
  private gather(panel: PanelService, frame: FrameBeingLaid): void {
    const from = panel.standingFrame;
    const home = frame.home;
    if (!from || !home || from === home) return;
    const handed = from.handOver(panel);
    if (!handed) return;
    home.takeIn(handed);
    if (from.panelCount() < 1) from.dismissFrame();
  }

  /**
   * Stands one frame of an arrangement in its place, in front of the other panels: its tabs in the
   * order kept, the tab kept in front in front, or the one it shows left in front where none of them
   * was, at its box and folded as kept. A frame that has not
   * come to be yet, or that the reader has since emptied, is passed over.
   */
  private stand(frame: FrameBeingLaid): void {
    const home = frame.home;
    if (!home || home.heldPanels().length < 1) return;
    const order = frame.places.filter((panel): panel is PanelService => panel !== null && panel.standingFrame === home);
    home.arrangeTabs(order, frame.kept.front === NO_FRONT ? null : (frame.places[frame.kept.front] ?? null));
    home.standAt(this.boxOf(frame.kept), frame.kept.folded);
  }
}
