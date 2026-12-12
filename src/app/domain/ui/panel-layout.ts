import { isMenuCommandOffered, MENU_COMMANDS, MenuCommand, MenuSeat } from '@axe/domain/ui/menu-command';
import { DOCK_PLACE_MOST, type DockSide, isDockSide, readDockShares } from '@axe/domain/ui/panel-dock';
import {
  keptRoomPanelName,
  ROOM_PANELS,
  RoomPanelName,
  roomPanelNamed,
  StandingRoomPanelName,
} from '@axe/domain/ui/room-panel';

/** A box on the screen, in px. */
export interface PanelLayoutBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Where a frame of a kept arrangement stood docked at a side of the screen: the side, its place
 * along the edge there counted from the top of a column or the left of a band, the box it floated
 * at before it was docked, how wide its column was drawn, and how the unfolded panels at the edge
 * shared it (see `DockShares`). An arrangement is written with `upperShare` as well, the share of
 * the upper of the first two, for a version that docked two to a column at the most. `stowed` is
 * written only where the column or the band was put away (see `DOCK_STOWED_PX`), so that a version
 * that knows nothing of it reads the arrangement as it always did.
 */
export interface PanelLayoutDock {
  readonly side: DockSide;
  readonly slot: number;
  readonly before: PanelLayoutBox;
  readonly columnWidth: number;
  readonly shares: readonly number[];
  readonly upperShare: number;
  readonly stowed?: true;
}

/**
 * The share of the upper of the first two unfolded panels at an edge shared so, as a version that
 * docked two to a column at the most reads it: even where fewer than two share the edge.
 */
export function upperShareOf(shares: readonly number[]): number {
  const [upper, lower] = shares;
  return upper !== undefined && lower !== undefined && upper + lower > 0 ? upper / (upper + lower) : 0.5;
}

/**
 * One frame of a kept arrangement of panels: where it stood and how large with nothing done to it,
 * whether it was folded to its bar, the panels it held as tabs by the names they are opened by, and
 * which of them was in front, or {@link NO_FRONT}. A frame docked at a side keeps where in `dock`,
 * which an arrangement of a frame that floated has none of; its box is the one it stood in docked,
 * so a version that knows nothing of docking stands it floating there.
 */
export interface PanelLayoutFrame {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly folded: boolean;
  readonly panels: readonly StandingRoomPanelName[];
  readonly front: number;
  readonly dock?: PanelLayoutDock;
}

/**
 * Where a tool, such as a toolbar or a clock, stood docked at a side of the screen in a kept
 * arrangement: the name it is known by, the side, and its place in the column there counted from
 * the top. Where it floats is the tool's own to keep, and no arrangement keeps it; bringing an
 * arrangement back docks the tools it keeps, and leaves every other tool as it stands.
 */
export interface PanelLayoutTool {
  readonly name: string;
  readonly side: DockSide;
  readonly slot: number;
}

/**
 * An arrangement of the room's panels a seat keeps under a name to bring back later: its frames from
 * the one furthest back to the one in front, and the tools it had docked, which one with none
 * docked, as one kept before tools could be docked, is written without.
 */
export interface PanelLayout {
  readonly id: string;
  readonly name: string;
  readonly frames: readonly PanelLayoutFrame[];
  readonly tools?: readonly PanelLayoutTool[];
}

/** The longest name of a tool an arrangement reads, in characters. */
export const MAX_LAYOUT_TOOL_NAME = 40;

/**
 * What a frame's front is kept as where the tab in front was none of the panels it holds, as a
 * panel about one piece grouped with them: bringing the arrangement back leaves the front alone.
 */
export const NO_FRONT = -1;

/** How many arrangements a browser keeps. */
export const MAX_PANEL_LAYOUTS = 12;

/** How long the name of an arrangement may be. */
export const MAX_PANEL_LAYOUT_NAME = 30;

/** The panel the arrangements are kept and brought back from, which is part of none of them. */
export const PANEL_LAYOUT_PANEL: RoomPanelName = 'panelLayouts';

/**
 * The menu entry that opens a panel an arrangement may hold, or null for a panel it may not: one no
 * menu entry opens, which wants more than its name to be opened, and the panel the arrangements are
 * kept from, which stays as it is whatever is brought back.
 */
export function panelLayoutCommandOf(name: string): MenuCommand | null {
  if (name === PANEL_LAYOUT_PANEL) return null;
  return (
    MENU_COMMANDS.find(
      (command) =>
        command.action.kind === 'panel' &&
        command.action.panel === name &&
        roomPanelNamed(command.action.panel).panel === name
    ) ?? null
  );
}

/** Whether a panel, by the name it is opened by, is one an arrangement may hold. */
export function isPanelLayoutPanel(name: string): name is StandingRoomPanelName {
  return (ROOM_PANELS as readonly string[]).includes(name) && panelLayoutCommandOf(name) !== null;
}

/** Whether a seat may open a panel an arrangement holds, as its menu entry is offered to it. */
export function mayOpenLayoutPanel(name: string, seat: MenuSeat): boolean {
  const command = panelLayoutCommandOf(name);
  return command !== null && isMenuCommandOffered(command, seat);
}

/** How many panels an arrangement holds over all its frames. */
export function panelLayoutSize(layout: PanelLayout): number {
  return layout.frames.reduce((count, frame) => count + frame.panels.length, 0);
}

/** A name as it is kept: without the spaces around it and no longer than a name may be. */
export function trimPanelLayoutName(name: string): string {
  return [...name.trim()].slice(0, MAX_PANEL_LAYOUT_NAME).join('').trim();
}

/**
 * The name an arrangement kept with no name typed goes by: the first of `nameOf(1)`, `nameOf(2)`
 * and on that no arrangement has. Where every one tried is taken, as where `nameOf` writes no number
 * into its name, the number is written after the name instead.
 */
export function defaultPanelLayoutName(taken: readonly string[], nameOf: (number: number) => string): string {
  for (let number = 1; number <= taken.length + 1; number++) {
    const name = nameOf(number);
    if (!taken.includes(name)) return name;
  }
  return `${nameOf(taken.length + 1)} ${taken.length + 1}`;
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** A box as it was written, or null for one whose corner and size are not numbers, or whose size is none. */
function readBox(value: unknown): PanelLayoutBox | null {
  if (typeof value !== 'object' || value === null) return null;
  const { left, top, width, height } = value as Record<string, unknown>;
  if (!isCount(left) || !isCount(top) || !isCount(width) || !isCount(height)) return null;
  return width > 0 && height > 0 ? { left, top, width, height } : null;
}

/**
 * Where a frame was docked, as it was written, or null for what cannot be read as that: a side that
 * is none, a place past any an edge is read at, a box before that cannot be read, or a column of no
 * width. Shares are read as `readDockShares` reads them, of an arrangement written by a version that
 * kept only the upper's share as well. The column is read as put away only where `stowed` is `true`.
 */
function readLayoutDock(value: unknown): PanelLayoutDock | null {
  if (typeof value !== 'object' || value === null) return null;
  const { side, slot, before, columnWidth, shares, upperShare, stowed } = value as Record<string, unknown>;
  if (!isDockSide(side) || !isCount(slot) || !Number.isInteger(slot)) return null;
  if (slot < 0 || slot >= DOCK_PLACE_MOST) return null;
  const box = readBox(before);
  if (!box || !isCount(columnWidth) || columnWidth <= 0) return null;
  const kept = readDockShares(shares, upperShare);
  const dock = { side, slot, before: box, columnWidth, shares: kept, upperShare: upperShareOf(kept) };
  return stowed === true ? { ...dock, stowed } : dock;
}

/**
 * One frame of an arrangement as it was written, or null for one that cannot be read: a box that is
 * not numbers or is empty, or no panel this version knows. A panel kept by a name it went by before
 * another panel took it in is read as that panel (see `keptRoomPanelName`). The panels this version
 * does not know are left out of it, and so is anything else it carries that this version does not read. Where it was
 * docked is read where it can be, and a frame whose docking cannot be read is read as one that floated.
 */
export function readPanelLayoutFrame(value: unknown): PanelLayoutFrame | null {
  if (typeof value !== 'object' || value === null) return null;
  const held = value as Record<string, unknown>;
  const box = readBox(held);
  if (!box) return null;
  const named = (Array.isArray(held['panels']) ? held['panels'] : []).map((name: unknown) =>
    typeof name === 'string' ? keptRoomPanelName(name) : null
  );
  const known = (name: StandingRoomPanelName | null | undefined): name is StandingRoomPanelName =>
    typeof name === 'string' && isPanelLayoutPanel(name);
  const panels = named.filter(known);
  if (panels.length < 1) return null;
  // The front is told by where its tab stands, not by its name, as a frame may hold two tabs of one
  // panel: it is the tab kept in front where that one can be read, counted among those that can.
  const asked = held['front'];
  const readable = isCount(asked) && Number.isInteger(asked) && asked >= 0 && known(named[asked]);
  const front = asked === NO_FRONT ? NO_FRONT : readable ? named.slice(0, asked).filter(known).length : 0;
  const frame = { ...box, folded: held['folded'] === true, panels, front };
  const dock = readLayoutDock(held['dock']);
  return dock ? { ...frame, dock } : frame;
}

/**
 * Where a tool was docked, as it was written, or null for what cannot be read as that: a name that
 * is empty, too long or no text, a side that is none, or a place past the panels the edge holds.
 */
function readLayoutTool(value: unknown): PanelLayoutTool | null {
  if (typeof value !== 'object' || value === null) return null;
  const { name, side, slot } = value as Record<string, unknown>;
  if (typeof name !== 'string' || name.length < 1 || name.length > MAX_LAYOUT_TOOL_NAME) return null;
  if (!isDockSide(side) || !isCount(slot) || !Number.isInteger(slot)) return null;
  if (slot < 0 || slot >= DOCK_PLACE_MOST) return null;
  return { name, side, slot };
}

/**
 * The tools an arrangement had docked, as they were written: none of those that cannot be read, and
 * the first of two under one name. Nothing where no list was written, as by a version that could
 * dock no tool.
 */
function readLayoutTools(value: unknown): PanelLayoutTool[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const read: PanelLayoutTool[] = [];
  for (const entry of value) {
    const tool = readLayoutTool(entry);
    if (tool && !read.some((kept) => kept.name === tool.name)) read.push(tool);
  }
  return read;
}

function readLayout(value: unknown): PanelLayout | null {
  if (typeof value !== 'object' || value === null) return null;
  const held = value as Record<string, unknown>;
  if (typeof held['id'] !== 'string' || held['id'].length < 1) return null;
  const name = typeof held['name'] === 'string' ? trimPanelLayoutName(held['name']) : '';
  if (name.length < 1) return null;
  const frames = (Array.isArray(held['frames']) ? held['frames'] : [])
    .map(readPanelLayoutFrame)
    .filter((frame): frame is PanelLayoutFrame => frame !== null);
  const tools = readLayoutTools(held['tools']);
  return tools ? { id: held['id'], name, frames, tools } : { id: held['id'], name, frames };
}

/**
 * The arrangements a browser kept, read from what it wrote down: none from nothing or from what
 * cannot be read, and each arrangement without the frames and panels that cannot be read, as a
 * panel a later version added or this one no longer has. An arrangement left with no frame is kept,
 * since bringing it back still closes the panels standing. Two under one id keep the first, and
 * those past {@link MAX_PANEL_LAYOUTS} are left out.
 */
export function readPanelLayouts(raw: string | null): PanelLayout[] {
  if (raw === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const read: PanelLayout[] = [];
  for (const value of parsed) {
    const layout = readLayout(value);
    if (layout && !read.some((kept) => kept.id === layout.id)) read.push(layout);
  }
  return read.slice(0, MAX_PANEL_LAYOUTS);
}

/** The arrangements as a browser writes them down, read back by {@link readPanelLayouts}. */
export function writePanelLayouts(layouts: readonly PanelLayout[]): string {
  return JSON.stringify(layouts);
}

/** One change to the arrangements a browser keeps. */
export type PanelLayoutChange =
  | { readonly kind: 'keep'; readonly layout: PanelLayout }
  | {
      readonly kind: 'frames';
      readonly id: string;
      readonly frames: readonly PanelLayoutFrame[];
      readonly tools?: readonly PanelLayoutTool[];
    }
  | { readonly kind: 'name'; readonly id: string; readonly name: string }
  | { readonly kind: 'forget'; readonly id: string };

/**
 * What a browser wrote down, with one change made to it, as it is written back. Only what the
 * change names is written anew: every other arrangement goes back exactly as it was written, the
 * frames and panels this version cannot read among them, so that reading leniently never loses what
 * another version wrote. An arrangement is kept only while the browser holds fewer than
 * {@link MAX_PANEL_LAYOUTS} it can read; what cannot be read as a list at all is begun afresh.
 */
export function changePanelLayouts(raw: string | null, change: PanelLayoutChange): string {
  let written: unknown[] = [];
  try {
    const parsed: unknown = raw === null ? [] : JSON.parse(raw);
    if (Array.isArray(parsed)) written = parsed;
  } catch {
    written = [];
  }
  const named = (entry: unknown, id: string) =>
    typeof entry === 'object' && entry !== null && (entry as Record<string, unknown>)['id'] === id;
  const patched = (id: string, patch: object) =>
    written.map((entry) => (named(entry, id) ? { ...(entry as object), ...patch } : entry));
  switch (change.kind) {
    case 'keep':
      return JSON.stringify(
        readPanelLayouts(JSON.stringify(written)).length >= MAX_PANEL_LAYOUTS ? written : [...written, change.layout]
      );
    case 'frames':
      return JSON.stringify(
        patched(change.id, { frames: change.frames, tools: change.tools?.length ? change.tools : undefined })
      );
    case 'name':
      return JSON.stringify(patched(change.id, { name: change.name }));
    case 'forget':
      return JSON.stringify(written.filter((entry) => !named(entry, change.id)));
  }
}

/**
 * Where a kept frame stands in a window of a size: no larger than the window, and moved back inside
 * it where the window is smaller than the one it was kept in.
 */
export function fitLayoutFrame(
  frame: Pick<PanelLayoutFrame, 'left' | 'top' | 'width' | 'height'>,
  view: { readonly width: number; readonly height: number }
): { left: number; top: number; width: number; height: number } {
  const width = Math.min(frame.width, view.width);
  const height = Math.min(frame.height, view.height);
  return {
    left: Math.min(Math.max(0, frame.left), view.width - width),
    top: Math.min(Math.max(0, frame.top), view.height - height),
    width,
    height,
  };
}

/** A panel standing now, as an arrangement being brought back sees it: its name and the frame it stands in. */
export interface StandingLayoutPanel<Panel, Frame> {
  readonly panel: Panel;
  readonly name: StandingRoomPanelName;
  readonly frame: Frame;
}

/** What bringing an arrangement back does with the panels standing, worked out before anything moves. */
export interface PanelLayoutPlan<Panel> {
  /**
   * For each frame of the arrangement, in its order, the panel standing that takes each of its
   * places, or null for a place a panel has to be opened for.
   */
  readonly frames: readonly (readonly (Panel | null)[])[];
  /** The panels standing that the arrangement has no place for, which are closed. */
  readonly closed: readonly Panel[];
}

/**
 * Hands the panels standing out among the places of an arrangement, each place taking a panel of
 * its name. The frame of the arrangement and the frame standing that share the most panels are
 * matched first, and so on down, so that panels grouped as they were kept stay together where they
 * are rather than one of them being taken for a place elsewhere. Among equals the frame standing
 * nearest to where the frame of the arrangement was kept comes first, by `farFrom`, so that of two
 * panels of one name each keeps the frame it stands in where both stand as kept; then the earlier
 * frame of the arrangement and the panels opened earlier. A place no panel is left for is opened
 * anew, and a panel no place is left for is closed.
 *
 * Panels given as `after` are handed only the places the others leave open, however many of a frame
 * of the arrangement they share a frame with: those are the panels that cannot be moved, which take
 * no place from one that can.
 */
export function planPanelLayout<Panel, Frame>(
  layout: PanelLayout,
  standing: readonly StandingLayoutPanel<Panel, Frame>[],
  after: readonly StandingLayoutPanel<Panel, Frame>[] = [],
  farFrom: (frame: Frame, kept: PanelLayoutFrame) => number = () => 0
): PanelLayoutPlan<Panel> {
  type Entry = StandingLayoutPanel<Panel, Frame>;
  const places: (Panel | null)[][] = layout.frames.map((frame) => frame.panels.map(() => null));

  /** Hands the places still open to the panels of one lot, and answers with those of it left over. */
  const handOut = (lot: readonly Entry[]): Entry[] => {
    const free = [...lot];
    /** The places of one frame of the arrangement still open that the panels free in one frame standing fill. */
    const fillsOf = (at: number, frame: Frame): [number, Entry][] => {
      const taken = new Set<Entry>();
      const fills: [number, Entry][] = [];
      layout.frames[at].panels.forEach((name, place) => {
        if (places[at][place] !== null) return;
        const entry = free.find((held) => held.frame === frame && held.name === name && !taken.has(held));
        if (!entry) return;
        taken.add(entry);
        fills.push([place, entry]);
      });
      return fills;
    };
    for (;;) {
      const framesStanding = [...new Set(free.map((entry) => entry.frame))];
      let best: { at: number; fills: [number, Entry][]; far: number } | null = null;
      layout.frames.forEach((kept, at) => {
        for (const frame of framesStanding) {
          const fills = fillsOf(at, frame);
          if (fills.length < 1) continue;
          const far = farFrom(frame, kept);
          const held: { fills: [number, Entry][]; far: number } | null = best;
          if (!held || fills.length > held.fills.length || (fills.length === held.fills.length && far < held.far)) {
            best = { at, fills, far };
          }
        }
      });
      if (best === null) return free;
      const { at, fills } = best as { at: number; fills: [number, Entry][] };
      for (const [place, entry] of fills) {
        places[at][place] = entry.panel;
        free.splice(free.indexOf(entry), 1);
      }
    }
  };

  const over = [...handOut(standing), ...handOut(after)];
  return { frames: places, closed: over.map((entry) => entry.panel) };
}
