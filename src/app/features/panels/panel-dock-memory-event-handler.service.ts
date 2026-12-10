import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable, untracked } from '@angular/core';
import { DockingChoiceService } from '@axe/application/ui/docking-choice.service';
import { PanelFrame, PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import {
  type DockableFrame,
  type DockTool,
  isDockTool,
  type PanelDockDriver,
} from '@axe/application/ui/panel-dock-driver';
import { WidgetLayoutService } from '@axe/application/ui/widget-layout.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import {
  type DockKey,
  type DockMemory,
  dockPlaceAmong,
  type DocksSeen,
  type KeptDockSpot,
  type KeptPanelDock,
  type KeptToolDock,
  panelDockKey,
  readDockMemory,
  rememberDocks,
  toolDockKey,
  writeDockMemory,
} from '@axe/domain/ui/dock-memory';
import { DOCK_PLACE_MOST, dockLeastAt, type DockSide } from '@axe/domain/ui/panel-dock';
import { isStandingRoomPanel, type StandingRoomPanelName } from '@axe/domain/ui/room-panel';
import {
  FIRST_LOOK_CHAT_DOCK,
  FIRST_LOOK_TOOLS,
  readToolsSettled,
  TOOL_HOME_MEMORY,
  toolHomeOf,
  type ToolsSettled,
  writeToolsSettled,
} from '@axe/domain/ui/tool-homes';
import { PanelLayoutStateService } from '@axe/features/panels/panel-layout-state.service';

/**
 * A room panel standing now, with the frame it stands in and where that is docked; `away` for one
 * standing in a window of its own, which is not docked.
 */
interface StandingPanel {
  readonly panel: PanelService;
  readonly name: StandingRoomPanelName;
  readonly frame: PanelFrame;
  readonly dock: KeptPanelDock | null;
  readonly away: boolean;
}

/** A tool that may be docked now, with where it is docked. */
interface StandingTool {
  readonly tool: DockTool;
  readonly dock: KeptToolDock | null;
}

/**
 * Remembers in this browser where each of the room's panels and each tool was last docked, and
 * docks it there again as it comes back: a panel the room opens with, as a reload opens it (see
 * `PanelOption.returnsToDock`), and a tool shown again (see `DockMemory`). A panel opened anew, from
 * a button, the menu or another panel, floats on the table whatever edge its kind was docked at, and
 * a panel is docked again once at most, as it first comes.
 *
 * What stands now is seen each time it changes. A panel or tool docked is remembered where it
 * stands; one that floats where it stood docked before, as one taken off its edge by a hand, is
 * forgotten; one gone, as a panel closed or a tool hidden while docked, is remembered. Several
 * panels of a kind standing at once are remembered where one of them is docked, so one opened anew
 * beside a docked one leaves its edge remembered. One come since it was last seen is docked again
 * where it is remembered, unless it was docked already or may not be docked now, and is not
 * forgotten for coming afloat. The first panel docked again at
 * an empty side has its column drawn as wide as remembered. Each panel docked again has the
 * unfolded panels at its edge shared as remembered, which they are once as many stand there again
 * as were remembered sharing it (see `dockSharesOf`), and evenly till then. A panel remembered in a
 * column or a band put away has it put away again as it is docked there.
 *
 * A browser opening the app for the first time is given its first look (see `lookFirstTime`).
 *
 * A tool this browser has given no place yet is docked at its home edge as it first comes (see
 * `TOOL_HOME_DOCKS`), among the others there as a tool remembered there is, folded away to its head
 * for room where a panel is docked there, unless a hand has moved it before (see
 * `WidgetLayoutService`), and is then known as given its first place (see
 * `ToolsSettled`), so that one taken off its edge afterwards stays where it floats. A tool come
 * while an arrangement of the windows is brought back, or docked already, is given its first place
 * as it stands.
 *
 * While an arrangement of the windows is brought back, the arrangement says where everything
 * stands: nothing is docked again, and what stands is remembered once it is done. A panel taken
 * out to a window of its own is forgotten, as it comes back afloat. While nothing may be docked on
 * this screen, as a narrow one, nothing is remembered or forgotten, and what stands once it may be
 * again is docked again as come, a panel only where it comes back and has not been docked again
 * before.
 *
 * As this browser turns docking off (see `DockingChoiceService`), every panel and tool docked comes
 * off its edge, to float where it stood before it was docked, and is remembered at that edge all the
 * same. Turned on again, each docked again where it is remembered as it is come: a tool as always,
 * and a panel taken off so as a panel coming back is, once.
 */
@Injectable({ providedIn: 'root' })
export class PanelDockMemoryEventHandlerService {
  private readonly panels = inject(PanelService);
  private readonly dock = inject(PanelDockService);
  private readonly layouts = inject(PanelLayoutStateService);
  private readonly document = inject(DOCUMENT);
  private readonly widgets = inject(WidgetLayoutService);
  private readonly choice = inject(DockingChoiceService);

  private memory: DockMemory = readDockMemory(readLocal(STORAGE_KEYS.dockMemory));
  private settled: ToolsSettled = readToolsSettled(readLocal(STORAGE_KEYS.toolsSettled));
  private lastPanels = new Set<PanelService>();
  private lastTools = new Set<DockTool>();
  /**
   * The panels and tools come again and not docked yet where they are remembered: each floats until
   * the docking code is at hand, and is not forgotten for that meanwhile.
   */
  private readonly comingBack = new Set<PanelService | DockTool>();
  /** The panels taken off their edges as docking was turned off, each to be docked there again once it is turned on. */
  private readonly setAside = new WeakSet<PanelService>();
  /** The panels that came back and were given their remembered edge once, docked there or not: never again. */
  private readonly givenBack = new WeakSet<PanelService>();
  /** The tools still to be shown as the first look has them, as they are docked (see `lookFirstTime`). */
  private firstLook = new Map<string, 'folded' | 'open'>();

  constructor() {
    effect(() => {
      const panels = this.standingPanels();
      const tools = this.standingTools();
      const applying = this.layouts.applying() !== null;
      const allowed = this.dock.allowed();
      const chosen = this.choice.chosen();
      untracked(() => {
        if (allowed) {
          this.follow(panels, tools, applying);
          return;
        }
        if (!chosen) this.putAside();
        this.standAside();
      });
    });
  }

  /**
   * Gives a browser opening the app for the first time its first look: the chat docked down the right
   * after the tools there as it opens (see `FIRST_LOOK_CHAT_DOCK`), unless it is remembered somewhere
   * already, and the tools of `FIRST_LOOK_TOOLS` folded to their heads as a hand folds them, or open,
   * as each is docked, or at once where it stands docked already: never folded away for the chat's room.
   */
  lookFirstTime(): void {
    if (!this.memory.panels.chatWindow) {
      this.keep({ ...this.memory, panels: { ...this.memory.panels, chatWindow: FIRST_LOOK_CHAT_DOCK } });
    }
    this.firstLook = new Map(Object.entries(FIRST_LOOK_TOOLS));
    for (const { tool, dock } of untracked(() => this.standingTools())) {
      if (dock) this.showFirst(tool);
    }
  }

  /** Shows a tool as the first look has it, folded or open, once only; whether the first look has it. */
  private showFirst(tool: DockTool): boolean {
    const look = this.firstLook.get(tool.toolName());
    if (!look) return false;
    this.firstLook.delete(tool.toolName());
    tool.foldToHead(look === 'folded');
    return true;
  }

  /**
   * Takes every panel and tool docked off its edge, as docking is turned off, back where it floated
   * before, leaving the memory of its edge alone; the room's panels among them are noted, to be docked
   * there again as they come once docking is turned on (see `follow`).
   */
  private putAside(): void {
    const frames = new Set<PanelFrame>();
    for (const panel of this.panels.standingPanels()) {
      const frame = panel.standingFrame;
      if (!frame?.docking()) continue;
      if (isStandingRoomPanel(panel.reopenName)) this.setAside.add(panel);
      frames.add(frame);
    }
    for (const frame of frames) frame.undock();
    const driver = this.dock.driver();
    for (const tool of this.dock.tools()) {
      const docking = tool.docking();
      if (docking) driver?.undock(tool, docking.before);
    }
  }

  /**
   * Leaves the memory alone while nothing may be docked on this screen, and takes all that stands
   * once it may again as come since it was last seen.
   */
  private standAside(): void {
    this.lastPanels = new Set();
    this.lastTools = new Set();
  }

  private follow(panels: readonly StandingPanel[], tools: readonly StandingTool[], applying: boolean): void {
    const comePanels = panels.filter((one) => !one.away && !this.lastPanels.has(one.panel));
    const comeTools = tools.filter((one) => !this.lastTools.has(one.tool));
    this.lastPanels = new Set(panels.map((one) => one.panel));
    this.lastTools = new Set(tools.map((one) => one.tool));
    const homing = new Set(
      comeTools.filter((one) => !one.dock && this.goesHome(one.tool.toolName())).map((one) => one.tool)
    );
    this.settle(comeTools.map((one) => one.tool.toolName()));
    if (applying) return;
    const panelsBack = comePanels.flatMap((one) => {
      const asked = this.setAside.delete(one.panel) || (one.panel.returnsToDock && !this.givenBack.has(one.panel));
      if (!asked) return [];
      this.givenBack.add(one.panel);
      const kept = one.dock ? undefined : this.memory.panels[one.name];
      return kept ? [{ ...one, kept }] : [];
    });
    const toolsBack = comeTools.flatMap((one) => {
      const name = one.tool.toolName();
      const home = homing.has(one.tool);
      const kept = one.dock ? undefined : home ? toolHomeOf(name) : this.memory.tools[name];
      return kept ? [{ ...one, kept, home }] : [];
    });
    for (const one of panelsBack) this.comingBack.add(one.panel);
    for (const one of toolsBack) this.comingBack.add(one.tool);
    const seen: DocksSeen = {
      panels: panels
        .filter((one) => one.dock || !this.comingBack.has(one.panel))
        .map((one) => [one.name, one.dock] as const),
      tools: tools
        .filter((one) => one.dock || !this.comingBack.has(one.tool))
        .map((one) => [one.tool.toolName(), one.dock] as const),
    };
    this.keep(rememberDocks(this.memory, seen));
    if (panelsBack.length > 0 || toolsBack.length > 0) void this.bringBack(panelsBack, toolsBack);
  }

  /**
   * Whether a tool come is docked at its home edge: one with a home edge, remembered nowhere, given no
   * first place in this browser yet, and never moved by a hand.
   */
  private goesHome(name: string): boolean {
    return (
      toolHomeOf(name) !== null &&
      !Object.hasOwn(this.memory.tools, name) &&
      !this.settled.has(name) &&
      this.widgets.spotOf(name) === null
    );
  }

  /** Knows the tools named as given their first place in this browser, and writes it down where that is news. */
  private settle(names: readonly string[]): void {
    const news = names.filter((name) => !this.settled.has(name));
    if (news.length < 1) return;
    this.settled = new Set([...this.settled, ...news]);
    writeLocal(STORAGE_KEYS.toolsSettled, writeToolsSettled(this.settled));
  }

  /**
   * Docks the panels and tools come again where they were remembered as they came, once the docking
   * code is at hand: each among those docked at its side now as it was remembered among them
   * (`dockPlaceAmong`), whatever order they come in. Each is then seen as it stands, docked or not. A
   * panel's column is drawn as wide as it was remembered, unless a panel stands at that side already,
   * whose column it joins as it is; tools standing there alone do not count, as their own width is not
   * the column's. A tool remembered folded to its head is folded so again. A frame come holding several
   * panels, as tabs, floats: each of them is remembered on its own, and may be remembered at another
   * place. A tool docked at its home edge is placed among those there by the order of their homes
   * (see `TOOL_HOME_MEMORY`), and comes folded away to its head for room where a panel is docked there,
   * so the panel keeps its room (see `DockTool.foldForRoom`). A tool the first look has is shown as it
   * has it instead (see `lookFirstTime`).
   */
  private async bringBack(
    panels: readonly (StandingPanel & { readonly kept: KeptPanelDock })[],
    tools: readonly (StandingTool & { readonly kept: KeptToolDock; readonly home: boolean })[]
  ): Promise<void> {
    const driver = this.dock.driver() ?? (await this.dock.load());
    for (const { panel, frame, kept } of panels) {
      this.comingBack.delete(panel);
      if (!driver || frame.docking() || frame.heldPanels().length !== 1) continue;
      const asked = this.dock.holdsPanel(kept.side) ? this.dock.panelThicknessAt(kept.side) : 0;
      if (!frame.dockAt({ side: kept.side, place: this.placeAmong(driver, this.memory, kept) })) continue;
      const width = asked > 0 ? asked : Math.max(dockLeastAt(kept.side), kept.columnWidth);
      driver.setColumn(kept.side, width, kept.shares);
      if (kept.stowed) this.dock.stow(kept.side);
    }
    for (const { tool, kept, home } of tools) {
      this.comingBack.delete(tool);
      if (!driver || tool.docking() || !tool.mayDock()) continue;
      const place = this.placeAmong(driver, home ? TOOL_HOME_MEMORY : this.memory, kept);
      if (!driver.dock(tool, { side: kept.side, place }, tool.restingBox())) continue;
      if (this.showFirst(tool)) continue;
      if (home && this.dock.holdsPanel(kept.side)) tool.foldForRoom();
      else if (kept.folded) tool.foldToHead(true);
    }
  }

  /** The place to dock one remembered at `kept` at, among those docked at its side now, as the memory given places them. */
  private placeAmong(driver: PanelDockDriver, memory: DockMemory, kept: KeptDockSpot): number {
    return dockPlaceAmong(memory, kept.side, kept.slot, this.dockedAt(driver, kept.side));
  }

  /** Those docked at a side now, top first, each as it is told there; a frame of panels by one of them. */
  private dockedAt(driver: PanelDockDriver, side: DockSide): DockKey[] {
    const names = new Map<DockableFrame, string>();
    for (const panel of untracked(() => this.panels.standingPanels())) {
      if (panel.standingFrame) names.set(panel.standingFrame, panel.reopenName);
    }
    const docked: DockKey[] = [];
    for (let place = 0; place < DOCK_PLACE_MOST; place++) {
      const frame = driver.frameAt({ side, place });
      if (!frame) break;
      if (isDockTool(frame)) docked.push(toolDockKey(frame.toolName()));
      else docked.push(panelDockKey(names.get(frame) ?? ''));
    }
    return docked;
  }

  private keep(memory: DockMemory): void {
    if (memory === this.memory) return;
    this.memory = memory;
    writeLocal(STORAGE_KEYS.dockMemory, writeDockMemory(memory));
  }

  /** The room's panels standing, each with where its frame is docked; read as a signal. */
  private standingPanels(): StandingPanel[] {
    const standing: StandingPanel[] = [];
    for (const panel of this.panels.standingPanels()) {
      const frame = panel.standingFrame;
      if (!frame || !isStandingRoomPanel(panel.reopenName)) continue;
      const away = panel.windowed() || frame.frameDocument() !== this.document;
      const dock = away ? null : this.panelDockOf(frame);
      standing.push({ panel, name: panel.reopenName, frame, dock, away });
    }
    return standing;
  }

  /** The tools that may be docked now, each with where it is docked; read as a signal. */
  private standingTools(): StandingTool[] {
    return this.dock
      .tools()
      .filter((tool) => tool.mayDock())
      .map((tool) => ({ tool, dock: this.toolDockOf(tool) }));
  }

  private panelDockOf(frame: PanelFrame): KeptPanelDock | null {
    const docking = frame.docking();
    const driver = this.dock.driver();
    if (!docking || !driver) return null;
    const { side } = docking.spot;
    return {
      side,
      slot: driver.placeOf(frame),
      columnWidth: this.dock.panelThicknessAt(side),
      shares: [...driver.sharesAt(side)],
      ...(this.dock.isStowed(side) ? { stowed: true as const } : {}),
    };
  }

  private toolDockOf(tool: DockTool): KeptToolDock | null {
    const docking = tool.docking();
    const driver = this.dock.driver();
    if (!docking || !driver) return null;
    const spot = { side: docking.spot.side, slot: driver.placeOf(tool) };
    return tool.isHeadFolded() ? { ...spot, folded: true } : spot;
  }
}
