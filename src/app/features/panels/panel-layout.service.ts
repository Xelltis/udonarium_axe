import { DOCUMENT } from '@angular/common';
import { afterNextRender, computed, DestroyRef, inject, Injectable, Injector, signal, Type } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { PanelBox, PanelFrame, PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { Logger } from '@axe/core/logging/logger';
import { browserLocalStorage, readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { generateUuid } from '@axe/core/util/uuid';
import { columnWidthAt, dockLeastAt, type DockSide } from '@axe/domain/ui/panel-dock';
import {
  changePanelLayouts,
  fitLayoutFrame,
  isPanelLayoutPanel,
  MAX_PANEL_LAYOUTS,
  mayOpenLayoutPanel,
  NO_FRONT,
  PanelLayout,
  PanelLayoutBox,
  PanelLayoutChange,
  PanelLayoutDock,
  PanelLayoutFrame,
  PanelLayoutPlan,
  PanelLayoutTool,
  planPanelLayout,
  readPanelLayouts,
  StandingLayoutPanel,
  trimPanelLayoutName,
  upperShareOf,
  writePanelLayouts,
} from '@axe/domain/ui/panel-layout';
import {
  LayoutView,
  offeredPanelLayout,
  PanelLayoutOffer,
  panelLayoutOfferOf,
} from '@axe/domain/ui/panel-layout-offer';
import { StandingRoomPanelName } from '@axe/domain/ui/room-panel';
import { PanelLayoutStateService } from '@axe/features/panels/panel-layout-state.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';

/** A panel standing on the table that an arrangement may hold, and whether its frame is at rest. */
interface Standing extends StandingLayoutPanel<PanelService, PanelFrame> {
  readonly atRest: boolean;
}

/**
 * What is asked for when an arrangement is brought back: which one, the arrangement itself where it
 * is none this browser keeps, and what to do once it stands.
 */
interface Asked {
  readonly id: string;
  readonly layout?: PanelLayout;
  readonly done?: () => void;
}

/**
 * Keeps arrangements of the room's panels under names in this browser, and brings one back. What is
 * kept is shared by every tab of the browser, each following what the others keep.
 *
 * An arrangement holds the panels a menu entry opens, standing on the table: where each frame
 * stands, how large, whether it is folded, and the panels grouped in it as tabs. Panels about one
 * piece, panels in a window of their own, panels opened with something of their own to set up, and
 * the panel the arrangements are kept from are no part of one, and bringing an arrangement back
 * leaves them as they are.
 *
 * Bringing one back happens in one go, once the code of every panel it has to open has been
 * fetched and every panel and frame it puts up has been drawn: nothing moves while that is on its way, and asked for again meanwhile, the arrangement
 * asked for last alone is brought back. The go itself reads only what stands at that moment. It
 * moves the panels already standing rather than opening them again, so whatever they show stays; it
 * opens the panels missing, those this seat's role may open, and closes the panels the arrangement
 * does not hold. A frame kept in a larger window is moved back inside this one.
 *
 * A frame that is not at rest, as one filling the window or shrunk to its content, shows its panel
 * in a way of the panel's own. It is left exactly as it is, its panels are not closed, and the frame
 * of the arrangement its panels belong to is not touched at all. A panel standing where an
 * arrangement does not reach, as in a window of its own, is left there, and holds the place of its
 * name: no second one is opened on the table for it.
 * Nothing is brought back on a narrow screen, where every panel fills the window.
 *
 * An arrangement handed round the chat is brought back the same way, the panels this seat's role may
 * not open left out, once the panels standing are kept to be put back as they were.
 */
@Injectable({ providedIn: 'root' })
export class PanelLayoutService {
  private readonly panels = inject(PanelService);
  private readonly dock = inject(PanelDockService);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly viewport = inject(ViewportService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly rolePermission = inject(RolePermissionService);

  private readonly kept = signal<readonly PanelLayout[]>(readPanelLayouts(readLocal(STORAGE_KEYS.panelLayouts)));
  /** The arrangements this browser keeps, in the order they were kept. */
  readonly layouts = this.kept.asReadonly();
  /** Whether this browser keeps as many arrangements as it may. */
  readonly isFull = computed(() => this.kept().length >= MAX_PANEL_LAYOUTS);
  /**
   * Whether arrangements can be kept and brought back on this screen: not on a narrow one, where
   * every panel fills the window whatever layout of the screen the reader has chosen.
   */
  readonly canApply = computed(() => !this.viewport.isCompact());

  private readonly underWay = inject(PanelLayoutStateService).applyingSignal();
  /** The arrangement being brought back, by its id, from when it is asked for until it stands; null otherwise. */
  readonly applying = this.underWay.asReadonly();

  /** The panels that stood before an arrangement was taken from the chat, kept for as long as the page is open. */
  private readonly setAside = signal<PanelLayout | null>(null);
  /** Whether the panels that stood before an arrangement was taken from the chat can be brought back. */
  readonly canPutBack = computed(() => this.setAside() !== null);
  /** Whether the browser refused the last write, so that what it holds is older than what this page does. */
  private unwritten = false;
  /** What was asked for last and has not been brought back yet. */
  private wanted: Asked | null = null;

  constructor() {
    // Another tab of the same browser keeping or forgetting an arrangement is shown here as well.
    // A browser emptied as a whole says so with no key at all.
    const view = this.document.defaultView;
    // What this page kept while the browser refused the write is not given up for what another
    // tab wrote meanwhile: the next change here is made to the page's list, and written if it can be.
    const follow = (event: StorageEvent) => {
      if (this.unwritten) return;
      if (event.key === null) this.kept.set(readPanelLayouts(readLocal(STORAGE_KEYS.panelLayouts)));
      else if (event.key === STORAGE_KEYS.panelLayouts) this.kept.set(readPanelLayouts(event.newValue));
    };
    view?.addEventListener('storage', follow);
    inject(DestroyRef).onDestroy(() => view?.removeEventListener('storage', follow));
  }

  /**
   * How many panels an arrangement kept now would hold. Read as a signal, it follows panels as
   * they are opened, closed and moved between frames.
   */
  standingCount(): number {
    return this.standing().length;
  }

  /**
   * Keeps the panels standing now under a name, and answers with the arrangement: null where the
   * name is empty, this browser already keeps as many as it may, or the screen is one where no
   * arrangement can be kept or brought back (see `canApply`).
   */
  keep(name: string): PanelLayout | null {
    const trimmed = trimPanelLayoutName(name);
    if (trimmed.length < 1 || !this.canApply()) return null;
    const layout: PanelLayout = {
      id: generateUuid(),
      name: trimmed,
      frames: this.capture(),
      ...this.toolsKept(),
    };
    return this.change({ kind: 'keep', layout }).some((kept) => kept.id === layout.id) ? layout : null;
  }

  /** Keeps the panels standing now in place of what an arrangement held, under the name it has. */
  keepOver(id: string): void {
    if (this.canApply()) this.change({ kind: 'frames', id, frames: this.capture(), tools: this.captureTools() });
  }

  /**
   * Gives an arrangement another name, and answers whether it did: not for an empty name, nor for
   * an arrangement the browser no longer keeps, as one another tab forgot meanwhile.
   */
  rename(id: string, name: string): boolean {
    const trimmed = trimPanelLayoutName(name);
    if (trimmed.length < 1) return false;
    return this.change({ kind: 'name', id, name: trimmed }).some((kept) => kept.id === id && kept.name === trimmed);
  }

  /** Stops keeping an arrangement. */
  forget(id: string): void {
    this.change({ kind: 'forget', id });
  }

  /**
   * Changes what this browser keeps, and answers with what it keeps then. The change is made to what
   * the browser holds at that moment, read again first, and not to what was read when the page
   * opened: another tab of the same browser may have kept or forgotten an arrangement since. It is
   * made to what the browser wrote, not to what this version reads of it, so that what another
   * version wrote and this one cannot read is not lost (see `changePanelLayouts`). Where the browser
   * cannot be read, as one that refuses to keep anything, or refused the last write, as one out of
   * room, the change is made to what this page holds: what it holds then is older than the page,
   * and a change made to that would drop what the page kept since. A browser that can be read and
   * holds nothing, as one emptied since the page opened, holds no arrangement.
   */
  private change(change: PanelLayoutChange): readonly PanelLayout[] {
    const written = changePanelLayouts(this.heldByBrowser() ?? writePanelLayouts(this.kept()), change);
    this.unwritten = !writeLocal(STORAGE_KEYS.panelLayouts, written);
    this.kept.set(readPanelLayouts(written));
    return this.kept();
  }

  /**
   * What the browser holds of the arrangements, as it wrote it: an empty list where it holds none,
   * and null where it cannot be read or refused the last write.
   */
  private heldByBrowser(): string | null {
    if (this.unwritten) return null;
    try {
      const storage = browserLocalStorage();
      return storage ? (storage.getItem(STORAGE_KEYS.panelLayouts) ?? '[]') : null;
    } catch {
      return null;
    }
  }

  /** The panels standing on the table that an arrangement may hold, in the order they were opened. */
  private standing(): Standing[] {
    const standing: Standing[] = [];
    for (const panel of this.panels.standingPanels()) {
      const frame = panel.standingFrame;
      if (!frame || panel.windowed() || frame.frameDocument() !== this.document) continue;
      if (!isPanelLayoutPanel(panel.reopenName)) continue;
      standing.push({ panel, name: panel.reopenName, frame, atRest: frame.isAtRest() });
    }
    return standing;
  }

  /**
   * The panels standing now as the frames of an arrangement, from the frame furthest back to the one
   * in front. A frame docked keeps where (see `dockOf`); one that floats keeps nothing of docking, so
   * an arrangement with nothing docked is written exactly as it was before panels could be docked.
   */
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
        const kept: PanelLayoutFrame = {
          ...frame.restingBox(),
          folded: frame.isFolded(),
          panels: held.map((panel) => names.get(panel)!),
          front: front ? held.indexOf(front) : NO_FRONT,
        };
        const dock = this.dockOf(frame);
        return dock ? { ...kept, dock } : kept;
      });
  }

  /** The tools docked now, as an arrangement is written with them: nothing where none is. */
  private toolsKept(): { tools?: PanelLayoutTool[] } {
    const tools = this.captureTools();
    return tools.length > 0 ? { tools } : {};
  }

  /** The tools docked now, as an arrangement keeps them: each by its name, its side and its place in the column. */
  private captureTools(): PanelLayoutTool[] {
    const driver = this.dock.driver();
    if (!driver) return [];
    return this.dock.tools().flatMap((tool) => {
      const spot = tool.docking()?.spot;
      return spot ? [{ name: tool.toolName(), side: spot.side, slot: driver.placeOf(tool) }] : [];
    });
  }

  /**
   * Where a frame stands docked, as an arrangement keeps it: its side and place in the column, the
   * box it floated at before, how wide its column is asked to be and shared, and whether it is put
   * away; null for a frame that floats.
   */
  private dockOf(frame: PanelFrame): PanelLayoutDock | null {
    const docking = frame.docking();
    const driver = this.dock.driver();
    if (!docking || !driver) return null;
    const { side } = docking.spot;
    const { left, top, width, height } = docking.before;
    const shares = [...driver.sharesAt(side)];
    return {
      side,
      slot: driver.placeOf(frame),
      before: { left, top, width, height },
      columnWidth: columnWidthAt(this.dock.asked(), side),
      shares,
      upperShare: upperShareOf(shares),
      ...(this.dock.isStowed(side) ? { stowed: true as const } : {}),
    };
  }

  /**
   * Asks for an arrangement to be brought back, as the class tells. `done` is called once, when it
   * stands, so whatever asked for it can come back in front; it is not called for an arrangement
   * that another was asked for over before it was brought back.
   */
  apply(id: string, done?: () => void): void {
    if (!this.canApply() || !this.kept().some((layout) => layout.id === id)) return;
    this.ask({ id, done });
  }

  /**
   * Brings back an arrangement handed round the chat, as one kept is brought back, and keeps the
   * panels standing first for `putBack`; answers false where none can be brought back on this
   * screen. What is kept is what stood before the first arrangement taken, so that taking a second
   * one still puts back the screen the reader made.
   */
  takeOffered(layout: PanelLayout, done?: () => void): boolean {
    if (!this.canApply()) return false;
    if (this.setAside() === null) {
      this.setAside.set({ id: generateUuid(), name: '', frames: this.capture(), ...this.toolsKept() });
    }
    this.ask({ id: layout.id, layout, done });
    return true;
  }

  /** Takes an arrangement read from a line, each of its frames carried over to this window (see `takeOffered`). */
  takeOffer(offer: PanelLayoutOffer, done?: () => void): boolean {
    return this.takeOffered(offeredPanelLayout(offer, this.viewSize(), generateUuid()), done);
  }

  /** An arrangement kept here as it is handed round the chat, with the size of this window. */
  offerOf(layout: PanelLayout): ReturnType<typeof panelLayoutOfferOf> {
    return panelLayoutOfferOf(layout, this.viewSize());
  }

  private viewSize(): LayoutView {
    const view = this.document.defaultView;
    return { width: view?.innerWidth ?? 0, height: view?.innerHeight ?? 0 };
  }

  /** Brings back the panels that stood before an arrangement was taken from the chat, and answers whether it could. */
  putBack(done?: () => void): boolean {
    const held = this.setAside();
    if (!held || !this.canApply()) return false;
    this.setAside.set(null);
    this.ask({ id: held.id, layout: held, done });
    return true;
  }

  private ask(asked: Asked): void {
    this.wanted = asked;
    if (this.underWay() !== null) {
      this.underWay.set(asked.id);
      return;
    }
    this.underWay.set(asked.id);
    void this.bringBack();
  }

  /**
   * Brings back what was asked for last, and again whatever is asked for while that is under way,
   * one after another and never two at once.
   */
  private async bringBack(): Promise<void> {
    // The frames put up for the arrangement under way, taken down again unless they come to hold a panel.
    let putUp = new Map<number, PanelFrame>();
    try {
      for (let asked = this.wanted; asked !== null; asked = this.wanted) {
        const layout = asked.layout ?? this.kept().find((kept) => kept.id === asked.id);
        const fetched = layout ? await this.fetchMissing(layout) : null;
        if (layout?.frames.some((frame) => frame.dock) || (layout?.tools?.length ?? 0) > 0) await this.dock.load();
        // Asked for again while the code was on its way: that one alone is brought back.
        if (this.wanted !== asked) continue;
        this.wanted = null;
        if (!layout || !fetched || !this.canApply()) continue;
        const opened = this.openMissing(layout, fetched);
        putUp = this.putUpFrames(layout);
        // A frame is stood only once it has been drawn: what is written onto one before that is
        // written over by its first render, and it cannot be brought in front of the others yet.
        if (opened > 0 || putUp.size > 0) await this.drawn();
        // Another asked for meanwhile is brought back in its stead. Narrow by now, every frame
        // fills the window and none is stood. Either way nothing came of this one to tell of.
        if (this.wanted !== null || !this.canApply()) {
          this.takeDown(putUp);
          continue;
        }
        this.stand(layout, putUp);
        this.takeDown(putUp);
        asked.done?.();
      }
    } catch (reason) {
      this.wanted = null;
      this.takeDown(putUp);
      Logger.error('[PanelLayoutService] 配置を呼び出せませんでした', reason);
    } finally {
      this.underWay.set(null);
    }
  }

  /** Resolves once what has just been opened is drawn: a frame takes in a panel that stands, and folds by what it measures of itself. */
  private drawn(): Promise<void> {
    return new Promise((resolve) => afterNextRender({ write: () => resolve() }, { injector: this.injector }));
  }

  /**
   * What bringing an arrangement back does with the panels standing now, and which of its frames it
   * leaves alone. Panels whose frame is at rest are handed every place they can take, and those
   * whose frame is not only the places then still open, so that a panel that can be moved is never
   * the one over, to be closed, while one that is left alone anyway holds its place. Among frames that
   * fill as many places, the one standing nearest to where the frame was kept is matched first, so
   * that two panels of one name do not trade frames. A frame of the arrangement is left alone where a panel of
   * it stands in a frame not at rest, and where it groups panels one of which, or one standing in a
   * frame with one of them, may share a frame with no other, as one turned see-through: dragging
   * refuses such a group, and so does this.
   */
  private planFor(layout: PanelLayout): {
    plan: PanelLayoutPlan<PanelService>;
    left: readonly boolean[];
    busy: ReadonlySet<PanelService>;
  } {
    const standing = this.standing();
    const busy = new Set(standing.filter((held) => !held.atRest).map((held) => held.panel));
    const boxes = new Map<PanelFrame, PanelBox>();
    for (const { frame } of standing) if (!boxes.has(frame)) boxes.set(frame, frame.restingBox());
    const plan = planPanelLayout(
      layout,
      standing.filter((held) => held.atRest),
      standing.filter((held) => !held.atRest),
      (frame, kept) => {
        const box = boxes.get(frame)!;
        return (
          Math.abs(box.left - kept.left) +
          Math.abs(box.top - kept.top) +
          Math.abs(box.width - kept.width) +
          Math.abs(box.height - kept.height)
        );
      }
    );
    const left = plan.frames.map((places, at) => {
      const here = places.filter((panel): panel is PanelService => panel !== null);
      const grouped = layout.frames[at].panels.length > 1;
      return here.some((panel) => busy.has(panel) || (grouped && !this.sharesFrames(panel)));
    });
    return { plan, left, busy };
  }

  /**
   * Whether a panel may be grouped with others as it stands: it may share a frame, and so may every
   * panel of the frame it stands in, those that are no part of any arrangement among them, as a
   * panel about one piece turned see-through. A frame takes a tab in for all the panels it holds.
   */
  private sharesFrames(panel: PanelService): boolean {
    return (panel.standingFrame?.heldPanels() ?? [panel]).every((held) => held.isTabbable);
  }

  /**
   * How many panels of each name stand where an arrangement does not reach: in a window of their
   * own, alone or as a group taken out together. Each holds a place of its name for as long as it
   * stands there, so that no second one is opened on the table for it.
   */
  private beyondReach(): Map<string, number> {
    const beyond = new Map<string, number>();
    for (const panel of this.panels.standingPanels()) {
      const frame = panel.standingFrame;
      if (!frame || !isPanelLayoutPanel(panel.reopenName)) continue;
      if (!panel.windowed() && frame.frameDocument() === this.document) continue;
      beyond.set(panel.reopenName, (beyond.get(panel.reopenName) ?? 0) + 1);
    }
    return beyond;
  }

  /**
   * The places of an arrangement a panel would be opened for now, each by its frame of the
   * arrangement and the name of the panel: those no panel on the table takes, of a frame that is not
   * left alone, for a panel this seat's role may open. A place is not opened for where a panel of
   * its name stands beyond reach (see `beyondReach`), each such panel holding one place, nor where
   * the panel stands one at a time and is on its way already.
   */
  private missingOf(layout: PanelLayout): { at: number; name: StandingRoomPanelName }[] {
    const { plan, left } = this.planFor(layout);
    const seat = this.rolePermission.menuSeat();
    const beyond = this.beyondReach();
    const missing: { at: number; name: StandingRoomPanelName }[] = [];
    layout.frames.forEach((frame, at) => {
      if (left[at]) return;
      frame.panels.forEach((name, place) => {
        if (plan.frames[at][place] !== null || !mayOpenLayoutPanel(name, seat)) return;
        const there = beyond.get(name) ?? 0;
        if (there > 0) beyond.set(name, there - 1);
        else if (!this.roomPanels.isOpen(name)) missing.push({ at, name });
      });
    });
    return missing;
  }

  /**
   * Fetches the code of every panel an arrangement might open: every panel of it that no panel on
   * the table takes the place of and this seat's role may open. That is more than `missingOf` opens
   * in the end, which is settled only once the panels the arrangement has no place for are closed;
   * code fetched and not opened costs nothing. A panel whose code cannot be fetched is left out.
   */
  private async fetchMissing(layout: PanelLayout): Promise<Map<StandingRoomPanelName, Type<unknown>>> {
    const { plan } = this.planFor(layout);
    const seat = this.rolePermission.menuSeat();
    const names = [
      ...new Set(
        layout.frames.flatMap((frame, at) =>
          frame.panels.filter((name, place) => plan.frames[at][place] === null && mayOpenLayoutPanel(name, seat))
        )
      ),
    ];
    const fetched = await Promise.all(names.map((name) => this.roomPanels.fetch(name)));
    const code = new Map<StandingRoomPanelName, Type<unknown>>();
    names.forEach((name, at) => {
      const component = fetched[at];
      if (component) code.set(name, component);
    });
    return code;
  }

  /**
   * Closes the panels an arrangement has no place for and opens those it misses, each in a frame of
   * its own where its frame of the arrangement stands; answers how many it opened. What is missing
   * is read again from what stands now, and a panel whose code was not fetched is not opened.
   */
  private openMissing(layout: PanelLayout, fetched: ReadonlyMap<StandingRoomPanelName, Type<unknown>>): number {
    const { plan, busy } = this.planFor(layout);
    for (const panel of plan.closed) if (!busy.has(panel)) panel.close();

    let opened = 0;
    for (const { at, name } of this.missingOf(layout)) {
      const component = fetched.get(name);
      if (!component) continue;
      this.roomPanels.openFetched(name, component, this.boxOf(layout.frames[at]));
      opened += 1;
    }
    return opened;
  }

  /**
   * For each frame of an arrangement, the panels standing that take its places and the frame they
   * gather in: the frame that holds the most of them already, `'new'` where every frame they stand
   * in is taken by another frame of the arrangement, so that one has to be put up, and null for a
   * frame of the arrangement that is passed over, none of its panels standing, or left alone (see
   * `planFor`). Read afresh from what stands each time it is asked.
   */
  private homesFor(
    layout: PanelLayout
  ): { places: readonly (PanelService | null)[]; home: PanelFrame | 'new' | null }[] {
    const { plan, left } = this.planFor(layout);
    const taken = new Set<PanelFrame>();
    return layout.frames.map((_, at) => {
      const places = plan.frames[at];
      const here = places.filter((panel): panel is PanelService => panel !== null);
      if (left[at] || here.length < 1) return { places, home: null };
      const home = this.homeAmong(here, taken);
      if (home) taken.add(home);
      return { places, home: home ?? 'new' };
    });
  }

  /**
   * Puts up the frames an arrangement needs beyond those standing, each where its frame of the
   * arrangement stands, by the place of that frame in the arrangement. They are stood only once
   * drawn (see `bringBack`).
   */
  private putUpFrames(layout: PanelLayout): Map<number, PanelFrame> {
    const putUp = new Map<number, PanelFrame>();
    this.homesFor(layout).forEach(({ home }, at) => {
      if (home === 'new') putUp.set(at, this.panels.openFrame(this.boxOf(layout.frames[at])));
    });
    return putUp;
  }

  /**
   * Stands the frames of an arrangement, from the one furthest back to the one in front, reading
   * afresh which panel takes which place: the panels of a frame gathered in the frame that holds
   * the most of them, or in the frame put up for it, their tabs in the order kept, the tab kept in
   * front in front, at its box and folded as kept. A frame kept with none of its panels in front
   * keeps the tab it showed before the others were gathered in. A frame of the arrangement that
   * needs a frame put up and has none, what stands having changed since they were put up, is passed
   * over.
   *
   * A frame kept floating comes off any column it stands docked in. Those kept docked are docked
   * once every one kept floating is stood, so that a column is emptied of what the arrangement
   * takes out of it before it is filled (see `dockKept`).
   */
  private stand(layout: PanelLayout, putUp: ReadonlyMap<number, PanelFrame>): void {
    const docked: { home: PanelFrame; kept: PanelLayoutFrame; dock: PanelLayoutDock }[] = [];
    this.homesFor(layout).forEach(({ places, home: found }, at) => {
      const kept = layout.frames[at];
      const home = found === 'new' ? (putUp.get(at) ?? null) : found;
      if (!home) return;
      const here = places.filter((panel): panel is PanelService => panel !== null);
      const shown = home.frontPanel();
      for (const panel of here) this.gather(panel, home);
      const front = kept.front === NO_FRONT ? null : places[kept.front];
      home.arrangeTabs(here, front ?? shown);
      if (kept.dock) docked.push({ home, kept, dock: kept.dock });
      else home.standAt(this.boxOf(kept), kept.folded);
    });
    this.dockKept(docked, layout.tools);
  }

  /**
   * Docks the frames an arrangement kept docked, each at its side and place, and has each column
   * drawn as wide and shared as kept, and put away where it was. Each comes off the column it stands
   * in first, so that none is kept out of a place by one about to be docked elsewhere. Those kept
   * unfolded are docked first and then those kept folded, each at its place, so that one is folded
   * only beside one that is not, as the fold of a docked panel allows. A frame that cannot be
   * docked, as on the screen laid over a stream, where the docking code cannot be had, or at an edge
   * with no room left for it, floats at the box it stood at before it was docked.
   *
   * The tools an arrangement kept docked come off where they stand docked now, back where they
   * floated, and are docked again at their places among the frames, each where it floats then as
   * where it comes back to; a tool not standing now is passed over, one that cannot be docked stays
   * where it floats, and every tool the arrangement does not keep is left as it stands.
   */
  private dockKept(
    docked: readonly { home: PanelFrame; kept: PanelLayoutFrame; dock: PanelLayoutDock }[],
    tools: readonly PanelLayoutTool[] | undefined
  ): void {
    const driver = this.dock.driver();
    const columns = new Map<DockSide, PanelLayoutDock>();
    for (const { home } of docked) home.undock();
    const standing = this.dock.tools();
    const keptTools = (tools ?? []).flatMap((kept) => {
      const tool = standing.find((each) => each.toolName() === kept.name);
      return tool ? [{ dock: null, folded: false, side: kept.side, slot: kept.slot, tool }] : [];
    });
    for (const { tool } of keptTools) {
      const docking = tool.docking();
      if (docking) driver?.undock(tool, docking.before);
    }
    const toPut = [
      ...docked.map(({ home, kept, dock }) => ({ dock, folded: kept.folded, side: dock.side, slot: dock.slot, home })),
      ...keptTools,
    ].sort((a, b) => Number(a.folded) - Number(b.folded) || a.slot - b.slot);
    for (const put of toPut) {
      const place = { side: put.side, place: put.slot };
      if ('tool' in put) {
        driver?.dock(put.tool, place, put.tool.restingBox());
        continue;
      }
      const { home, dock, folded } = put;
      const before = this.boxOf(dock.before);
      if (driver && home.dockAt(place, before, folded)) {
        if (!columns.has(dock.side) || dock.slot < columns.get(dock.side)!.slot) columns.set(dock.side, dock);
      } else {
        home.standAt(before, folded);
      }
    }
    for (const [side, dock] of columns) {
      driver?.setColumn(side, Math.max(dockLeastAt(side), dock.columnWidth), dock.shares);
      if (docked.some((each) => each.dock.side === side && each.dock.stowed)) this.dock.stow(side);
    }
  }

  /** Takes down the frames put up for an arrangement that hold no panel, and forgets them all. */
  private takeDown(putUp: Map<number, PanelFrame>): void {
    for (const frame of putUp.values()) if (frame.panelCount() < 1) frame.dismissFrame();
    putUp.clear();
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

  private boxOf(kept: PanelLayoutBox): { left: number; top: number; width: number; height: number } {
    const view = this.document.defaultView;
    return fitLayoutFrame(kept, { width: view?.innerWidth ?? kept.width, height: view?.innerHeight ?? kept.height });
  }

  /** Moves a panel into the frame its arrangement gathers it in, taking down the frame it leaves empty. */
  private gather(panel: PanelService, home: PanelFrame): void {
    const from = panel.standingFrame;
    if (!from || from === home) return;
    const handed = from.handOver(panel);
    if (!handed) return;
    home.takeIn(handed);
    if (from.panelCount() < 1) from.dismissFrame();
  }
}
