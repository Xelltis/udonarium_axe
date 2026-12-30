import { paletteRowsOf, type PaletteTab, paletteTabsOf } from '@axe/domain/chat/palette-rows';

/** A stretch of the lines of a palette: from a line on, up to another, which is not of it. */
export interface PaletteSpan {
  readonly from: number;
  readonly to: number;
}

/**
 * The lines a tab of a palette is written in, the one that opens it among them, for it to be rewritten by itself. A
 * line that has the next tab start a row is not of the tab before it.
 */
export function paletteTabSpan(lines: readonly string[], at: number): PaletteSpan | null {
  const rows = paletteRowsOf(lines);
  const tabs = paletteTabsOf(rows);
  if (!tabs[at]) return null;
  let to = tabs[at + 1]?.lineIndex ?? lines.length;
  while (to > 0 && rows[to - 1].kind === 'tabRow') to--;
  return { from: Math.max(0, tabs[at].lineIndex), to };
}

/** The tab a line of a palette stands in, by its place among them, the first for a line in none; -1 where there are none. */
export function paletteTabAtLine(lines: readonly string[], line: number): number {
  const tabs = paletteTabsOf(paletteRowsOf(lines));
  if (tabs.length === 0) return -1;
  return Math.max(0, tabs.filter((tab) => tab.lineIndex <= line).length - 1);
}

/** What a tab was as it was opened to be rewritten: its place among them, its name and its text. */
export interface PaletteTabDraft {
  readonly at: number;
  readonly name: string;
  readonly text: string;
}

/** The lines of a palette with a stretch of them written anew. */
export function withPaletteSpan(lines: readonly string[], { from, to }: PaletteSpan, text: string): string[] {
  return [...lines.slice(0, from), ...text.split('\n'), ...lines.slice(to)];
}

/** Where a tab opened to be rewritten stands now, in a palette that may have been written since. */
function spanNow(lines: readonly string[], draft: PaletteTabDraft): PaletteSpan | null {
  const tabs: readonly PaletteTab[] = paletteTabsOf(paletteRowsOf(lines));
  const spans = tabs.map((tab, at) => ({ at, name: tab.name, span: paletteTabSpan(lines, at)! }));
  const reads = (span: PaletteSpan) => lines.slice(span.from, span.to).join('\n') === draft.text;
  const nearest = [...spans].sort((a, b) => Math.abs(a.at - draft.at) - Math.abs(b.at - draft.at));
  return (nearest.find(({ span }) => reads(span)) ?? nearest.find(({ name }) => name === draft.name))?.span ?? null;
}

/**
 * The lines of a palette with a tab of it rewritten, as it was opened to be, and where the text written starts among
 * them. The rest is left as it stands now, whatever was written there while the tab was open; a tab gone since comes
 * back at the end.
 */
export function withPaletteTab(
  lines: readonly string[],
  draft: PaletteTabDraft,
  text: string
): { readonly lines: string[]; readonly from: number } {
  const span = spanNow(lines, draft) ?? { from: lines.length, to: lines.length };
  return { lines: withPaletteSpan(lines, span, text), from: span.from };
}

/**
 * The lines of a palette with one of them written anew, found by what it read where it has moved since; null where
 * no line reads so any longer.
 */
export function withPaletteLine(lines: readonly string[], line: number, was: string, now: string): string[] | null {
  const at = lines[line] === was ? line : lines.indexOf(was);
  return at < 0 ? null : lines.map((text, index) => (index === at ? now : text));
}
