import type { DockMemory, KeptDockSpot } from '@axe/domain/ui/dock-memory';
import { isDockBand } from '@axe/domain/ui/panel-dock';
import { MAX_LAYOUT_TOOL_NAME } from '@axe/domain/ui/panel-layout';

/**
 * The edge each tool is docked at the first time it comes in a browser that has given it no place
 * of its own, by the name it is docked by, and its place among the others there, from the top of a
 * column or the left of a band: the toolbars across the top, the tools that tell the time and the
 * state of the room down the right, the bar of shortcuts and the hand of cards across the bottom,
 * and the menu down the left.
 */
export const TOOL_HOME_DOCKS: Readonly<Record<string, KeptDockSpot>> = {
  plToolbar: { side: 'top', slot: 0 },
  gmToolbar: { side: 'top', slot: 1 },
  gameClock: { side: 'right', slot: 0 },
  miniPlayer: { side: 'right', slot: 1 },
  placeDock: { side: 'right', slot: 2 },
  clock: { side: 'right', slot: 3 },
  compass: { side: 'right', slot: 4 },
  connectionQuality: { side: 'right', slot: 5 },
  vote: { side: 'right', slot: 6 },
  hotbar: { side: 'bottom', slot: 0 },
  handRail: { side: 'bottom', slot: 1 },
  fab: { side: 'left', slot: 0 },
};

/** The edge a tool is docked at the first time it comes (see `TOOL_HOME_DOCKS`); none for a tool that floats as it comes. */
export function toolHomeOf(name: string): KeptDockSpot | null {
  return Object.hasOwn(TOOL_HOME_DOCKS, name) ? TOOL_HOME_DOCKS[name] : null;
}

/**
 * Whether a tool may be docked at its home edge as it first comes, where this browser docks panels as
 * the memory of docking given says: down a column whatever is docked there, as the tool stands above
 * or below it, and across a band only where no panel is docked, as a tool stands beside a panel there
 * at its own width and would leave the panel little room. A tool that may not floats as it came.
 */
export function homeOpenAt(home: KeptDockSpot, memory: DockMemory): boolean {
  return !isDockBand(home.side) || !Object.values(memory.panels).some((kept) => kept?.side === home.side);
}

/**
 * The tools this browser has given a first place, by the name each is docked by: docked at its home
 * edge, or left where it floats as it came, as one this browser had moved before. Each is placed so
 * only once, so that one taken off its edge afterwards is not docked there again.
 */
export type ToolsSettled = ReadonlySet<string>;

/**
 * The tools this browser has given a first place, as it wrote them: none where what is written
 * cannot be read, nor any name that is not a string, is empty or is too long for a tool's.
 */
export function readToolsSettled(raw: string | null): ToolsSettled {
  if (!raw) return new Set();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return new Set();
  }
  if (!Array.isArray(parsed)) return new Set();
  return new Set(
    parsed.filter(
      (name): name is string => typeof name === 'string' && name.length > 0 && name.length <= MAX_LAYOUT_TOOL_NAME
    )
  );
}

/** The tools this browser has given a first place, as it writes them down, in the order of their names. */
export function writeToolsSettled(settled: ToolsSettled): string {
  return JSON.stringify([...settled].sort());
}

/**
 * The home edges as a memory of docking, for a tool docked at its home edge to be placed among the
 * others there by the order of their homes (see `dockPlaceAmong`): after any docked there with no
 * home there, as a panel, and before the first whose home there is further down or further right.
 */
export const TOOL_HOME_MEMORY: DockMemory = { panels: {}, tools: TOOL_HOME_DOCKS };
