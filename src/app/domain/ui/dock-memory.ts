import { DOCK_PLACE_MOST, DOCK_SIDES, type DockSide, isDockSide, readDockShares } from '@axe/domain/ui/panel-dock';
import { MAX_LAYOUT_TOOL_NAME } from '@axe/domain/ui/panel-layout';
import { keptRoomPanelName, type StandingRoomPanelName } from '@axe/domain/ui/room-panel';

/**
 * Where a panel or a tool was last docked: the side of the screen, and its place there counted from
 * the top among all remembered at that side, those not standing now among them, so that each comes
 * back among the others as it stood whatever order they come in (see `rememberDocks`, `dockPlaceAmong`).
 */
export interface KeptDockSpot {
  readonly side: DockSide;
  readonly slot: number;
}

/**
 * Where a tool was last docked (see `KeptDockSpot`), and, only where it was, that it was folded to
 * its head there (see `DOCK_TOOL_HEAD_PX`).
 */
export interface KeptToolDock extends KeptDockSpot {
  readonly folded?: true;
}

/**
 * Where a panel was last docked: the side and place, how wide its column was asked to be (how high,
 * for a band), how the unfolded panels at the edge shared it (see `DockShares`), and, only where it
 * was, that the column or the band was put away (see `DOCK_STOWED_PX`).
 */
export interface KeptPanelDock extends KeptDockSpot {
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

/** The side and the place something was docked at, as written; null where it cannot be read. */
function readSpot(value: unknown): KeptDockSpot | null {
  if (typeof value !== 'object' || value === null) return null;
  const { side, slot } = value as Record<string, unknown>;
  if (!isDockSide(side) || !isCount(slot) || !Number.isInteger(slot)) return null;
  if (slot < 0 || slot >= DOCK_PLACE_MOST) return null;
  return { side, slot };
}

function readToolDock(value: unknown): KeptToolDock | null {
  const spot = readSpot(value);
  if (!spot) return null;
  return (value as Record<string, unknown>)['folded'] === true ? { ...spot, folded: true } : spot;
}

function readPanelDock(value: unknown): KeptPanelDock | null {
  const spot = readSpot(value);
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
 * as even (see `readDockShares`), a column as put away only where `stowed` is `true`, and a tool as
 * folded only where `folded` is `true`. A panel remembered by the name it went by before another took
 * it in is remembered as that one, unless it is by its own name (see `keptRoomPanelName`).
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
    for (const [kept, value] of Object.entries(panels)) {
      const dock = readPanelDock(value);
      const name = keptRoomPanelName(kept);
      if (dock && name && (kept === name || !(name in keptPanels))) keptPanels[name] = dock;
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

/** How one remembered at a side is told from the others there, the panels and the tools together. */
export type DockKey = `panel:${string}` | `tool:${string}`;

/** How a panel is told at a side, by the name it is opened by. */
export function panelDockKey(name: string): DockKey {
  return `panel:${name}`;
}

/** How a tool is told at a side, by the name it is docked by. */
export function toolDockKey(name: string): DockKey {
  return `tool:${name}`;
}

/**
 * The order of all remembered at one side once those standing there are seen, top first: those
 * standing in the order they stand, each remembered one at a place one of them held, and those not
 * standing, as a panel closed, where they were remembered among the rest. One docked there afresh
 * goes just after the one standing above it, or just before the topmost of those remembered where it
 * stands on top. `remembered` is in the order remembered, and holds only those not standing at all and
 * those standing at this side.
 */
export function orderAtSide(remembered: readonly DockKey[], standing: readonly DockKey[]): DockKey[] {
  const standingHere = new Set(standing);
  const rememberedHere = new Set(remembered);
  const known = standing.filter((key) => rememberedHere.has(key));
  let next = 0;
  const order = remembered.map((key) => (standingHere.has(key) ? known[next++] : key));
  let at = -1;
  for (const key of standing) {
    if (rememberedHere.has(key)) {
      at = order.indexOf(key);
      continue;
    }
    if (at < 0) {
      const top = order.findIndex((one) => standingHere.has(one));
      at = top < 0 ? order.length : top;
    } else {
      at += 1;
    }
    order.splice(at, 0, key);
  }
  return order;
}

/** One docked at a side, as remembered or as seen standing, and how it is written into a memory at a place. */
interface SideEntry {
  readonly key: DockKey;
  readonly side: DockSide;
  readonly slot: number;
  readonly writeAt: (slot: number) => void;
}

/**
 * What a browser remembers once it has seen the panels and the tools standing now: where each
 * docked one stands, none for each that floats, and whatever it remembered of those not standing,
 * as a panel closed or a tool hidden while docked, kept for them to come back to. A kind of panel
 * seen several times, as several chat windows, is remembered where one of them is docked, the last
 * docked one seen; floating copies beside it take nothing away. The places at each
 * side are those of `orderAtSide`, so that one not standing keeps its place among the others however
 * many of them stand meanwhile, and in whatever order they came. The memory given is answered where
 * nothing in it changes.
 */
export function rememberDocks(memory: DockMemory, seen: DocksSeen): DockMemory {
  const panels: Partial<Record<StandingRoomPanelName, KeptPanelDock>> = {};
  const tools: Record<string, KeptToolDock> = {};
  const seenAt = new Map<DockKey, SideEntry | null>();
  for (const [name, dock] of seen.panels) {
    const key = panelDockKey(name);
    if (!dock && seenAt.has(key)) continue;
    seenAt.set(key, dock && { key, ...dock, writeAt: (slot) => (panels[name] = { ...dock, slot }) });
  }
  for (const [name, dock] of seen.tools) {
    const key = toolDockKey(name);
    seenAt.set(key, dock && { key, ...dock, writeAt: (slot) => (tools[name] = { ...dock, slot }) });
  }
  const kept: SideEntry[] = [];
  for (const [name, dock] of Object.entries(memory.panels) as [StandingRoomPanelName, KeptPanelDock][]) {
    kept.push({ key: panelDockKey(name), ...dock, writeAt: (slot) => (panels[name] = { ...dock, slot }) });
  }
  for (const [name, dock] of Object.entries(memory.tools)) {
    kept.push({ key: toolDockKey(name), ...dock, writeAt: (slot) => (tools[name] = { ...dock, slot }) });
  }
  const bySlot = (a: SideEntry, b: SideEntry) => a.slot - b.slot;
  for (const side of DOCK_SIDES) {
    const standing = [...seenAt.values()].filter((one): one is SideEntry => one?.side === side).sort(bySlot);
    const remembered = kept
      .filter((one) => one.side === side && (!seenAt.has(one.key) || seenAt.get(one.key)?.side === side))
      .sort(bySlot);
    const entries = new Map([...remembered, ...standing].map((one) => [one.key, one]));
    orderAtSide(
      remembered.map((one) => one.key),
      standing.map((one) => one.key)
    ).forEach((key, place) => entries.get(key)?.writeAt(Math.min(place, DOCK_PLACE_MOST - 1)));
  }
  const next = { panels, tools };
  return writeDockMemory(next) === writeDockMemory(memory) ? memory : next;
}

/**
 * The place at a side to dock one remembered there at `slot`, among those docked there now, top
 * first: just before the first of them remembered further down than it, or after them all. Those
 * docked there that are not remembered there are passed over.
 */
export function dockPlaceAmong(memory: DockMemory, side: DockSide, slot: number, docked: readonly DockKey[]): number {
  const slots = new Map<DockKey, number>();
  for (const [name, dock] of Object.entries(memory.panels)) {
    if (dock?.side === side) slots.set(panelDockKey(name), dock.slot);
  }
  for (const [name, dock] of Object.entries(memory.tools)) {
    if (dock.side === side) slots.set(toolDockKey(name), dock.slot);
  }
  const after = docked.findIndex((key) => (slots.get(key) ?? -1) > slot);
  return after < 0 ? docked.length : after;
}
