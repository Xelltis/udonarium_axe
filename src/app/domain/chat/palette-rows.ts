export type PaletteLineKind = 'command' | 'heading' | 'variable' | 'empty' | 'tab' | 'tabRow';

export interface PaletteRow {
  text: string;
  kind: PaletteLineKind;
  lineIndex: number;
  headingName?: string;
  /**
   * For a `■` sub-heading, the heading it stands under. A heading of the first level, written with
   * `◆` or `//---`, stands under none.
   */
  parent?: PaletteRow;
  tabName?: string;
}

const DASH_HEADING = /^\/\/--[-]+(.*)$/;
const MARK_HEADING = /^◆(.*)$/;
/**
 * A line opening a tab: two diamonds and its name. A version before tabs reads it as a heading, as it
 * does anything starting with a diamond; three or more stay a heading here too, as written to set
 * one off.
 */
const TAB_MARK = /^◆◆(?!◆)(.*)$/;

/**
 * A line that has the tabs after it stand in a row of their own: two diamonds and an arrow down, with
 * whatever is noted after a space. Run on into words it is the name of a tab, as it was before there were
 * rows. A version before them reads it as a tab with nothing in it.
 */
const TAB_ROW_MARK = '◆◆↓';
const TAB_ROW = /^◆◆↓(?:\s|$)/;

/** A line that may stand as a sub-heading: a square and its name. */
const SUBHEADING_MARK = /^■(.*)$/;

/** Whether a palette line opens a tab, or a row of them, rather than saying anything. */
export function isPaletteTabLine(line: string): boolean {
  return TAB_MARK.test(line);
}
const VARIABLE = /^\s*[/／]{2}([^=＝{}｛｝\s]+)\s*[=＝]\s*(.+)/;

/**
 * What each line of a palette is: something to say, a heading over the rest, a variable, or nothing.
 *
 * A `■name` line is a sub-heading where a `◆` or `//---` heading stands above it with no tab between;
 * the space after the square is not part of the name. Anywhere else, as in a palette parted by
 * squares alone, and where nothing but squares and spaces follow or the line is set in from its
 * start, it is a line like any other.
 */
export function paletteRowsOf(lines: readonly string[]): PaletteRow[] {
  let heading: PaletteRow | undefined;
  return lines.map((text, lineIndex): PaletteRow => {
    if (/^\s*$/.test(text)) return { text, kind: 'empty', lineIndex };

    if (TAB_ROW.test(text)) return { text, kind: 'tabRow', lineIndex };

    const tab = text.match(TAB_MARK);
    if (tab) {
      heading = undefined;
      return { text, kind: 'tab', lineIndex, tabName: tab[1].trim() };
    }

    const dashed = text.match(DASH_HEADING);
    if (dashed) return (heading = { text, kind: 'heading', lineIndex, headingName: dashed[1].replace(/-+$/, '') });

    const marked = text.match(MARK_HEADING);
    if (marked) return (heading = { text, kind: 'heading', lineIndex, headingName: marked[1] });

    const sub = heading ? text.match(SUBHEADING_MARK) : null;
    if (sub && /[^■\s]/.test(sub[1])) {
      return { text, kind: 'heading', lineIndex, headingName: sub[1].trim(), parent: heading };
    }

    if (VARIABLE.test(text)) return { text, kind: 'variable', lineIndex };
    return { text, kind: 'command', lineIndex };
  });
}

/**
 * A heading's name as it reads away from the palette, where the heading above it cannot be seen: a
 * sub-heading's comes after that of the heading it stands under.
 */
export function paletteHeadingLabel(row: PaletteRow): string {
  const name = (row.headingName ?? '').trim();
  if (!row.parent) return name;
  return [paletteHeadingLabel(row.parent), name].filter((part) => part.length > 0).join(' / ');
}

export interface PaletteCommandGroup {
  /** The tab these lines sit in, empty for a palette with no tabs or the lines before the first. */
  tab: string;
  /**
   * The heading these lines sit under, as {@link paletteHeadingLabel} names it, empty for the ones
   * written before any heading.
   */
  heading: string;
  lines: string[];
}

/** The lines worth sending, kept under the headings they were written beneath. */
export function paletteCommandGroups(lines: readonly string[]): PaletteCommandGroup[] {
  const groups: PaletteCommandGroup[] = [];
  let current: PaletteCommandGroup | null = null;
  let tab = '';

  for (const row of paletteRowsOf(lines)) {
    if (row.kind === 'tab') {
      tab = row.tabName ?? '';
      current = null;
      continue;
    }
    if (row.kind === 'heading') {
      current = { tab, heading: paletteHeadingLabel(row), lines: [] };
      groups.push(current);
      continue;
    }
    if (row.kind !== 'command') continue;

    if (!current) {
      current = { tab, heading: '', lines: [] };
      groups.push(current);
    }
    current.lines.push(row.text.trim());
  }

  return groups.filter((group) => group.lines.length > 0);
}

/** One tab of a palette: its name, empty for the lines before the first tab, and the rows in it. */
export interface PaletteTab {
  name: string;
  rows: PaletteRow[];
  /** The line that opens it, or -1 for the lines before the first. */
  lineIndex: number;
  /** Whether it stands first in a row of tabs after another, by a `◆◆↓` line between them. */
  startsRow: boolean;
}

/**
 * The tabs a palette is parted into by its `◆◆name` lines, the lines before the first making a tab
 * of their own where they hold anything. None for a palette with no such line, which shows as it
 * always did. A `◆◆↓` line is in none of them, and has the next stand in a new row.
 */
export function paletteTabsOf(rows: readonly PaletteRow[]): PaletteTab[] {
  if (!rows.some((row) => row.kind === 'tab')) return [];
  const tabs: PaletteTab[] = [];
  let current: PaletteTab = { name: '', rows: [], lineIndex: -1, startsRow: false };
  let startsRow = false;
  const close = () => {
    if (current.lineIndex >= 0 || current.rows.some((row) => row.kind !== 'empty')) tabs.push(current);
  };
  for (const row of rows) {
    if (row.kind === 'tabRow') {
      startsRow = true;
      continue;
    }
    if (row.kind !== 'tab') {
      current.rows.push(row);
      continue;
    }
    close();
    current = {
      name: row.tabName ?? '',
      rows: [],
      lineIndex: row.lineIndex,
      startsRow: startsRow && tabs.length > 0,
    };
    startsRow = false;
  }
  close();
  return tabs;
}

/** The lines of a palette with a tab of it standing first in a row of its own, or in the row of the one before it. */
export function withTabRow(lines: readonly string[], tab: PaletteTab, startsRow: boolean): string[] {
  if (tab.lineIndex < 0 || tab.startsRow === startsRow) return [...lines];
  if (startsRow) return [...lines.slice(0, tab.lineIndex), TAB_ROW_MARK, ...lines.slice(tab.lineIndex)];
  const rows = paletteRowsOf(lines);
  const before =
    rows
      .slice(0, tab.lineIndex)
      .filter((row) => row.kind === 'tab')
      .at(-1)?.lineIndex ?? -1;
  return lines.filter((_, at) => at <= before || at > tab.lineIndex || rows[at].kind !== 'tabRow');
}
