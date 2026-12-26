import { foldForSearch, searchTerms } from '@axe/core/util/search-fold';

/** The face drawn before a row's name: its picture, or the name's first letter on its colour. */
export interface ChatPickFace {
  /** The picture, or empty where there is none. */
  url: string;
  /** The colour the letter stands on where there is no picture. */
  ink: string;
}

/** One row of a list a docked chat input picks from: who speaks, or whom a line goes to. */
export interface ChatPickRow {
  /** What picking the row chooses. */
  id: string;
  /** The name the row shows, which typing filters by. */
  name: string;
  /** Words after the name, as "(you)" is. */
  note?: string;
  /** The heading of the group the row is listed under; the rows of a group stand together. */
  group?: string;
  /** The face drawn before the name. */
  face?: ChatPickFace;
  /** An icon drawn before the name, for a row without a face. */
  icon?: string;
  /**
   * Whether the box before the name is ticked, for a row that can be added to the others chosen;
   * absent for one that is only ever picked alone.
   */
  ticked?: boolean;
}

/** The rows of one group, each with its place in the whole list. */
export interface ChatPickGroup {
  /** The group's heading, or none for rows listed without one. */
  heading: string | null;
  rows: { row: ChatPickRow; index: number }[];
}

/** How many of a tab's latest lines are read for the speakers this seat spoke as. */
export const RECENT_SPEAKER_LINES = 300;

/** The rows a query leaves: those whose name holds every word of it, in the order they came. */
export function filterPickRows(rows: readonly ChatPickRow[], query: string): ChatPickRow[] {
  const terms = searchTerms(query);
  if (terms.length === 0) return [...rows];
  return rows.filter((row) => {
    const name = foldForSearch(row.name);
    return terms.every((term) => name.includes(term));
  });
}

/** The rows gathered into their groups, as they stand together in the list. */
export function groupPickRows(rows: readonly ChatPickRow[]): ChatPickGroup[] {
  const groups: ChatPickGroup[] = [];
  rows.forEach((row, index) => {
    const heading = row.group ?? null;
    const last = groups[groups.length - 1];
    if (last && last.heading === heading) last.rows.push({ row, index });
    else groups.push({ heading, rows: [{ row, index }] });
  });
  return groups;
}

/**
 * The speakers a seat spoke as last, latest first and each once, read from the latest lines of a
 * tab, up to `most` of them.
 */
export function recentSpeakersOf(lines: readonly { sendFrom: string; isSendFromSelf: boolean }[], most = 3): string[] {
  const found: string[] = [];
  const first = Math.max(0, lines.length - RECENT_SPEAKER_LINES);
  for (let i = lines.length - 1; i >= first && found.length < most; i--) {
    const line = lines[i];
    if (!line.isSendFromSelf || !line.sendFrom || found.includes(line.sendFrom)) continue;
    found.push(line.sendFrom);
  }
  return found;
}

/**
 * The speakers in the order the list shows them: those spoken as lately first, under a heading of
 * their own, and the rest after them under the other heading. Where none were spoken as lately, the
 * list goes without headings.
 */
export function speakerRows(
  speakers: readonly ChatPickRow[],
  recent: readonly string[],
  headings: { recent: string; others: string }
): ChatPickRow[] {
  const lately = recent.flatMap((id) => speakers.filter((speaker) => speaker.id === id));
  if (lately.length === 0) return [...speakers];
  const rest = speakers.filter((speaker) => !lately.includes(speaker));
  return [
    ...lately.map((row) => ({ ...row, group: headings.recent })),
    ...rest.map((row) => ({ ...row, group: headings.others })),
  ];
}
