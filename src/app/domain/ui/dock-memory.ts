import { DOCK_PLACE_MOST, type DockSide, isDockSide, readDockShares } from '@axe/domain/ui/panel-dock';
import { isPanelLayoutPanel, MAX_LAYOUT_TOOL_NAME } from '@axe/domain/ui/panel-layout';
import type { StandingRoomPanelName } from '@axe/domain/ui/room-panel';

/** Where a tool was last docked: the side of the screen, and its place there counted from the top. */
export interface KeptToolDock {
  readonly side: DockSide;
  readonly slot: number;
}

/**
 * Where a panel was last docked: the side and place, how wide its column was asked to be (how high,
 * for a band), how the unfolded panels at the edge shared it (see `DockShares`), and, only where it
 * was, that the column or the band was put away (see `DOCK_STOWED_PX`).
 */
export interface KeptPanelDock extends KeptToolDock {
  readonly columnWidth: number;
  readonly shares: readonly number[];
  readonly stowed?: true;
}

/**
 * Where this browser last docked each of the room's panels, by the name it is opened by, and each
 * tool, by the name it is docked by, for it to be docked there again the next time it comes, the
 * page loaded afresh as well. One taken off its edge again is forgotten.
 */
export interface DockMemory {
  readonly panels: Readonly<Partial<Record<StandingRoomPanelName, KeptPanelDock>>>;
  readonly tools: Readonly<Record<string, KeptToolDock>>;
}

/** What a browser that has docked nothing remembers. */
export const NO_DOCK_MEMORY: DockMemory = { panels: {}, tools: {} };

/** What is seen of the panels and the tools standing now: each by its name, and where it is docked, or null where it floats. */
export interface DocksSeen {
  readonly panels: readonly (readonly [StandingRoomPanelName, KeptPanelDock | null])[];
  readonly tools: readonly (readonly [string, KeptToolDock | null])[];
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function readToolDock(value: unknown): KeptToolDock | null {
  if (typeof value !== 'object' || value === null) return null;
  const { side, slot } = value as Record<string, unknown>;
  if (!isDockSide(side) || !isCount(slot) || !Number.isInteger(slot)) return null;
  if (slot < 0 || slot >= DOCK_PLACE_MOST) return null;
  return { side, slot };
}

function readPanelDock(value: unknown): KeptPanelDock | null {
  const spot = readToolDock(value);
  if (!spot) return null;
  const { columnWidth, shares, upperShare, stowed } = value as Record<string, unknown>;
  if (!isCount(columnWidth) || columnWidth <= 0) return null;
  const dock = { ...spot, columnWidth, shares: readDockShares(shares, upperShare) };
  return stowed === true ? { ...dock, stowed } : dock;
}

/**
 * What a browser remembers of docking, as it was written: nothing of what cannot be read, as a
 * panel this version does not know, a tool's name that is empty or too long, a side that is none,
 * a place past any an edge is read at, or a column of no width. Shares that cannot be read are read
 * as even (see `readDockShares`), and a column as put away only where `stowed` is `true`.
 */
export function readDockMemory(raw: string | null): DockMemory {
  if (!raw) return NO_DOCK_MEMORY;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return NO_DOCK_MEMORY;
  }
  if (typeof parsed !== 'object' || parsed === null) return NO_DOCK_MEMORY;
  const { panels, tools } = parsed as Record<string, unknown>;
  const keptPanels: Partial<Record<StandingRoomPanelName, KeptPanelDock>> = {};
  if (typeof panels === 'object' && panels !== null) {
    for (const [name, value] of Object.entries(panels)) {
      const dock = readPanelDock(value);
      if (dock && isPanelLayoutPanel(name)) keptPanels[name] = dock;
    }
  }
  const keptTools: Record<string, KeptToolDock> = {};
  if (typeof tools === 'object' && tools !== null) {
    for (const [name, value] of Object.entries(tools)) {
      const dock = readToolDock(value);
      if (dock && name.length > 0 && name.length <= MAX_LAYOUT_TOOL_NAME) keptTools[name] = dock;
    }
  }
  return { panels: keptPanels, tools: keptTools };
}

/** What a browser remembers of docking, as it is written down. */
export function writeDockMemory(memory: DockMemory): string {
  return JSON.stringify(memory);
}

/**
 * What a browser remembers once it has seen the panels and the tools standing now: where each
 * docked one stands, none for each that floats, and whatever it remembered of those not standing,
 * as a panel closed or a tool hidden while docked, kept for them to come back to. The memory given
 * is answered where nothing in it changes.
 */
export function rememberDocks(memory: DockMemory, seen: DocksSeen): DockMemory {
  const panels = { ...memory.panels };
  for (const [name, dock] of seen.panels) {
    if (dock) panels[name] = dock;
    else delete panels[name];
  }
  const tools = { ...memory.tools };
  for (const [name, dock] of seen.tools) {
    if (dock) tools[name] = dock;
    else delete tools[name];
  }
  const next = { panels, tools };
  return writeDockMemory(next) === writeDockMemory(memory) ? memory : next;
}
